// Input only for the explicit 3A.5C.4A.7 synthetic HTTP audit.
import {buildCandidateConfigs} from './unified-candidate-runtime.js';
import {unifiedCustomerStage} from './customer-target.js';
export function parseUnifiedAuditInput(raw){
 try{
  const input=JSON.parse(raw);
  if(!input||Array.isArray(input)||typeof input!=='object'||typeof input.admin!=='string'||!input.admin)throw Error();
  const {admin,...passwords}=input;
  const configs=buildCandidateConfigs(passwords);
  for(const config of Object.values(configs))config.candidate=unifiedCustomerStage;
  return {adminSecret:admin,passwords,configs};
 }catch{throw Object.assign(Error('INVALID_RUNTIME_INPUT'),{auditLabel:'INVALID_RUNTIME_INPUT'});}
}
