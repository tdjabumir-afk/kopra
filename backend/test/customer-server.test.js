import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {buildCustomerServer} from '../src/customer-server.js';
import {statusDatabase} from '../src/customer-status.js';

const roleSuffixes = { read:'master_read', create:'master_create', edit:'master_edit', status:'master_status', auth:'auth' };
const db = key => ({host:'127.0.0.1', port:5434, database:statusDatabase, user:statusDatabase+'_'+roleSuffixes[key]});
const fixture = () => {
  const configs = Object.fromEntries(Object.keys(roleSuffixes).map(key => [key,{db:db(key)}]));
  configs.status.authDb = db('auth');
  const rows = Object.fromEntries(Object.keys(roleSuffixes).map(key => [key,{
    db:statusDatabase, database:statusDatabase, port:5434, role:db(key).user, session_role:db(key).user,
    version:180000, ro:'on', read_only:'on', host:'127.0.0.1', passed:true,
    migrations:Array.from({length:12},(_,i)=>i+1)
  }]));
  const activity = [];
  const pools = Object.fromEntries(Object.keys(roleSuffixes).map(key => [key,{
    async connect(){
      activity.push([key,'connect']);
      return {
        async query(sql){
          activity.push([key,sql]);
          if (['BEGIN READ ONLY','COMMIT','ROLLBACK'].includes(sql)) return {rows:[]};
          if(sql.includes(key==='auth'?'kopra.v_auth_security':'kopra.v_'+roleSuffixes[key]+'_security')) return {rows:[rows[key]]};
          throw new Error('Unexpected SQL in read-only fixture');
        },
        release(){activity.push([key,'release']);}
      };
    }
  }]));
  return {configs,pools,rows,activity};
};

async function withServer(t, f){
  const server = await buildCustomerServer(f);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{server.closeAllConnections(); await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));});
  const base='http://127.0.0.1:'+server.address().port;
  return async(path,options)=>{
    const response=await fetch(base+path,options);
    return {status:response.status,headers:response.headers,body:await response.json()};
  };
}

test('requires five distinct candidate pools, rejects other hosts and ports before SQL',async()=>{
  for(const field of ['host','port','database','user']){
    const f=fixture();
    f.configs.read.db[field]=field==='port'?5432:'unexpected';
    await assert.rejects(buildCustomerServer(f),/Unified target rejected/);
    assert.equal(f.activity.length,0);
  }
  const f=fixture();
  f.pools.edit=f.pools.create;
  await assert.rejects(buildCustomerServer(f),/Distinct pools required/);
  assert.equal(f.activity.length,0);
});

test('every pool must pass its actual identity/security checks at startup',async()=>{
  for(const key of Object.keys(roleSuffixes)){
    const f=fixture();
    f.rows[key].passed=false;
    await assert.rejects(buildCustomerServer(f));
    assert.ok(f.activity.some(([k,sql])=>k===key&&sql==='ROLLBACK'));
  }
});

test('authentication gate does not trust another adapter configuration',async()=>{
  const f=fixture();
  f.configs.status.authDb=db('status');
  f.rows.auth.role=db('status').user;
  f.rows.auth.session_role=db('status').user;
  await assert.rejects(buildCustomerServer(f));
});

test('candidate rejects changed database session role, PostgreSQL version or migrations',async()=>{
  for(const [field,value] of [['session_role','unexpected'],['version',170000],['migrations',[1,2,3]],['ro','off']]){
    const f=fixture();
    f.rows.edit[field]=value;
    await assert.rejects(buildCustomerServer(f));
  }
});

test('HTTP health reports candidate only, no-store and request ID; failed gate becomes 503',async t=>{
  const f=fixture();
  const request=await withServer(t,f);
  const health=await request('/api/v1/health');
  assert.equal(health.status,200);
  assert.equal(health.body.stage,'3A.4B');
  assert.equal(health.body.mode,'customer-candidate');
  assert.equal(health.headers.get('cache-control'),'no-store');
  assert.equal(health.headers.get('x-content-type-options'),'nosniff');
  assert.equal(health.headers.get('x-request-id'),health.body.requestId);
  f.rows.status.passed=false;
  const failure=await request('/api/v1/health');
  assert.equal(failure.status,503);
  assert.deepEqual(failure.body.error,{code:'UNIFIED_UNAVAILABLE'});
});

test('all valid customer routes reject anonymous requests without invoking write SQL',async t=>{
  const f=fixture();
  const request=await withServer(t,f);
  f.activity.length=0;
  for(const [method,path] of [
    ['GET','/api/v1/partners'],['POST','/api/v1/partners'],
    ['GET','/api/v1/partners/1'],['PATCH','/api/v1/partners/1'],
    ['GET','/api/v1/partners/1/profile'],
    ['GET','/api/v1/partners/1/status'],['PATCH','/api/v1/partners/1/status'],
    ['GET','/api/v1/auth/me'],['GET','/api/v1/villages']
  ]){
    const response=await request(path,{method});
    assert.equal(response.status,401,method+' '+path);
    assert.deepEqual(response.body.error,{code:'UNAUTHORIZED'});
  }
  assert.deepEqual(f.activity,[]);
});

test('HTTP method, ID, query, missing route and login body validation',async t=>{
  const request=await withServer(t,fixture());
  for(const [method,path,status,code,allow] of [
    ['POST','/api/v1/health',405,'METHOD_NOT_ALLOWED','GET'],
    ['GET','/api/v1/auth/login',405,'METHOD_NOT_ALLOWED','POST'],
    ['DELETE','/api/v1/partners',405,'METHOD_NOT_ALLOWED','GET, POST'],
    ['PATCH','/api/v1/partners/1/profile',405,'METHOD_NOT_ALLOWED','GET'],
    ['GET','/api/v1/partners/0',400,'INVALID_REQUEST'],
    ['GET','/api/v1/partners/9223372036854775808',400,'INVALID_REQUEST'],
    ['PATCH','/api/v1/partners/1?unexpected=1',400,'INVALID_REQUEST'],
    ['GET','/api/v1/missing',404,'NOT_FOUND']
  ]){
    const result=await request(path,{method});
    assert.equal(result.status,status,method+' '+path);
    assert.deepEqual(result.body.error,{code});
    if(allow) assert.equal(result.headers.get('allow'),allow);
  }
  for(const options of [
    {method:'POST',body:'{}'},
    {method:'POST',headers:{'content-type':'application/json'},body:'{'},
    {method:'POST',headers:{'content-type':'application/json'},body:'{}'}
  ]){
    const result=await request('/api/v1/auth/login',options);
    assert.equal(result.status,400);
    assert.deepEqual(result.body.error,{code:'INVALID_REQUEST'});
  }
});

test('oversized login body is rejected with bounded HTTP response',async t=>{
  const request=await withServer(t,fixture());
  const result=await request('/api/v1/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:' '.repeat(8193)});
  assert.equal(result.status,413);
  assert.deepEqual(result.body.error,{code:'BODY_TOO_LARGE'});
});

test('same-origin allowlist serves actual UI, never exposes demo endpoints or filesystem',async t=>{
 const server=await buildCustomerServer(fixture());server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
 const base='http://127.0.0.1:'+server.address().port;
 const index=await fetch(base+'/');assert.equal(index.status,200);assert.match(await index.text(),/Kopra Terpadu/i);
 assert.match(index.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 for(const path of ['/app.mjs','/client.mjs','/style.css'])assert.equal((await fetch(base+path)).status,200);
 for(const path of ['/preview/info','/backend/src/auth.js','/README.md'])assert.equal((await fetch(base+path)).status,404);
 assert.equal((await fetch(base+'/api/v1/villages',{method:'POST'})).status,405);
 assert.equal((await fetch(base+'/api/v1/villages',{headers:{Origin:'http://example.invalid'}})).status,403);
});

// Unified candidate is an explicit opt-in; the original 3A.4B fixture stays the default.
function unifiedFixture(){
 const f=fixture();
 const target='kopra_test_3a5b_20261226';
 f.candidate='3A.5C.4A.7';
 for(const [k,s] of Object.entries(roleSuffixes)){
  f.configs[k].candidate=f.candidate;
  Object.assign(f.configs[k].db,{database:target,user:target+'_'+s});
  Object.assign(f.rows[k],{db:target,database:target,role:target+'_'+s,session_role:target+'_'+s});
 }
 return f;
}
test('explicit unified customer mode starts on only 3a5b with health and no receivables service',async t=>{
 const f=unifiedFixture();
 const request=await withServer(t,f);
 const h=await request('/api/v1/health');
 assert.equal(h.status,200);
 assert.equal(h.body.stage,'3A.5C.4A.7');
 assert.equal(h.body.mode,'unified-customer-candidate');
 const missing=await request('/api/v1/partners/1/receivables/summary');
 assert.equal(missing.status,404);
});
test('no implicit retargeting, mixed candidate, unknown mode or other database',async()=>{
 for(const change of [
  f=>delete f.candidate,
  f=>delete f.configs.read.candidate,
  f=>f.candidate='unknown',
  f=>Object.assign(f.configs.edit.db,{database:statusDatabase,user:statusDatabase+'_master_edit'}),
  f=>f.configs.auth.db.user='postgres',
  f=>f.pools.extra={},
  f=>f.configs.extra={}
 ]){
  const f=unifiedFixture();change(f);
  await assert.rejects(buildCustomerServer(f));
  assert.equal(f.activity.length,0);
 }
});
test('unified candidate rechecks all master manifests and auth host and version at startup and health',async t=>{
 for(const key of ['read','create','edit','status']){
  const f=unifiedFixture();f.rows[key].migrations.push(13);
  await assert.rejects(buildCustomerServer(f));
 }
 for(const [key,value] of [['host','192.0.2.1'],['version',170000]]){
  const f=unifiedFixture();f.rows.auth[key]=value;
  await assert.rejects(buildCustomerServer(f));
 }
 const f=unifiedFixture();const request=await withServer(t,f);
 f.rows.auth.passed=false;
 assert.equal((await request('/api/v1/health')).status,503);
});
test('unified candidate denies anonymous writes before accessing pools',async t=>{
 const f=unifiedFixture(),request=await withServer(t,f);
 f.activity.length=0;
 for(const [method,path] of [['POST','/api/v1/partners'],['PATCH','/api/v1/partners/1'],['PATCH','/api/v1/partners/1/status']])
  assert.equal((await request(path,{method})).status,401);
 assert.deepEqual(f.activity,[]);
});

test('manual review is isolated and denies even authenticated owner mutations before write SQL',async t=>{
 const f=unifiedFixture();f.reviewReadOnly=true;
 const {hashPassword}=await import('../src/auth.js');
 const password='Review-only-123456';
 const user={id:'1',username:'test_ms_review',name:'Synthetic review',role_code:'OWNER',active:true,password_hash:await hashPassword(password)};
 const connect=f.pools.auth.connect;
 f.pools.auth.connect=async()=>{const c=await connect();const query=c.query;c.query=async(sql,args)=>sql.includes('kopra.auth_lookup')?{rows:args[0]===user.username?[user]:[]}:query(sql,args);return c;};
 const request=await withServer(t,f);
 assert.equal((await request('/api/v1/health')).body.mode,'unified-customer-review');
 const login=await request('/api/v1/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:user.username,password})});
 assert.equal(login.status,200);
 const headers={Authorization:'Bearer '+login.body.token,'content-type':'application/json'};
 f.activity.length=0;
 assert.equal((await request('/api/v1/auth/me',{headers})).status,200);
 for(const [method,path] of [['POST','/api/v1/partners'],['PATCH','/api/v1/partners/1'],['PATCH','/api/v1/partners/1/status']]){
  assert.equal((await request(path,{method,headers,body:'{}'})).status,403);
 }
 assert.ok(f.activity.every(([key])=>key==='auth'));
 assert.equal((await request('/api/v1/auth/logout',{method:'POST',headers})).status,200);
 assert.equal((await request('/api/v1/auth/me',{headers})).status,401);
});
test('manual review cannot retarget legacy or use ambiguous flags',async()=>{
 for(const f of [{...fixture(),reviewReadOnly:true},{...unifiedFixture(),reviewReadOnly:'true'}]){
  await assert.rejects(buildCustomerServer(f));
  assert.equal(f.activity.length,0);
 }
});

test('operational mode requires exact candidate and rejects foreign record and village before mutation SQL',async t=>{
 const settings={tag:'MS-AUDIT-123456abcdef',actorId:'9',villageIds:['10','11']};
 for(const f of [{...fixture(),operationalScope:settings},{...unifiedFixture(),reviewReadOnly:true,operationalScope:settings}]){
  await assert.rejects(buildCustomerServer(f));assert.equal(f.activity.length,0);
 }
 const f=unifiedFixture();f.operationalScope=settings;
 const {hashPassword}=await import('../src/auth.js');
 const password='Operational-test-123';
 const user={id:'9',username:'test_ms_operational',name:'Synthetic',role_code:'OWNER',active:true,password_hash:await hashPassword(password)};
 const other={...user,id:'8',username:'test_ms_foreign'};
 const authConnect=f.pools.auth.connect;
 f.pools.auth.connect=async()=>{const c=await authConnect();const query=c.query;c.query=async(sql,args)=>sql.includes('kopra.auth_lookup')?{rows:[user,other].filter(u=>u.username===args[0])}:query(sql,args);return c;};
 const profileConnect=f.pools.edit.connect;
 f.pools.edit.connect=async()=>{const c=await profileConnect();const query=c.query;c.query=async(sql,args)=>sql.includes('kopra.master_edit_snapshot')?{rows:[{data:{id:args[1],version:'1',code:'PTN-00001',name:'MS-AUDIT-000000000000 Foreign',kind:'PETANI',active:false,creditLimit:'0',hasPhone:false,hasBankAccount:false}}]}:query(sql,args);return c;};
 const request=await withServer(t,f);
 const h=(await request('/api/v1/health')).body;
 assert.equal(h.mode,'unified-customer-operational');assert.equal(h.scopeTag,settings.tag);
 const login=async username=>request('/api/v1/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username,password})});
 assert.equal((await login(other.username)).status,403);
 const session=await login(user.username);assert.equal(session.status,200);
 const headers={Authorization:'Bearer '+session.body.token,'content-type':'application/json','idempotency-key':'88a31713-4104-41e0-8aac-6295de111111'};
 f.activity.length=0;
 for(const [method,path,body] of [
  ['POST','/api/v1/partners',{kind:'PETANI',name:'Test',villageId:'12'}],
  ['POST','/api/v1/partners',{kind:'PETANI',name:'MS-AUDIT-000000000000 Other'}],
  ['PATCH','/api/v1/partners/7',{expectedVersion:'1',name:'Test'}],
  ['PATCH','/api/v1/partners/7/status',{expectedVersion:'1',active:true}]
 ])assert.equal((await request(path,{method,headers,body:JSON.stringify(body)})).status,403);
 assert.ok(!f.activity.some(([key,sql])=>sql.includes('READ WRITE')||key==='create'||key==='status'));
});
