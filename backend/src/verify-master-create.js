// Dedicated candidate create acceptance; no production credentials.
import pg from 'pg';
import assert from 'node:assert/strict';
import {randomBytes,pbkdf2Sync,createHmac,createHash} from 'node:crypto';
import {createPool,readTransaction} from './db.js';
import {createAuth,checkAuthDatabase,lookupUser,hashPassword} from './auth.js';
import {createDatabase as masterDatabase,createConfig,checkCreateDatabase,buildCreateServer} from './partner-create.js';
import {randomUUID} from 'node:crypto';

const adminSecret=process.env.KOPRA_3A33_ADMIN;
delete process.env.KOPRA_3A33_ADMIN;
const password=()=>randomBytes(24).toString('hex');
const masterSecret=password(),authSecret=password(),readSecret=password(),nonce=randomBytes(6).toString('hex');
const tag='MC-AUDIT-'+nonce,roles=['OWNER','ADMIN','KASIR','TIMBANG','GUDANG','AKUNTAN'];
const masterRole=masterDatabase+'_master_create',readRole=masterDatabase+'_master_read',authRole=masterDatabase+'_auth';
const users={};
let client,apiPool,authPool,readPool,server,base,committed=false,passed=false,phase='input';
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
    expect(r.db===masterDatabase&&r.role==='postgres'&&r.port===5434&&['127.0.0.1','127.0.0.1/32'].includes(r.host)&&r.dir.replaceAll('\\','/').toLowerCase()==='d:/project/kopra-audit-pg18'&&r.ver>=180000&&r.ver<190000&&r.migrations==='{1,2,3,4,5,6,7,8,9}','TARGET');
    const {rows}=await client.query("SELECT rolname,rolpassword IS NULL AS unset FROM pg_authid WHERE rolname=ANY($1::text[])",[[masterRole,authRole,readRole]]);
    expect(rows.length===3&&rows.every(x=>x.unset===true),'ROLE_PASSWORD_ALREADY_SET');
    const {rows:[s]}=await client.query("SELECT NOT EXISTS(SELECT FROM kopra.users WHERE active OR left(username,8) <> 'test_mc_') AND NOT EXISTS(SELECT FROM kopra.partners WHERE active OR left(name,9) <> 'MC-AUDIT-') AND NOT EXISTS(SELECT FROM kopra.villages WHERE left(name,9) <> 'MC-AUDIT-') AND NOT EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0) AS safe");
    expect(s.safe,'NON_SYNTHETIC_OR_ACTIVE_FIXTURES');
  });
}
async function alter(role,secret){
  expect([masterRole,authRole,readRole].includes(role),'ROLE_TARGET');
  // Use a verifier, never plaintext password in SQL text or argv.
  await client.query('ALTER ROLE "'+role+'" PASSWORD '+(secret?"'"+scram(secret)+"'":'NULL'));
}
let village,otherVillage;
async function setup(){
 for(const role of roles){const pw=password();users[role]={username:'test_mc_'+nonce+'_'+role.toLowerCase(),password:pw,hash:await hashPassword(pw)};}
 await tx('READ WRITE',async()=>{
  for(const role of roles){
   const u=users[role],{rows:[r]}=await client.query("INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES($1,$2,$3,$4) RETURNING id",[u.username,tag+' '+role,u.hash,role]);u.id=r.id;
  }
  village=(await client.query("INSERT INTO kopra.villages(name,island) VALUES($1,'Aru') RETURNING id",[tag+' Desa A'])).rows[0].id;
  otherVillage=(await client.query("INSERT INTO kopra.villages(name,island) VALUES($1,'Aru') RETURNING id",[tag+' Desa B'])).rows[0].id;
  await alter(masterRole,masterSecret);await alter(authRole,authSecret);await alter(readRole,readSecret);
 });
}
async function request(path,status,{method='GET',token,body,key}={}){
 const headers={};if(token)headers.Authorization='Bearer '+token;if(body!==undefined)headers['Content-Type']='application/json';if(key!==undefined)headers['Idempotency-Key']=key;
 const r=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
 const data=await r.json();expect((Array.isArray(status)?status.includes(r.status):r.status===status),'HTTP_EXPECTED_'+status+'_GOT_'+r.status);
 expect((r.status<400)===data.ok,'HTTP_OK_FLAG');
 expect(!JSON.stringify(data).includes('SENSITIVE-MC-')&&!Object.hasOwn(data,'password_hash'),'SENSITIVE_RESPONSE');
 return {...data,httpStatus:r.status};
}
const post=(token,body,key=randomUUID(),status=201)=>request('/partners',status,{method:'POST',token,body,key});
const model=(kind,suffix,credit='0',v=village)=>({kind,name:tag+' '+suffix,villageId:v,creditLimit:credit,phone:'SENSITIVE-MC-'+nonce,bankAccount:'SENSITIVE-MC-'+nonce});
async function legacyAcl(){
 await tx('READ ONLY',async()=>{
  await client.query('SET LOCAL ROLE "'+masterDatabase+'_api"');
  const {rows}=await client.query('SELECT passed FROM kopra.v_backend_security');expect(rows.length===11&&rows.every(x=>x.passed===true),'LEGACY_API_ACL');
  const {rows:rec}=await client.query('SELECT difference FROM kopra.v_reconciliation');expect(rec.length===9&&rec.every(x=>/^0(?:\.0+)?$/.test(String(x.difference))),'RECONCILIATION');
  await client.query('RESET ROLE');await client.query('SET LOCAL ROLE "'+authRole+'"');
  expect((await client.query('SELECT passed FROM kopra.v_auth_security')).rows[0].passed===true,'LEGACY_AUTH_ACL');await client.query('RESET ROLE');
 });
}
async function cleanup(){
 if(!committed)return;
 await tx('READ WRITE',async()=>{
  const {rows}=await client.query('SELECT id,name,village_id,credit_limit FROM kopra.partners WHERE left(name,$1)=$2',[tag.length,tag]);
  for(const p of rows)await client.query('SELECT kopra.update_partner($1,$2,$3,$4,$5,$6,$7,false)',[users.OWNER.id,p.id,p.name,p.village_id,null,null,p.credit_limit]);
  for(const role of roles)await client.query('UPDATE kopra.users SET active=false WHERE id=$1 AND username=$2',[users[role].id,users[role].username]);
  for(const r of [masterRole,authRole,readRole])await alter(r,null);
 });
 await gate();
}
try{
 expect(typeof adminSecret==='string'&&adminSecret.length>0,'MISSING_ADMIN');
 client=new pg.Client(cfg);await client.connect();expect((await client.query('SELECT pg_try_advisory_lock(19071223,333) AS locked')).rows[0].locked,'AUDIT_ALREADY_RUNNING');await gate();
 phase='provision';await setup();committed=true;
 const config=createConfig({writePassword:masterSecret,authPassword:authSecret});
 apiPool=createPool(config);authPool=createPool({...config,db:config.authDb});readPool=createPool({db:{...config.db,user:readRole,password:readSecret}});
 await checkCreateDatabase(apiPool,config);expect(await checkAuthDatabase(authPool,config),'AUTH_STARTUP');await legacyAcl();
 expect(await readTransaction(readPool,async c=>(await c.query('SELECT passed FROM kopra.v_master_read_security')).rows[0].passed),'READ_ACL');
 log(1,'isolated migration 1-9; real create/read/auth connections, ACL and finance pass');
 phase='HTTP auth';
 server=buildCreateServer(apiPool,config,createAuth(username=>lookupUser(authPool,username)));
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 base='http://127.0.0.1:'+server.address().port+'/api/v1';
 await request('/health',200);await post(undefined,model('PETANI','Anonymous'),randomUUID(),401);
 for(const role of roles){const u=users[role];const r=await request('/auth/login',200,{method:'POST',body:{username:u.username,password:u.password}});expect(r.user.role===role,'LOGIN_ROLE');u.token=r.token;}
 const owner=users.OWNER.token,admin=users.ADMIN.token;
 for(const role of roles.filter(x=>!['OWNER','ADMIN'].includes(x)))await post(users[role].token,model('PETANI','Denied '+role),randomUUID(),403);
 log(2,'anonymous 401 and four forbidden roles 403');
 phase='create all categories';
 const p1=await post(owner,model('PETANI','Alpha')),p2=await post(admin,model('PENGUMPUL','Beta','9007199254740993')),p3=await post(owner,model('PEMBELI','Gamma'));
 expect(/^PTN-\d{5,}$/.test(p1.data.code)&&/^PGL-\d{5,}$/.test(p2.data.code)&&/^PBL-\d{5,}$/.test(p3.data.code)&&p2.data.creditLimit==='9007199254740993'&&p1.data.active===true,'CODE_OR_PRECISION');
 expect(new Set([p1.data.id,p2.data.id,p3.data.id]).size===3,'DISTINCT_IDS');
 log(3,'owner/admin create three categories; automatic codes and exact bigint credit');
 phase='validation';
 for(const b of [{...model('PETANI','Bad'),creditLimit:'1'},{...model('PENGUMPUL','Bad'),creditLimit:12},{...model('PENGUMPUL','Bad'),creditLimit:'9223372036854775808'},{...model('PETANI','Bad'),name:' '},{...model('PETANI','Bad'),actorId:'1'},{...model('PETANI','Bad'),code:'PTN-99999'},{...model('PETANI','Bad'),villageId:'9223372036854775807'},{...model('PETANI','Bad'),name:'a\nb'},{...model('BAD','Bad')}])await post(owner,b,randomUUID(),400);
 await post(owner,model('PETANI','Bad'),'bad-key',400);
 log(4,'ten invalid payload/key/FK cases rejected');
 phase='replay';
 const key=randomUUID(),b=model('PETANI','Replay');
 const first=await post(owner,b,key),replay=await post(owner,b,key,200);
 expect(!first.replayed&&replay.replayed&&first.data.id===replay.data.id,'REPLAY');
 await post(owner,{...b,name:tag+' Different'},key,409);
 log(5,'idempotent replay identical ID; changed payload 409');
 phase='duplicate';
 await post(owner,{...model('PETANI','Alpha'),name:tag.toLowerCase()+'   alpha'},randomUUID(),409);
 const sameNameOtherVillage=await post(admin,model('PETANI','Alpha','0',otherVillage));
 expect(sameNameOtherVillage.data.id!==p1.data.id,'VILLAGE_DISTINCTION');
 log(6,'duplicate normalized identity 409; same name different village allowed');
 phase='concurrency';
 const ck=randomUUID(),cb=model('PETANI','Concurrent Replay');
 const cr=await Promise.all([post(owner,cb,ck,[200,201]),post(owner,cb,ck,[200,201])]);
 expect(cr[0].data.id===cr[1].data.id&&cr.map(x=>x.httpStatus).sort().join(',')==='200,201','CONCURRENT_REPLAY');
 const db=model('PETANI','Concurrent Duplicate');
 const dr=await Promise.all([post(owner,db,randomUUID(),[201,409]),post(admin,db,randomUUID(),[201,409])]);
 expect(dr.map(x=>x.httpStatus).sort().join(',')==='201,409','CONCURRENT_DUPLICATE');
 log(7,'concurrent identical key 201/200 and distinct-key duplicate 201/409');
 phase='real SQL role and audit';
 await assert.rejects(()=>readTransaction(apiPool,c=>c.query('SELECT id FROM kopra.partners LIMIT 0')),{code:'42501'});
 await assert.rejects(()=>readTransaction(readPool,c=>c.query('SELECT kopra.master_create_partner($1,$2,$3,$4,$5,$6,$7,$8)',[users.OWNER.id,randomUUID(),'PETANI',tag+' ReadDenied',village,null,null,'0'])),{code:'42501'});
 const direct=await apiPool.connect();try{await direct.query('BEGIN READ WRITE');await assert.rejects(()=>direct.query('SELECT kopra.master_create_partner($1,$2,$3,$4,$5,$6,$7,$8)',[users.KASIR.id,randomUUID(),'PETANI',tag+' SQLDenied',village,null,null,'0']),{code:'42501'});}finally{await direct.query('ROLLBACK');direct.release();}
 for(const method of ['GET','PATCH','DELETE'])await request('/partners',405,{method,token:owner});
 const read=await readTransaction(readPool,c=>c.query('SELECT id,credit_limit FROM kopra.master_read_detail($1,$2)',[users.OWNER.id,p2.data.id]));expect(read.rows[0].credit_limit==='9007199254740993','READ_DETAIL');
 await tx('READ ONLY',async()=>{
  const {rows:[r]}=await client.query("SELECT count(*)::int AS n,count(DISTINCT code)::int AS codes,(SELECT count(*)::int FROM kopra.audit_logs a JOIN kopra.partners p ON p.code=a.reference WHERE a.action='PARTNER_CREATE' AND left(p.name,$1)=$2) AS audits,(SELECT count(*)::int FROM kopra.idempotency_keys k JOIN kopra.users u ON u.id=k.actor_id WHERE left(u.username,$3)=$4 AND k.action='MASTER_PARTNER_CREATE') AS keys FROM kopra.partners WHERE left(name,$1)=$2",[tag.length,tag,('test_mc_'+nonce).length,'test_mc_'+nonce]);
  expect(r.n===7&&r.codes===7&&r.audits===7&&r.keys===7,'ATOMIC_AUDIT_COUNTS');
 });
 log(8,'seven unique rows, seven audit events, seven idempotency records; SQL/read ACL and blocked methods');
 phase='revocation and regression';
 await request('/auth/logout',200,{method:'POST',token:admin});await post(admin,model('PETANI','Logout'),randomUUID(),401);
 await tx('READ WRITE',()=>client.query('UPDATE kopra.users SET active=false WHERE id=$1',[users.KASIR.id]));
 await post(users.KASIR.token,model('PETANI','Disabled'),randomUUID(),401);
 await legacyAcl();log(9,'revocation and report ACL 11/11, reconciliation 9/9 unchanged');passed=true;
}catch(e){
 console.error('STOP: 3A.3.3 '+phase+' ['+(e.auditLabel??(/^[0-9A-Z]{5}$/.test(e.code??'')?e.code:'TEST_ASSERTION_FAILED'))+']; no credentials or business data printed.');process.exitCode=1;
}finally{
 if(server?.listening)await new Promise(resolve=>server.close(()=>resolve()));
 for(const p of [apiPool,authPool,readPool])if(p)await p.end().catch(()=>{passed=false;process.exitCode=1});
 if(committed)try{await cleanup();if(passed)log(10,'synthetic partners/users inactive, all temporary passwords removed; audit retained');}catch{passed=false;process.exitCode=1;console.error('STOP: cleanup incomplete; candidate only; do not rerun until reviewed.');}
 if(client)await client.end().catch(()=>{passed=false;process.exitCode=1});
 if(passed)console.log('PASS: KOPRA 3A.3.3 MASTER CREATE API 10/10; legacy backend unchanged; no active test accounts');
}
