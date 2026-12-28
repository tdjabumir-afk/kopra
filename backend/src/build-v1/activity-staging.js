// Staging-only diagnostic logs. Never serialize a request, response, actor, or Error.
import {mkdirSync,lstatSync,openSync,fstatSync,writeSync,closeSync,constants} from 'node:fs';
import {join,isAbsolute} from 'node:path';
import {performance} from 'node:perf_hooks';
import {operations} from './catalog.js';
import {reads} from './read-catalog.js';

const known=new Set(['/api/v1/health','/api/v1/auth/login','/api/v1/auth/logout','/api/v1/workbench',
 ...Object.keys(operations).map(n=>'/api/v1/operations/'+n),
 ...Object.keys(reads).flatMap(n=>['/api/v1/workbench/'+n,'/api/v1/export/'+n])]);
const assets=new Set(['/','/app.js','/style.css','/weight.js','/workbook.js','/report-print.js','/pickers.js']);
const methods=new Set(['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS']);
const lifecycle=new Set(['STARTING','ACTIVE','STARTUP_FAILED','STOPPING','STOPPED','POOL_ERROR']);
const errors=new Set(['28P01','28000','42501','23505','40001','55000','P0001','P0002','22023','23514','23503','22P02','22003','22007','22008','57014','55P03','53300','57P01','3D000','42P01','ECONNREFUSED','ECONNRESET','ETIMEDOUT','EADDRINUSE','KOPRA_AUTH_SECURITY_FAILED']);
const statuses=new Set([200,201,302,400,401,403,404,405,409,413,429,500,503]);
const safeError=e=>errors.has(e?.code)?e.code:undefined;
const plainDir=(path,create=false)=>{
 if(create)try{mkdirSync(path,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e;}
 const st=lstatSync(path);if(!st.isDirectory()||st.isSymbolicLink())throw Error('LOG_PATH_NOT_PLAIN');
};
export function classifyRoute(target){
 if(typeof target!=='string'||!target.startsWith('/')||target.startsWith('//'))return 'UNKNOWN';
 try{
  const u=new URL(target,'http://127.0.0.1');
  if(u.origin!=='http://127.0.0.1')return 'UNKNOWN';
  return known.has(u.pathname)?u.pathname:assets.has(u.pathname)?'STATIC':'UNKNOWN';
 }catch{return 'UNKNOWN';}
}
export function createActivityLog({profileDir,writeLine=line=>console.log(line),now=()=>new Date(),maxBytes=10*1024*1024}={}){
 let warned=false;
 const output=line=>{try{writeLine(line)}catch{}};
 const warn=()=>{if(!warned){warned=true;output('[KOPRA STAGING] LOG_FILE_UNAVAILABLE_OR_DAILY_LIMIT (terminal logging continues)')}};
 const persist=(day,line)=>{
  let fd;
  try{
   if(typeof profileDir!=='string'||!isAbsolute(profileDir))throw Error('LOG_PROFILE_REQUIRED');
   plainDir(profileDir);
   const base=join(profileDir,'KOPRA-V1-STAGING'),dir=join(base,'logs');
   plainDir(base,true);plainDir(dir,true);
   const path=join(dir,'activity-'+day+'.log');
   try{const s=lstatSync(path);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1)throw Error('LOG_FILE_NOT_PLAIN');}
   catch(e){if(e.code!=='ENOENT')throw e;}
   fd=openSync(path,constants.O_WRONLY|constants.O_CREAT|constants.O_APPEND|(constants.O_NOFOLLOW??0),0o600);
   const st=fstatSync(fd),data=Buffer.from(line+'\n','utf8');
   if(!st.isFile()||st.nlink!==1||st.size+data.length>maxBytes)throw Error('LOG_FILE_LIMIT');
   writeSync(fd,data);
  }catch{warn();}
  finally{if(fd!==undefined)try{closeSync(fd)}catch{warn();}}
 };
 const emit=message=>{
  // Papua WIT = UTC+09, independent of the Windows clock's configured timezone.
  const stamp=new Date(now().getTime()+9*3600000).toISOString().replace('Z','+09:00');
  const line='['+stamp+'] [KOPRA STAGING] '+message;
  output(line);persist(stamp.slice(0,10),line);
 };
 return {
  event(name,error){
   if(!lifecycle.has(name))return;
   const code=safeError(error);emit(name+(name==='ACTIVE'?' http=127.0.0.1:3100 db=kopra_stage_v1:5437':'')+(code?' code='+code:''));
  },
  request({method,route,status,elapsed,requestId,aborted=false,errorCode}){
   const m=methods.has(method)?method:'OTHER',r=known.has(route)||route==='STATIC'?route:'UNKNOWN';
   const id=typeof requestId==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(requestId)?requestId:'unavailable';
   const ms=Number.isFinite(elapsed)?Math.max(0,Math.min(86400000,Math.round(elapsed))):0;
   const result=aborted?'ABORTED':statuses.has(status)?String(status):'OTHER_STATUS';
   const code=errors.has(errorCode)?' code='+errorCode:'';
   emit(m+' '+r+' '+result+' '+ms+'ms id='+id+code);
  },
 };
}
export function watchRequest(req,res,requestId,activity){
 if(!activity)return ()=>{};
 const started=performance.now(),method=req.method,route=classifyRoute(req.url);
 let done=false,errorCode;
 const finish=aborted=>{
  if(done)return;done=true;
  try{activity.request({method,route,requestId,status:res.statusCode,elapsed:performance.now()-started,aborted,errorCode})}catch{}
 };
 res.once('finish',()=>finish(false));
 res.once('close',()=>finish(!res.writableFinished));
 return error=>{errorCode=safeError(error);};
}
