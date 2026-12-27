import {createHash,scrypt as scryptCb} from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(scryptCb);
// Request UUID provides salt diversity; include actor, action and account target to
// avoid salt reuse between users. Same validated retry yields the same verifier,
// so the DB's idempotency hash does not depend on a new random salt per retry.
// Plaintext credentials never enter SQL or database idempotency records.
let inflight=0;
export async function hashEmployeePayload(request){
 if(!['v1_create_employee','v1_reset_employee_password'].includes(request.action))return request.payload;
 if(inflight>=2)throw Object.assign(Error('CREDENTIAL_BUSY'),{status:429});
 const target=request.payload.username??request.payload.id;
 const salt=createHash('sha256').update(JSON.stringify(['kopra-v1-employee',request.actorId,request.action,target,request.key])).digest().subarray(0,16);
 inflight++;try{const verifier=await scrypt(request.payload.password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024});return {...request.payload,password:`scrypt-v1$${salt.toString('hex')}$${verifier.toString('hex')}`};}finally{inflight--;}
}
