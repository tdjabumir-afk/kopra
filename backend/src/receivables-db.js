// Candidate only. Not wired into any HTTP server.
import {readTransaction} from './db.js';
import {validId} from './customer-read.js';
import {authorizeReceivables} from './receivables-query.js';
import {adaptReceivables} from './receivables-projection.js';
export const receivablesDatabase='kopra_test_3a5b_20261226';
const role=receivablesDatabase+'_recv_read';
const unavailable=()=>Object.assign(Error('Receivables candidate not ready'),{code:'RECEIVABLES_NOT_READY'});
export async function readReceivables(pool,config,actor,request){
 const actorId=authorizeReceivables(actor);
 const {id,kind}=request;
 const limit=request.limit??50,offset=request.offset??0;
 if(!validId(id)||!['summary','aging','card'].includes(kind)||!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0||offset>100000)throw Object.assign(Error('INVALID_REQUEST'),{status:400});
 const db=config?.db;
 if(db?.host!=='127.0.0.1'||db.port!==5434||db.database!==receivablesDatabase||db.user!==role)throw unavailable();
 return readTransaction(pool,async c=>{
  const {rows:[r]}=await c.query("SELECT current_database() AS db,current_user AS role,session_user AS session_role,inet_server_port() AS port,inet_server_addr()::text AS host,current_setting('server_version_num')::int AS version,current_setting('transaction_read_only') AS ro");
  if(!r||r.db!==receivablesDatabase||r.role!==role||r.session_role!==role||r.port!==5434||!['127.0.0.1','127.0.0.1/32'].includes(r.host)||!Number.isInteger(r.version)||r.version<180000||r.version>=190000||r.ro!=='on')throw unavailable();
  // Runtime role intentionally cannot read the migration table. Require a separately
  // verified manifest/ACL gate before this module is connected to a server.
  const {rows}=await c.query('SELECT kopra.receivables_read($1::bigint,$2::bigint,$3::text,$4::integer,$5::integer) AS result',[actorId,id,kind,limit,offset]);
  if(rows.length!==1)throw unavailable();
  return adaptReceivables({...request,limit,offset},rows[0].result);
 });
}
