// Read-only verification of the synthetic browser fixture, via the already guarded admin session.
import {validId} from './customer-read.js';
import {unifiedCustomerDatabase} from './customer-target.js';
const phases=Object.freeze({
 created:['Initial',false,'1',true],
 duplicateRejected:['Initial',false,'1',true],
 edited:['Edited',true,'2',true],
 staleRejected:['Edited',true,'2',true],
 inactive:['Edited',true,'3',false],
 reactivated:['Edited',true,'4',true]
});
export async function verifyBrowserStoredCustomer({query,tag,id,code,village,otherVillage,phase}){
 if(typeof query!=='function'||typeof tag!=='string'||!/^MS-AUDIT-[a-f0-9]{12}$/.test(tag)||
    !validId(id)||!validId(village)||!validId(otherVillage)||village===otherVillage||
    typeof code!=='string'||!code.trim()||!Object.hasOwn(phases,phase))throw Error('BROWSER_PERSISTENCE_TARGET');
 const [suffix,changed,version,active]=phases[phase];
 const name=tag+' Browser '+suffix;
 const sql="SELECT current_database() AS db,current_user AS role,session_user AS session_role,inet_server_port() AS port,inet_server_addr()::text AS host,current_setting('server_version_num')::int AS version_num,current_setting('transaction_read_only') AS ro,id::text AS id,code,name,kind,village_id::text AS village_id,credit_limit::text AS credit_limit,profile_version::text AS profile_version,active FROM kopra.partners WHERE id=$1::bigint AND name=$2::text";
 const {rows}=await query(sql,[id,name]);
 const r=rows[0];
 if(rows.length!==1||r.db!==unifiedCustomerDatabase||r.role!=='postgres'||r.session_role!=='postgres'||r.port!==5434||
    !['127.0.0.1','127.0.0.1/32'].includes(r.host)||!Number.isInteger(r.version_num)||r.version_num<180000||r.version_num>=190000||r.ro!=='on'||
    r.id!==id||r.code!==code||r.name!==name||r.kind!=='PENGUMPUL'||r.village_id!==(changed?otherVillage:village)||
    r.credit_limit!=='9007199254740993'||r.profile_version!==version||r.active!==active)throw Error('BROWSER_PERSISTENCE_MISMATCH');
}
