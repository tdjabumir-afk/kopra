// Candidate-only request parser; no database or server activation.
import {validId} from './customer-read.js';
const invalid=()=>Object.assign(Error('INVALID_REQUEST'),{status:400});
export function parseReceivablesRequest(path,method,params){
 const match=/^\/api\/v1\/partners\/([^/]+)\/receivables\/(summary|aging|card)$/.exec(path);
 if(!match)return null;
 if(method!=='GET')throw Object.assign(Error('METHOD_NOT_ALLOWED'),{status:405});
 const [,id,kind]=match;
 if(!validId(id))throw invalid();
 for(const key of params.keys()){
  if(kind!=='card'||!['limit','offset'].includes(key)||params.getAll(key).length!==1)throw invalid();
 }
 if(kind!=='card')return {id,kind};
 const limit=params.get('limit')??'50',offset=params.get('offset')??'0';
 if(!/^[0-9]{1,3}$/.test(limit)||!/^[0-9]{1,6}$/.test(offset)||Number(limit)<1||Number(limit)>100||Number(offset)>100000)throw invalid();
 return {id,kind,limit:Number(limit),offset:Number(offset)};
}
export function authorizeReceivables(actor){
 if(!actor||!validId(actor.id))throw Object.assign(Error('UNAUTHORIZED'),{status:401});
 if(!['OWNER','ADMIN'].includes(actor.role))throw Object.assign(Error('FORBIDDEN'),{status:403});
 return actor.id;
}
