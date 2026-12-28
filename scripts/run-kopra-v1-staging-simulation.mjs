import {openSync,closeSync,writeFileSync,realpathSync,lstatSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {runStagingSimulation} from '../backend/src/build-v1/simulation-staging.js';

const root=fileURLToPath(new URL('../',import.meta.url)).replace(/[\\/]$/,'');
const lock=fileURLToPath(new URL('../.git/kopra-stage12g-attempt',import.meta.url));
const fail=code=>{throw Object.assign(Error(code),{code});};
try {
 if(process.platform!=='win32'||root.toLowerCase()!=='d:\\project\\kopra-v1-staging'||realpathSync(root).toLowerCase()!==root.toLowerCase())fail('WRONG_STAGING_CHECKOUT');
 if(process.argv.length!==3||process.argv[2]!=='SIMULATE_STAGING_ONLY'||process.stdin.isTTY)fail('USE_APPROVED_WINDOWS_WRAPPER');
 if(!lstatSync(root+'\\.git').isDirectory()||lstatSync(root+'\\.git').isSymbolicLink())fail('GIT_DIRECTORY_REQUIRED');
 let password='';
 // The wrapper pipes only the local hidden Owner password, not a database secret.
 for await(const chunk of process.stdin){password+=chunk.toString('utf8');if(password.length>256)fail('OWNER_INPUT_FORMAT');}
 password=password.replace(/\r?\n$/,'');
 const result=await runStagingSimulation(password,{
  progress:label=>console.log('PASS '+label),
  beforeWrites:()=>{
   // Permanent evidence marker: a partial or completed write attempt must never auto-replay.
   let fd;
   try{fd=openSync(lock,'wx');writeFileSync(fd,new Date().toISOString()+'\n');}
   catch{fail('EXISTING_OR_UNWRITABLE_ATTEMPT_MARKER');}
   finally{if(fd!==undefined)closeSync(fd);}
  }
 });
 password='';
 console.log(JSON.stringify(result,null,2));
} catch(e){
 console.error('STOP: '+(/^[A-Z][A-Z0-9_]{1,79}$/.test(e?.code??'')?e.code:'STAGING_SIMULATION_FAILED')+'. Preserve staging, do not reset or replay; inspect last PASS and logs.');
 process.exitCode=1;
}
