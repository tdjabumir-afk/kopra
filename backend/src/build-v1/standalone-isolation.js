// 11M: KOPRA-only sandbox audit. No application login, mutation, restore, or external target.
import {assertIdentity,assertManifest,SOURCE} from './backup-restore.js';
import {request} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const stop=code=>Object.assign(Error(code),{auditCode:code});
const need=(ok,code)=>{if(!ok)throw stop(code)};
export const target=Object.freeze({host:'127.0.0.1',port:5434,database:SOURCE,user:'postgres',httpPort:3098});
export const identitySql=`SELECT current_database() db,current_user role,session_user session_role,inet_server_port() port,host(inet_server_addr()) host,current_setting('server_version_num')::int version,lower(replace(current_setting('data_directory'),chr(92),'/')) cluster,(SELECT rolsuper FROM pg_roles WHERE rolname=current_user) superuser,shobj_description(d.oid,'pg_database') marker,pg_get_userbyid(d.datdba) owner,current_setting('transaction_read_only') ro,current_setting('transaction_isolation') isolation FROM pg_database d WHERE datname=current_database()`;
// Inspect only catalogs in the verified KOPRA cluster. Do not connect to other DBs.
export const scopeSql=`SELECT
 NOT EXISTS(SELECT FROM pg_database WHERE datname NOT IN ('postgres','template0','template1') AND datname !~ '^kopra_[a-z0-9_]+$') databases_ok,
 NOT EXISTS(SELECT FROM pg_roles WHERE rolname NOT IN ('postgres') AND rolname !~ '^(pg_|kopra_)[a-z0-9_]+$') roles_ok,
 NOT EXISTS(SELECT FROM pg_namespace WHERE nspname NOT IN ('pg_catalog','information_schema','public','kopra') AND nspname !~ '^pg_(toast|temp_)') schemas_ok,
 NOT EXISTS(SELECT FROM pg_foreign_server) AND NOT EXISTS(SELECT FROM pg_publication) AND NOT EXISTS(SELECT FROM pg_subscription WHERE subdbid=(SELECT oid FROM pg_database WHERE datname=current_database())) AND NOT EXISTS(SELECT FROM pg_event_trigger) external_ok,
 NOT EXISTS(SELECT FROM pg_extension WHERE extname IN ('dblink','postgres_fdw','file_fdw')) extensions_ok,
 NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','f','m','S')) public_data_ok,
 NOT EXISTS(SELECT FROM pg_class WHERE relkind='f') foreign_tables_ok,
 NOT EXISTS(SELECT FROM pg_constraint k JOIN pg_class a ON a.oid=k.conrelid JOIN pg_namespace an ON an.oid=a.relnamespace JOIN pg_class b ON b.oid=k.confrelid JOIN pg_namespace bn ON bn.oid=b.relnamespace WHERE k.contype='f' AND (an.nspname='kopra')<>(bn.nspname='kopra')) cross_schema_fk_ok,
 NOT has_database_privilege('kopra_test_v1_build_auth',current_database(),'CREATE,TEMPORARY') AND NOT has_database_privilege('kopra_test_v1_build_ops',current_database(),'CREATE,TEMPORARY') runtime_db_acl_ok`;
const scopeKeys=['databases_ok','roles_ok','schemas_ok','external_ok','extensions_ok','public_data_ok','foreign_tables_ok','cross_schema_fk_ok','runtime_db_acl_ok'];
const reconNames=['BANK','BERAT_STOK','KARTU_PIUTANG','KAS','NERACA','NILAI_STOK','PIUTANG_KULAKAN','PIUTANG_PEMBELI','UTANG_PEMBELIAN'];
export function validateScope(row){
 for(const key of scopeKeys)need(row?.[key]===true,'SCOPE_'+key.toUpperCase());
}
export function validateReconciliation(rows){
 need(Array.isArray(rows)&&rows.length===reconNames.length&&rows.every((r,i)=>r.check_name===reconNames[i]&&typeof r.difference==='string'&&/^-?0(?:\.0+)?$/.test(r.difference)),'RECONCILIATION_FAILED');
}
export async function inspectDatabase(password,{clientFactory,progress=()=>{}}={}){
 need(typeof password==='string'&&password.length>0,'ADMIN_PASSWORD_REQUIRED');
 if(!clientFactory){const {default:pg}=await import('pg');clientFactory=config=>new pg.Client(config);}
 const c=clientFactory({host:target.host,port:target.port,database:target.database,user:target.user,password,ssl:false,connectionTimeoutMillis:5000,statement_timeout:15000,query_timeout:20000,application_name:'kopra_11m_isolation',options:'-c default_transaction_read_only=on -c search_path=pg_catalog,pg_temp'});
 let begun=false;
 try{
  await c.connect();
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');begun=true;
  const {rows:[identity]}=await c.query(identitySql);
  assertIdentity(identity,SOURCE);
  need(identity.ro==='on'&&identity.isolation==='repeatable read','NOT_READ_ONLY_SNAPSHOT');
  progress('PASS 01 KOPRA_CLUSTER_AND_DATABASE_IDENTITY');
  const {rows:[scope]}=await c.query(scopeSql);validateScope(scope);
  progress('PASS 02 CATALOG_AND_NAMESPACE_ISOLATION');
  const {rows:versions}=await c.query('SELECT version FROM kopra.migrations ORDER BY version');const manifest=versions.map(r=>r.version);assertManifest(manifest);
  progress('PASS 03 MIGRATION_MANIFEST');
  const {rows:recon}=await c.query('SELECT check_name,difference::text FROM kopra.v_reconciliation ORDER BY check_name COLLATE "C"');validateReconciliation(recon);
  await c.query('COMMIT');begun=false;
  progress('PASS 04 FINANCIAL_RECONCILIATION_9_OF_9');
  return {manifest,reconciliation:recon.length,catalogChecks:scopeKeys.length};
 }catch(e){if(begun)await c.query('ROLLBACK').catch(()=>{});throw e;}finally{await c.end().catch(()=>{});}
}
// Only these exact paths on loopback; no redirects, no proxy/env target, no auth or writes.
const paths=new Set(['/api/v1/health','/','/app.js','/api/v1/workbench/dashboard']);
export function localGet(path){
 need(paths.has(path),'INVALID_HTTP_PATH');
 return new Promise((resolve,reject)=>{
  const req=request({host:target.host,port:target.httpPort,path,method:'GET',agent:false,headers:{Host:'127.0.0.1:3098'}},res=>{
   let size=0;const chunks=[];
   res.on('data',chunk=>{size+=chunk.length;if(size>2*1024*1024)res.destroy(stop('HTTP_RESPONSE_LIMIT'));else chunks.push(chunk)});
   res.on('error',reject);res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(chunks)}));
  });
  const timer=setTimeout(()=>req.destroy(stop('HTTP_TIMEOUT')),15000);req.once('close',()=>clearTimeout(timer));req.on('error',reject);req.end();
 });
}
const digest=b=>createHash('sha256').update(b).digest('hex');
const json=r=>{try{return JSON.parse(r.body.toString('utf8'))}catch{throw stop('INVALID_HTTP_JSON')}};
export async function inspectHttp({get=localGet,loadAsset=name=>readFile(new URL('../../../frontend/workbench/'+name,import.meta.url)),progress=()=>{}}={}){
 const health=await get('/api/v1/health');need(health.status===200,'KOPRA_HEALTH_FAILED');const h=json(health);need(h.ok===true&&h.mode==='sandbox-v1-build','WRONG_HTTP_MODE');
 progress('PASS 05 LIVE_RUNTIME_ROLE_GATES');
 for(const [url,name] of [['/','index.html'],['/app.js','app.js']]){
  const a=await get(url);need(a.status===200&&digest(a.body)===digest(await loadAsset(name)),'WORKBENCH_ASSET_MISMATCH');
 }
 progress('PASS 06 WORKBENCH_ASSETS_MATCH_CHECKOUT');
 const denied=await get('/api/v1/workbench/dashboard');need(denied.status===401&&json(denied)?.error?.code==='UNAUTHORIZED','UNAUTHENTICATED_REPORT_NOT_DENIED');
 progress('PASS 07 REPORT_REQUIRES_AUTH');
 return {health:true,assetMatches:2,unauthenticatedReport:401};
}
export async function audit(password,{clientFactory,get,loadAsset,progress=()=>{}}={}){
 const database=await inspectDatabase(password,{clientFactory,progress});
 const http=await inspectHttp({get,loadAsset,progress});
 return {scope:'KOPRA_SANDBOX_READ_ONLY_ISOLATION',target:target.database,dbPort:target.port,httpPort:target.httpPort,...database,...http,completed:true};
}
async function main(){
 need(process.argv.length===2&&process.env.KOPRA_11M_CONFIRM==='KOPRA_SANDBOX_ONLY','OPT_IN_REQUIRED');
 const result=await audit(process.env.KOPRA_11M_ADMIN_PASSWORD,{progress:console.log});console.log(JSON.stringify(result,null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error('STOP: '+(/^[A-Z0-9_]{1,60}$/.test(e?.auditCode??'')?e.auditCode:/^[0-9A-Z]{5}$/.test(e?.code??'')?e.code:'ISOLATION_AUDIT_FAILED')+'. No automatic repair or retry.');process.exitCode=1;});
