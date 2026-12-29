// Stage 12G: dedicated staging-only logical restore rehearsal; adapted from verified 11L oracle.
import {createHash,randomBytes} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdir,writeFile,stat,lstat,realpath} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';

export const SOURCE='kopra_stage_v1';
const CLUSTER='d:/project/kopra-staging-pg18', MARKER='KOPRA V1 isolated staging; fresh build only';
const RESTORE_MARKER='KOPRA 12G isolated staging restore; admin review only';
const roles=['api','auth','master_read','master_read_owner','master_create','master_create_owner','master_edit','master_edit_owner','master_status','master_status_owner','recv_read','recv_owner','ops','ops_owner'].map(x=>SOURCE+'_'+x);
const stop=code=>Object.assign(Error(code),{auditCode:code});
const need=(ok,code)=>{if(!ok)throw stop(code);};
// Report known SQLSTATE/OS categories without driver messages or credential details.
export function backupFailureCode(e){
 if(typeof e?.auditCode==='string'&&/^[A-Z][A-Z0-9_]{0,79}$/.test(e.auditCode))return e.auditCode;
 const known={ '28P01':'STAGING_POSTGRES_AUTH_REJECTED','28000':'STAGING_POSTGRES_AUTHORIZATION_REJECTED',
  ECONNREFUSED:'STAGING_POSTGRES_UNREACHABLE',ETIMEDOUT:'STAGING_POSTGRES_UNREACHABLE',
  ERR_MODULE_NOT_FOUND:'BACKUP_DEPENDENCY_MISSING','42501':'STAGING_BACKUP_PERMISSION_REJECTED' };
 return typeof e?.code==='string'&&Object.hasOwn(known,e.code)?known[e.code]:'BACKUP_RESTORE_FAILED';
}
export function parseBackupMode(args,confirmation){
 need(Array.isArray(args)&&(args.length===1||(args.length===2&&args[1]==='--verify-only')),'INVALID_ARGUMENTS');
 const verifyOnly=args.length===2;
 need(confirmation===(verifyOnly?'VERIFY_STAGING_BACKUP_ONLY':'BACKUP_STAGING_ONLY'),'CONFIRMATION_REQUIRED');
 need(typeof args[0]==='string'&&args[0].toLowerCase()==='c:\\program files\\postgresql\\18\\bin','PG_BIN_MISMATCH');
 return verifyOnly;
}
const ident=s=>'"'+String(s).replaceAll('"','""')+'"';
const literal=s=>"'"+String(s).replaceAll("'","''")+"'";
const restorePattern=/^kopra_restore_12g_[0-9]{14}_[a-f0-9]{12}$/;
export function restoreName(now=new Date(),nonce=randomBytes(6).toString('hex')){
 const name='kopra_restore_12g_'+now.toISOString().replace(/\D/g,'').slice(0,14)+'_'+nonce;
 need(restorePattern.test(name),'INVALID_RESTORE_NAME');return name;
}
export function assertIdentity(r,database){
 need(database==='postgres'||database===SOURCE||restorePattern.test(database),'INVALID_TARGET');
 need(r?.db===database&&r.role==='postgres'&&r.session_role==='postgres'&&r.superuser===true&&r.owner==='postgres'&&r.port===5437&&r.host==='127.0.0.1'&&r.version>=180000&&r.version<190000&&r.cluster===CLUSTER,'WRONG_CLUSTER');
 if(database===SOURCE)need(r.marker===MARKER,'WRONG_SOURCE_MARKER');
 if(restorePattern.test(database))need(r.marker===RESTORE_MARKER,'WRONG_RESTORE_MARKER');
}
export function assertManifest(versions){need(Array.isArray(versions)&&versions.length===14&&versions.every((v,i)=>v===i+1),'MANIFEST_MISMATCH');}
const reconNames=['BANK','BERAT_STOK','KARTU_PIUTANG','KAS','NERACA','NILAI_STOK','PIUTANG_KULAKAN','PIUTANG_PEMBELI','UTANG_PEMBELIAN'].sort();
const oracle={cash_balance:'2100000',bank_balance:'9000000',stock_grams:'673000',stock_value:'6258900',kulakan_outstanding:'300000',purchase_payable:'7614000',sale_receivable:'2348000'};
const zero=v=>typeof v==='string'&&/^-?0(?:\.0+)?$/.test(v);
export function assertFinancial(s){
 need(Object.entries(oracle).every(([k,v])=>s.dashboard?.[k]===v),'FIXTURE_BALANCES_DIFFER');
 need(s.fixtureMonth?.revenue==='3348000'&&s.fixtureMonth?.profit==='392900','FIXTURE_MONTH_DIFFER');
 need(Array.isArray(s.reconciliation)&&s.reconciliation.length===9&&JSON.stringify(s.reconciliation.map(r=>r.check_name).sort())===JSON.stringify(reconNames)&&s.reconciliation.every(r=>zero(r.difference)),'RECONCILIATION_FAILED');
 need(s.unbalanced==='0'&&/^[1-9][0-9]*$/.test(s.journalCount??''),'JOURNAL_FAILED');
}
export function compareSnapshots(a,b){
 for(const k of ['manifest','tables','sequences','catalog','roles','dashboard','fixtureMonth','reconciliation','unbalanced','journalCount']){
  need(JSON.stringify(a[k])===JSON.stringify(b[k]),'MISMATCH_'+k.toUpperCase());
 }
 return true;
}
// Commands are fixed, arguments separate (no shell, no restore --clean/--create).
const connArgs=db=>['--host=127.0.0.1','--port=5437','--username=postgres','--no-password','--dbname='+db];
export function dumpArgs(file,snapshot){
 need(isAbsolute(file)&&/^[0-9A-Fa-f-]+$/.test(snapshot),'INVALID_DUMP_INPUT');
 return [...connArgs(SOURCE),'--format=custom','--file='+file,'--snapshot='+snapshot];
}
export function restoreArgs(file,target){
 need(isAbsolute(file)&&restorePattern.test(target),'INVALID_RESTORE_TARGET');
 return [...connArgs(target),'--exit-on-error','--single-transaction',file];
}
export function pgEnvironment(env,password,readOnly=false){
 const safe=Object.fromEntries(Object.entries(env).filter(([k])=>!/^PG/i.test(k)&&!/^KOPRA_.*(?:PASSWORD|SECRET)/i.test(k)));
 return {...safe,PGPASSWORD:password,PGCONNECT_TIMEOUT:'5',PGSSLMODE:'disable',PGCLIENTENCODING:'UTF8',...(readOnly?{PGOPTIONS:'-c default_transaction_read_only=on'}:{})};
}
const config=(database,password)=>({host:'127.0.0.1',port:5437,database,user:'postgres',password,ssl:false,connectionTimeoutMillis:5000,statement_timeout:120000,application_name:'kopra_12g_audit',options:'-c default_transaction_read_only=on -c search_path=pg_catalog,pg_temp -c timezone=UTC'});
async function identity(c,database){
 const {rows:[r]}=await c.query(`SELECT current_database() db,current_user role,session_user session_role,inet_server_port() port,host(inet_server_addr()) host,current_setting('server_version_num')::int version,lower(replace(current_setting('data_directory'),chr(92),'/')) cluster,(SELECT rolsuper FROM pg_roles WHERE rolname=current_user) superuser,shobj_description(d.oid,'pg_database') marker,pg_get_userbyid(d.datdba) owner FROM pg_database d WHERE d.datname=current_database()`);
 assertIdentity(r,database);return r;
}
async function noOtherClients(c,db){
 const {rows:[r]}=await c.query("SELECT count(*)::text n FROM pg_stat_activity WHERE datname=$1 AND backend_type='client backend' AND pid<>pg_backend_pid()",[db]);need(r.n==='0','ACTIVE_CLIENTS_STOP_BACKEND');
}
async function sourceScope(c){
 const {rows:[r]}=await c.query(`SELECT
  NOT EXISTS(SELECT FROM pg_namespace WHERE nspname NOT IN ('pg_catalog','information_schema','public','kopra') AND nspname NOT LIKE 'pg_toast%' AND nspname NOT LIKE 'pg_temp_%') schemas_ok,
  NOT EXISTS(SELECT FROM pg_foreign_server) AND NOT EXISTS(SELECT FROM pg_publication) AND NOT EXISTS(SELECT FROM pg_subscription WHERE subdbid=(SELECT oid FROM pg_database WHERE datname=current_database())) AND NOT EXISTS(SELECT FROM pg_event_trigger) external_ok,
  NOT EXISTS(SELECT FROM pg_largeobject_metadata) large_objects_ok,
  NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('kopra','public') AND c.relkind IN ('p','f','m')) types_ok,
  NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','f','m','S')) public_data_ok`);
 need(Object.values(r).every(x=>x===true),'UNEXPECTED_SOURCE_SCOPE');
}
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
// Catalog fingerprints use definitions, stable names and ACL, not OIDs.
const catalogQueries={
 schemas:"SELECT nspname,pg_get_userbyid(nspowner) owner,nspacl::text acl FROM pg_namespace WHERE nspname IN ('kopra','public') ORDER BY nspname",
 relations:"SELECT n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner) owner,c.relacl::text acl,c.relrowsecurity,c.relforcerowsecurity,c.relpersistence,c.reloptions,CASE WHEN c.relkind='v' THEN pg_get_viewdef(c.oid,false) END definition FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('kopra','public') AND c.relkind IN ('r','v','S') ORDER BY 1,2",
 columns:"SELECT n.nspname,c.relname,a.attname,a.attnum,format_type(a.atttypid,a.atttypmod) type,a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text acl,pg_get_expr(d.adbin,d.adrelid) expression FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum WHERE n.nspname IN ('kopra','public') AND c.relkind IN ('r','v','S') AND a.attnum>0 AND NOT a.attisdropped ORDER BY 1,2,4",
 constraints:"SELECT n.nspname,c.relname,k.conname,k.convalidated,pg_get_constraintdef(k.oid,false) definition FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('kopra','public') ORDER BY 1,2,3",
 indexes:"SELECT n.nspname,c.relname,pg_get_indexdef(c.oid) definition,i.indisvalid,i.indisready FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('kopra','public') ORDER BY 1,2",
 triggers:"SELECT n.nspname,c.relname,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid,false) definition FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('kopra','public') AND NOT t.tgisinternal ORDER BY 1,2,3",
 functions:"SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) args,pg_get_userbyid(p.proowner) owner,p.proacl::text acl,pg_get_functiondef(p.oid) definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('kopra','public') AND p.prokind IN ('f','p','w') ORDER BY 1,2,3",
 sequences:"SELECT n.nspname,c.relname,format_type(s.seqtypid,NULL) type,s.seqstart::text,s.seqincrement::text,s.seqmax::text,s.seqmin::text,s.seqcache::text,s.seqcycle FROM pg_sequence s JOIN pg_class c ON c.oid=s.seqrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('kopra','public') ORDER BY 1,2",
 policies:"SELECT schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies WHERE schemaname IN ('kopra','public') ORDER BY 1,2,3",
 defaults:"SELECT pg_get_userbyid(d.defaclrole) owner,coalesce(n.nspname,'') schema,d.defaclobjtype,d.defaclacl::text acl FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace ORDER BY 1,2,3",
 extensions:"SELECT e.extname,e.extversion,n.nspname,pg_get_userbyid(e.extowner) owner FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace ORDER BY 1",
 types:"SELECT n.nspname,t.typname,t.typtype,pg_get_userbyid(t.typowner) owner,t.typacl::text acl,array(SELECT e.enumlabel FROM pg_enum e WHERE e.enumtypid=t.oid ORDER BY e.enumsortorder) labels FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname IN ('kopra','public') AND t.typtype IN ('e','d') ORDER BY 1,2"
};
// Use a sorted stream of fixed-size SHA-256 row hashes, not raw rows, preserving duplicates.
async function tableFingerprint(c,schema,table){
 const hash=createHash('sha256');let count=0n;
 await c.query(`DECLARE audit_rows NO SCROLL CURSOR FOR SELECT encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') AS digest FROM ${ident(schema)}.${ident(table)} t ORDER BY 1`);
 try{for(;;){const {rows}=await c.query('FETCH FORWARD 500 FROM audit_rows');if(!rows.length)break;for(const r of rows){need(/^[a-f0-9]{64}$/.test(r.digest),'INVALID_ROW_DIGEST');hash.update(r.digest);count++;}}}
 finally{await c.query('CLOSE audit_rows');}
 return {count:count.toString(),sha256:hash.digest('hex')};
}
async function snapshot(c){
 const {rows:versions}=await c.query('SELECT version FROM kopra.migrations ORDER BY version');const manifest=versions.map(r=>r.version);assertManifest(manifest);
 await sourceScope(c);
 const {rows:tables}=await c.query("SELECT n.nspname schema,c.relname name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('kopra','public') AND c.relkind='r' ORDER BY 1,2");
 need(tables.length>0,'NO_TABLES');
 const data={};for(const t of tables)data[t.schema+'.'+t.name]=await tableFingerprint(c,t.schema,t.name);
 const {rows:seqs}=await c.query("SELECT n.nspname schema,c.relname name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('kopra','public') AND c.relkind='S' ORDER BY 1,2");
 const sequences={};for(const s of seqs){const {rows:[state]}=await c.query(`SELECT last_value::text,is_called FROM ${ident(s.schema)}.${ident(s.name)}`);sequences[s.schema+'.'+s.name]=state;}
 const catalog={};for(const [key,sql] of Object.entries(catalogQueries)){const {rows}=await c.query(sql);catalog[key]={count:rows.length,sha256:digest(rows)};}
 const {rows:roleRows}=await c.query("SELECT rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolvaliduntil::text,rolconfig FROM pg_roles WHERE rolname=ANY($1::text[]) ORDER BY rolname",[roles]);
 need(roleRows.length===roles.length,'ROLE_MANIFEST_MISMATCH');
 const {rows:memberships}=await c.query("SELECT a.rolname role,b.rolname member,m.admin_option,m.inherit_option,m.set_option FROM pg_auth_members m JOIN pg_roles a ON a.oid=m.roleid JOIN pg_roles b ON b.oid=m.member WHERE a.rolname=ANY($1::text[]) OR b.rolname=ANY($1::text[]) ORDER BY 1,2",[roles]);
 const {rows:[dashboard]}=await c.query("SELECT "+Object.keys(oracle).map(k=>k+'::text').join(',')+" FROM kopra.v_v1_dashboard");
 const {rows:months}=await c.query("SELECT month::text,revenue::text,profit::text FROM kopra.v_profit_monthly ORDER BY month");
 need(months.length===1&&months[0].month==='2026-12-01','FIXTURE_MONTH_REVIEW_REQUIRED');const fixtureMonth=months[0];
 const {rows:reconciliation}=await c.query('SELECT check_name,difference::text FROM kopra.v_reconciliation ORDER BY check_name');
 const {rows:[j]}=await c.query(`SELECT (SELECT count(*)::text FROM kopra.journal_entries) "journalCount",(SELECT count(*)::text FROM (SELECT e.id FROM kopra.journal_entries e LEFT JOIN kopra.journal_lines l ON l.entry_id=e.id GROUP BY e.id HAVING count(l.entry_id)=0 OR sum(l.debit)<>sum(l.credit)) x) unbalanced`);
 const result={manifest,tables:data,sequences,catalog,roles:{count:roleRows.length,memberships:memberships.length,sha256:digest([roleRows,memberships])},dashboard,fixtureMonth,reconciliation,...j};assertFinancial(result);return result;
}
async function begin(c){await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');}
async function fileHash(path){const h=createHash('sha256');for await(const b of createReadStream(path))h.update(b);return h.digest('hex');}
async function runTool(exe,args,env,code,capture=false){
 return await new Promise((resolve,reject)=>{
  let child,output='',settled=false;const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);error?reject(error):resolve(value);};
  child=spawn(exe,args,{shell:false,windowsHide:true,env,stdio:['ignore',capture?'pipe':'ignore','ignore']});
  const timer=setTimeout(()=>{child.kill();finish(stop(code+'_TIMEOUT'));},30*60*1000);
  if(capture)child.stdout.on('data',b=>{output+=b.toString('utf8');if(output.length>4096){child.kill();finish(stop(code));}});
  child.on('error',()=>finish(stop(code)));child.on('close',status=>status===0?finish(null,output.trim()):finish(stop(code)));
 });
}
async function privateTarget(admin,name,source){
 need(restorePattern.test(name),'INVALID_RESTORE_TARGET');
 await identity(admin,'postgres');
 const {rows:[exists]}=await admin.query('SELECT EXISTS(SELECT FROM pg_database WHERE datname=$1) present',[name]);need(!exists.present,'RESTORE_TARGET_EXISTS');
 await admin.query('SET default_transaction_read_only=off');
 // No connection window for app roles: create disabled, revoke PUBLIC, mark, then enable.
 await admin.query(`CREATE DATABASE ${ident(name)} WITH TEMPLATE template0 OWNER postgres ALLOW_CONNECTIONS false`);
 await admin.query(`REVOKE ALL ON DATABASE ${ident(name)} FROM PUBLIC`);
 await admin.query(`COMMENT ON DATABASE ${ident(name)} IS ${literal(RESTORE_MARKER)}`);
 const {rows:[r]}=await admin.query(`SELECT encoding,datlocprovider,datcollate,datctype,datlocale,daticurules FROM pg_database WHERE datname=$1`,[name]);
 need(JSON.stringify(r)===JSON.stringify(source),'RESTORE_LOCALE_DIFFERS');
 await admin.query(`ALTER DATABASE ${ident(name)} ALLOW_CONNECTIONS true`);
}
async function checkTargetAccess(c,name){
 const {rows:[r]}=await c.query(`SELECT NOT EXISTS(SELECT FROM pg_roles WHERE NOT rolsuper AND has_database_privilege(oid,$1::text,'CONNECT')) private`,[name]);need(r.private===true,'RESTORE_ACCESS_NOT_PRIVATE');
}
export async function runAudit({password,bin,localAppData,progress=console.log,verifyOnly=false}){
 need(typeof verifyOnly==='boolean','INVALID_BACKUP_MODE');
 need(process.platform==='win32','WINDOWS_STAGING_ONLY');
 need(typeof password==='string'&&password.length>0,'ADMIN_PASSWORD_REQUIRED');
 need(isAbsolute(bin)&&isAbsolute(localAppData),'ABSOLUTE_PATH_REQUIRED');
 const dump=join(bin,'pg_dump.exe'),restore=join(bin,'pg_restore.exe');
 const env=pgEnvironment(process.env,password);
 for(const [exe,label] of [[dump,'pg_dump'],[restore,'pg_restore']]){
  const version=await runTool(exe,['--version'],pgEnvironment(process.env,''),'TOOL_VERSION_FAILED',true);
  need(version.startsWith(label+' (PostgreSQL) 18.'),'PG18_TOOLS_REQUIRED');
 }
 const {default:pg}=await import('pg');
 const target=restoreName();progress(verifyOnly?'CHECK STAGING_BACKUP_READ_ONLY':'RUN '+target+' (local profile backup only)');const source=new pg.Client(config(SOURCE,password)),admin=new pg.Client(config('postgres',password)),copy=new pg.Client(config(target,password));
 let openSource=false,openAdmin=false,openCopy=false;
 const root=join(localAppData,'KOPRA-V1-STAGING','backups'),directory=join(root,target),archive=join(directory,'kopra-v1.dump');
 const info=await lstat(root);need(info.isDirectory()&&!info.isSymbolicLink()&&(await realpath(root)).toLowerCase()===root.toLowerCase(),'BACKUP_ROOT_NOT_PLAIN');
 try{
  progress('CHECK SOURCE_AUTH_AND_IDENTITY');
  await source.connect();openSource=true;await identity(source,SOURCE);await noOtherClients(source,SOURCE);
  progress('CHECK ADMIN_AUTH_AND_CATALOG');
  await admin.connect();openAdmin=true;await identity(admin,'postgres');
  const {rows:dbs}=await admin.query('SELECT datname FROM pg_database ORDER BY datname');
  need(JSON.stringify(dbs.map(r=>r.datname))===JSON.stringify(['kopra_stage_v1','postgres','template0','template1']),'UNEXPECTED_DATABASE_CATALOG_REVIEW_REQUIRED');
  const lock=await admin.query('SELECT pg_try_advisory_lock(883740120) locked');need(lock.rows[0].locked,'AUDIT_BUSY');
  const {rows:[locale]}=await admin.query('SELECT encoding,datlocprovider,datcollate,datctype,datlocale,daticurules FROM pg_database WHERE datname=$1',[SOURCE]);
  need(locale,'SOURCE_NOT_FOUND');
  progress('CHECK SOURCE_READ_ONLY_SNAPSHOT');
  await begin(source);
  const exp=verifyOnly?null:(await source.query('SELECT pg_export_snapshot() snapshot')).rows[0];
  const before=await snapshot(source);progress('PASS 01 SOURCE_IDENTITY_MANIFEST_ORACLE');
  if(verifyOnly){
   await source.query('ROLLBACK');await noOtherClients(source,SOURCE);
   return {scope:'STAGING_12G_BACKUP_PREFLIGHT_READ_ONLY',adminAuthenticated:true,sourceIdentityVerified:true,
    manifest:before.manifest,reconciliation:9,unbalanced:before.unbalanced,backupCompleted:false,
    restoreCompleted:false,productionReady:false,completed:true};
  }
  await mkdir(directory); // exclusive run directory, inherited reviewed local profile ACL; never overwrite
  await runTool(dump,dumpArgs(archive,exp.snapshot),pgEnvironment(process.env,password,true),'PG_DUMP_FAILED');
  const bytes=(await stat(archive)).size;need(bytes>0,'EMPTY_ARCHIVE');const sha256=await fileHash(archive);
  await source.query('ROLLBACK');await noOtherClients(source,SOURCE);await begin(source);const afterDump=await snapshot(source);compareSnapshots(before,afterDump);await source.query('ROLLBACK');
  progress('PASS 02 DUMP_SHA256_SOURCE_UNCHANGED');
  await privateTarget(admin,target,locale);
  await copy.connect();openCopy=true;await identity(copy,target);await checkTargetAccess(copy,target);await copy.end();openCopy=false;
  need(await fileHash(archive)===sha256,'ARCHIVE_CHANGED');
  await runTool(restore,restoreArgs(archive,target),env,'PG_RESTORE_FAILED');
  progress('PASS 03 RESTORE_NEW_PRIVATE_DB');
  const restored=new pg.Client(config(target,password));try{
   await restored.connect();await identity(restored,target);await checkTargetAccess(restored,target);await begin(restored);const after=await snapshot(restored);compareSnapshots(before,after);await restored.query('ROLLBACK');
   progress('PASS 04 TABLES_SEQUENCES_CATALOG_ROLE_METADATA');
   progress('PASS 05 FINANCIAL_RECONCILIATION_9_OF_9');
  }finally{await restored.end();}
  await noOtherClients(source,SOURCE);await begin(source);compareSnapshots(before,await snapshot(source));await source.query('ROLLBACK');
  need(await fileHash(archive)===sha256,'ARCHIVE_CHANGED');
  const evidence={scope:'STAGING_12G_LOGICAL_SAME_CLUSTER_ADMIN_ONLY',source:SOURCE,target,bytes,sha256,createdAt:new Date().toISOString(),manifest:before.manifest,tables:before.tables,sequenceCount:Object.keys(before.sequences).length,catalog:before.catalog,roleMetadata:before.roles,dashboard:before.dashboard,fixtureMonth:before.fixtureMonth,reconciliation:before.reconciliation,unbalanced:before.unbalanced,journalCount:before.journalCount,sourceUnchanged:true,restorePrivate:true,completed:true,productionReady:false};
  await writeFile(join(directory,'audit-evidence.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx'});
  progress('PASS 06 SOURCE_PRESERVED_ARCHIVE_VERIFIED');
  return {scope:evidence.scope,source:SOURCE,target,bytes,sha256,manifest:evidence.manifest,tableCount:Object.keys(before.tables).length,sequenceCount:evidence.sequenceCount,catalogCategories:Object.keys(before.catalog).length,roleCount:before.roles.count,reconciliation:9,unbalanced:before.unbalanced,sourceUnchanged:true,restorePrivate:true,completed:true,productionReady:false};
 }finally{
  if(openCopy)await copy.end().catch(()=>{});
  if(openSource)await source.end().catch(()=>{});
  if(openAdmin)await admin.end().catch(()=>{});
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const verifyOnly=parseBackupMode(process.argv.slice(2),process.env.KOPRA_STAGE_BACKUP_CONFIRM);
  need(process.cwd().toLowerCase()==='d:\\project\\kopra-v1-staging','WRONG_STAGING_CHECKOUT');
  const result=await runAudit({password:process.env.KOPRA_STAGE_BACKUP_PASSWORD,bin:process.argv[2],localAppData:process.env.LOCALAPPDATA,verifyOnly});console.log(JSON.stringify(result,null,2));
 }catch(e){console.error('STOP: '+backupFailureCode(e)+'. Preserve archive/target; do not reset, drop or retry blindly.');process.exitCode=1;}
}
