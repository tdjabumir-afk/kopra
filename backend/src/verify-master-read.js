// Dedicated, real HTTP/SQL acceptance runner; synthetic fixtures are retained inactive.
import pg from 'pg';
import assert from 'node:assert/strict';
import {randomBytes,pbkdf2Sync,createHmac,createHash} from 'node:crypto';
import {createPool,readTransaction} from './db.js';
import {createAuth,checkAuthDatabase,lookupUser,hashPassword} from './auth.js';
import {masterDatabase,masterReadConfig,checkMasterDatabase,buildMasterReadServer} from './master-read.js';

const adminSecret=process.env.KOPRA_3A32_ADMIN;
delete process.env.KOPRA_3A32_ADMIN;
const password=()=>randomBytes(24).toString('hex');
const masterSecret=password(),authSecret=password(),nonce=randomBytes(6).toString('hex');
const tag='MR-AUDIT-'+nonce,roles=['OWNER','ADMIN','KASIR','TIMBANG','GUDANG','AKUNTAN'];
const masterRole=masterDatabase+'_master_read',authRole=masterDatabase+'_auth';
const users={},partners=[];
let client,apiPool,authPool,server,base,committed=false,passed=false,phase='input';
const expect=(ok,label)=>{if(!ok)throw Object.assign(Error(label),{auditLabel:label});};
const log=(n,s)=>console.log('PASS '+n+'/9: '+s);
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
    expect(r.db===masterDatabase&&r.role==='postgres'&&r.port===5434&&['127.0.0.1','127.0.0.1/32'].includes(r.host)&&r.dir.replaceAll('\\','/').toLowerCase()==='d:/project/kopra-audit-pg18'&&r.ver>=180000&&r.ver<190000&&r.migrations==='{1,2,3,4,5,6,7,8}','TARGET');
    const {rows}=await client.query("SELECT rolname,rolpassword IS NULL AS unset FROM pg_authid WHERE rolname=ANY($1::text[])",[[masterRole,authRole]]);
    expect(rows.length===2&&rows.every(x=>x.unset===true),'ROLE_PASSWORD_ALREADY_SET');
    const {rows:[s]}=await client.query("SELECT NOT EXISTS(SELECT FROM kopra.users WHERE active OR left(username,8) <> 'test_mr_') AND NOT EXISTS(SELECT FROM kopra.partners WHERE active OR left(name,9) <> 'MR-AUDIT-') AND NOT EXISTS(SELECT FROM kopra.villages WHERE left(name,9) <> 'MR-AUDIT-') AND NOT EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0) AS safe");
    expect(s.safe,'NON_SYNTHETIC_OR_ACTIVE_FIXTURES');
  });
}
async function alter(role,secret){
  expect([masterRole,authRole].includes(role),'ROLE_TARGET');
  // Use a verifier, never plaintext password in SQL text or argv.
  await client.query('ALTER ROLE "'+role+'" PASSWORD '+(secret?"'"+scram(secret)+"'":'NULL'));
}
async function setup(){
  for(const role of roles){const pw=password();users[role]={username:'test_mr_'+nonce+'_'+role.toLowerCase(),password:pw,hash:await hashPassword(pw)};}
  return tx('READ WRITE',async()=>{
    for(const role of roles){
      const u=users[role],{rows:[r]}=await client.query("INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES($1,$2,$3,$4) RETURNING id",[u.username,tag+' '+role,u.hash,role]);u.id=r.id;
    }
    const {rows:[v1]}=await client.query("INSERT INTO kopra.villages(name,island) VALUES($1,'Aru') RETURNING id",[tag+' Desa A']);
    const {rows:[v2]}=await client.query("INSERT INTO kopra.villages(name,island) VALUES($1,'Aru') RETURNING id",[tag+' Desa B']);
    const fixtures=[['PETANI',tag+' Alpha %_literal',v1.id,'0'],['PENGUMPUL',tag+' Beta',v2.id,'9007199254740993'],['PEMBELI',tag+' Gamma',v1.id,'0']];
    for(const [kind,name,village,credit] of fixtures){
      const {rows:[r]}=await client.query("SELECT kopra.create_partner($1,$2,$3,$4,$5,$6,$7) AS id",[users.OWNER.id,kind,name,village,'SENSITIVE-PHONE-'+nonce,'SENSITIVE-BANK-'+nonce,credit]);
      const {rows:[p]}=await client.query("SELECT id,code FROM kopra.partners WHERE id=$1",[r.id]);
      partners.push({id:p.id,code:p.code,kind,name,village,credit});
    }
    const buyer=partners[2];await client.query("SELECT kopra.update_partner($1,$2,$3,$4,$5,$6,$7,false)",[users.OWNER.id,buyer.id,buyer.name,buyer.village,null,null,buyer.credit]);
    await alter(masterRole,masterSecret);await alter(authRole,authSecret);
  });
}
async function request(path,status,{method='GET',token,body}={}){
  const headers={};if(token)headers.Authorization='Bearer '+token;if(body!==undefined)headers['Content-Type']='application/json';
  const r=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
  const data=await r.json();expect(r.status===status,'HTTP_EXPECTED_'+status+'_GOT_'+r.status);
  expect((status<400)===data.ok,'HTTP_OK_FLAG');
  // No response fields containing raw contacts or DB credentials.
  const json=JSON.stringify(data);
  expect(!json.includes('SENSITIVE-PHONE-')&&!json.includes('SENSITIVE-BANK-')&&!Object.hasOwn(data,'password_hash'),'SENSITIVE_RESPONSE');
  return data;
}
const path=q=>'/partners?'+new URLSearchParams(q).toString();
async function legacyAcl(){
  await tx('READ ONLY',async()=>{
    await client.query('SET LOCAL ROLE "'+masterDatabase+'_api"');
    const {rows}=await client.query('SELECT passed FROM kopra.v_backend_security');expect(rows.length===11&&rows.every(x=>x.passed===true),'LEGACY_API_ACL');
    const {rows:rec}=await client.query('SELECT difference FROM kopra.v_reconciliation');expect(rec.length===9&&rec.every(x=>/^0(?:\.0+)?$/.test(String(x.difference))),'RECONCILIATION');
    await client.query('RESET ROLE');
    await client.query('SET LOCAL ROLE "'+authRole+'"');
    const {rows:[r]}=await client.query('SELECT passed FROM kopra.v_auth_security');expect(r.passed===true,'LEGACY_AUTH_ACL');
    await client.query('RESET ROLE');
  });
}
async function cleanup(){
  if(!committed)return;
  await tx('READ WRITE',async()=>{
    for(const p of partners)await client.query('SELECT kopra.update_partner($1,$2,$3,$4,$5,$6,$7,false)',[users.OWNER.id,p.id,p.name,p.village,null,null,p.credit]);
    for(const role of roles)await client.query('UPDATE kopra.users SET active=false WHERE id=$1 AND username=$2',[users[role].id,users[role].username]);
    await alter(masterRole,null);await alter(authRole,null);
    // Test-only rows remain for audit, never delete customer history.
  });
  await gate(); // ensures every partner/user inactive, passwords unset, and balances unchanged
}
try{
  expect(typeof adminSecret==='string'&&adminSecret.length>0,'MISSING_ADMIN');
  client=new pg.Client(cfg);await client.connect();await gate();
  phase='provision synthetic fixtures and temporary SCRAM role credentials';
  await setup();committed=true;
  const config=masterReadConfig({masterPassword:masterSecret,authPassword:authSecret});
  apiPool=createPool(config);authPool=createPool({...config,db:config.authDb});
  await checkMasterDatabase(apiPool,config);expect(await checkAuthDatabase(authPool,config)===true,'AUTH_STARTUP');
  await legacyAcl();
  log(1,'dedicated migrations 1-8; actual master-read and auth logins; old ACL/reconciliation pass');

  phase='HTTP auth and role checks';
  server=buildMasterReadServer(apiPool,config,createAuth(username=>lookupUser(authPool,username)));
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  base='http://127.0.0.1:'+server.address().port+'/api/v1';
  await request('/health',200);
  await request('/partners',401);
  for(const role of roles){const u=users[role];const r=await request('/auth/login',200,{method:'POST',body:{username:u.username,password:u.password}});expect(r.user.role===role&&typeof r.token==='string','LOGIN');u.token=r.token;}
  for(const role of roles.filter(x=>!['OWNER','ADMIN'].includes(x))){
    await request('/partners',403,{token:users[role].token});await request('/partners/'+partners[0].id,403,{token:users[role].token});
  }
  const token=users.OWNER.token,adminToken=users.ADMIN.token;
  await request(path({q:tag}),200,{token:adminToken});
  log(2,'OWNER/ADMIN allowed; anonymous 401; four non-master roles denied 403 on list/detail');

  phase='list/search and pagination';
  const all=await request(path({q:tag,limit:'100'}),200,{token});
  expect(all.data.length===3&&all.data.map(x=>x.id).join(',')===partners.map(x=>x.id).join(','),'LIST_ORDER');
  expect(all.data.every(x=>!('phone'in x)&&!('bankAccount'in x)&&!('creditLimit'in x)),'LIST_MINIMIZATION');
  const page1=await request(path({q:tag,limit:'1',offset:'0'}),200,{token});
  const page2=await request(path({q:tag,limit:'1',offset:'1'}),200,{token});
  const page3=await request(path({q:tag,limit:'1',offset:'2'}),200,{token});
  expect(page1.page.hasMore&&page2.page.hasMore&&!page3.page.hasMore&&new Set([page1.data[0].id,page2.data[0].id,page3.data[0].id]).size===3,'PAGINATION');
  const name=await request(path({q:partners[0].name.toLowerCase()}),200,{token});
  const code=await request(path({q:partners[1].code.toLowerCase()}),200,{token});
  const literal=await request(path({q:tag+' Alpha %_literal'}),200,{token});
  const inject=await request(path({q:"%' OR 1=1 --"}),200,{token});
  expect(name.data.length===1&&name.data[0].id===partners[0].id&&code.data.length===1&&code.data[0].id===partners[1].id&&literal.data.length===1&&inject.data.length===0,'SEARCH');
  log(3,'name/code case-insensitive, literal wildcard/injection search, stable pagination');

  phase='filters and invalid queries';
  const filtered=await request(path({q:tag,kind:'PENGUMPUL',active:'true',villageId:partners[1].village}),200,{token});
  const inactive=await request(path({q:tag,active:'false'}),200,{token});
  const village=await request(path({q:tag,villageId:partners[0].village}),200,{token});
  expect(filtered.data.length===1&&filtered.data[0].id===partners[1].id&&inactive.data.length===1&&inactive.data[0].id===partners[2].id&&village.data.length===2,'FILTERS');
  for(const q of ['limit=0','limit=101','limit=1&limit=2','offset=100001','kind=BAD','active=1','villageId=0','actorId=1','q='+('x'.repeat(121))])await request('/partners?'+q,400,{token});
  log(4,'category, village, active/inactive filters and nine invalid query cases');

  phase='detail protected output';
  const detail=await request('/partners/'+partners[1].id,200,{token});
  expect(detail.data.id===partners[1].id&&detail.data.creditLimit==='9007199254740993'&&!('phone'in detail.data)&&!('bankAccount'in detail.data)&&typeof detail.data.createdAt==='string','DETAIL_PRECISION');
  await request('/partners/9223372036854775807',404,{token});
  await request('/partners/9223372036854775808',400,{token});
  await request('/partners/'+partners[0].id+'?actorId=1',400,{token});
  log(5,'detail exact bigint ID/limit, 404/400, no contact/bank information');

  phase='SQL least privilege and blocked write routes';
  const rolesDenied=await readTransaction(apiPool,async c=>(await c.query("SELECT NOT has_table_privilege(current_user,'kopra.partners','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AND NOT has_any_column_privilege(current_user,'kopra.partners','SELECT,INSERT,UPDATE,REFERENCES') AND NOT has_function_privilege(current_user,'kopra.create_partner(bigint,text,text,bigint,text,text,bigint)','EXECUTE') AND NOT has_function_privilege(current_user,'kopra.update_partner(bigint,bigint,text,bigint,text,text,bigint,boolean)','EXECUTE') AND NOT has_sequence_privilege(current_user,'kopra.partner_petani_seq','USAGE,SELECT,UPDATE') AS denied")).rows[0]);
  expect(rolesDenied.denied===true,'ACL');
  await assert.rejects(()=>readTransaction(apiPool,c=>c.query('SELECT phone FROM kopra.partners LIMIT 0')),{code:'42501'});
  await assert.rejects(()=>readTransaction(apiPool,c=>c.query('SELECT * FROM kopra.master_read_detail($1::bigint,$2::bigint)',[users.KASIR.id,partners[0].id])),{code:'42501'});
  for(const method of ['POST','PATCH','DELETE'])await request('/partners/'+partners[0].id,405,{method,token});
  await request('/reports/stock',404,{token});
  log(6,'direct table/write/sequence denied; SQL actor gate; POST/PATCH/DELETE blocked');

  phase='session revocation';
  await request('/auth/logout',200,{method:'POST',token});
  await request('/partners',401,{token});
  await tx('READ WRITE',()=>client.query('UPDATE kopra.users SET active=false WHERE id=$1',[users.ADMIN.id]));
  await request('/partners',401,{token:adminToken});
  log(7,'logout and disabled account revoke access');

  phase='finance/report security regression';
  await legacyAcl();
  log(8,'legacy report permissions 11/11, auth ACL and reconciliations 9/9 unchanged');
  passed=true;
}catch(e){
  console.error('STOP: 3A.3.2 '+phase+' ['+(e.auditLabel??(/^[0-9A-Z]{5}$/.test(e.code??'')?e.code:'TEST_ASSERTION_FAILED'))+']; no credentials or business data printed.');
  process.exitCode=1;
}finally{
  if(server?.listening)await new Promise(resolve=>server.close(()=>resolve()));
  for(const p of [apiPool,authPool])if(p)await p.end().catch(()=>{passed=false;process.exitCode=1;});
  if(committed){
    try{await cleanup();if(passed)log(9,'all synthetic users and partners inactive, temporary role passwords removed; no deletion');}
    catch(e){passed=false;process.exitCode=1;console.error('STOP: cleanup incomplete; do not rerun until reviewed. Candidate only.');}
  }
  if(client)await client.end().catch(()=>{passed=false;process.exitCode=1;});
  if(passed)console.log('PASS: KOPRA 3A.3.2 MASTER READ API 9/9; legacy backend unchanged; no active test accounts');
}
