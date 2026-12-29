import {inspectFinance} from '../backend/src/build-v1/monitor-staging.js';
import {statfs,lstat,readdir,readFile,realpath} from 'node:fs/promises';
import {join} from 'node:path';
const fail=code=>{throw Object.assign(Error(code),{code})};
const plain=async(path,dir)=>{const s=await lstat(path);if(s.isSymbolicLink()||(dir?!s.isDirectory():!s.isFile())||(!dir&&s.nlink!==1))fail('MONITOR_PATH_NOT_PLAIN');return s;};
try{
 if(process.platform!=='win32'||process.cwd().toLowerCase()!=='d:\\project\\kopra-v1-staging'||process.stdin.isTTY||process.argv.length!==2)fail('WRONG_STAGING_CONTEXT');
 let secret='';for await(const chunk of process.stdin){secret+=chunk.toString('utf8');if(secret.length>256)fail('OWNER_INPUT_FORMAT');}
 secret=secret.replace(/\r?\n$/,'');if(!secret)fail('OWNER_INPUT_REQUIRED');
 const finance=await inspectFinance(secret);secret='';
 const root=join(process.env.LOCALAPPDATA,'KOPRA-V1-STAGING'),logs=join(root,'logs'),backups=join(root,'backups');
 for(const p of [root,logs]){await plain(p,true);if((await realpath(p)).toLowerCase()!==p.toLowerCase())fail('MONITOR_PATH_NOT_PLAIN');}
 const day=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
 const log=join(logs,'activity-'+day+'.log');const ls=await plain(log,false);
 if(ls.size<=0||ls.size>10*1024*1024)fail('LOG_SIZE_INVALID');
 const lines=(await readFile(log,'utf8')).split(/\r?\n/);
 const errorCount=lines.filter(s=>/^\[.*?\] \[KOPRA STAGING\] (?:STARTUP_FAILED|POOL_ERROR|[A-Z]+ (?:\/api\/[^ ]+|STATIC|UNKNOWN) (?:500|503|ABORTED) )/.test(s)).length;
 const deniedCount=lines.filter(s=>/^\[.*?\] \[KOPRA STAGING\] [A-Z]+ (?:\/api\/[^ ]+|STATIC|UNKNOWN) (?:401|403|429) /.test(s)).length;
 const fs=await statfs('D:\\',{bigint:true});const freeBytes=fs.bsize*fs.bavail;
 let backupAgeHours=null;
 try{
  await plain(backups,true);if((await realpath(backups)).toLowerCase()!==backups.toLowerCase())fail('MONITOR_PATH_NOT_PLAIN');
  for(const n of await readdir(backups)){
   if(!/^kopra_restore_12g_\d{14}_[a-f0-9]{12}$/.test(n))continue;
   const dir=join(backups,n);await plain(dir,true);
   const ep=join(dir,'audit-evidence.json'),dp=join(dir,'kopra-v1.dump');
   let s;try{s=await plain(ep,false);}catch(e){if(e.code==='ENOENT')continue;throw e;}
   if(s.size>1024*1024)fail('BACKUP_METADATA_SIZE');
   const ev=JSON.parse(await readFile(ep,'utf8')),dump=await plain(dp,false);
   if(ev.scope!=='STAGING_12G_LOGICAL_SAME_CLUSTER_ADMIN_ONLY'||ev.source!=='kopra_stage_v1'||ev.target!==n||ev.completed!==true||ev.sourceUnchanged!==true||ev.restorePrivate!==true||dump.size!==ev.bytes||!/^[a-f0-9]{64}$/.test(ev.sha256))fail('BACKUP_METADATA_INVALID');
   const age=(Date.now()-Date.parse(ev.createdAt))/3600000;if(!Number.isFinite(age)||age<0)fail('BACKUP_TIME_INVALID');
   backupAgeHours=backupAgeHours===null?Math.floor(age):Math.min(backupAgeHours,Math.floor(age));
  }
 }catch(e){if(e.code!=='ENOENT')throw e;}
 const warnings=[];if(freeBytes<10n*1024n**3n)warnings.push('LOW_DISK');if(backupAgeHours===null||backupAgeHours>=24)warnings.push('BACKUP_MISSING_OR_STALE');if(errorCount)warnings.push('REVIEW_SERVER_ERRORS');if(deniedCount)warnings.push('REVIEW_DENIED_REQUESTS');if(ls.size>=9*1024*1024)warnings.push('LOG_NEAR_DAILY_LIMIT');
 console.log(JSON.stringify({...finance,scope:'STAGING_12I_MONITOR_REHEARSAL',freeBytes:freeBytes.toString(),dailyLogBytes:ls.size,dailyServerErrors:errorCount,dailyDeniedRequests:deniedCount,backupAgeHours,backupCheck:'LOCAL_METADATA_AND_SIZE_ONLY',warnings,stage12IComplete:false},null,2));
}catch(e){console.error('STOP: '+(/^[A-Z_0-9]{1,80}$/.test(e.code??'')?e.code:'MONITOR_FAILED')+'. Review KOPRA staging only; no automatic repair.');process.exitCode=1;}
