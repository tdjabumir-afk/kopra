// Isolated staging simulation API. No import by legacy entrypoints. No connection until builder called.
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {operations,enums} from './catalog.js';
import {reads} from './read-catalog.js';
import {publicFilters} from './read-filters.js';
import {checkGateway,executeOperation,readOperation,readExport} from './gateway-staging.js';
import {createAuth} from '../auth.js';
import {readTransaction} from '../db.js';
import {assertStagingAuth,stagingLookup} from './auth-staging.js';
import {watchRequest} from './activity-staging.js';
const assets=new Map([['/',['index.html','text/html']],['/app.js',['app.js','text/javascript']],['/style.css',['style.css','text/css']],['/weight.js',['weight.js','text/javascript']],['/workbook.js',['workbook.js','text/javascript']],['/report-print.js',['report-print.js','text/javascript']],['/pickers.js',['pickers.js','text/javascript']]]);
const error=(status)=>Object.assign(Error('REQUEST_ERROR'),{status});
async function body(req){if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))throw error(400);const chunks=[];let size=0;for await(const b of req){size+=b.length;if(size>8192)throw error(413);chunks.push(b)}try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))}catch{throw error(400)}}
export async function buildV1Server({opsPool,authPool,opsConfig,authConfig,activity}){
 if(!opsPool||!authPool||opsPool===authPool||authConfig?.db?.host!=='127.0.0.1'||authConfig.db.port!==5437||authConfig.db.database!=='kopra_stage_v1'||authConfig.db.user!=='kopra_stage_v1_auth'||authConfig.db.ssl!==false)throw error(503);
 opsConfig={db:{...opsConfig.db}};authConfig={db:{...authConfig.db}};
 await checkGateway(opsPool,opsConfig);await readTransaction(authPool,assertStagingAuth);
 const auth=createAuth(username=>readTransaction(authPool,c=>stagingLookup(c,username)),{allowTestPassword:true});
 return createServer(async(req,res)=>{const requestId=randomUUID();const markError=watchRequest(req,res,requestId,activity);const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Request-ID':requestId});res.end(JSON.stringify({...data,requestId}))};
 try{if(req.headers.host!=='127.0.0.1:3100'||!req.url?.startsWith('/')||req.url.startsWith('//'))throw error(400);if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)throw error(403);
 const url=new URL(req.url,'http://127.0.0.1');if(url.origin!=='http://127.0.0.1')throw error(400);const path=url.pathname,method=req.method;
 // Chat links may append this exact tracking parameter. Canonicalize only the public landing page.
 if(path==='/'&&method==='GET'&&url.search==='?utm_source=chatgpt.com'){res.writeHead(302,{'Location':'/','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end();}
 if(assets.has(path)){if(method!=='GET'||url.search)throw error(405);const [file,mime]=assets.get(path);const data=await readFile(new URL('../../../frontend/workbench/'+file,import.meta.url));res.writeHead(200,{'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"});return res.end(path==='/'?data.toString('utf8').replace('SANDBOX · KANDIDAT','STAGING · SIMULASI'):data)}
 if(path==='/api/v1/health'){if(method!=='GET'||url.search)throw error(405);await checkGateway(opsPool,opsConfig);await readTransaction(authPool,assertStagingAuth);return send(200,{ok:true,mode:'staging-v1-build'});}
 if(path==='/api/v1/auth/login'){if(method!=='POST'||url.search)throw error(405);return send(200,{ok:true,...await auth.login(await body(req))});}
 if(path==='/api/v1/auth/logout'){if(method!=='POST'||url.search)throw error(405);auth.logout(req.headers.authorization);return send(200,{ok:true});}
 const actor=await auth.session(req.headers.authorization);
 if(path==='/api/v1/workbench'){if(method!=='GET'||url.search)throw error(405);return send(200,{ok:true,user:actor,operations:Object.fromEntries(Object.entries(operations).filter(([,op])=>op.roles.includes(actor.role))),reads:Object.fromEntries(Object.entries(reads).filter(([,r])=>r.roles.includes(actor.role)).map(([n,r])=>[n,{module:r.module,columns:r.columns,filters:publicFilters(n)}])),enums});}
 let match=/^\/api\/v1\/operations\/([a-z][a-z0-9_]*)$/.exec(path);if(match){if(method!=='POST'||url.search)throw error(405);const r=await executeOperation(opsPool,opsConfig,actor,match[1],await body(req),req.headers['idempotency-key']);return send(r.replayed?200:201,{ok:true,...r});}
 match=/^\/api\/v1\/(workbench|export)\/([a-z-]+)$/.exec(path);if(match){if(method!=='GET')throw error(405);const filters=Object.create(null),exporting=match[1]==='export';for(const [k,v] of url.searchParams){if(url.searchParams.getAll(k).length!==1)throw error(400);if(['limit','offset'].includes(k)){if(exporting)throw error(400);}else filters[k]=v;}if(exporting)return send(200,{ok:true,...await readExport(opsPool,opsConfig,actor,match[2],filters)});const values=[url.searchParams.get('limit')??'50',url.searchParams.get('offset')??'0'];if(values.some(v=>!/^\d{1,6}$/.test(v)))throw error(400);return send(200,{ok:true,...await readOperation(opsPool,opsConfig,actor,match[2],...values.map(Number),filters)});}throw error(404);
 }catch(e){markError(e);const codes={42501:403,23505:409,'40001':409,'55000':409,P0001:409,P0002:404,'22023':400,'23514':400,'23503':400,'22P02':400,'22003':400,'22007':400,'22008':400};const status=[400,401,403,404,405,413,429,503].includes(e?.status)?e.status:codes[e?.code]??503;send(status,{ok:false,error:{code:{400:'INVALID_REQUEST',401:'UNAUTHORIZED',403:'FORBIDDEN',404:'NOT_FOUND',405:'METHOD_NOT_ALLOWED',409:'TRANSACTION_CONFLICT',413:e.message==='EXPORT_LIMIT'?'EXPORT_LIMIT':'BODY_TOO_LARGE',429:'RATE_LIMIT',503:'STAGING_UNAVAILABLE'}[status]}});}});
}
