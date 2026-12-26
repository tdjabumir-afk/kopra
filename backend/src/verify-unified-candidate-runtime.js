// Explicit operator CLI; never loaded by index.js or customer-server.js.
import {readFileSync} from 'node:fs';
import {createPool} from './db.js';
import {verifyCandidateRuntime} from './unified-candidate-runtime.js';

try{
 if(process.stdin.isTTY)throw Error('Use sandbox PowerShell launcher');
 const passwords=JSON.parse(readFileSync(0,'utf8'));
 const verified=await verifyCandidateRuntime({passwords,openPool:createPool});
 for(const key of verified)console.log('PASS: '+key);
 console.log('PASS: 5/5 backend PostgreSQL runtime pools (read-only, rollback)');
}catch(e){
 const message=typeof e?.message==='string'&&/^Runtime preflight failed: (read|create|edit|status|auth)$/.test(e.message)?e.message:'Invalid or unavailable runtime configuration';
 console.error('STOP: '+message);
 process.exitCode=1;
}
