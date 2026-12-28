import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
export const testFiles=Object.freeze([
 'v1-audit-preflight.test.js','v1-audit-scenario.test.js','v1-backup-restore.test.js',
 'v1-desktop-export-audit.test.js','v1-desktop-role-policy.test.js','v1-excel-format.test.js',
 'v1-price-format.test.js','v1-report-print.test.js','v1-rupiah-autofill.test.js',
 'v1-standalone-isolation.test.js','v1-workbench-numeric-format.test.js','v1-release-source.test.js'
].map(name=>'backend/test/'+name));
const fail=code=>{throw Error(code);};
const sha=/^[a-f0-9]{40}$/;
export function verifyCheckout({origin,branch,head,originHead,trackedDirty,nodeVersion}){
 if(!/^https:\/\/github\.com\/tdjabumir-afk\/kopra(?:\.git)?$/.test(origin))fail('WRONG_REPOSITORY');
 if(branch!=='build/kopra-v1')fail('WRONG_BRANCH');
 if(!sha.test(head)||head!==originHead)fail('CHECKOUT_NOT_REMOTE_TRACKING_HEAD');
 if(trackedDirty!=='')fail('TRACKED_CHANGES');
 if(!/^v24\./.test(nodeVersion))fail('NODE24_REQUIRED');
 return head;
}
export function verifyTests(output,status){
 const n=key=>Number(output.match(new RegExp('^# '+key+' (\\d+)$','m'))?.[1]??NaN);
 const tests=n('tests'),pass=n('pass'),failed=n('fail'),skipped=n('skipped'),cancelled=n('cancelled'),todo=n('todo');
 if(status!==0||!Number.isSafeInteger(tests)||tests<62||pass!==tests||failed!==0||skipped!==0||cancelled!==0||todo!==0)fail('SOURCE_TESTS_INCOMPLETE');
 return {tests,pass,failed,skipped,cancelled,todo};
}
const call=(cmd,args,options={})=>spawnSync(cmd,args,{cwd:root,encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024,windowsHide:true,...options});
const git=(...args)=>{const r=call('git',args);if(r.status!==0)fail('GIT_CHECK_FAILED');return r.stdout.trim();};
export function main(){
 const head=verifyCheckout({origin:git('remote','get-url','origin'),branch:git('branch','--show-current'),head:git('rev-parse','HEAD'),originHead:git('rev-parse','refs/remotes/origin/build/kopra-v1'),trackedDirty:git('status','--porcelain','--untracked-files=no'),nodeVersion:process.version});
 const lockPath=resolve(root,'backend/package-lock.json');
 const lockBytes=readFileSync(lockPath);
 const tracked=new Set(git('ls-files','-z').split('\0'));
 if(!tracked.has('backend/package-lock.json')||testFiles.some(f=>!tracked.has(f)))fail('RELEASE_FILES_NOT_TRACKED');
 const lock=JSON.parse(lockBytes);
 if(lock.name!=='kopra-backend'||lock.lockfileVersion!==3||lock.packages?.['']?.dependencies?.pg!=='8.16.3')fail('LOCKFILE_UNEXPECTED');
 // Fixed previously reviewed audit test files only; never run migrations/startup or use DB credentials.
 const env={...process.env};for(const key of Object.keys(env)){if(/^(PG|DATABASE_URL$|KOPRA_)/i.test(key))delete env[key];}
 const run=call(process.execPath,['--test','--test-reporter=tap',...testFiles],{env});
 const counts=verifyTests(run.stdout??'',run.status);
 if(git('rev-parse','HEAD')!==head||git('status','--porcelain','--untracked-files=no')!=='')fail('CHECKOUT_CHANGED');
 return {scope:'RELEASE_SOURCE_ONLY_NO_PRODUCTION',checkout:head,node:process.version,lockSha256:createHash('sha256').update(lockBytes).digest('hex'),...counts,status:'SOURCE_PREFLIGHT_PASS',productionReady:false,completed:true};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{console.log(JSON.stringify(main(),null,2));}catch(e){console.error('STOP: '+(/^[A-Z0-9_]+$/.test(e.message)?e.message:'SOURCE_PREFLIGHT_FAILED'));process.exitCode=1;}
}
