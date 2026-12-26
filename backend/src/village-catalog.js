// 3A.4B candidate-only read gateway. No direct table access and no write operations.
import {readTransaction} from './db.js';
import {customerTarget} from './customer-target.js';
import {validId} from './unified-read.js';
export const villageDatabase='kopra_test_3a4b_20261226';
const invalid=()=>Object.assign(Error('INVALID_QUERY'),{status:400,code:'INVALID_QUERY'});
export function parseVillageQuery(params){
 for(const key of params.keys())if(!['q','limit','offset'].includes(key)||params.getAll(key).length!==1)throw invalid();
 const raw=params.get('q')??'',q=raw.trim(),limit=params.get('limit')??'100',offset=params.get('offset')??'0';
 if(Array.from(raw).length>120||/[\x00-\x1f\x7f-\x9f]/u.test(raw)||!/^\d{1,3}$/.test(limit)||!/^\d{1,6}$/.test(offset)||Number(limit)<1||Number(limit)>100||Number(offset)>100000)throw invalid();
 return {q:q||null,limit:Number(limit),offset:Number(offset)};
}
async function gate(c,config){
 const {rows:[r]}=await c.query("SELECT current_database() AS db,current_user AS role,session_user AS session_role,inet_server_port() AS port,inet_server_addr()::text AS host,current_setting('server_version_num')::int AS version,current_setting('transaction_read_only') AS ro,migrations,passed FROM kopra.v_master_read_security");
 const d=config?.db,target=customerTarget(config?.candidate),role=target+'_master_read';
 if(d?.host!=='127.0.0.1'||d.port!==5434||d.database!==target||d.user!==role||!r||r.db!==target||r.role!==role||r.session_role!==role||r.port!==5434||!['127.0.0.1','127.0.0.1/32'].includes(r.host)||!Number.isInteger(r.version)||r.version<180000||r.version>=190000||r.ro!=='on'||r.passed!==true||!Array.isArray(r.migrations)||r.migrations.length!==12||r.migrations.some((v,i)=>v!==i+1))throw Error('Village candidate gate failed');
}
export const checkVillageDatabase=(pool,config)=>readTransaction(pool,c=>gate(c,config));
export async function listVillages(pool,config,actor,query){
 if(!validId(actor))throw invalid();
 return readTransaction(pool,async c=>{
  await gate(c,config);
  const {rows}=await c.query('SELECT id,name,island FROM kopra.master_read_villages($1::bigint,$2::text,$3::int,$4::int) ORDER BY id',[actor,query.q,query.limit,query.offset]);
  const data=rows.slice(0,query.limit).map(r=>{
   if(typeof r.id!=='string'||!validId(r.id)||typeof r.name!=='string'||typeof r.island!=='string')throw Error('Invalid village catalog result');
   return {id:r.id,name:r.name,island:r.island};
  });
  return {data,page:{limit:query.limit,offset:query.offset,hasMore:rows.length>query.limit}};
 });
}
