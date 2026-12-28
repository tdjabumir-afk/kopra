// Initial staging credentials only. Never starts HTTP or changes existing users.
import {randomBytes,scryptSync,pbkdf2Sync,createHmac,createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const need=(ok,code)=>{if(!ok)throw Error(code)};
const roles=['api','auth','master_read','master_read_owner','master_create','master_create_owner','master_edit','master_edit_owner','master_status','master_status_owner','recv_read','recv_owner','ops','ops_owner'].map(x=>'kopra_stage_v1_'+x).sort();
const manifest='ARRAY[1,2,3,4,5,6,7,8,9,10,11,12,13,14]';
export function validateSecrets({admin,owner,auth,ops},{allowTestOwner=false}={}){
 need(typeof admin==='string'&&admin.length>0,'ADMIN_PASSWORD_REQUIRED');
 need(typeof owner==='string'&&(allowTestOwner?/^[A-Za-z]{3}$/.test(owner):owner.length>=12&&Buffer.byteLength(owner)<=256),allowTestOwner?'OWNER_TEST_EXACTLY_3_LETTERS':'OWNER_PASSWORD_MIN_12');
 need([auth,ops].every(x=>typeof x==='string'&&/^[\x21-\x7e]{16,128}$/.test(x)),'RUNTIME_PASSWORD_MIN_16_ASCII');
 need(new Set([admin,owner,auth,ops]).size===4,'PASSWORDS_MUST_DIFFER');
}
export function ownerHash(password,salt=randomBytes(16),{allowTestOwner=false}={}){
 need(typeof password==='string'&&(allowTestOwner?/^[A-Za-z]{3}$/.test(password):password.length>=12&&Buffer.byteLength(password)<=256),'INVALID_OWNER_PASSWORD');
 const key=scryptSync(password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 return (allowTestOwner?'scrypt-test-v1$':'scrypt-v1$')+salt.toString('hex')+'$'+key.toString('hex');
}
export function scram(password,salt=randomBytes(16)){
 const salted=pbkdf2Sync(password,salt,4096,32,'sha256');
 const hmac=label=>createHmac('sha256',salted).update(label).digest();
 return 'SCRAM-SHA-256$4096:'+salt.toString('base64')+'$'+createHash('sha256').update(hmac('Client Key')).digest('base64')+':'+hmac('Server Key').toString('base64');
}
const blankTables=['users','partners','journal_entries','journal_lines','purchases','sales','cash_transactions','stock_lots','stock_moves','stock_adjustments','advance_requests','disbursements','receivable_entries','settlements','shipments','payments','expenses','audit_logs','idempotency_keys'];
const identity=`IF current_database()<>'kopra_stage_v1' OR current_user<>'postgres' OR session_user<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5437 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR current_setting('listen_addresses') <> '127.0.0.1'
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 OR lower(replace(current_setting('data_directory'),chr(92),'/')) <> 'd:/project/kopra-staging-pg18'
 OR current_setting('TimeZone') <> 'Asia/Jayapura' OR current_setting('server_encoding') <> 'UTF8'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname=current_user AND rolsuper)
 OR NOT EXISTS(SELECT FROM pg_database d WHERE d.datname=current_database() AND pg_get_userbyid(d.datdba)='postgres'
 AND shobj_description(d.oid,'pg_database')='KOPRA V1 isolated staging; fresh build only'
 AND NOT EXISTS(SELECT FROM aclexplode(COALESCE(d.datacl,acldefault('d',d.datdba))) a WHERE a.grantee=0))
 OR (SELECT array_agg(datname::text ORDER BY datname) FROM pg_database) IS DISTINCT FROM ARRAY['kopra_stage_v1','postgres','template0','template1']
 OR EXISTS(SELECT FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND backend_type='client backend')
 THEN RAISE EXCEPTION 'STAGING_IDENTITY_OR_IDLE_CHECK_FAILED'; END IF;`;
const recon=`(SELECT count(*) FROM kopra.v_reconciliation)<>9 OR EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0)`;
export function bootstrapSql(hash,auth,ops){
 need(/^scrypt-(?:test-)?v1\$[0-9a-f]{32}\$[0-9a-f]{64}$/.test(hash),'INVALID_OWNER_HASH');
 need([auth,ops].every(x=>/^SCRAM-SHA-256\$4096:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/.test(x)),'INVALID_SCRAM');
 return `\\set ON_ERROR_STOP on
BEGIN READ WRITE;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL statement_timeout='30s';
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 ${identity}
 IF NOT pg_try_advisory_xact_lock(883740137) THEN RAISE EXCEPTION 'STAGING_BUSY'; END IF;
 IF (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ${manifest}
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind='r')<>35
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind='S')<>27
 OR (SELECT array_agg(rolname::text ORDER BY rolname) FROM pg_authid WHERE rolname<>'postgres' AND rolname !~ '^pg_') IS DISTINCT FROM ARRAY[${roles.map(x=>"'"+x+"'").join(',')}]
 OR EXISTS(SELECT FROM pg_authid r WHERE r.rolname IN (${roles.map(x=>"'"+x+"'").join(',')}) AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls OR rolpassword IS NOT NULL OR rolcanlogin=(right(rolname,6)='_owner') OR EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid)))
 THEN RAISE EXCEPTION 'STAGING_MANIFEST_OR_ROLES_CHANGED'; END IF;
END $$;
LOCK TABLE ${blankTables.map(t=>'kopra.'+t).join(', ')} IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
 IF ${blankTables.map(t=>'EXISTS(SELECT FROM kopra.'+t+')').join('\n OR ')} OR ${recon}
 THEN RAISE EXCEPTION 'STAGING_NOT_FRESH'; END IF;
END $$;
ALTER ROLE kopra_stage_v1_auth PASSWORD '${auth}';
ALTER ROLE kopra_stage_v1_ops PASSWORD '${ops}';
WITH inserted AS (
 INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES('owner','Pemilik KOPRA (staging)','${hash}','OWNER') RETURNING id
)
INSERT INTO kopra.audit_logs(actor_id,action,reference) SELECT id,'BOOTSTRAP_OWNER','V1_STAGING_014' FROM inserted;
DO $$ BEGIN
 IF (SELECT count(*) FROM kopra.users)<>1 OR NOT EXISTS(SELECT FROM kopra.users WHERE username='owner' AND role_code='OWNER' AND active)
 OR (SELECT count(*) FROM pg_authid WHERE rolname IN ('kopra_stage_v1_auth','kopra_stage_v1_ops') AND rolpassword LIKE 'SCRAM-SHA-256$%')<>2
 OR (SELECT count(*) FROM kopra.audit_logs WHERE action='BOOTSTRAP_OWNER' AND reference='V1_STAGING_014')<>1 OR ${recon}
 THEN RAISE EXCEPTION 'STAGING_BOOTSTRAP_VERIFY_FAILED'; END IF;
END $$;
COMMIT;
SELECT 'STAGING_BOOTSTRAP_COMMITTED';
`;
}
function psql(role,password,sql){
 const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^PG/i.test(k)&&!/^KOPRA_.*PASSWORD$/i.test(k))),PGPASSWORD:password,PGCLIENTENCODING:'UTF8'};
 const r=spawnSync('C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe',['-X','-qAt','--no-password','-v','ON_ERROR_STOP=1','-d','host=127.0.0.1 port=5437 dbname=kopra_stage_v1 user='+role+' sslmode=disable gssencmode=disable connect_timeout=5','-f','-'],{input:sql,encoding:'utf8',env,shell:false,windowsHide:true,timeout:90000,maxBuffer:1024*1024});
 return r.status===0?r.stdout.trim():null;
}
const runtimeIdentity=role=>`current_database()='kopra_stage_v1' AND current_user='${role}' AND session_user='${role}' AND inet_server_port()=5437 AND inet_server_addr()='127.0.0.1'::inet AND current_setting('transaction_read_only')='on' AND current_setting('TimeZone')='Asia/Jayapura' AND EXISTS(SELECT FROM pg_database d WHERE d.datname=current_database() AND shobj_description(d.oid,'pg_database')='KOPRA V1 isolated staging; fresh build only' AND pg_get_userbyid(d.datdba)='postgres')`;
export function verificationSql(hash){
 need(/^scrypt-(?:test-)?v1\$[0-9a-f]{32}\$[0-9a-f]{64}$/.test(hash),'INVALID_OWNER_HASH');
 return {
 auth:`BEGIN READ ONLY; SELECT (${runtimeIdentity('kopra_stage_v1_auth')} AND (SELECT passed FROM kopra.v_auth_security) IS TRUE AND (SELECT count(*) FROM kopra.auth_lookup('owner') WHERE role_code='OWNER' AND active AND password_hash='${hash}')=1); ROLLBACK;`,
 ops:`BEGIN READ ONLY; SELECT (${runtimeIdentity('kopra_stage_v1_ops')} AND (SELECT array_agg(version ORDER BY version) FROM kopra.migrations)=${manifest} AND has_function_privilege(current_user,'kopra.v1_execute(bigint,uuid,text,jsonb)','EXECUTE') AND has_function_privilege(current_user,'kopra.v1_read(bigint,text,integer,integer,jsonb)','EXECUTE') AND NOT has_database_privilege(current_user,current_database(),'CREATE,TEMPORARY') AND NOT has_table_privilege(current_user,'kopra.users','SELECT,INSERT,UPDATE,DELETE')); ROLLBACK;`
 };
}
function main(){
 need(process.argv.length===2&&process.platform==='win32'&&process.env.KOPRA_STAGE_BOOTSTRAP_APPROVAL==='BOOTSTRAP_STAGING_ONLY','USE_APPROVED_WINDOWS_WRAPPER');
 const secrets={admin:process.env.KOPRA_STAGE_ADMIN_PASSWORD,owner:process.env.KOPRA_STAGE_OWNER_PASSWORD,auth:process.env.KOPRA_STAGE_AUTH_PASSWORD,ops:process.env.KOPRA_STAGE_OPS_PASSWORD};
 const testMode=process.env.KOPRA_STAGE_OWNER_TEST_MODE;
 need(testMode===undefined||testMode==='STAGING_TEST_OWNER_ONLY','INVALID_TEST_OWNER_MODE');
 const allowTestOwner=testMode==='STAGING_TEST_OWNER_ONLY';
 validateSecrets(secrets,{allowTestOwner});
 const hash=ownerHash(secrets.owner,undefined,{allowTestOwner}),sql=bootstrapSql(hash,scram(secrets.auth),scram(secrets.ops));
 const r=psql('postgres',secrets.admin,sql);
 need(r==='STAGING_BOOTSTRAP_COMMITTED','BOOTSTRAP_STOP_INSPECT_NO_RETRY');
 console.log('PASS STAGING_BOOTSTRAP_COMMITTED');
 const checks=verificationSql(hash);
 need(psql('kopra_stage_v1_auth',secrets.auth,checks.auth)==='t','AUTH_VERIFY_FAILED_AFTER_COMMIT');
 console.log('PASS STAGING_AUTH_OWNER_LOOKUP');
 need(psql('kopra_stage_v1_ops',secrets.ops,checks.ops)==='t','OPS_VERIFY_FAILED_AFTER_COMMIT');
 console.log('PASS STAGING_OPS_ROLE_LOGIN');
 console.log(JSON.stringify({scope:'STAGING_INITIAL_CREDENTIALS_ONLY',database:'kopra_stage_v1',dbPort:5437,ownerUsername:'owner',ownerTestPassword:allowTestOwner,applicationUsers:1,runtimePasswordsConfigured:2,authLoginVerified:true,opsLoginVerified:true,reconciliation:9,httpStarted:false,productionReady:false,completed:true},null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)try{main()}catch(e){console.error('STOP: '+(/^[A-Z_0-9]+$/.test(e.message)?e.message:'STAGING_BOOTSTRAP_ERROR'));process.exitCode=1}
