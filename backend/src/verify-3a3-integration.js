// 3A.3.1 integration audit. No schema/data/credential changes.
import pg from 'pg';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readConfig} from './config.js';
import {createPool,checkDatabase,readTransaction} from './db.js';
import {authConfig,checkAuthDatabase,createAuth,lookupUser} from './auth.js';
import {buildServer} from './http.js';
import {verifyReports} from './verify-reports.js';

const host='127.0.0.1', port=5434;
const oldDb='kopra_test_audit_20261224', newDb='kopra_test_3a2_20261225';
const secrets={admin:process.env.KOPRA_3A31_ADMIN,api:process.env.KOPRA_3A31_API,auth:process.env.KOPRA_3A31_AUTH};
for(const key of ['KOPRA_3A31_ADMIN','KOPRA_3A31_API','KOPRA_3A31_AUTH'])delete process.env[key];
const token=randomBytes(32).toString('hex');
const adminConfig=database=>({host,port,database,user:'postgres',password:secrets.admin,ssl:false,
  connectionTimeoutMillis:5000,statement_timeout:10000,query_timeout:12000,options:'-c default_transaction_read_only=on'});
const pools=[], clients=[], servers=[];
let phase='input';
const check=(condition,label)=>{if(!condition)throw Object.assign(Error(label),{auditLabel:label});};
const pass=(n,label)=>console.log('PASS '+n+'/8: '+label);
const exact=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const versions=n=>Array.from({length:n},(_,i)=>i+1);
const configFor=(database,api,auth)=>authConfig(readConfig({KOPRA_DB_HOST:host,KOPRA_HTTP_HOST:host,
  KOPRA_DB_PORT:String(port),KOPRA_HTTP_PORT:'3091',KOPRA_DB_NAME:database,KOPRA_DB_USER:database+'_api',
  KOPRA_DB_PASSWORD:api,KOPRA_REPORT_TOKEN:token}),{KOPRA_AUTH_DB_PASSWORD:auth});
function poolForClient(c){
  return {connect:async()=>({query:(...args)=>c.query(...args),release:()=>{}})};
}
async function guardedAdmin(database,expected){
  const c=new pg.Client(adminConfig(database));clients.push(c);
  await c.connect();
  await c.query('BEGIN READ ONLY');
  try{
    const {rows:[r]}=await c.query("SELECT current_database() AS db,current_user AS role,inet_server_port() AS port,inet_server_addr()::text AS host,current_setting('data_directory') AS dir,current_setting('server_version_num')::int AS ver,current_setting('transaction_read_only') AS ro,(SELECT array_agg(version ORDER BY version) FROM kopra.migrations) AS migrations");
    check(r.db===database&&r.role==='postgres'&&r.port===port&&['127.0.0.1','127.0.0.1/32'].includes(r.host),'TARGET');
    check(r.dir.replaceAll('\\','/').toLowerCase()==='d:/project/kopra-audit-pg18'&&r.ver>=180000&&r.ver<190000&&r.ro==='on','CLUSTER');
    check(exact(r.migrations,versions(expected)),'MIGRATIONS');
    await c.query('ROLLBACK');
    return c;
  }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}
}
async function simulateCandidate(role){
  // Candidate roles have NULL passwords. Simulate only their session identity
  // on dedicated authenticated local administrator connections. No grants,
  // no ALTER ROLE and never reuse this approach in an application service.
  const c=await guardedAdmin(newDb,7);
  const allowed=new Set([newDb+'_api',newDb+'_auth']);
  check(allowed.has(role),'ROLE_NOT_ALLOWLISTED');
  await c.query('SET SESSION AUTHORIZATION "'+role+'"');
  return poolForClient(c);
}
async function withServer(pool,config,auth,fn){
  const server=buildServer(pool,config,auth);servers.push(server);
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,host,resolve); // temporary loopback port, never touches the existing server at 3091
  });
  try{await fn('http://'+host+':'+server.address().port+'/api/v1');}
  finally{await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
}
async function http(base,path,status,method='GET',expectedCode){
  const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)});
  const body=await r.json();
  check(r.status===status,'HTTP_STATUS');
  if(expectedCode)check(body.error?.code===expectedCode,'HTTP_ERROR_CODE');
}
try{
  check(Object.values(secrets).every(x=>typeof x==='string'&&x.length>0)&&new Set(Object.values(secrets)).size===3,'VAULT_INPUT');
  phase='guard both databases';
  await guardedAdmin(oldDb,6);
  const admin=await guardedAdmin(newDb,7);
  pass(1,'two isolated targets verified: existing 1-6, candidate 1-7, port 5434');

  phase='candidate credential and invoker fence';
  await readTransaction(poolForClient(admin),async c=>{
    const {rows}=await c.query("SELECT rolname,rolpassword IS NULL AS password_unset FROM pg_authid WHERE rolname=ANY($1::text[])",[[newDb+'_api',newDb+'_auth']]);
    check(rows.length===2&&rows.every(r=>r.password_unset===true),'CANDIDATE_PASSWORD_FENCE');
    const {rows:[r]}=await c.query("SELECT count(*)::int AS objects,coalesce(bool_and(NOT p.prosecdef AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE')),false) AS restricted FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='kopra' AND p.proname=ANY($1::text[])",[['create_partner','update_partner','guard_partner_identity','validate_partner_identity']]);
    check(r.objects===4&&r.restricted===true,'FUNCTION_FENCE');
  });
  pass(2,'candidate API/AUTH passwords unset; four invoker functions not PUBLIC-executable');

  phase='old database actual API and AUTH';
  const old=configFor(oldDb,secrets.api,secrets.auth);
  const oldApi=createPool(old),oldAuth=createPool({...old,db:old.authDb});pools.push(oldApi,oldAuth);
  check(await checkAuthDatabase(oldAuth,old)===true,'OLD_AUTH');
  const state=await checkDatabase(oldApi,old);
  check(exact(state.migrations,versions(6))&&state.readOnly&&state.security.passed===11&&state.reconciliation.passed===9,'OLD_HEALTH');
  pass(3,'actual existing API/AUTH authentication and startup gates: ACL 11/11, reconciliation 9/9');

  phase='old HTTP regression';
  await withServer(oldApi,old,createAuth(username=>lookupUser(oldAuth,username)),async base=>{
    await http(base,'/health',200);
    await verifyReports(base,token,()=>{});
    await http(base,'/partners',404,'GET','NOT_FOUND');
    await http(base,'/partners',405,'POST','METHOD_NOT_ALLOWED');
  });
  pass(4,'existing HTTP health, 11 reports, protection 401/400/405; master API remains absent/blocked');

  phase='candidate simulated restricted roles';
  const candidate=configFor(newDb,randomBytes(32).toString('hex'),randomBytes(32).toString('hex'));
  const candidateApi=await simulateCandidate(candidate.db.user);
  const candidateAuth=await simulateCandidate(candidate.authDb.user);
  check(await checkAuthDatabase(candidateAuth,candidate)===true,'CANDIDATE_AUTH');
  const gatewayProbe=await lookupUser(candidateAuth,'__3a31_nonexistent__');
  check(gatewayProbe===undefined,'CANDIDATE_AUTH_LOOKUP');
  await readTransaction(candidateApi,async c=>{
    const {rows}=await c.query('SELECT passed FROM kopra.v_backend_security');
    check(rows.length===11&&rows.every(r=>r.passed===true),'CANDIDATE_API_ACL');
    const {rows:recon}=await c.query('SELECT difference FROM kopra.v_reconciliation');
    check(recon.length===9&&recon.every(r=>/^0(?:\.0+)?$/.test(String(r.difference))),'CANDIDATE_RECON');
  });
  pass(5,'candidate simulated API/AUTH ACL and reconciliation pass; no role password activation');

  phase='candidate direct master access fence';
  for(const pool of [candidateApi,candidateAuth]){
    await readTransaction(pool,async c=>{
      const {rows:[r]}=await c.query("SELECT NOT has_table_privilege(current_user,'kopra.partners','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') AND NOT has_any_column_privilege(current_user,'kopra.partners','SELECT,INSERT,UPDATE,REFERENCES') AND NOT has_function_privilege(current_user,'kopra.create_partner(bigint,text,text,bigint,text,text,bigint)','EXECUTE') AND NOT has_function_privilege(current_user,'kopra.update_partner(bigint,bigint,text,bigint,text,text,bigint,boolean)','EXECUTE') AND NOT has_sequence_privilege(current_user,'kopra.partner_petani_seq','USAGE,SELECT,UPDATE') AND NOT has_sequence_privilege(current_user,'kopra.partner_pengumpul_seq','USAGE,SELECT,UPDATE') AND NOT has_sequence_privilege(current_user,'kopra.partner_pembeli_seq','USAGE,SELECT,UPDATE') AS denied");
      check(r.denied===true,'MASTER_PRIVILEGE_FENCE');
    });
  }
  pass(6,'both candidate roles lack master table, create/update function and sequence access');

  phase='candidate legacy startup must refuse 007';
  await assert.rejects(()=>checkDatabase(candidateApi,candidate),{code:'KOPRA_MIGRATIONS_MISMATCH'});
  pass(7,'unchanged backend rejects migration 007 with KOPRA_MIGRATIONS_MISMATCH');

  phase='candidate HTTP fail closed';
  await withServer(candidateApi,candidate,createAuth(username=>lookupUser(candidateAuth,username)),async base=>{
    await http(base,'/health',503,'GET','KOPRA_MIGRATIONS_MISMATCH');
    await http(base,'/reports/stock',503,'GET','REPORT_UNAVAILABLE');
    await http(base,'/partners',404,'GET','NOT_FOUND');
    await http(base,'/partners',405,'POST','METHOD_NOT_ALLOWED');
  });
  pass(8,'candidate legacy HTTP health/report 503, master absent/blocked; expected fail-closed behavior');
  console.log('PASS: KOPRA 3A.3.1 INTEGRATION AUDIT 8/8 (READ ONLY; migration 007 not enabled)');
}catch(e){
  const label=e.auditLabel??(/^[0-9A-Z]{5}$/.test(e.code??'')?e.code:'AUDIT_ASSERTION_FAILED');
  console.error('STOP: 3A.3.1 '+phase+' ['+label+']; no credentials or business data printed.');
  process.exitCode=1;
}finally{
  for(const s of servers)if(s.listening)await new Promise(resolve=>s.close(()=>resolve()));
  for(const p of pools)await p.end().catch(()=>{process.exitCode=1;});
  for(const c of clients)await c.end().catch(()=>{process.exitCode=1;});
  for(const key of Object.keys(secrets))secrets[key]=undefined;
}
