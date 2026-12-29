import {createHash} from 'node:crypto';
import {lstat,realpath,readdir,open} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join,resolve,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileProductionSession} from './prepare-kopra-v1-production-database.mjs';
import {assertFinancial,assertManifest} from '../backend/src/build-v1/backup-restore-staging.js';

const runName=/^kopra_restore_12g_[0-9]{14}_[a-f0-9]{12}$/;
const digest=/^[a-f0-9]{64}$/;
const samePath=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
const requireOk=ok=>{if(!ok)throw Error('LOCAL_EVIDENCE_INVALID');};
async function plain(path,directory){
 const s=await lstat(path);
 requireOk(!s.isSymbolicLink()&&(directory?s.isDirectory():s.isFile()&&s.nlink===1));
 requireOk(samePath(await realpath(path),resolve(path)));
 return s;
}
async function readPlain(path,consume){
 const pre=await plain(path,false);
 const fd=await open(path,'r');
 try{
  const s=await fd.stat();
  requireOk(s.isFile()&&s.nlink===1&&s.ino===pre.ino&&s.dev===pre.dev&&s.size===pre.size);
  const result=await consume(fd,s);
  const end=await fd.stat();
  requireOk(end.size===s.size&&end.mtimeMs===s.mtimeMs&&end.ctimeMs===s.ctimeMs);
  const current=await plain(path,false);
  requireOk(current.ino===s.ino&&current.dev===s.dev&&current.size===s.size&&current.mtimeMs===s.mtimeMs&&current.ctimeMs===s.ctimeMs);
  return result;
 }finally{await fd.close();}
}
async function verifyPair(dir,name){
 await plain(dir,true);
 const e=await readPlain(join(dir,'audit-evidence.json'),async(fd,s)=>{
  requireOk(s.size>0&&s.size<=1024*1024);
  return JSON.parse(await fd.readFile('utf8'));
 });
 requireOk(e?.scope==='STAGING_12G_LOGICAL_SAME_CLUSTER_ADMIN_ONLY'&&e.source==='kopra_stage_v1'&&e.target===name&&e.completed===true&&e.productionReady===false&&e.sourceUnchanged===true&&e.restorePrivate===true);
 requireOk(Number.isSafeInteger(e.bytes)&&e.bytes>0&&digest.test(e.sha256)&&typeof e.createdAt==='string'&&Number.isFinite(Date.parse(e.createdAt)));
 assertManifest(e.manifest);assertFinancial(e);
 const tables=Object.entries(e.tables??{});
 requireOk(tables.length===35&&tables.every(([k,v])=>k.startsWith('kopra.')&&typeof v?.count==='string'&&/^\d+$/.test(v.count)&&digest.test(v.sha256)));
 requireOk(e.sequenceCount===27&&e.roleMetadata?.count===14&&digest.test(e.roleMetadata.sha256)&&Object.keys(e.catalog??{}).length>0&&Object.values(e.catalog).every(v=>Number.isSafeInteger(v?.count)&&v.count>=0&&digest.test(v.sha256)));
 const archiveMatches=await readPlain(join(dir,'kopra-v1.dump'),async(fd,s)=>{
  if(s.size!==e.bytes)return false;
  const hash=createHash('sha256');
  for await(const chunk of fd.createReadStream({autoClose:false}))hash.update(chunk);
  return hash.digest('hex')===e.sha256;
 });
 requireOk(archiveMatches);
}

// Local consistency check only; unsigned evidence is not an authorization.
// No file contents, names, hashes, paths or financial values leave this API.
export async function checkLocalBackupEvidence(root){
 requireOk(isAbsolute(root));
 const counts={validLocalRecords:0,incompleteOrInvalidRecords:0};
 try{await plain(root,true);}catch(e){if(e.code==='ENOENT')return counts;throw e;}
 const entries=await readdir(root,{withFileTypes:true});
 for(const entry of entries){
  if(!runName.test(entry.name))continue;
  try{await verifyPair(join(root,entry.name),entry.name);counts.validLocalRecords++;}
  catch{counts.incompleteOrInvalidRecords++;}
 }
 return counts;
}
export async function assessInstallation(root){
 const {sql,migrations}=await compileProductionSession();
 const localBackup=await checkLocalBackupEvidence(root);
 const blockers=[
  ...(localBackup.validLocalRecords===0?['LOGICAL_BACKUP_EVIDENCE_REQUIRED']:[]),
  ...(localBackup.incompleteOrInvalidRecords>0?['PRESERVE_AND_REVIEW_INCOMPLETE_ATTEMPTS']:[]),
  'INDEPENDENT_RECOVERY_REVIEW_REQUIRED','PRODUCTION_INSTALLER_REVIEW_REQUIRED'
 ];
 return {scope:'PRODUCTION_INSTALLATION_GATE_REVIEW_ONLY',migrationCount:migrations.length,
  sourceReviewMatched:true,sessionSha256:createHash('sha256').update(sql).digest('hex'),
  localBackup,independentRecoveryVerified:false,installationAllowed:false,
  databaseExecution:false,productionReady:false,blockers,completed:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length!==2)throw Error('INSTALLATION_REVIEW_ONLY_NO_ARGUMENTS');
  if(process.platform!=='win32')throw Error('WINDOWS_OPERATOR_REQUIRED');
  const profile=process.env.LOCALAPPDATA;
  if(!profile||!samePath(resolve(profile),join(homedir(),'AppData','Local')))throw Error('LOCAL_PROFILE_REVIEW_REQUIRED');
  await plain(profile,true);
  const root=join(profile,'KOPRA-V1-STAGING','backups');
  console.log(JSON.stringify(await assessInstallation(root),null,2));
 }catch(e){
  // Never echo filesystem paths, evidence contents or credentials.
  console.error('STOP: '+(/^[A-Z_0-9]+$/.test(e.message)?e.message:'INSTALLATION_REVIEW_FAILED'));
  process.exitCode=1;
 }
}
