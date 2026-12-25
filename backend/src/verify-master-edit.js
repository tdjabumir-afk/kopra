// Dedicated candidate edit acceptance; no production credentials.
import pg from 'pg';
import assert from 'node:assert/strict';
import {randomBytes,pbkdf2Sync,createHmac,createHash} from 'node:crypto';
import {createPool,readTransaction} from './db.js';
import {createAuth,checkAuthDatabase,lookupUser,hashPassword} from './auth.js';
import {editDatabase as masterDatabase,editConfig,checkEditDatabase,buildEditServer} from './partner-edit.js';
import {randomUUID} from 'node:crypto';

const adminSecret=process.env.KOPRA_3A34_ADMIN;
delete process.env.KOPRA_3A34_ADMIN;
const password=()=>randomBytes(24).toString('hex');
const masterSecret=password(),authSecret=password(),readSecret=password(),createSecret=password(),nonce=randomBytes(6).toString('hex');
const tag='ME-AUDIT-'+nonce,roles=['OWNER','ADMIN','KASIR','TIMBANG','GUDANG','AKUNTAN'];
const masterRole=masterDatabase+'_master_edit',createRole=masterDatabase+'_master_create',readRole=masterDatabase+'_master_read',authRole=masterDatabase+'_auth';
const users={};
let client,apiPool,authPool,readPool,createPoolActual,server,base,committed=false,passed=false,phase='input',lastDiagnostic=null;
const expect=(ok,label)=>{if(!ok)throw Object.assign(Error(label),{auditLabel:label});};
const log=(n,s)=>console.log('PASS '+n+'/10: '+s);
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
    const {rows:[r]}=await client.query("SELECT current_database() AS db,current_user AS role,inet_server_port() AS port,inet_server_addr()::text AS host,current_setting('data_directory') AS dir,current_setting('server_version_num')::int AS ver,(SELECT array_agg(version ORDER BY version)::text FROM kopra.migrations) AS migrations");
    expect(r.db===masterDatabase&&r.role==='postgres'&&r.port===5434&&['127.0.0.1','127.0.0.1/32'].includes(r.host)&&r.dir.replaceAll('\\','/').toLowerCase()==='d:/project/kopra-audit-pg18'&&r.ver>=180000&&r.ver<190000&&r.migrations==='{1,2,3,4,5,6,7,8,9,10}','TARGET');
    const {rows}=await client.query("SELECT rolname,rolpassword IS NULL AS unset FROM pg_authid WHERE rolname=ANY($1::text[])",[[masterRole,authRole,readRole,createRole]]);
    expect(rows.length===4&&rows.every(x=>x.unset===true),'ROLE_PASSWORD_ALREADY_SET');
    const {rows:[s]}=await client.query("SELECT NOT EXISTS(SELECT FROM kopra.users WHERE active OR left(username,8) <> 'test_me_') AND NOT EXISTS(SELECT FROM kopra.partners WHERE active OR left(name,9) <> 'ME-AUDIT-') AND NOT EXISTS(SELECT FROM kopra.villages WHERE left(name,9) <> 'ME-AUDIT-') AND NOT EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0) AND NOT EXISTS(SELECT FROM kopra.advance_requests WHERE status IN ('PENDING','APPROVED') OR (status='DISBURSED' AND remaining<>0)) AND NOT EXISTS(SELECT FROM kopra.cash_transactions) AS safe");
    expect(s.safe,'NON_SYNTHETIC_OR_ACTIVE_FIXTURES');
  });
}
async function alter(role,secret){
  expect([masterRole,authRole,readRole,createRole].includes(role),'ROLE_TARGET');
  // Use a verifier, never plaintext password in SQL text or argv.
  await client.query('ALTER ROLE "'+role+'" PASSWORD '+(secret?"'"+scram(secret)+"'":'NULL'));
}
let village,otherVillage;
async function setup(){
 for(const role of roles){const pw=password();users[role]={username:'test_me_'+nonce+'_'+role.toLowerCase(),password:pw,hash:await hashPassword(pw)};}
 await tx('READ WRITE',async()=>{
  for(const role of roles){
   const u=users[role],{rows:[r]}=await client.query("INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES($1,$2,$3,$4) RETURNING id",[u.username,tag+' '+role,u.hash,role]);u.id=r.id;
  }
  village=(await client.query("INSERT INTO kopra.villages(name,island) VALUES($1,'Aru') RETURNING id",[tag+' Desa A'])).rows[0].id;
  otherVillage=(await client.query("INSERT INTO kopra.villages(name,island) VALUES($1,'Aru') RETURNING id",[tag+' Desa B'])).rows[0].id;
  await alter(masterRole,masterSecret);await alter(authRole,authSecret);await alter(readRole,readSecret);await alter(createRole,createSecret);
 });
}
async function request(path,status,{method='GET',token,body,key}={}){
 const headers={};if(token)headers.Authorization='Bearer '+token;if(body!==undefined)headers['Content-Type']='application/json';if(key!==undefined)headers['Idempotency-Key']=key;
 lastDiagnostic=null;
 const r=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
 const data=await r.json();
 const route=path==='/health'?'HEALTH':path==='/auth/login'?'LOGIN':path==='/auth/logout'?'LOGOUT':method==='GET'?'PROFILE_GET':method==='PATCH'?'PROFILE_PATCH':'PROFILE_OTHER';
 const diagnostic=lastDiagnostic&&lastDiagnostic.status===r.status&&lastDiagnostic.endpoint===route?'_'+lastDiagnostic.code:'';
 expect((Array.isArray(status)?status.includes(r.status):r.status===status),route+'_HTTP_EXPECTED_'+status+'_GOT_'+r.status+diagnostic);
 expect((r.status<400)===data.ok,'HTTP_OK_FLAG');
 expect(!JSON.stringify(data).includes('SENSITIVE-ME-')&&!Object.hasOwn(data,'password_hash'),'SENSITIVE_RESPONSE');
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
  const {rows:[r]}=await c.query('SELECT kopra.master_create_partner($1,$2,$3,$4,$5,$6,$7,$8) AS result',[users.OWNER.id,randomUUID(),kind,tag+' '+name,v,'SENSITIVE-ME-PHONE','SENSITIVE-ME-BANK',credit]);
  await c.query('COMMIT');return r.result.data;
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
const profile=(token,id,status=200)=>request('/partners/'+id,status,{token});
const patch=(token,id,version,changes,key=randomUUID(),status=200)=>request('/partners/'+id,status,{method:'PATCH',token,key,body:{expectedVersion:version,...changes}});
async function cleanup(){
 if(!committed)return;
 await tx('READ WRITE',async()=>{
  const {rows:pending}=await client.query("SELECT a.id FROM kopra.advance_requests a JOIN kopra.partners p ON p.id=a.partner_id WHERE left(p.name,$1)=$2 AND a.status='PENDING'",[tag.length,tag]);
  for(const a of pending)await client.query('SELECT kopra.approve_advance($1,$2,false)',[users.OWNER.id,a.id]);
  const {rows}=await client.query('SELECT id,name,village_id,credit_limit FROM kopra.partners WHERE left(name,$1)=$2',[tag.length,tag]);
  for(const p of rows)await client.query('SELECT kopra.update_partner($1,$2,$3,$4,$5,$6,$7,false)',[users.OWNER.id,p.id,p.name,p.village_id,null,null,p.credit_limit]);
  for(const role of roles)await client.query('UPDATE kopra.users SET active=false WHERE id=$1 AND username=$2',[users[role].id,users[role].username]);
  for(const r of [masterRole,authRole,readRole,createRole])await alter(r,null);
 });
 await gate();
}
try{
 expect(typeof adminSecret==='string'&&adminSecret.length>0,'MISSING_ADMIN');
 client=new pg.Client(cfg);await client.connect();expect((await client.query('SELECT pg_try_advisory_lock(19071223,334) AS locked')).rows[0].locked,'AUDIT_ALREADY_RUNNING');await gate();
 phase='provision';await setup();committed=true;
 const config=editConfig({writePassword:masterSecret,authPassword:authSecret});
 apiPool=createPool(config);authPool=createPool({...config,db:config.authDb});readPool=createPool({db:{...config.db,user:readRole,password:readSecret}});createPoolActual=createPool({db:{...config.db,user:createRole,password:createSecret}});
 await checkEditDatabase(apiPool,config);expect(await checkAuthDatabase(authPool,config),'AUTH_STARTUP');await legacyAcl();
 expect(await readTransaction(readPool,async c=>(await c.query('SELECT passed FROM kopra.v_master_read_security')).rows[0].passed),'READ_ACL');
 expect(await readTransaction(createPoolActual,async c=>(await c.query('SELECT passed FROM kopra.v_master_create_security')).rows[0].passed),'CREATE_ACL');
 const p1=await createFixture('PETANI','Alpha'),p2=await createFixture('PENGUMPUL','Beta','9007199254740993'),p3=await createFixture('PETANI','Gamma','0',otherVillage);
 expect(new Set([p1.id,p2.id,p3.id]).size===3,'CREATE_REGRESSION');
 log(1,'isolated migration 1-10; four actual restricted role logins; previous create gateway and finance pass');
 phase='direct SQL snapshot probe';
 const directProfile=await readTransaction(apiPool,c=>c.query('SELECT kopra.master_edit_snapshot($1::bigint,$2::bigint) AS data',[users.OWNER.id,p1.id]));
 expect(directProfile.rows[0]?.data?.id===p1.id&&directProfile.rows[0]?.data?.version==='1','SQL_SNAPSHOT_RESULT');
 console.log('PASS: direct candidate snapshot probe (no data printed).');
 phase='HTTP health';
 server=buildEditServer(apiPool,config,createAuth(username=>lookupUser(authPool,username)),{onDiagnostic:d=>{lastDiagnostic=d;}});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 base='http://127.0.0.1:'+server.address().port+'/api/v1';
 await request('/health',200);phase='HTTP anonymous checks';await profile(undefined,p1.id,401);await patch(undefined,p1.id,'1',{name:tag+' Denied'},randomUUID(),401);
 for(const role of roles){phase='HTTP login '+role;const u=users[role];const r=await request('/auth/login',200,{method:'POST',body:{username:u.username,password:u.password}});expect(r.user.role===role,'LOGIN_ROLE');u.token=r.token;}
 const owner=users.OWNER.token,admin=users.ADMIN.token;
 for(const role of roles.filter(x=>!['OWNER','ADMIN'].includes(x))){phase='HTTP role rejection '+role;await profile(users[role].token,p1.id,403);await patch(users[role].token,p1.id,'1',{name:tag+' Denied'},randomUUID(),403);}
 phase='HTTP owner snapshot';const orig=(await profile(owner,p1.id)).data;expect(orig.version==='1'&&orig.hasPhone&&orig.hasBankAccount&&!('phone'in orig)&&!('bankAccount'in orig),'SNAPSHOT');
 phase='HTTP admin snapshot';await profile(admin,p2.id);
 log(2,'OWNER/ADMIN snapshot, anonymous and four roles denied; contacts masked as flags');
 phase='partial edit';
 const k=randomUUID(),changes={name:tag+'   Alpha Edit',villageId:otherVillage};
 const e1=await patch(owner,p1.id,'1',changes,k);
 expect(e1.changed&&!e1.replayed&&e1.data.version==='2'&&e1.data.name===tag+' Alpha Edit'&&e1.data.villageId===otherVillage&&e1.data.code===p1.code&&e1.data.kind===p1.kind&&e1.data.active&&e1.data.hasPhone&&e1.data.hasBankAccount&&e1.data.createdAt===orig.createdAt,'PRESERVE_IDENTITY');
 const e2=await patch(admin,p2.id,'1',{creditLimit:'9007199254740994',phone:null});
 expect(e2.data.creditLimit==='9007199254740994'&&!e2.data.hasPhone&&e2.data.hasBankAccount&&e2.data.version==='2','CREDIT_CONTACT');
 log(3,'partial name/village/credit edits, omitted contacts preserved, explicit null clears; identity unchanged');
 phase='validation and stale';
 for(const b of [{code:'bad'},{kind:'PEMBELI'},{active:false},{actorId:'1'},{creditLimit:1},{creditLimit:'1'},{name:' '},{name:'a\nb'},{villageId:'0'},{phone:123},{villageId:'9223372036854775807'},{}])await patch(owner,p1.id,'2',b,randomUUID(),400);
 await patch(owner,p1.id,'0',{name:tag+' Bad'},randomUUID(),400);
 await patch(owner,p1.id,'1',{name:tag+' Stale'},randomUUID(),409);
 await profile(owner,'9223372036854775807',404);await patch(owner,'9223372036854775807','1',{name:tag+' Missing'},randomUUID(),404);
 log(4,'invalid and immutable fields rejected, missing 404, stale version 409');
 phase='replay and no-op';
 const again=await patch(owner,p1.id,'1',changes,k);
 expect(again.replayed&&again.data.version==='2'&&again.data.id===p1.id,'REPLAY');
 await patch(owner,p1.id,'1',{name:tag+' Other'},k,409);
 const noop=await patch(owner,p1.id,'2',{name:tag+' Alpha Edit'});
 expect(!noop.changed&&!noop.replayed&&noop.data.version==='2','NOOP');
 log(5,'idempotent replay returns original success; conflict 409; no-op no version/audit change');
 phase='duplicate and races';
 await patch(owner,p1.id,'2',{name:tag.toLowerCase()+'   gamma'},randomUUID(),409);
 const race=await Promise.all([patch(owner,p1.id,'2',{name:tag+' Race A'},randomUUID(),[200,409]),patch(admin,p1.id,'2',{name:tag+' Race B'},randomUUID(),[200,409])]);
 expect(race.map(x=>x.httpStatus).sort().join(',')==='200,409','STALE_RACE');
 const ck=randomUUID(),cc={name:tag+' Replay Race'};
 const rr=await Promise.all([patch(owner,p1.id,'3',cc,ck),patch(owner,p1.id,'3',cc,ck)]);
 expect(rr.every(x=>x.data.version==='4')&&rr.filter(x=>x.replayed).length===1,'REPLAY_RACE');
 log(6,'normalized duplicates denied; concurrent stale edit 200/409; same-key race only one change');
 phase='credit pending request';
 let pending;
 await tx('READ WRITE',async()=>{pending=(await client.query("SELECT kopra.new_advance($1,$2,100,'synthetic pending',current_date+7) AS id",[users.OWNER.id,p2.id])).rows[0].id;});
 phase='credit pending HTTP rejection';
 await patch(owner,p2.id,'2',{creditLimit:'99'},randomUUID(),400);
 phase='credit pending request rejection';
 await tx('READ WRITE',()=>client.query('SELECT kopra.approve_advance($1,$2,false)',[users.OWNER.id,pending]));
 // Real financial functions exercised inside one rolled back transaction; no lasting cash/receivable/shift changes.
 let shiftId,disbursedId;
 await client.query('BEGIN READ WRITE');
 try{
  phase='credit synthetic capital deposit';
  await client.query("SELECT kopra.capital_deposit($1,'CASH',500,'synthetic rollback')",[users.OWNER.id]);
  phase='credit synthetic cashier shift';
  shiftId=(await client.query('SELECT kopra.open_shift($1) AS id',[users.KASIR.id])).rows[0].id;
  phase='credit synthetic advance request';
  disbursedId=(await client.query("SELECT kopra.new_advance($1,$2,200,'synthetic rollback',current_date+7) AS id",[users.OWNER.id,p2.id])).rows[0].id;
  phase='credit synthetic advance approval';
  await client.query('SELECT kopra.approve_advance($1,$2,true)',[users.OWNER.id,disbursedId]);
  phase='credit synthetic cash disbursement';
  await client.query("SELECT kopra.disburse_advance($1,$2,'CASH','synthetic rollback')",[users.KASIR.id,disbursedId]);
  const exposure=(await client.query('SELECT status,remaining FROM kopra.advance_requests WHERE id=$1',[disbursedId])).rows[0];
  expect(exposure?.status==='DISBURSED'&&exposure.remaining==='200','DISBURSED_EXPOSURE');
  phase='credit disbursed SQL rejection';
  await client.query('SET LOCAL ROLE "'+masterRole+'"');
  await client.query('SAVEPOINT exposure');
  await assert.rejects(()=>client.query('SELECT kopra.master_edit_partner($1,$2,$3,$4,$5::jsonb)',[users.OWNER.id,p2.id,randomUUID(),'2',JSON.stringify({creditLimit:'199'})]),{code:'23514'});
  await client.query('ROLLBACK TO SAVEPOINT exposure');await client.query('RESET ROLE');
  const credit=(await client.query('SELECT credit_limit,profile_version FROM kopra.partners WHERE id=$1',[p2.id])).rows[0];expect(credit.credit_limit==='9007199254740994'&&credit.profile_version==='2','CREDIT_UNCHANGED');
 }finally{await client.query('ROLLBACK')}
 phase='credit finance rollback verification';
 await tx('READ ONLY',async()=>{
  const {rows:[r]}=await client.query('SELECT NOT EXISTS(SELECT FROM kopra.shifts WHERE id=$1) AND NOT EXISTS(SELECT FROM kopra.advance_requests WHERE id=$2) AND NOT EXISTS(SELECT FROM kopra.cash_transactions) AS clean',[shiftId,disbursedId]);
  expect(r.clean,'FINANCE_FIXTURE_ROLLBACK');
 });
 log(7,'HTTP pending exposure denied; disbursed exposure denied via SQL role in rolled-back finance transaction');
 phase='separation and regression';
 await assert.rejects(()=>readTransaction(apiPool,c=>c.query('SELECT phone FROM kopra.partners LIMIT 0')),{code:'42501'});
 await assert.rejects(()=>readTransaction(apiPool,c=>c.query('SELECT kopra.master_create_partner($1,$2,$3,$4,$5,$6,$7,$8)',[users.OWNER.id,randomUUID(),'PETANI',tag+' Denied',village,null,null,'0'])),{code:'42501'});
 for(const pool of [readPool,createPoolActual])await assert.rejects(()=>readTransaction(pool,c=>c.query('SELECT kopra.master_edit_snapshot($1,$2)',[users.OWNER.id,p1.id])),{code:'42501'});
 await assert.rejects(()=>readTransaction(apiPool,c=>c.query('SELECT kopra.master_edit_snapshot($1,$2)',[users.KASIR.id,p1.id])),{code:'42501'});
 for(const method of ['POST','DELETE'])await request('/partners/'+p1.id,405,{method,token:owner});
 const detail=await readTransaction(readPool,c=>c.query('SELECT id,code,name,credit_limit FROM kopra.master_read_detail($1,$2)',[users.OWNER.id,p2.id]));expect(detail.rows[0].code===p2.code&&detail.rows[0].credit_limit==='9007199254740994','READ_REGRESSION');
 await tx('READ ONLY',async()=>{
  const {rows:[r]}=await client.query("SELECT (SELECT count(*)::int FROM kopra.audit_logs WHERE action='PARTNER_UPDATE' AND reference=ANY($1::text[])) AS audits,(SELECT count(*)::int FROM kopra.idempotency_keys WHERE actor_id=ANY($2::bigint[]) AND action='MASTER_PARTNER_EDIT') AS keys",[ [p1.code,p2.code,p3.code], [users.OWNER.id,users.ADMIN.id] ]);
  expect(r.audits===4&&r.keys===5,'AUDIT_COUNTS');
  const {rows:[p]}=await client.query('SELECT phone,bank_account,profile_version FROM kopra.partners WHERE id=$1',[p1.id]);expect(p.phone==='SENSITIVE-ME-PHONE'&&p.bank_account==='SENSITIVE-ME-BANK'&&p.profile_version==='4','CONTACT_PRESERVED');
 });
 log(8,'read/create isolation, direct SQL denied, four edit audits and five keys, no lost contacts');
 phase='revocation and regression';
 await request('/auth/logout',200,{method:'POST',token:admin});await patch(admin,p1.id,'4',{name:tag+' Denied'},randomUUID(),401);
 await tx('READ WRITE',()=>client.query('UPDATE kopra.users SET active=false WHERE id=$1',[users.KASIR.id]));
 await profile(users.KASIR.token,p1.id,401);await legacyAcl();
 log(9,'session revoked, report ACL 11/11, reconciliations 9/9 unchanged');passed=true;
}catch(e){
 console.error('STOP: 3A.3.4 '+phase+' ['+(e.auditLabel??(/^[0-9A-Z]{5}$/.test(e.code??'')?e.code:'TEST_ASSERTION_FAILED'))+']; no credentials or business data printed.');process.exitCode=1;
}finally{
 if(server?.listening)await new Promise(resolve=>server.close(()=>resolve()));
 for(const p of [apiPool,authPool,readPool,createPoolActual])if(p)await p.end().catch(()=>{passed=false;process.exitCode=1});
 if(committed)try{await cleanup();if(passed)log(10,'synthetic partners/users inactive, all temporary passwords removed; audit retained');else console.log('PASS: failure cleanup verified; candidate may be resumed.');}catch{passed=false;process.exitCode=1;console.error('STOP: cleanup incomplete; candidate only; do not rerun until reviewed.');}
 if(client)await client.end().catch(()=>{passed=false;process.exitCode=1});
 if(passed)console.log('PASS: KOPRA 3A.3.4 MASTER EDIT API 10/10; legacy backend unchanged; no active test accounts');
}
