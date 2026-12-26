// 3A.5C.4A.10: only the current synthetic session may mutate records.
import {validId} from './customer-read.js';
const denied=()=>Object.assign(Error('FORBIDDEN'),{status:403});
const invalid=()=>Object.assign(Error('INVALID_REQUEST'),{status:400});
export function createOperationalScope({tag,actorId,villageIds}={}){
 if(!/^MS-AUDIT-[a-f0-9]{12}$/.test(tag)||!validId(actorId)||!Array.isArray(villageIds)||villageIds.length!==2||!villageIds.every(validId)||new Set(villageIds).size!==2)throw Error('Invalid operational scope');
 const villages=new Set(villageIds),prefix=tag+' ';
 return Object.freeze({
  tag,
  actor(a){if(a?.id!==actorId||a.role!=='OWNER')throw denied();},
  target(row){if(typeof row?.name!=='string'||!row.name.startsWith(prefix))throw denied();},
  village(id){if(id!==null&&!villages.has(id))throw denied();},
  name(value){
   const v=value.trim();
   if(v.toUpperCase().startsWith('MS-AUDIT-')&&!v.startsWith(prefix)){
    if(v===tag)throw invalid();
    throw denied();
   }
   const name=v.startsWith(prefix)?v:prefix+v;
   if(!name.slice(prefix.length).trim()||Array.from(name).length>160)throw invalid();
   return name;
  }
 });
}
