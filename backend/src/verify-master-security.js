// 3A.3.6 integration audit, replaying the proven status acceptance on synthetic fixtures only.
// No production server or migrations are changed. Prior independent HTTP services remain separate.
import pg from 'pg';
import assert from 'node:assert/strict';
import {randomBytes,pbkdf2Sync,createHmac,createHash} from 'node:crypto';
import {createPool,readTransaction} from './db.js';
import {createAuth,checkAuthDatabase,lookupUser,hashPassword} from './auth.js';
import * as legacyStatus from './partner-status.js';
import {randomUUID} from 'node:crypto';
import {buildUnifiedServer} from './unified-server.js';
import {verifyUnifiedRoutes} from './verify-unified-routes.js';
import {readFileSync} from 'node:fs';
import {parseUnifiedAuditInput} from './unified-customer-audit-config.js';
import {unifiedCustomerStage,unifiedCustomerDatabase} from './customer-target.js';
import {verifyCandidateRuntime} from './unified-candidate-runtime.js';
import {parseReviewInput,reviewPort,waitForReviewStop} from './manual-review.js';

// Opt-in only: reuse the existing synthetic fixture guard, role pools and cleanup.
const operational=process.argv.length===4&&process.argv[2]==='--unified-candidate-operational';
const manualReview=operational||(process.argv.length===4&&process.argv[2]==='--unified-candidate-review');
const unifiedBrowser=process.argv.length===3&&process.argv[2]==='--unified-candidate-browser';
const browserAudit=unifiedBrowser||(process.argv.length===3&&process.argv[2]==='--customer-ui-browser');
const unifiedCandidate=manualReview||unifiedBrowser||(process.argv.length===3&&process.argv[2]==='--unified-candidate');
const customer=unifiedCandidate||browserAudit||(process.argv.length===3&&process.argv[2]==='--customer-ui');
const unified=customer||(process.argv.length===3&&process.argv[2]==='--unified-http');
const auditStage=operational?'3A.5C.4A.10':manualReview?'3A.5C.4A.9':unifiedBrowser?'3A.5C.4A.8':unifiedCandidate?unifiedCustomerStage:browserAudit?'3A.4C':customer?'3A.4B':unified?'3A.3.7B':'3A.3.6';
const {statusDatabase:previousDatabase,statusConfig,checkStatusDatabase,buildStatusServer}=customer?await import('./customer-status.js'):legacyStatus;

const masterDatabase=unifiedCandidate?unifiedCustomerDatabase:previousDatabase;
let unifiedInput,inputError;
if(unifiedCandidate){
 try{if(process.stdin.isTTY)throw Object.assign(Error('INVALID_RUNTIME_INPUT'),{auditLabel:'INVALID_RUNTIME_INPUT'});const raw=readFileSync(0,'utf8');unifiedInput=manualReview?parseReviewInput(raw,process.argv[3]):parseUnifiedAuditInput(raw);}
 catch{inputError=Object.assign(Error('INVALID_RUNTIME_INPUT'),{auditLabel:'INVALID_RUNTIME_INPUT'});}
}
const adminSecret=unifiedCandidate?unifiedInput?.adminSecret:process.env.KOPRA_3A36_ADMIN;
delete process.env.KOPRA_3A36_ADMIN;
const password=()=>randomBytes(24).toString('hex');
const masterSecret=unifiedCandidate?unifiedInput?.passwords.status:password(),authSecret=unifiedCandidate?unifiedInput?.passwords.auth:password(),readSecret=unifiedCandidate?unifiedInput?.passwords.read:password(),createSecret=unifiedCandidate?unifiedInput?.passwords.create:password(),editSecret=unifiedCandidate?unifiedInput?.passwords.edit:password(),nonce=randomBytes(6).toString('hex');
const tag='MS-AUDIT-'+nonce,roles=['OWNER','ADMIN','KASIR','TIMBANG','GUDANG','AKUNTAN'];
const masterRole=masterDatabase+'_master_status',createRole=masterDatabase+'_master_create',readRole=masterDatabase+'_master_read',authRole=masterDatabase+'_auth',editRole=masterDatabase+'_master_edit';
const users={};
let client,apiPool,authPool,readPool,createPoolActual,editPool,server,base,committed=false,passed=false,phase='input',lastDiagnostic=null;
const expect=(ok,label)=>{if(!ok)throw Object.assign(Error(label),{auditLabel:label});};
const log=(n,s)=>console.log('PASS '+n+'/14: '+s);
const cfg={host:'127.0.0.1',port:5434,database:masterDatabase,user:'postgres',password:adminSecret,ssl:false,connectionTimeoutMillis:5000,statement_timeout:15000,query_timeout:20000,options:'-c default_transaction_read_only=on'};
function scram(p){
  const salt=randomBytes(16),n=4096,key=pbkdf2Sync(p,salt,n,32,'sha256');
  const stored=createHash('sha256').update(createHmac('sha256',key).update('Client Key').digest()).digest('base64');
  const server=createHmac('sha256',key).update('Server Key').digest('base64');
  return 'SCRAM-SHA-256$'+n+':'+salt.toString('base64')+'$'+stored+':'+server;
}
async function tx(mode,fn){
  await client.query('BEGIN '+mode);
  try{const r=await fn();await client.query('COMMIT');return r;}
  catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
}
async function gate(){
  await tx('READ ONLY',async()=>{
    const {rows:[r]}=await client.query("SELECT current_database() AS db,current_user AS role,session_user AS session_role,inet_server_port() AS port,inet_server_addr()::text AS host,current_setting('data_directory') AS dir,current_setting('server_version_num')::int AS ver,(SELECT array_agg(version ORDER BY version)::text FROM kopra.migrations) AS migrations");
    expect(r.db===masterDatabase&&r.role==='postgres'&&r.session_role==='postgres'&&r.port===5434&&['127.0.0.1','127.0.0.1/32'].includes(r.host)&&r.dir.replaceAll('\\','/').toLowerCase()==='d:/project/kopra-audit-pg18'&&r.ver>=180000&&r.ver<190000&&r.migrations===(customer?'{1,2,3,4,5,6,7,8,9,10,11,12}':'{1,2,3,4,5,6,7,8,9,10,11}'),'TARGET');
    const {rows}=await client.query("SELECT rolname,rolpassword IS NULL AS unset FROM pg_authid WHERE rolname=ANY($1::text[])",[[masterRole,authRole,readRole,createRole,editRole]]);
    expect(rows.length===5&&rows.every(x=>x.unset===!unifiedCandidate),unifiedCandidate?'ROLE_PASSWORD_NOT_CONFIGURED':'ROLE_PASSWORD_ALREADY_SET');
    const {rows:[s]}=await client.query("SELECT NOT EXISTS(SELECT FROM kopra.users WHERE active OR left(username,8) <> 'test_ms_') AND NOT EXISTS(SELECT FROM kopra.partners WHERE active OR left(name,9) <> 'MS-AUDIT-') AND NOT EXISTS(SELECT FROM kopra.villages WHERE left(name,9) <> 'MS-AUDIT-') AND NOT EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0) AND NOT EXISTS(SELECT FROM kopra.advance_requests WHERE status IN ('PENDING','APPROVED') OR (status='DISBURSED' AND remaining<>0)) AND NOT EXISTS(SELECT FROM kopra.cash_transactions) AND NOT EXISTS(SELECT FROM kopra.purchases) AND NOT EXISTS(SELECT FROM kopra.sales) AND NOT EXISTS(SELECT FROM kopra.shifts) AS safe");
    expect(s.safe,'NON_SYNTHETIC_OR_ACTIVE_FIXTURES');
  });
}
async function alter(role,secret){
  expect(!unifiedCandidate,'PERSISTENT_RUNTIME_PASSWORD_PROTECTED');
  expect([masterRole,authRole,readRole,createRole,editRole].includes(role),'ROLE_TARGET');
  // Use a verifier, never plaintext password in SQL text or argv.
  await client.query('ALTER ROLE "'+role+'" PASSWORD '+(secret?"'"+scram(secret)+"'":'NULL'));
}
let village,otherVillage,clock=Date.now();
async function setup(){
 for(const role of (manualReview?['OWNER']:roles)){const pw=manualReview?unifiedInput.reviewPassword:password();users[role]={username:'test_ms_'+nonce+'_'+role.toLowerCase(),password:pw,hash:await hashPassword(pw)};}
 await tx('READ WRITE',async()=>{
  for(const role of Object.keys(users)){
   const u=users[role],{rows:[r]}=await client.query("INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES($1,$2,$3,$4) RETURNING id",[u.username,tag+' '+role,u.hash,role]);u.id=r.id;
  }
  village=(await client.query("INSERT INTO kopra.villages(name,island) VALUES($1,'Aru') RETURNING id",[tag+' Desa A'])).rows[0].id;
  otherVillage=(await client.query("INSERT INTO kopra.villages(name,island) VALUES($1,'Aru') RETURNING id",[tag+' Desa B'])).rows[0].id;
  if(!unifiedCandidate){await alter(masterRole,masterSecret);await alter(authRole,authSecret);await alter(readRole,readSecret);await alter(createRole,createSecret);await alter(editRole,editSecret);}
 });
}
async function request(path,status,{method='GET',token,body,key}={}){
 const headers={};if(token)headers.Authorization='Bearer '+token;if(body!==undefined)headers['Content-Type']='application/json';if(key!==undefined)headers['Idempotency-Key']=key;
 lastDiagnostic=null;
 const r=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
 const data=await r.json();
 const route=path==='/health'?'HEALTH':path==='/auth/login'?'LOGIN':path==='/auth/logout'?'LOGOUT':path==='/auth/me'?'ME':!unified||path.endsWith('/status')?(method==='GET'?'STATUS_GET':method==='PATCH'?'STATUS_PATCH':'STATUS_OTHER'):path==='/partners'||path.startsWith('/partners?')?(method==='POST'?'CREATE':'LIST'):path.endsWith('/profile')?'PROFILE_GET':method==='PATCH'?'PROFILE_PATCH':'DETAIL_GET';
 const diagnostic=lastDiagnostic&&lastDiagnostic.status===r.status&&lastDiagnostic.endpoint===route?'_'+lastDiagnostic.code:'';
 expect((Array.isArray(status)?status.includes(r.status):r.status===status),route+'_HTTP_EXPECTED_'+status+'_GOT_'+r.status+diagnostic);
 expect((r.status<400)===data.ok,'HTTP_OK_FLAG');
 expect(!JSON.stringify(data).includes('SENSITIVE-MS-')&&!Object.hasOwn(data,'password_hash'),'SENSITIVE_RESPONSE');
 return {...data,httpStatus:r.status};
}
async function legacyAcl(){
 await tx('READ ONLY',async()=>{
  await client.query('SET LOCAL ROLE "'+masterDatabase+'_api"');
  const {rows}=await client.query('SELECT passed FROM kopra.v_backend_security');expect(rows.length===11&&rows.every(x=>x.passed===true),'LEGACY_API_ACL');
  const {rows:rec}=await client.query('SELECT difference FROM kopra.v_reconciliation');expect(rec.length===9&&rec.every(x=>/^0(?:\.0+)?$/.test(String(x.difference))),'RECONCILIATION');
  await client.query('RESET ROLE');await client.query('SET LOCAL ROLE "'+authRole+'"');
  expect((await client.query('SELECT passed FROM kopra.v_auth_security')).rows[0].passed===true,'LEGACY_AUTH_ACL');await client.query('RESET ROLE');
 });
}
async function createFixture(kind,name,credit='0',v=village){
 const c=await createPoolActual.connect();
 try{
  await c.query('BEGIN READ WRITE');
  const {rows:[r]}=await c.query('SELECT kopra.master_create_partner($1,$2,$3,$4,$5,$6,$7,$8) AS result',[users.OWNER.id,randomUUID(),kind,tag+' '+name,v,'SENSITIVE-MS-PHONE','SENSITIVE-MS-BANK',credit]);
  await c.query('COMMIT');return r.result.data;
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
const profile=(token,id,status=200)=>request('/partners/'+id+'/status',status,{token});
const patch=(token,id,version,changes,key=randomUUID(),status=200)=>request('/partners/'+id+'/status',status,{method:'PATCH',token,key,body:{expectedVersion:version,...changes}});
async function cleanup(){
 if(!committed)return;
 await tx('READ WRITE',async()=>{
  const {rows:pending}=await client.query("SELECT a.id FROM kopra.advance_requests a JOIN kopra.partners p ON p.id=a.partner_id WHERE left(p.name,$1)=$2 AND a.status='PENDING'",[tag.length,tag]);
  for(const a of pending)await client.query('SELECT kopra.approve_advance($1,$2,false)',[users.OWNER.id,a.id]);
  const {rows}=await client.query('SELECT id,name,village_id,credit_limit FROM kopra.partners WHERE left(name,$1)=$2',[tag.length,tag]);
  for(const p of rows)await client.query('SELECT kopra.update_partner($1,$2,$3,$4,$5,$6,$7,false)',[users.OWNER.id,p.id,p.name,p.village_id,null,null,p.credit_limit]);
  for(const role of Object.keys(users))await client.query('UPDATE kopra.users SET active=false WHERE id=$1 AND username=$2',[users[role].id,users[role].username]);
  if(!unifiedCandidate)for(const r of [masterRole,authRole,readRole,createRole,editRole])await alter(r,null);
 });
 await gate();
 if(unifiedCandidate)await verifyCandidateRuntime({passwords:unifiedInput.passwords,openPool:createPool});
}
try{
 expect(process.argv.length===2||unified,'UNKNOWN_MODE');
 if(inputError)throw inputError;
 expect(typeof adminSecret==='string'&&adminSecret.length>0,'MISSING_ADMIN');
 if(unifiedBrowser){phase='browser preflight';const {launchCustomerBrowser}=await import('../../frontend/customer/browser-tools.mjs');const browser=await launchCustomerBrowser();await browser.close();phase='input';}
 client=new pg.Client(cfg);await client.connect();expect((await client.query('SELECT pg_try_advisory_lock(19071223,335) AS locked')).rows[0].locked,'AUDIT_ALREADY_RUNNING');await gate();
 if(unifiedCandidate){phase='runtime preflight';await verifyCandidateRuntime({passwords:unifiedInput.passwords,openPool:createPool});await legacyAcl();}
 phase='provision';await setup();committed=true;
 const config=unifiedCandidate?{...unifiedInput.configs.status,authDb:unifiedInput.configs.auth.db}:statusConfig({writePassword:masterSecret,authPassword:authSecret});
 apiPool=createPool(config);authPool=createPool({...config,db:config.authDb});readPool=createPool({db:{...config.db,user:readRole,password:readSecret}});createPoolActual=createPool({db:{...config.db,user:createRole,password:createSecret}});editPool=createPool({db:{...config.db,user:editRole,password:editSecret}});
 await checkStatusDatabase(apiPool,config);expect(await checkAuthDatabase(authPool,config),'AUTH_STARTUP');await legacyAcl();
 for(const [pool,view] of [[readPool,'v_master_read_security'],[createPoolActual,'v_master_create_security'],[editPool,'v_master_edit_security']])expect(await readTransaction(pool,async c=>(await c.query('SELECT passed FROM kopra.'+view)).rows[0].passed),'PRIOR_ACL');
 const p1=await createFixture('PETANI','Alpha'),p2=await createFixture('PENGUMPUL','Beta','9007199254740993'),p3=await createFixture('PEMBELI','Gamma','0',otherVillage);
 expect(new Set([p1.id,p2.id,p3.id]).size===3,'CREATE_REGRESSION');
 if(manualReview){
  phase='manual review startup';
  const pools={read:readPool,create:createPoolActual,edit:editPool,status:apiPool,auth:authPool};
  const {buildCustomerServer}=await import('./customer-server.js');
  const options={pools,configs:unifiedInput.configs,candidate:unifiedCustomerStage,...(operational?{operationalScope:{tag,actorId:users.OWNER.id,villageIds:[village,otherVillage]}}:{reviewReadOnly:true})};
  const start=async()=>{server=await buildCustomerServer(options);
   await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(reviewPort,'127.0.0.1',resolve)});
   base='http://127.0.0.1:'+reviewPort+'/api/v1';
  };
  await start();
  const health=await request('/health',200);
  expect(health.mode===(operational?'unified-customer-operational':'unified-customer-review'),'REVIEW_MODE');
  const login=await request('/auth/login',200,{method:'POST',body:{username:users.OWNER.username,password:users.OWNER.password}});
  const token=login.token;
  await request('/partners',200,{token});
  await request('/partners/'+p1.id,200,{token});
  await request('/partners/'+p1.id+'/profile',200,{token});
  await request('/villages',200,{token});
  if(operational){
   phase='operational mutation and restart';
   const old=await tx('READ ONLY',async()=> (await client.query("SELECT id,profile_version FROM kopra.partners WHERE left(name,$1)<>$2 ORDER BY id LIMIT 1",[tag.length,tag])).rows[0]);
   const good={kind:'PETANI',name:'Restart proof',villageId:village};
   await request('/partners',403,{method:'POST',token,key:randomUUID(),body:{...good,name:'MS-AUDIT-000000000000 Foreign'}});
   if(old){
    await request('/partners/'+old.id,403,{method:'PATCH',token,key:randomUUID(),body:{expectedVersion:old.profile_version,name:'Forbidden edit'}});
    await request('/partners/'+old.id+'/status',403,{method:'PATCH',token,key:randomUUID(),body:{expectedVersion:old.profile_version,active:true}});
   }
   const created=(await request('/partners',201,{method:'POST',token,key:randomUUID(),body:good})).data;
   expect(created.name===tag+' Restart proof','SCOPED_CREATE');
   const before=(await request('/partners/'+created.id+'/profile',200,{token})).data;
   const edited=(await request('/partners/'+created.id,200,{method:'PATCH',token,key:randomUUID(),body:{expectedVersion:before.version,name:'Restart verified',villageId:otherVillage}})).data;
   const off=(await request('/partners/'+created.id+'/status',200,{method:'PATCH',token,key:randomUUID(),body:{expectedVersion:edited.version,active:false}})).data;
   const on=(await request('/partners/'+created.id+'/status',200,{method:'PATCH',token,key:randomUUID(),body:{expectedVersion:off.version,active:true}})).data;
   await tx('READ ONLY',async()=>{
    const r=(await client.query('SELECT name,village_id,profile_version,active FROM kopra.partners WHERE id=$1',[created.id])).rows[0];
    expect(r?.name===tag+' Restart verified'&&r.village_id===otherVillage&&r.profile_version===on.version&&r.active===true,'OPERATIONAL_SQL');
   });
   await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
   // Fresh HTTP server and session; persistence is checked independently against PostgreSQL.
   await start();
   await request('/auth/me',401,{token});
   const fresh=(await request('/auth/login',200,{method:'POST',body:{username:users.OWNER.username,password:users.OWNER.password}})).token;
   const persisted=(await request('/partners/'+created.id+'/profile',200,{token:fresh})).data;
   expect(persisted.name===tag+' Restart verified'&&persisted.villageId===otherVillage&&persisted.version===on.version&&persisted.active===true,'RESTART_PERSISTENCE');
   await request('/auth/logout',200,{method:'POST',token:fresh});
   console.log('PASS: scoped create/edit/deactivate/reactivate, direct PostgreSQL persistence and fresh HTTP server restart; cross-session writes denied');
  }else{
  await request('/partners',403,{method:'POST',token,body:{}});
  await request('/partners/'+p1.id,403,{method:'PATCH',token,body:{}});
  await request('/partners/'+p1.id+'/status',403,{method:'PATCH',token,body:{}});
  await request('/auth/logout',200,{method:'POST',token});
  }
  expect((await fetch('http://127.0.0.1:'+reviewPort+'/')).status===200,'REVIEW_UI');
  console.log('READY: KOPRA '+auditStage+' sandbox '+(operational?'scoped writes':'read-only')+'; http://127.0.0.1:'+reviewPort+'/');
  console.log('Temporary username: '+users.OWNER.username+' (use your separate review password)');
  console.log('Stop within 30 minutes: create the stop file at '+process.argv[3]);
  phase='manual review session';
  const reason=await waitForReviewStop(process.argv[3]);
  console.log('Stopping review: '+reason);passed=true;
 }else{
 log(1,'isolated migration 1-'+(customer?'12':'11')+'; five actual restricted role logins; previous create and finance pass');
 phase='HTTP health and login';
 if(unified){
  const pools={read:readPool,create:createPoolActual,edit:editPool,status:apiPool,auth:authPool};
  const identity=role=>({db:{host:'127.0.0.1',port:5434,database:masterDatabase,user:role}});
  const configs=unifiedCandidate?unifiedInput.configs:{read:identity(readRole),create:identity(createRole),edit:identity(editRole),status:identity(masterRole),auth:identity(authRole)};
  const build=customer?(await import('./customer-server.js')).buildCustomerServer:buildUnifiedServer;
  server=await build({pools,configs,...(unifiedCandidate?{candidate:unifiedCustomerStage}:{}),now:()=>clock});
 }else server=buildStatusServer(apiPool,config,createAuth(username=>lookupUser(authPool,username),{now:()=>clock}),{onDiagnostic:d=>{lastDiagnostic=d;}});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});base='http://127.0.0.1:'+server.address().port+'/api/v1';
 const health=await request('/health',200);
 if(unifiedCandidate)expect(health.stage===unifiedCustomerStage&&health.mode==='unified-customer-candidate','UNIFIED_HEALTH_TARGET');
 await profile(undefined,p1.id,401);await patch(undefined,p1.id,'1',{active:false},randomUUID(),401);
 for(const role of roles){phase='HTTP login '+role;const u=users[role];const r=await request('/auth/login',200,{method:'POST',body:{username:u.username,password:u.password}});expect(r.user.role===role,'LOGIN_ROLE');u.token=r.token;}
 const owner=users.OWNER.token,admin=users.ADMIN.token;
 if(unifiedCandidate)for(const kind of ['summary','aging','card'])await request('/partners/'+p1.id+'/receivables/'+kind,404,{token:owner});
 for(const role of roles.filter(x=>!['OWNER','ADMIN'].includes(x))){phase='role rejection '+role;await profile(users[role].token,p1.id,403);await patch(users[role].token,p1.id,'1',{active:false},randomUUID(),403);}
 phase='snapshot';const orig=(await profile(owner,p1.id)).data;expect(orig.version==='1'&&orig.active===true&&orig.id===p1.id&&Object.keys(orig).sort().join(',')==='active,code,id,kind,name,version','SNAPSHOT');await profile(admin,p2.id);
 log(2,'OWNER/ADMIN snapshot; anonymous and four roles denied; allowlisted response');
 phase='deactivation, noop and reactivation';
 const key=randomUUID();const d=await patch(owner,p1.id,'1',{active:false},key);
 expect(d.changed&&!d.replayed&&!d.data.active&&d.data.version==='2'&&d.data.code===p1.code,'DEACTIVATE');
 const noop=await patch(admin,p1.id,'2',{active:false});expect(!noop.changed&&!noop.replayed&&noop.data.version==='2','NOOP');
 const act=await patch(admin,p1.id,'2',{active:true});expect(act.changed&&act.data.active&&act.data.version==='3','REACTIVATE');
 const replay=await patch(owner,p1.id,'1',{active:false},key);expect(replay.replayed&&replay.data.version==='2'&&!replay.data.active,'REPLAY');
 await patch(owner,p1.id,'3',{active:false},key,409);
 log(3,'deactivate/reactivate, version increment, no-op, idempotent replay and key conflict');
 phase='validation';
 for(const b of [{active:'false'},{active:0},{active:null},{active:false,name:'x'},{active:false,actorId:'1'},{}])await patch(owner,p1.id,'3',b,randomUUID(),400);
 await patch(owner,p1.id,'0',{active:false},randomUUID(),400);await patch(owner,p1.id,'2',{active:false},randomUUID(),409);
 await profile(owner,'9223372036854775807',404);await patch(owner,'9223372036854775807','1',{active:false},randomUUID(),404);
 for(const method of ['POST','DELETE'])await request('/partners/'+p1.id+'/status',405,{method,token:owner});
 log(4,'strict boolean, bigint, invalid fields, missing 404, stale 409, POST/DELETE denied');
 phase='concurrent status';
 const race=await Promise.all([patch(owner,p1.id,'3',{active:false},randomUUID(),[200,409]),patch(admin,p1.id,'3',{active:false},randomUUID(),[200,409])]);
 expect(race.map(x=>x.httpStatus).sort().join(',')==='200,409','STALE_RACE');
 const ck=randomUUID(),rr=await Promise.all([patch(owner,p1.id,'4',{active:true},ck),patch(owner,p1.id,'4',{active:true},ck)]);
 expect(rr.every(x=>x.data.version==='5'&&x.data.active)&&rr.filter(x=>x.replayed).length===1,'REPLAY_RACE');
 log(5,'concurrent stale 200/409; same-key race only one mutation');
 phase='pending obligation HTTP';
 let pending;await tx('READ WRITE',async()=>{pending=(await client.query("SELECT kopra.new_advance($1,$2,100,'synthetic pending',current_date+7) AS id",[users.OWNER.id,p2.id])).rows[0].id;});
 const denial=await patch(owner,p2.id,'1',{active:false},randomUUID(),409);expect(denial.error.code==='OPEN_OBLIGATIONS','PENDING_ERROR');
 expect((await profile(owner,p2.id)).data.active,'PENDING_STATUS_UNCHANGED');
 await tx('READ WRITE',()=>client.query('SELECT kopra.approve_advance($1,$2,false)',[users.OWNER.id,pending]));
 log(6,'HTTP pending advance blocks deactivation; rejected request retained');
 phase='concurrent finance/status';
 // Separate real connection and shared business advisory lock. No cash is moved.
 const finance=new pg.Client(cfg);await finance.connect();
 try{
  const createAdvance=async()=>{await finance.query('BEGIN READ WRITE');try{const a=(await finance.query("SELECT kopra.new_advance($1,$2,50,'synthetic race',current_date+7) AS id",[users.OWNER.id,p2.id])).rows[0].id;await finance.query('COMMIT');return {id:a};}catch(e){await finance.query('ROLLBACK');if(e.code!=='P0001')throw e;return {denied:true};}};
  const [f,h]=await Promise.all([createAdvance(),patch(owner,p2.id,'1',{active:false},randomUUID(),[200,409])]);
  expect((f.id&&h.httpStatus===409)||(f.denied&&h.httpStatus===200),'FINANCE_STATUS_RACE');
  if(f.id)await tx('READ WRITE',()=>client.query('SELECT kopra.approve_advance($1,$2,false)',[users.OWNER.id,f.id]));
  else await patch(owner,p2.id,'2',{active:true});
 }finally{await finance.end()}
 log(7,'real finance/status race serialized; no inactive partner with open obligation');
 phase='role separation';
 await assert.rejects(()=>readTransaction(apiPool,c=>c.query('SELECT phone FROM kopra.partners LIMIT 0')),{code:'42501'});
 for(const pool of [readPool,createPoolActual,editPool])await assert.rejects(()=>readTransaction(pool,c=>c.query('SELECT kopra.master_status_snapshot($1,$2)',[users.OWNER.id,p1.id])),{code:'42501'});
 await assert.rejects(()=>readTransaction(apiPool,c=>c.query('SELECT kopra.master_status_snapshot($1,$2)',[users.KASIR.id,p1.id])),{code:'42501'});
 await assert.rejects(()=>readTransaction(apiPool,c=>c.query('SELECT kopra.master_edit_snapshot($1,$2)',[users.OWNER.id,p1.id])),{code:'42501'});
 const ep=await readTransaction(editPool,c=>c.query('SELECT kopra.master_edit_snapshot($1,$2) AS data',[users.OWNER.id,p1.id]));
 expect(ep.rows[0].data.version==='5'&&ep.rows[0].data.hasPhone&&ep.rows[0].data.hasBankAccount,'EDIT_READ_REGRESSION');
 const detail=await readTransaction(readPool,c=>c.query('SELECT id,code FROM kopra.master_read_detail($1,$2)',[users.OWNER.id,p1.id]));expect(detail.rows[0].code===p1.code,'READ_REGRESSION');
 await tx('READ ONLY',async()=>{
  const {rows:[r]}=await client.query("SELECT (SELECT count(*)::int FROM kopra.audit_logs WHERE action='PARTNER_STATUS' AND reference=$1) AS audits,(SELECT count(*)::int FROM kopra.idempotency_keys WHERE actor_id=ANY($2::bigint[]) AND action='MASTER_PARTNER_STATUS' AND result->'data'->>'id'=$3) AS keys",[p1.code,[users.OWNER.id,users.ADMIN.id],p1.id]);
  expect(r.audits===4&&r.keys===5,'AUDIT_COUNTS');
  const {rows:[p]}=await client.query('SELECT phone,bank_account,profile_version FROM kopra.partners WHERE id=$1',[p1.id]);expect(p.phone==='SENSITIVE-MS-PHONE'&&p.bank_account==='SENSITIVE-MS-BANK'&&p.profile_version==='5','IDENTITY_CONTACT_PRESERVED');
 });
 log(8,'read/create/edit SQL roles isolated; 4 status audits and 5 keys; identity/contacts preserved');

 phase='cross gateway actor authorization';
 const write=async(pool,sql,args)=>{
  const c=await pool.connect();let discard=false;
  try{await c.query('BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE');const r=await c.query(sql,args);await c.query('COMMIT');return r.rows[0].result;}
  catch(e){try{await c.query('ROLLBACK')}catch{discard=true}throw e}finally{c.release(discard)}
 };
 const create=(actor,key,name)=>write(createPoolActual,'SELECT kopra.master_create_partner($1::bigint,$2::uuid,$3::text,$4::text,$5::bigint,$6::text,$7::text,$8::bigint) AS result',[actor,key,'PETANI',tag+' '+name,village,'SENSITIVE-MS-PHONE','SENSITIVE-MS-BANK','0']);
 const edit=(actor,id,key,version,name)=>write(editPool,'SELECT kopra.master_edit_partner($1::bigint,$2::bigint,$3::uuid,$4::bigint,$5::jsonb) AS result',[actor,id,key,version,JSON.stringify({name:tag+' '+name})]);
 const status=(actor,id,key,version,active)=>write(apiPool,'SELECT kopra.master_set_partner_status($1::bigint,$2::bigint,$3::uuid,$4::bigint,$5::boolean) AS result',[actor,id,key,version,active]);
 const read=(actor,id)=>readTransaction(readPool,async c=>(await c.query('SELECT id,code,active,name FROM kopra.master_read_detail($1::bigint,$2::bigint)',[actor,id])).rows[0]);
 const actor=users.OWNER.id;
 for(const role of roles.filter(r=>!['OWNER','ADMIN'].includes(r))){
  const id=users[role].id;
  await assert.rejects(()=>read(id,p1.id),{code:'42501'});
  await assert.rejects(()=>create(id,randomUUID(),'Forbidden'),{code:'42501'});
  await assert.rejects(()=>edit(id,p1.id,randomUUID(),'5','Forbidden'),{code:'42501'});
  await assert.rejects(()=>status(id,p1.id,randomUUID(),'5',false),{code:'42501'});
 }
 log(9,'actual read/create/edit/status SQL gateways reject all four unauthorized actors');
 phase='cross gateway replay and duplicate';
 const addKey=randomUUID(),first=await create(actor,addKey,'Integration');
 const replayCreate=await create(actor,addKey,'Integration');
 expect(!first.replayed&&replayCreate.replayed&&first.data.id===replayCreate.data.id,'CREATE_REPLAY');
 await assert.rejects(()=>create(actor,addKey,'Different'),{code:'23505'});
 await assert.rejects(()=>create(actor,randomUUID(),'  integration  '),{code:'23505'});
 const id=first.data.id;
 expect((await read(actor,id)).code===first.data.code,'CREATE_READ');
 await assert.rejects(()=>edit(actor,id,addKey,'1','Integration Changed'),{code:'23505'});
 await assert.rejects(()=>status(actor,id,addKey,'1',false),{code:'23505'});
 const editKey=randomUUID(),changed=await edit(actor,id,editKey,'1','Integration Changed');
 expect(changed.changed&&changed.data.version==='2'&&(await read(actor,id)).name===tag+' Integration Changed','EDIT_READ');
 await assert.rejects(()=>status(actor,id,editKey,'2',false),{code:'23505'});
 const stKey=randomUUID(),off=await patch(owner,id,'2',{active:false},stKey);
 expect(off.data.version==='3'&&off.data.active===false&&(await read(actor,id)).active===false,'STATUS_READ');
 await assert.rejects(()=>edit(actor,id,stKey,'3','Conflicting Key'),{code:'23505'});
 await assert.rejects(()=>edit(actor,id,randomUUID(),'3','Inactive Edit'),{code:'55000'});
 const on=await patch(admin,id,'3',{active:true});
 expect(on.data.version==='4'&&on.data.active===true,'REACTIVATE');
 expect((await edit(actor,id,randomUUID(),'4','Integration Final')).data.version==='5','EDIT_AFTER_REACTIVATE');
 log(10,'cross-action idempotency conflicts, normalized duplicate, create/read/edit/status integration');
 phase='cross gateway concurrency';
 const same=randomUUID(),pair=await Promise.all([create(actor,same,'Concurrent'),create(actor,same,'Concurrent')]);
 expect(pair[0].data.id===pair[1].data.id&&pair.filter(x=>x.replayed).length===1,'CREATE_SAME_KEY_RACE');
 const raceId=pair[0].data.id;
 const cross=await Promise.allSettled([edit(actor,raceId,randomUUID(),'1','Concurrent Edit'),status(users.ADMIN.id,raceId,randomUUID(),'1',false)]);
 expect(cross.filter(x=>x.status==='fulfilled'&&x.value.changed&&x.value.data.version==='2').length===1&&cross.filter(x=>x.status==='rejected'&&x.reason.code==='40001').length===1,'CROSS_VERSION_RACE');
 const dup=await Promise.allSettled([create(actor,randomUUID(),'Duplicate Race'),create(actor,randomUUID(),'Duplicate Race')]);
 expect(dup.filter(x=>x.status==='fulfilled').length===1&&dup.filter(x=>x.status==='rejected'&&x.reason.code==='23505').length===1,'DUPLICATE_RACE');
 log(11,'actual same-key, duplicate-name and edit/status stale-version races');
 if(unified){
  phase='unified HTTP routes';
  await verifyUnifiedRoutes({request,tag,village,anchor:p1.id,sessionByRole:Object.fromEntries(roles.map(role=>[role,users[role].token]))});
  console.log('PASS: unified HTTP RBAC, shared session, create/list/detail/profile, edit/status, replay/conflict, races and strict validation');
 }
 if(customer){
  phase='PostgreSQL village catalog and same-origin UI';
  const {verifyCustomerCatalog}=await import('./verify-customer-catalog.js');
  await verifyCustomerCatalog({request,tag,village,otherVillage,sessionByRole:Object.fromEntries(roles.map(role=>[role,users[role].token])),base});
 }
 if(browserAudit){
  phase='live browser PostgreSQL candidate';
  const {verifyCustomerBrowser}=await import('./verify-customer-browser.js');
  if(unifiedBrowser){
   const {verifyBrowserStoredCustomer}=await import('./unified-browser-persistence.js');
   await verifyCustomerBrowser({base,tag,village,otherVillage,users,stage:auditStage,verifyStored:checkpoint=>tx('READ ONLY',()=>verifyBrowserStoredCustomer({...checkpoint,tag,village,otherVillage,query:(sql,args)=>client.query(sql,args)}))});
  }else await verifyCustomerBrowser({base,tag,village,otherVillage,users});
 }
 phase='token lifecycle';
 await request('/auth/login',401,{method:'POST',body:{username:users.OWNER.username,password:password()}});
 await profile(password(),p1.id,401);
 await tx('READ WRITE',()=>client.query("UPDATE kopra.users SET role_code='KASIR' WHERE id=$1",[users.ADMIN.id]));
 await request('/auth/me',401,{token:admin});
 if(unified)await request('/partners',401,{token:admin});
 await tx('READ WRITE',()=>client.query("UPDATE kopra.users SET role_code='ADMIN' WHERE id=$1",[users.ADMIN.id]));
 await request('/auth/me',401,{token:admin});
 const replacement=await hashPassword(password());
 await tx('READ WRITE',()=>client.query('UPDATE kopra.users SET password_hash=$1 WHERE id=$2',[replacement,users.TIMBANG.id]));
 await request('/auth/me',401,{token:users.TIMBANG.token});
 if(unified)await request('/partners/'+p1.id+'/profile',401,{token:users.TIMBANG.token});
 const login=async()=> (await request('/auth/login',200,{method:'POST',body:{username:users.OWNER.username,password:users.OWNER.password}})).token;
 clock+=61000;const idle=await login();clock+=30*60*1000;await request('/auth/me',401,{token:idle});
 const start=clock,absolute=await login();
 for(let minutes=29;minutes<480;minutes+=29){clock=start+minutes*60*1000;await request('/auth/me',200,{token:absolute});}
 clock=start+8*60*60*1000;await request('/auth/me',401,{token:absolute});
 clock+=61000;const logout=await login();await request('/auth/logout',200,{method:'POST',token:logout});await request('/auth/me',401,{token:logout});
 if(unified)await request('/partners/'+p1.id,401,{token:logout});
 await tx('READ WRITE',()=>client.query('UPDATE kopra.users SET active=false WHERE id=$1',[users.KASIR.id]));
 // Fresh token to distinguish account disablement from expiration.
 const cashier=users.KASIR;await tx('READ WRITE',()=>client.query('UPDATE kopra.users SET active=true WHERE id=$1',[cashier.id]));
 const cashierToken=(await request('/auth/login',200,{method:'POST',body:{username:cashier.username,password:cashier.password}})).token;
 await tx('READ WRITE',()=>client.query('UPDATE kopra.users SET active=false WHERE id=$1',[cashier.id]));
 await request('/auth/me',401,{token:cashierToken});
 if(unified)await request('/partners/'+p1.id+'/status',401,{token:cashierToken});
 log(12,'actual auth lookup: bad credentials/token, role/password change, idle 30m, absolute 8h, logout and disabled revocation');
 phase='integrated audit and regression';
 await legacyAcl();
 await tx('READ ONLY',async()=>{
  const {rows:[r]}=await client.query("SELECT phone,bank_account,profile_version,active FROM kopra.partners WHERE id=$1",[id]);
  expect(r.phone==='SENSITIVE-MS-PHONE'&&r.bank_account==='SENSITIVE-MS-BANK'&&r.profile_version==='5'&&r.active,'FINAL_IDENTITY');
  const {rows:[a]}=await client.query("SELECT count(*)::int AS audits FROM kopra.audit_logs WHERE reference=$1 AND action IN ('PARTNER_STATUS','PARTNER_UPDATE')",[first.data.code]);
  expect(a.audits===4,'INTEGRATED_AUDIT_COUNT');
 });
 log(13,'integrated audit count, identity/contact preservation, report ACL 11/11 and reconciliation 9/9');passed=true;
 }

}catch(e){
 console.error('STOP: '+auditStage+' '+phase+' ['+(e.auditLabel??(/^[0-9A-Z]{5}$/.test(e.code??'')?e.code:'TEST_ASSERTION_FAILED'))+']; no credentials or business data printed.');process.exitCode=1;
}finally{
 if(server?.listening)await new Promise(resolve=>{server.close(()=>resolve());if(manualReview)server.closeAllConnections();});
 for(const p of [apiPool,authPool,readPool,createPoolActual,editPool])if(p)await p.end().catch(()=>{passed=false;process.exitCode=1});
 if(committed)try{await cleanup();if(passed&&manualReview)console.log('PASS: manual review fixtures inactive; runtime credentials reverified; audit retained');else if(passed)log(14,unifiedCandidate?'synthetic partners/users inactive; existing runtime passwords reverified unchanged; audit retained':'synthetic partners/users inactive, all temporary passwords removed; audit retained');else console.log('PASS: failure cleanup verified; candidate may be resumed.');}catch{passed=false;process.exitCode=1;console.error('STOP: cleanup incomplete; candidate only; do not rerun until reviewed.');}
 if(client)await client.end().catch(()=>{passed=false;process.exitCode=1});
 if(passed&&manualReview)console.log('PASS: KOPRA '+auditStage+' '+(operational?'operational':'review')+' server stopped and sandbox cleanup verified');
 else if(passed)console.log('PASS: KOPRA '+auditStage+' '+(unifiedBrowser?'UNIFIED BROWSER AND HTTP INTEGRATION':unified?'UNIFIED HTTP INTEGRATION':'MASTER SECURITY AUDIT')+' 14/14; legacy backend unchanged; no active test accounts');
}
