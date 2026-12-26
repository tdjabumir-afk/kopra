// 3A.5C.4A.9: bounded, local, read-only review lifecycle.
import {existsSync} from 'node:fs';
import {isAbsolute,basename} from 'node:path';
import {parseUnifiedAuditInput} from './unified-customer-audit-config.js';

export const reviewPort=3097;
export function parseReviewInput(raw,stopFile){
 if(typeof stopFile!=='string'||!isAbsolute(stopFile)||basename(stopFile)!=='stop'||existsSync(stopFile))throw Error('Invalid review stop path');
 const input=JSON.parse(raw);
 if(!input||Array.isArray(input)||typeof input!=='object')throw Error('Invalid review input');
 const {reviewPassword,...credentials}=input;
 if(typeof reviewPassword!=='string'||reviewPassword.length<12||Buffer.byteLength(reviewPassword)>256||
    Object.values(credentials).includes(reviewPassword))throw Error('Invalid review password');
 return {...parseUnifiedAuditInput(JSON.stringify(credentials)),reviewPassword};
}
export function waitForReviewStop(stopFile,{duration=30*60*1000,interval=500,exists=existsSync,signals=process}={}){
 return new Promise(resolve=>{
  let timer,deadline;
  const finish=reason=>{
   clearInterval(timer);clearTimeout(deadline);
   signals.removeListener('SIGINT',onSignal);signals.removeListener('SIGTERM',onSignal);
   resolve(reason);
  };
  const onSignal=()=>finish('signal');
  signals.on('SIGINT',onSignal);signals.on('SIGTERM',onSignal);
  timer=setInterval(()=>{if(exists(stopFile))finish('stop file');},interval);
  deadline=setTimeout(()=>finish('time limit'),duration);
  if(exists(stopFile))finish('stop file');
 });
}
