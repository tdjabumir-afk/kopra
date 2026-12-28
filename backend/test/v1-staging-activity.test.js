import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,readdirSync,rmSync,mkdirSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {EventEmitter} from 'node:events';
import {createActivityLog,classifyRoute,watchRequest} from '../src/build-v1/activity-staging.js';
import {operations} from '../src/build-v1/catalog.js';
import {reads} from '../src/build-v1/read-catalog.js';
const id='12345678-abcd-4321-abcd-123456789abc';
const temp=t=>{const p=mkdtempSync(join(tmpdir(),'kopra-log-test-'));t.after(()=>rmSync(p,{recursive:true,force:true}));return p};
const file=(p,day)=>join(p,'KOPRA-V1-STAGING','logs','activity-'+day+'.log');
const fixed=()=>new Date('2026-12-28T14:30:00.000Z');
test('allowlisted API routes, queries, unknown paths and malicious inputs are classified without data leakage',()=>{
 for(const n of Object.keys(operations))assert.equal(classifyRoute('/api/v1/operations/'+n+'?secret=private'),'/api/v1/operations/'+n);
 for(const n of Object.keys(reads))for(const kind of ['workbench','export'])assert.equal(classifyRoute('/api/v1/'+kind+'/'+n+'?q=secret'),'/api/v1/'+kind+'/'+n);
 assert.equal(classifyRoute('/api/v1/auth/login?password=secret'),'/api/v1/auth/login');
 for(const p of ['/api/v1/operations/private_customer','/secret-token','//example.com/api/v1/health','/\\example.com/api/v1/health','/api/v1/auth/login%0Asecret'])assert.equal(classifyRoute(p),'UNKNOWN');
 assert.equal(classifyRoute('/app.js?token=secret'),'STATIC');
});
test('terminal and daily WIT file contain the same safe events, rotate by WIT date and append after restart',t=>{
 const profileDir=temp(t),lines=[];let clock=fixed();
 const opt={profileDir,writeLine:x=>lines.push(x),now:()=>clock};
 const log=createActivityLog(opt);log.event('STARTING');log.event('ACTIVE');
 log.request({method:'POST',route:'/api/v1/auth/login',status:401,elapsed:12.4,requestId:id,password:'secret',token:'secret'});
 log.request({method:'POST',route:'/api/v1/operations/'+Object.keys(operations)[0],status:201,elapsed:3,requestId:id});
 log.event('POOL_ERROR',{code:'28P01',message:'secret'});
 log.request({method:'secret',route:'/secret',status:'secret',elapsed:NaN,requestId:'secret',errorCode:'secret'});
 assert.equal(readFileSync(file(profileDir,'2026-12-28'),'utf8'),lines.join('\n')+'\n');
 assert.match(lines[0],/2026-12-28T23:30:00.000\+09:00/);
 assert.match(lines[2],/POST \/api\/v1\/auth\/login 401 12ms/);
 assert.match(lines[4],/POOL_ERROR code=28P01/);assert.doesNotMatch(lines.join('\n'),/secret/);
 clock=new Date('2026-12-28T15:00:00.000Z');log.event('STOPPED');createActivityLog(opt).event('STARTING');
 assert.match(readFileSync(file(profileDir,'2026-12-29'),'utf8'),/STOPPED[^]*STARTING/);
});
test('HTTP finish and close record once, aborted response and allowlisted error code stay safe',t=>{
 const profileDir=temp(t),lines=[];const log=createActivityLog({profileDir,writeLine:x=>lines.push(x),now:fixed});
 const req={method:'POST',url:'/api/v1/auth/login?token=hidden',headers:{authorization:'hidden'},body:{password:'hidden'}};
 const res=new EventEmitter();res.statusCode=503;res.writableFinished=true;
 const mark=watchRequest(req,res,id,log);mark({code:'28P01',message:'hidden'});res.emit('finish');res.emit('close');
 const abandoned=new EventEmitter();abandoned.writableFinished=false;
 watchRequest(req,abandoned,id,log);abandoned.emit('close');abandoned.emit('finish');
 assert.equal(lines.length,2);assert.match(lines[0],/503 .*code=28P01/);assert.match(lines[1],/ABORTED/);assert.doesNotMatch(lines.join('\n'),/hidden/);
});
test('file failure and daily cap do not prevent terminal logging',t=>{
 const lines=[],profileDir=temp(t);const log=createActivityLog({profileDir,writeLine:x=>lines.push(x),now:fixed,maxBytes:1});log.event('STARTING');log.event('ACTIVE');
 assert.equal(lines.filter(x=>x.includes('LOG_FILE_UNAVAILABLE_OR_DAILY_LIMIT')).length,1);
 assert.equal(lines.filter(x=>/STARTING|ACTIVE/.test(x)).length,2);
 assert.equal(readFileSync(file(profileDir,'2026-12-28'),'utf8'),'');
});
test('symlinked logging directory is rejected rather than writing outside staging',t=>{
 if(process.platform==='win32')return t.skip('Windows symlink creation may require elevated permissions');
 const profileDir=temp(t),outside=temp(t),lines=[];mkdirSync(join(profileDir,'KOPRA-V1-STAGING'));
 symlinkSync(outside,join(profileDir,'KOPRA-V1-STAGING','logs'),'dir');
 createActivityLog({profileDir,writeLine:x=>lines.push(x),now:fixed}).event('ACTIVE');
 assert.deepEqual(readdirSync(outside),[]);assert.match(lines.join('\n'),/LOG_FILE_UNAVAILABLE/);
});
test('only staging adapters wire the watcher and lifecycle; existing API response remains unchanged',()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
 const h=read('../src/build-v1/http-staging.js'),s=read('../src/build-v1/start-staging.js');
 assert.match(h,/watchRequest\(req,res,requestId,activity\)/);assert.match(h,/catch\(e\)\{markError\(e\)/);
 assert.match(s,/createActivityLog\(\{profileDir:process.env.LOCALAPPDATA\}\)/);
 assert.match(s,/activity.event\('ACTIVE'\)/);assert.match(s,/activity.event\('STARTUP_FAILED',e\)/);
 assert.doesNotMatch(read('../src/build-v1/http.js'),/activity-staging/);
});
