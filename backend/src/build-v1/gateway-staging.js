import {parseOperation,validId} from './catalog.js';
import {reads} from './read-catalog.js';
import {parseFilters} from './read-filters.js';
import {hashEmployeePayload} from './employee-credential.js';
const dbName='kopra_stage_v1',role=dbName+'_ops';
const unavailable=()=>Object.assign(Error('V1_STAGING_NOT_READY'),{status:503});
const invalid=()=>Object.assign(Error('INVALID_REQUEST'),{status:400});
export function validateConfig(config){const d=config?.db;if(d?.host!=='127.0.0.1'||d.port!==5437||d.database!==dbName||d.user!==role||d.ssl!==false)throw unavailable();}
export async function checkIdentity(c,write){
 const {rows:[r]}=await c.query(`SELECT current_database() AS db,current_user AS role,session_user AS session_role,inet_server_port() AS port,host(inet_server_addr()) AS host,current_setting('server_version_num')::int AS version,current_setting('transaction_read_only') AS ro,current_setting('transaction_isolation') AS isolation,current_setting('TimeZone') AS timezone,current_setting('listen_addresses') AS bind,
 (SELECT shobj_description(d.oid,'pg_database')='KOPRA V1 isolated staging; fresh build only' AND pg_get_userbyid(d.datdba)='postgres' FROM pg_database d WHERE d.datname=current_database()) AS candidate_marker,
 (SELECT count(*)=1 FROM pg_roles WHERE rolname=current_user AND rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit)) AS flags,
 NOT EXISTS(SELECT FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member OR r.oid=m.roleid WHERE r.rolname=current_user) AS no_memberships,
 NOT EXISTS(SELECT FROM pg_namespace n WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND has_schema_privilege(current_user,n.oid,'CREATE')) AS no_schema_create,
 NOT has_database_privilege(current_user,current_database(),'CREATE,TEMPORARY') AS no_db_create,
 NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind IN ('r','p','v','m','f') AND ((c.relname<>'migrations' AND has_any_column_privilege(current_user,c.oid,'SELECT')) OR has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES') OR has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN'))) AS no_table_access,
 NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind='S' AND has_sequence_privilege(current_user,c.oid,'USAGE,SELECT,UPDATE')) AS no_sequences,
 NOT EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='kopra' AND p.oid NOT IN (to_regprocedure('kopra.v1_execute(bigint,uuid,text,jsonb)'),to_regprocedure('kopra.v1_read(bigint,text,integer,integer,jsonb)')) AND has_function_privilege(current_user,p.oid,'EXECUTE')) AS no_other_functions,
 has_function_privilege(current_user,'kopra.v1_execute(bigint,uuid,text,jsonb)','EXECUTE') AND has_function_privilege(current_user,'kopra.v1_read(bigint,text,integer,integer,jsonb)','EXECUTE') AS gateway_access`);
 if(r?.db!==dbName||r.role!==role||r.session_role!==role||r.port!==5437||r.host!=='127.0.0.1'||!Number.isInteger(r.version)||r.version<180000||r.version>=190000||r.ro!==(write?'off':'on')||r.isolation!=='read committed'||r.timezone!=='Asia/Jayapura'||r.bind!=='127.0.0.1'||!['candidate_marker','flags','no_memberships','no_schema_create','no_db_create','no_table_access','no_sequences','no_other_functions','gateway_access'].every(k=>r[k]===true))throw unavailable();
 const {rows}=await c.query('SELECT version FROM kopra.migrations ORDER BY version');if(rows.length!==14||rows.some((x,i)=>x.version!==i+1))throw unavailable();
}
export async function transaction(pool,config,write,fn){validateConfig(config);const c=await pool.connect();let begun=false,discard=false;try{
 await c.query('BEGIN ISOLATION LEVEL READ COMMITTED '+(write?'READ WRITE':'READ ONLY'));begun=true;
 await c.query("SET LOCAL statement_timeout='10s'");await c.query("SET LOCAL lock_timeout='5s'");await checkIdentity(c,write);
 const result=await fn(c);await c.query('COMMIT');return result;
 }catch(e){if(begun){try{await c.query('ROLLBACK')}catch{discard=true}}else discard=true;throw e;}finally{c.release(discard)}}
export const checkGateway=(pool,config)=>transaction(pool,config,false,()=>true);
export async function executeOperation(pool,config,actor,action,payload,key){const q=parseOperation(action,payload,key,actor);validateConfig(config);q.payload=await hashEmployeePayload(q);return transaction(pool,config,true,async c=>{
 const {rows:[r]}=await c.query('SELECT kopra.v1_execute($1::bigint,$2::uuid,$3::text,$4::jsonb) AS result',[q.actorId,q.key,q.action,JSON.stringify(q.payload)]);
 if(!r?.result||typeof r.result.replayed!=='boolean'||!r.result.data)throw unavailable();return r.result;
 });}
async function readPage(pool,config,actor,name,limit,offset,filters,max){if(!Object.hasOwn(reads,name)||!Number.isInteger(limit)||limit<1||limit>max||!Number.isInteger(offset)||offset<0||offset>100000)throw invalid();if(!actor||!validId(actor.id))throw Object.assign(Error('UNAUTHORIZED'),{status:401});if(!reads[name].roles.includes(actor.role))throw Object.assign(Error('FORBIDDEN'),{status:403});
 const parsed=parseFilters(name,filters);
 return transaction(pool,config,false,async c=>{const {rows:[r]}=await c.query('SELECT kopra.v1_read($1::bigint,$2::text,$3::integer,$4::integer,$5::jsonb) AS result',[actor.id,name,limit,offset,JSON.stringify(parsed)]);if(!Array.isArray(r?.result?.data)||typeof r.result.hasMore!=='boolean')throw unavailable();return {...r.result,page:{limit,offset}};});}

export const readOperation=(pool,config,actor,name,limit=50,offset=0,filters={})=>readPage(pool,config,actor,name,limit,offset,filters,100);
export async function readExport(pool,config,actor,name,filters={}){const result=await readPage(pool,config,actor,name,2000,0,filters,2000);if(result.hasMore)throw Object.assign(Error('EXPORT_LIMIT'),{status:413});return {data:result.data,count:result.data.length};}
