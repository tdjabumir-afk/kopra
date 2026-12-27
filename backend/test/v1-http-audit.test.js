// HTTP audit using actual listening candidate server, fake database boundary only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {request as rawRequest} from 'node:http';
import {buildV1Server} from '../src/build-v1/http.js';
import {hashPassword} from '../src/auth.js';
import {operations} from '../src/build-v1/catalog.js';
import {reads} from '../src/build-v1/read-catalog.js';
const roles=['OWNER','ADMIN','TIMBANG','KASIR','GUDANG','AKUNTAN'];
const db={host:'127.0.0.1',port:5434,database:'kopra_test_v1_build'},opsConfig={db:{...db,user:db.database+'_ops'}},authConfig={db:{...db,user:db.database+'_auth'}};
const defaults={id:'1',positive:'9007199254740993',nonnegative:'0',count:'0',text:'SYNTHETIC',optionalText:'',account:'CASH',grade:'A',adjustment:'OPNAME',boolean:false,date:'2026-12-27',optionalId:'',partnerKind:'PENGUMPUL',employeeRole:'ADMIN',username:'test_employee',password:'synthetic-password',saleCost:'TRANSPORTASI'};
const sample=op=>Object.fromEntries(op.fields.map(f=>[f.name,f.name==='month'?'2026-11-01':defaults[f.type]]));
test('V1 HTTP audit: all 41 operations, 44 reads and exports across six roles, session revocation and boundary checks',async t=>{
 const password='synthetic-audit-password',hash=await hashPassword(password),users=new Map(roles.map((role,i)=>[role.toLowerCase(),{id:String(i+1),username:role.toLowerCase(),name:'SYNTHETIC',role_code:role,active:true,password_hash:hash}]));
 const called=[];let identityValid=true;
 const opsPool={connect:async()=>{let ro;return{release(){},async query(sql,args){if(sql.startsWith('BEGIN'))ro=sql.endsWith('READ ONLY')?'on':'off';
 if(sql.startsWith('SELECT current_database'))return {rows:[{db:db.database,role:opsConfig.db.user,session_role:opsConfig.db.user,port:5434,host:'127.0.0.1',version:180001,ro,isolation:'read committed',candidate_marker:identityValid,flags:true,no_memberships:true,no_schema_create:true,no_db_create:true,no_table_access:true,no_sequences:true,no_other_functions:true,gateway_access:true}]};
 if(sql.startsWith('SELECT version'))return{rows:Array.from({length:14},(_,i)=>({version:i+1}))};
 if(sql.startsWith('SELECT kopra.v1_execute')){called.push({type:'write',args});return{rows:[{result:{replayed:false,data:{id:'9007199254740993'}}}]};}
 if(sql.startsWith('SELECT kopra.v1_read')){called.push({type:'read',args});return{rows:[{result:{data:[],hasMore:false}}]};}return{rows:[]};}}}};
 const authPool={connect:async()=>({release(){},async query(sql,args){if(sql.startsWith('SELECT current_database'))return{rows:[{database:db.database,role:authConfig.db.user,session_role:authConfig.db.user,port:5434,read_only:'on',passed:true}]};if(sql.includes('kopra.auth_lookup'))return{rows:users.has(args[0])?[users.get(args[0])]:[]};return{rows:[]};}})};
 const server=await buildV1Server({opsPool,authPool,opsConfig,authConfig});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));});
 const origin='http://127.0.0.1:'+server.address().port;
 const request=async(path,{token,body,method=body===undefined?'GET':'POST',headers={}}={})=>{const response=await fetch(origin+'/api/v1/'+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json','Idempotency-Key':randomUUID()}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});const data=await response.json();assert.equal(data.ok,response.ok);assert.ok(data.requestId);return{status:response.status,data};};
 // Chat-generated link must open the same login page without weakening API or asset checks.
 const landing=await fetch(origin+'/?utm_source=chatgpt.com',{redirect:'manual'});
 assert.equal(landing.status,302);assert.equal(landing.headers.get('location'),'/');
 const page=await fetch(origin+'/?utm_source=chatgpt.com');
 assert.equal(page.status,200);assert.match(page.headers.get('content-type'),/text\/html/);
 assert.match(await page.text(),/KOPRA/);
 assert.equal((await fetch(origin+'/?utm_source=other')).status,405);
 assert.equal((await fetch(origin+'/?utm_source=chatgpt.com&x=1')).status,405);
 assert.equal((await fetch(origin+'/?utm_source=chatgpt.com',{method:'POST'})).status,405);
 assert.equal((await fetch(origin+'/app.js?utm_source=chatgpt.com')).status,405);
 assert.equal((await request('health?utm_source=chatgpt.com')).status,405);
 const opEntries=Object.entries(operations),readEntries=Object.entries(reads);
 for(const [name,op] of opEntries)assert.equal((await request('operations/'+name,{body:sample(op)})).status,401,name);
 for(const [name] of readEntries)for(const prefix of ['workbench','export'])assert.equal((await request(prefix+'/'+name)).status,401,name);
 assert.equal(called.length,0);
 const tokens={};let writeAllowed=0,readAllowed=0,denied=0;
 for(const role of roles){
  const login=await request('auth/login',{body:{username:role.toLowerCase(),password}});assert.equal(login.status,200);const token=tokens[role]=login.data.token;assert.equal(login.data.user.role,role);
  const catalog=(await request('workbench',{token})).data;
  assert.deepEqual(Object.keys(catalog.operations),opEntries.filter(([,o])=>o.roles.includes(role)).map(([n])=>n));
  assert.deepEqual(Object.keys(catalog.reads),readEntries.filter(([,r])=>r.roles.includes(role)).map(([n])=>n));
  for(const [name,op] of opEntries){const allowed=op.roles.includes(role),before=called.length,r=await request('operations/'+name,{token,body:sample(op)});assert.equal(r.status,allowed?201:403,role+' '+name);assert.equal(called.length,before+Number(allowed));if(allowed){writeAllowed++;assert.equal(called.at(-1).args[0],users.get(role.toLowerCase()).id);assert.equal(called.at(-1).args[2],name);}else denied++;}
  for(const [name,read] of readEntries)for(const prefix of ['workbench','export']){const allowed=read.roles.includes(role),before=called.length,r=await request(prefix+'/'+name,{token});assert.equal(r.status,allowed?200:403,role+' '+prefix+' '+name);assert.equal(called.length,before+Number(allowed));if(allowed)readAllowed++;else denied++;}
 }
 const token=tokens.OWNER;
 for(const path of ['workbench/purchases?limit=101','workbench/purchases?limit=1&limit=2','workbench/purchases?__proto__=x','export/purchases?offset=1'])assert.equal((await request(path,{token})).status,400,path);
 assert.equal((await request('operations/open_shift',{token,body:{actorId:'2'}})).status,400);
 assert.equal((await request('operations/open_shift',{token,body:{},headers:{'Idempotency-Key':'invalid'}})).status,400);
 assert.equal((await request('workbench',{token,headers:{Origin:'http://example.invalid'}})).status,403);
 const badHost=await new Promise((resolve,reject)=>{const req=rawRequest(origin+'/api/v1/health',{headers:{Host:'example.invalid'}},res=>{res.resume();resolve(res.statusCode)});req.on('error',reject);req.end()});assert.equal(badHost,400);
 assert.equal((await request('operations/open_shift',{token,body:{padding:'x'.repeat(9000)}})).status,413);
 identityValid=false;assert.equal((await request('workbench/purchases',{token})).status,503);identityValid=true;
 users.get('kasir').active=false;assert.equal((await request('workbench',{token:tokens.KASIR})).status,401);
 assert.equal((await request('auth/logout',{token,method:'POST'})).status,200);assert.equal((await request('workbench',{token})).status,401);
 console.log('V1 matrix: anonymous='+ (opEntries.length+readEntries.length*2)+' allowed writes='+writeAllowed+' allowed reads/exports='+readAllowed+' denied='+denied+'; all fake DB boundary');
});
