// Operator-run candidate provisioner. No DB access on import. Never starts postgres or alters another database.
import pg from 'pg';
import {createHash,createHmac,pbkdf2Sync,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {hashPassword} from '../auth.js';
import {prepareReplay} from './prepare-replay.js';
import {checkGateway} from './gateway.js';
import {checkAuthDatabase,lookupUser,verifyPassword} from '../auth.js';

export const target='kopra_test_v1_build';
const cluster='d:/project/kopra-audit-pg18',marker='KOPRA V1 isolated candidate; fresh build only';
const suffixes=['api','auth','master_read','master_read_owner','master_create','master_create_owner','master_edit','master_edit_owner','master_status','master_status_owner','recv_read','recv_owner','ops','ops_owner'];
export const roles=Object.freeze(suffixes.map(s=>target+'_'+s));
const files=Object.freeze({
 '001_schema.sql':'b711f7f99b0f4367c7f621eb4d1abac39655734828d95ae1c489767c1dcaafbf',
 '002_transaction_functions.sql':'0ca3498390572af85ca230471ba40c10d8f77c67462dd0b4ccf73e9b02e57341',
 '003_reporting_views.sql':'b1bf0fd10f13b69e51b323911e62cb5ef80a2c3987f30523723ae6abe68daa5f',
 '004_backend_security.sql':'0f55d3073ec0fea564cc3ef64dafaef9975e6f9a4926635e25eb201f6cb889a1',
 '005_read_only_reports.sql':'f3722c57eb96a6255cf4637e4741749b8ee45fe93130cbe1bab6be59627ff89f',
 '006_auth_foundation.sql':'b80eb7eb8f483129fd9f23fd2ff34c3767960e1a252cc663d00762b3cd1eff2f'
});
const stop=code=>Object.assign(Error(code),{code});
const expect=(ok,code)=>{if(!ok)throw stop(code)};
const manifest=n=>Array.from({length:n},(_,i)=>i+1);
const exactManifest=(arr,n)=>Array.isArray(arr)&&arr.length===n&&arr.every((x,i)=>x===i+1);
const adminConfig=(database,password)=>({host:'127.0.0.1',port:5434,database,user:'postgres',password,ssl:false,connectionTimeoutMillis:5000,statement_timeout:30000,application_name:'kopra_v1_provision',options:'-c default_transaction_read_only=on -c search_path=pg_catalog,pg_temp'});
const guardSql=n=>`\\set ON_ERROR_STOP on
SET search_path=pg_catalog,pg_temp;
DO $$ BEGIN
 IF current_database()<>'${target}' OR current_user<>'postgres' OR session_user<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5434 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 OR lower(replace(current_setting('data_directory'),chr(92),'/'))<>'${cluster}'
 OR shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()),'pg_database') IS DISTINCT FROM '${marker}'
 THEN RAISE EXCEPTION 'STOP: target identity'; END IF;
 ${n===1?"IF to_regnamespace('kopra') IS NOT NULL THEN RAISE EXCEPTION 'STOP: schema already exists'; END IF;":`IF (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ARRAY[${manifest(n-1).join(',')}] THEN RAISE EXCEPTION 'STOP: migration order'; END IF;`}
END $$;
`;
export function buildProvisionReplay(){
 const replay={};for(const [name,sum] of Object.entries(files)){const bytes=readFileSync(new URL('../../../database/migrations/'+name,import.meta.url));expect(createHash('sha256').update(bytes).digest('hex')===sum,'FOUNDATION_CHECKSUM');replay[name]=bytes.toString('utf8');}
 Object.assign(replay,prepareReplay());return Object.fromEntries(Object.entries(replay).map(([name,sql],i)=>[name,guardSql(i+1)+sql]));
}
export function checkAdminIdentity(r,database){expect(r?.db===database&&r.role==='postgres'&&r.session_role==='postgres'&&r.port===5434&&r.host==='127.0.0.1'&&r.version>=180000&&r.version<190000&&r.cluster===cluster&&r.superuser===true,'WRONG_CLUSTER');if(database===target)expect(r.marker===marker&&r.owner==='postgres','WRONG_TARGET');}
async function identify(c,database){
 const {rows:[r]}=await c.query(`SELECT current_database() db,current_user role,session_user session_role,inet_server_port() port,host(inet_server_addr()) host,current_setting('server_version_num')::int version,lower(replace(current_setting('data_directory'),chr(92),'/')) cluster,(SELECT rolsuper FROM pg_roles WHERE rolname=current_user) superuser,shobj_description(d.oid,'pg_database') marker,pg_get_userbyid(d.datdba) owner FROM pg_database d WHERE d.datname=current_database()`);
 checkAdminIdentity(r,database);return r;
}
export function validateSecrets(env){
 const admin=env.KOPRA_V1_ADMIN_PASSWORD,owner=env.KOPRA_V1_OWNER_PASSWORD,auth=env.KOPRA_V1_AUTH_PASSWORD,ops=env.KOPRA_V1_OPS_PASSWORD;
 expect(typeof admin==='string'&&admin.length>0,'ADMIN_PASSWORD_REQUIRED');
 expect(typeof owner==='string'&&owner.length>=12&&Buffer.byteLength(owner)<=256,'OWNER_PASSWORD_REQUIRED');
 for(const password of [auth,ops])expect(typeof password==='string'&&/^[\x21-\x7e]{16,128}$/.test(password),'RUNTIME_PASSWORD_REQUIRED');
 expect(new Set([admin,owner,auth,ops]).size===4,'CREDENTIALS_MUST_DIFFER');
 return {admin,owner,auth,ops};
}
// PostgreSQL accepts a pre-derived SCRAM verifier. SQL never receives plaintext runtime passwords.
export function scramVerifier(password,salt=randomBytes(16)){
 expect(typeof password==='string'&&/^[\x21-\x7e]{16,128}$/.test(password)&&Buffer.isBuffer(salt)&&salt.length===16,'SCRAM_INPUT');
 const iterations=4096,salted=pbkdf2Sync(password,salt,iterations,32,'sha256'),hmac=label=>createHmac('sha256',salted).update(label).digest();
 const stored=createHash('sha256').update(hmac('Client Key')).digest('base64'),server=hmac('Server Key').toString('base64');
 return 'SCRAM-SHA-256$'+iterations+':'+salt.toString('base64')+'$'+stored+':'+server;
}
export function psqlEnvironment(env,password){return {...Object.fromEntries(Object.entries(env).filter(([k])=>!/^PG/i.test(k)&&!/^KOPRA_.*PASSWORD$/i.test(k))),PGPASSWORD:password,PGCONNECT_TIMEOUT:'5',PGSSLMODE:'disable',PGCLIENTENCODING:'UTF8'};}
function checkPsql(path){expect(typeof path==='string'&&isAbsolute(path),'ABSOLUTE_PSQL_PATH_REQUIRED');const r=spawnSync(path,['--version'],{encoding:'utf8',shell:false,windowsHide:true,timeout:5000,env:psqlEnvironment(process.env,'')});expect(r.status===0&&/^psql \(PostgreSQL\) 18\./.test(r.stdout),'PSQL_18_REQUIRED');}
function runMigration(path,sql,password){const r=spawnSync(path,['-X','--no-password','-h','127.0.0.1','-p','5434','-U','postgres','-d',target,'-v','ON_ERROR_STOP=1','-q','-f','-'],{input:sql,encoding:'utf8',shell:false,windowsHide:true,timeout:120000,maxBuffer:2*1024*1024,env:psqlEnvironment(process.env,password)});expect(r.status===0,'MIGRATION_FAILED');}
const clientFor=(database,password)=>new pg.Client(adminConfig(database,password));
async function createFresh(password){
 const c=clientFor('postgres',password);await c.connect();try{
 await identify(c,'postgres');
 // Session lock only; no edits to HBA, cluster settings, old database or roles.
 const {rows:[lock]}=await c.query("SELECT pg_try_advisory_lock(883740129) locked");expect(lock.locked,'PROVISION_BUSY');
 const {rows:[r]}=await c.query("SELECT EXISTS(SELECT FROM pg_database WHERE datname=$1) target_exists,EXISTS(SELECT FROM pg_roles WHERE rolname=ANY($2::text[])) roles_exist",[target,roles]);
 expect(!r.target_exists&&!r.roles_exist,'TARGET_OR_ROLE_ALREADY_EXISTS');
 await c.query("SET default_transaction_read_only=off");
 await c.query("CREATE DATABASE kopra_test_v1_build WITH OWNER postgres TEMPLATE template0");
 await c.query("REVOKE ALL ON DATABASE kopra_test_v1_build FROM PUBLIC");
 await c.query("COMMENT ON DATABASE kopra_test_v1_build IS 'KOPRA V1 isolated candidate; fresh build only'");
 }finally{await c.end();}
}
async function bootstrap(secrets){
 const c=clientFor(target,secrets.admin);await c.connect();let begun=false;
 try{
 await c.query('BEGIN READ WRITE');begun=true;await identify(c,target);
 const {rows:[r]}=await c.query("SELECT array_agg(version ORDER BY version) versions FROM kopra.migrations");expect(exactManifest(r.versions,14),'MANIFEST_MISMATCH');
 await c.query('LOCK TABLE kopra.users IN SHARE ROW EXCLUSIVE MODE');
 const {rows:[state]}=await c.query("SELECT NOT EXISTS(SELECT FROM kopra.users) empty_users,NOT EXISTS(SELECT FROM kopra.partners) empty_partners,NOT EXISTS(SELECT FROM kopra.journal_entries) empty_journal,NOT EXISTS(SELECT FROM kopra.sales) empty_sales,(SELECT count(*)=9 AND bool_and(difference=0) FROM kopra.v_reconciliation) balanced");
 expect(Object.values(state).every(v=>v===true),'NOT_FRESH_SANDBOX');
 const {rows:runtime}=await c.query("SELECT rolname,rolpassword IS NULL unset,rolcanlogin AND NOT(rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls) AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=pg_authid.oid OR m.roleid=pg_authid.oid) restricted FROM pg_authid WHERE rolname=ANY($1::text[]) ORDER BY rolname",[[target+'_auth',target+'_ops']]);
 expect(runtime.length===2&&runtime.every(r=>r.unset&&r.restricted),'RUNTIME_ALREADY_CONFIGURED');
 // In the same transaction as initial Owner. Existing credentials are never reset.
 const ownerHash=await hashPassword(secrets.owner),auth=scramVerifier(secrets.auth),ops=scramVerifier(secrets.ops);
 for(const [role,verifier] of [[target+'_auth',auth],[target+'_ops',ops]]){
   expect(/^SCRAM-SHA-256\$4096:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/.test(verifier),'INVALID_VERIFIER');
   await c.query("ALTER ROLE "+role+" PASSWORD '"+verifier+"'");
 }
 const {rows:[owner]}=await c.query("INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES('owner','Pemilik KOPRA (sandbox)', $1,'OWNER') RETURNING id",[ownerHash]);
 await c.query("INSERT INTO kopra.audit_logs(actor_id,action,reference) VALUES($1,'BOOTSTRAP_OWNER','V1_SANDBOX_014')",[owner.id]);
 await c.query('COMMIT');begun=false;
 }catch(e){if(begun)await c.query('ROLLBACK').catch(()=>{});throw e;}finally{await c.end();}
}
export function validateRotationSecrets(env){
 const {KOPRA_V1_ADMIN_PASSWORD:admin,KOPRA_V1_AUTH_PASSWORD:auth,KOPRA_V1_OPS_PASSWORD:ops}=env;
 expect(typeof admin==='string'&&admin.length>0,'ADMIN_PASSWORD_REQUIRED');
 for(const password of [auth,ops])expect(typeof password==='string'&&/^[\x21-\x7e]{16,128}$/.test(password),'RUNTIME_PASSWORD_REQUIRED');
 expect(new Set([admin,auth,ops]).size===3,'CREDENTIALS_MUST_DIFFER');
 return {admin,auth,ops};
}
async function rotateRuntime(secrets){
 const c=clientFor(target,secrets.admin);await c.connect();let begun=false;
 try{
 await c.query('BEGIN READ WRITE');begun=true;await identify(c,target);
 const {rows:[lock]}=await c.query('SELECT pg_try_advisory_xact_lock(883740129) locked');expect(lock.locked,'PROVISION_BUSY');
 const {rows:[r]}=await c.query('SELECT array_agg(version ORDER BY version) versions FROM kopra.migrations');expect(exactManifest(r.versions,14),'MANIFEST_MISMATCH');
 const {rows:[activity]}=await c.query("SELECT NOT EXISTS(SELECT FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type='client backend') idle");expect(activity.idle,'SANDBOX_IN_USE');
 await c.query('LOCK TABLE kopra.users, kopra.partners, kopra.journal_entries, kopra.sales IN SHARE MODE');
 const {rows:[state]}=await c.query("SELECT (SELECT count(*)=1 AND bool_and(username='owner' AND role_code='OWNER' AND active) FROM kopra.users) owner_only,NOT EXISTS(SELECT FROM kopra.partners) empty_partners,NOT EXISTS(SELECT FROM kopra.journal_entries) empty_journal,NOT EXISTS(SELECT FROM kopra.sales) empty_sales");
 expect(Object.values(state).every(v=>v===true),'NOT_FRESH_SANDBOX');
 const {rows:runtime}=await c.query("SELECT rolname,rolpassword IS NOT NULL configured,rolcanlogin AND NOT(rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls) AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=pg_authid.oid OR m.roleid=pg_authid.oid) restricted FROM pg_authid WHERE rolname=ANY($1::text[]) ORDER BY rolname",[[target+'_auth',target+'_ops']]);
 expect(runtime.length===2&&runtime.every(r=>r.configured&&r.restricted),'RUNTIME_NOT_CONFIGURED');
 for(const [role,password] of [[target+'_auth',secrets.auth],[target+'_ops',secrets.ops]])await c.query("ALTER ROLE "+role+" PASSWORD '"+scramVerifier(password)+"'");
 await c.query('COMMIT');begun=false;
 }catch(e){if(begun)await c.query('ROLLBACK').catch(()=>{});throw e;}finally{await c.end();}
 await verifyRuntime(secrets);
}
// Explicit recovery of the initial sandbox Owner only, with the server stopped.
async function resetOwner(secrets){
 const c=clientFor(target,secrets.admin);await c.connect();let begun=false;
 try{
 await c.query('BEGIN READ WRITE');begun=true;await identify(c,target);
 const {rows:[lock]}=await c.query('SELECT pg_try_advisory_xact_lock(883740129) locked');expect(lock.locked,'PROVISION_BUSY');
 const {rows:[r]}=await c.query('SELECT array_agg(version ORDER BY version) versions FROM kopra.migrations');expect(exactManifest(r.versions,14),'MANIFEST_MISMATCH');
 const {rows:[activity]}=await c.query("SELECT NOT EXISTS(SELECT FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type='client backend') idle");expect(activity.idle,'SANDBOX_IN_USE');
 await c.query('LOCK TABLE kopra.users, kopra.partners, kopra.journal_entries, kopra.sales IN SHARE ROW EXCLUSIVE MODE');
 const {rows:[state]}=await c.query("SELECT (SELECT count(*)=1 AND bool_and(username='owner' AND role_code='OWNER' AND active) FROM kopra.users) owner_only,NOT EXISTS(SELECT FROM kopra.partners) empty_partners,NOT EXISTS(SELECT FROM kopra.journal_entries) empty_journal,NOT EXISTS(SELECT FROM kopra.sales) empty_sales");
 expect(Object.values(state).every(v=>v===true),'NOT_FRESH_SANDBOX');
 const hash=await hashPassword(secrets.owner);
 const {rows}=await c.query("UPDATE kopra.users SET password_hash=$1 WHERE username='owner' AND role_code='OWNER' AND active RETURNING id,password_hash",[hash]);
 expect(rows.length===1&&await verifyPassword(secrets.owner,rows[0].password_hash),'OWNER_RESET_FAILED');
 await c.query("INSERT INTO kopra.audit_logs(actor_id,action,reference,detail) VALUES($1,'RECOVER_OWNER','V1_SANDBOX_014',jsonb_build_object('initiator','sandbox_postgres_admin'))",[rows[0].id]);
 await c.query('COMMIT');begun=false;
 }catch(e){if(begun)await c.query('ROLLBACK').catch(()=>{});throw e;}finally{await c.end();}
 await verifyRuntime(secrets);
}
async function verifyRuntime(secrets){
 const configs={auth:{db:{...adminConfig(target,secrets.auth),user:target+'_auth'}},ops:{db:{...adminConfig(target,secrets.ops),user:target+'_ops'}}};
 const auth=new pg.Pool(configs.auth.db),ops=new pg.Pool(configs.ops.db);try{await checkGateway(ops,configs.ops);await checkAuthDatabase(auth,{authDb:configs.auth.db});const owner=await lookupUser(auth,'owner');expect(owner?.active===true&&owner.role_code==='OWNER'&&(secrets.owner===undefined||await verifyPassword(secrets.owner,owner.password_hash)),'OWNER_LOGIN_FAILED');}finally{await Promise.allSettled([auth.end(),ops.end()]);}
}
export async function inspect(password){const c=clientFor(target,password);await c.connect();try{await identify(c,target);const {rows:[r]}=await c.query("SELECT to_regclass('kopra.migrations') IS NOT NULL AS manifest_exists");if(!r.manifest_exists)return {target,manifest:[],status:'INCOMPLETE'};const {rows}=await c.query('SELECT version FROM kopra.migrations ORDER BY version');return {target,manifest:rows.map(r=>r.version),status:exactManifest(rows.map(r=>r.version),14)?'MANIFEST_COMPLETE_ONLY':'INCOMPLETE'};}finally{await c.end();}}
async function main(){
 const mode=process.argv[2];expect(process.env.KOPRA_V1_SANDBOX==='I_UNDERSTAND_CANDIDATE_ONLY','OPT_IN_REQUIRED');
 if(mode==='--inspect'){expect(process.argv.length===3&&process.env.KOPRA_V1_ADMIN_PASSWORD,'ADMIN_PASSWORD_REQUIRED');console.log(JSON.stringify(await inspect(process.env.KOPRA_V1_ADMIN_PASSWORD)));return;}
 if(mode==='--rotate-runtime-credentials'){expect(process.argv.length===3,'INVALID_MODE');await rotateRuntime(validateRotationSecrets(process.env));console.log('Sandbox runtime credentials rotated; both restricted connections verified. Owner unchanged.');return;}
 if(mode==='--reset-owner'){expect(process.argv.length===3,'INVALID_MODE');await resetOwner(validateSecrets(process.env));console.log('PASS: Owner password reset and verified through restricted auth role. Runtime credentials unchanged.');return;}
 expect(['--provision-fresh','--initialize-fresh-credentials'].includes(mode),'INVALID_MODE');
 const secrets=validateSecrets(process.env);if(mode==='--provision-fresh'){
 expect(process.argv.length===4,'ABSOLUTE_PSQL_PATH_REQUIRED');const path=process.argv[3];checkPsql(path);const replay=buildProvisionReplay();
 await createFresh(secrets.admin);for(const [name,sql] of Object.entries(replay)){console.log('Replay '+name);runMigration(path,sql,secrets.admin);}
 }else expect(process.argv.length===3,'INVALID_MODE');
 await bootstrap(secrets);await verifyRuntime(secrets);
 console.log('Candidate provisioned; restricted roles and Owner verified. Not a final audit or production activation.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){main().catch(e=>{console.error('STOP: '+(/^[A-Z0-9_]{1,60}$/.test(e?.code??'')?e.code:'PROVISION_FAILED')+'. No automatic reset/drop/retry. Inspect sandbox before continuing.');process.exitCode=1;});}
