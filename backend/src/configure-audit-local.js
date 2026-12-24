// Explicit operator-only configuration for a disposable Windows audit sandbox.
import pg from 'pg';
import {randomBytes,pbkdf2Sync,createHmac,createHash} from 'node:crypto';
import {hashPassword,verifyPassword} from './auth.js';
const db='kopra_test_audit_20261224',host='127.0.0.1',port=5434;
const keys=['KOPRA_AUDIT_CURRENT_ADMIN','KOPRA_AUDIT_NEW_ADMIN','KOPRA_AUDIT_NEW_API','KOPRA_AUDIT_NEW_AUTH','KOPRA_AUDIT_NEW_OWNER'];
const [old,adminPassword,api,auth,owner]=keys.map(k=>process.env[k]);
for(const k of keys)delete process.env[k];
const cfg={host,port,database:db,ssl:false,connectionTimeoutMillis:5000,statement_timeout:10000};
const roles=[['postgres',adminPassword],[db+'_api',api],[db+'_auth',auth]];
const assert=(ok,label)=>{if(!ok)throw Object.assign(Error(label),{auditLabel:label});};
function scram(password){
  const salt=randomBytes(16),n=4096,key=pbkdf2Sync(password,salt,n,32,'sha256');
  const client=createHmac('sha256',key).update('Client Key').digest();
  const stored=createHash('sha256').update(client).digest('base64');
  const server=createHmac('sha256',key).update('Server Key').digest('base64');
  key.fill(0);client.fill(0);
  return 'SCRAM-SHA-256$'+n+':'+salt.toString('base64')+'$'+stored+':'+server;
}
let admin,phase='input',committed=false;
try{
  assert(Boolean(old)&&[adminPassword,api,auth,owner].every(p=>typeof p==='string'&&/^[a-z]{3}$/.test(p))&&new Set([adminPassword,api,auth,owner]).size===4,'REQUIRE_4_DISTINCT_3_LETTER_PASSWORDS');
  phase='administrator login';
  admin=new pg.Client({...cfg,user:'postgres',password:old});
  await admin.connect();
  phase='verify isolated cluster';
  const {rows:[r]}=await admin.query("SELECT current_database() AS db,inet_server_port() AS port,current_user AS role,current_setting('data_directory') AS dir,current_setting('listen_addresses') AS listen,current_setting('server_version_num')::int AS version,(SELECT array_agg(version ORDER BY version)::text FROM kopra.migrations) AS migrations");
  assert(r.db===db&&r.port===port&&r.role==='postgres'&&r.dir.replaceAll('\\','/').toLowerCase()==='d:/project/kopra-audit-pg18'&&r.listen==='127.0.0.1'&&r.version>=180000&&r.version<190000&&r.migrations==='{1,2,3,4,5,6}','ISOLATION_MISMATCH');
  const {rows:[h]}=await admin.query("SELECT count(*)::int AS unsafe FROM pg_hba_file_rules WHERE error IS NOT NULL OR (type LIKE 'host%' AND auth_method <> 'scram-sha-256')");
  assert(h.unsafe===0,'HBA_NOT_SCRAM_ONLY');
  const {rows:rs}=await admin.query('SELECT rolname,rolcanlogin,rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE rolname=ANY($1::text[])',[[db+'_api',db+'_auth']]);
  assert(rs.length===2&&rs.every(x=>x.rolcanlogin&&!x.rolsuper&&!x.rolcreaterole&&!x.rolcreatedb&&!x.rolreplication&&!x.rolbypassrls),'RESTRICTED_ROLES_MISMATCH');
  console.log('PASS: dedicated audit cluster, loopback, SCRAM and restricted roles.');
  phase='configure four test credentials';
  const hash=await hashPassword(owner,{allowTestPassword:true});
  await admin.query('BEGIN READ WRITE');
  try{
    await admin.query('LOCK TABLE kopra.users IN SHARE ROW EXCLUSIVE MODE');
    const existing=await admin.query("SELECT id,role_code FROM kopra.users WHERE username='owner' FOR UPDATE");
    assert(existing.rowCount<2&&(!existing.rowCount||existing.rows[0].role_code==='OWNER'),'UNEXPECTED_OWNER_ROLE');
    const q=existing.rowCount?await admin.query("UPDATE kopra.users SET password_hash=$1,active=true WHERE id=$2 RETURNING id",[hash,existing.rows[0].id]):await admin.query("INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES('owner','Pemilik KOPRA Audit',$1,'OWNER') RETURNING id",[hash]);
    await admin.query("INSERT INTO kopra.audit_logs(actor_id,action,reference) VALUES($1,'AUDIT_LOCAL_OWNER_CONFIG','LOCAL_TEST_ONLY')",[q.rows[0].id]);
    for(const [role,pw] of roles)await admin.query('ALTER ROLE "'+role+'" PASSWORD \''+scram(pw)+'\'');
    await admin.query('COMMIT');committed=true;
  }catch(e){await admin.query('ROLLBACK').catch(()=>{});throw e;}
  await admin.end();admin=null;
  for(const [role,pw] of roles){
    phase='verify '+role;
    const c=new pg.Client({...cfg,user:role,password:pw});
    try{
      await c.connect();
      const {rows:[identity]}=await c.query('SELECT current_user AS role,current_database() AS db,inet_server_port() AS port');
      assert(identity.role===role&&identity.db===db&&identity.port===port,'CONNECTION_TARGET_MISMATCH');
      if(role===db+'_auth'){
        const {rows:[u]}=await c.query("SELECT role_code,active,password_hash FROM kopra.auth_lookup('owner')");
        assert(u?.role_code==='OWNER'&&u.active===true&&await verifyPassword(owner,u.password_hash,{allowTestPassword:true}),'OWNER_HASH_MISMATCH');
      }
      console.log('PASS: '+role+' connection.');
    }finally{await c.end().catch(()=>{});}
  }
  console.log('PASS: owner test credential and all three database roles configured.');
}catch(e){
  console.error('STOP: '+phase+' ['+(e.auditLabel??(/^[0-9A-Z]{5}$/.test(e.code??'')||['ECONNREFUSED','ETIMEDOUT','ECONNRESET','EHOSTUNREACH','ENETUNREACH','ENOTFOUND'].includes(e.code)?e.code:'AUDIT_CONFIG_FAILED'))+']; '+(committed?'Changes committed; use staged encrypted credentials for recovery.':'No successful commit reported.') );
  process.exitCode=1;
}finally{if(admin)await admin.end().catch(()=>{});}
