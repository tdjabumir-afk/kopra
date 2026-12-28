import {createPool} from '../db.js';
import {buildV1Server} from './http-staging.js';
if(process.platform!=='win32'||process.env.KOPRA_STAGE_HTTP_APPROVAL!=='START_STAGING_HTTP_ONLY')throw Error('V1 staging requires explicit opt-in; no production target supported.');
const authPass=process.env.KOPRA_STAGE_AUTH_PASSWORD,opsPass=process.env.KOPRA_STAGE_OPS_PASSWORD;
if(!/^[\x21-\x7e]{16,128}$/.test(authPass??'')||!/^[\x21-\x7e]{16,128}$/.test(opsPass??'')||authPass===opsPass)throw Error('Separate local role credentials required.');
delete process.env.KOPRA_STAGE_AUTH_PASSWORD;delete process.env.KOPRA_STAGE_OPS_PASSWORD;
const db={host:'127.0.0.1',port:5437,ssl:false,database:'kopra_stage_v1'};
const opsConfig={db:{...db,user:db.database+'_ops',password:opsPass}},authConfig={db:{...db,user:db.database+'_auth',password:authPass}};
const opsPool=createPool(opsConfig),authPool=createPool(authConfig);
let server;try{server=await buildV1Server({opsPool,authPool,opsConfig,authConfig});await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(3100,'127.0.0.1',resolve)});console.log('KOPRA staging: http://127.0.0.1:3100');}catch(e){console.error('V1 staging unavailable:',e.code??'STARTUP_GATE_FAILED');await Promise.allSettled([opsPool.end(),authPool.end()]);process.exitCode=1;}
if(server?.listening){let closing=false;const shutdown=()=>{if(closing)return;closing=true;server.close(async()=>{await Promise.allSettled([opsPool.end(),authPool.end()]);});};process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);}
