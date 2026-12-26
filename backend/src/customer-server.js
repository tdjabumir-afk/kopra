// Candidate-only same-origin UI server, 3A.4B. Never imported by operational index.js.
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {validId,parsePartnerQuery,listPartners,partnerDetail,checkMasterDatabase} from './customer-read.js';
import {parseCreate,createPartner,checkCreateDatabase} from './customer-create.js';
import {parseEdit,getProfile,editPartner,checkEditDatabase} from './customer-edit.js';
import {parseStatus,getStatus,setStatus,checkStatusDatabase} from './customer-status.js';
import {checkAuthDatabase,createAuth,lookupUser} from './auth.js';
import {parseVillageQuery,listVillages,checkVillageDatabase} from './village-catalog.js';
import {serveCustomerAsset} from './customer-assets.js';
import {customerTarget,unifiedCustomerStage} from './customer-target.js';
import {checkUnifiedAuthPool} from './unified-candidate-runtime.js';
import {createOperationalScope} from './operational-scope.js';

const invalid=()=>Object.assign(Error('INVALID_REQUEST'),{status:400});
async function body(req){
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))throw invalid();
 const chunks=[];let n=0;
 for await(const b of req){n+=b.length;if(n>8192)throw Object.assign(Error('BODY_TOO_LARGE'),{status:413});chunks.push(b)}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))}catch{throw invalid()}
}
export async function buildCustomerServer({pools,configs,candidate,now=Date.now,reviewReadOnly=false,operationalScope}){
 if(reviewReadOnly!==false&&(reviewReadOnly!==true||candidate!==unifiedCustomerStage))throw Error("Manual review target rejected");
 if(operationalScope!==undefined&&(reviewReadOnly||candidate!==unifiedCustomerStage))throw Error("Operational target rejected");
 const scope=operationalScope===undefined?null:createOperationalScope(operationalScope);
 const target=customerTarget(candidate);
 const roles={read:'master_read',create:'master_create',edit:'master_edit',status:'master_status',auth:'auth'};
 if(Object.keys(pools??{}).length!==5||Object.keys(configs??{}).length!==5)throw Error('Unified target rejected');
 for(const [k,suffix] of Object.entries(roles)){
  const d=configs[k]?.db;
  if(!pools[k]||configs[k]?.candidate!==candidate||d?.host!=='127.0.0.1'||d.port!==5434||d.database!==target||d.user!==target+'_'+suffix)throw Error('Unified target rejected');
 }
 if(new Set(Object.values(pools)).size!==5)throw Error('Distinct pools required');
 // Snapshot the validated identities so callers cannot retarget a running server.
 pools={...pools};
 configs=Object.fromEntries(Object.entries(configs).map(([key,config])=>[key,{candidate:config.candidate,db:{...config.db}}]));
 const check=async()=>{
  await checkMasterDatabase(pools.read,configs.read);
  await checkVillageDatabase(pools.read,configs.read);
  await checkCreateDatabase(pools.create,configs.create);
  await checkEditDatabase(pools.edit,configs.edit);
  await checkStatusDatabase(pools.status,configs.status);
  if(candidate===unifiedCustomerStage)await checkUnifiedAuthPool(pools.auth,configs.auth);
  else if(!await checkAuthDatabase(pools.auth,{authDb:configs.auth.db}))throw Error('Auth gate failed');
 };
 await check();
 const auth=createAuth(username=>lookupUser(pools.auth,username),{now});
 return createServer(async(req,res)=>{
  const requestId=randomUUID();
  const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Request-ID':requestId});res.end(JSON.stringify({...data,requestId}))};
  const reject=(status,code)=>send(status,{ok:false,error:{code}});
  const allow=(methods)=>{res.setHeader('Allow',methods.join(', '));return reject(405,'METHOD_NOT_ALLOWED')};
  let action='';
  try{
   if(!req.url?.startsWith('/')||!/^127\.0\.0\.1:\d+$/.test(req.headers.host??''))throw invalid();
   if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)return reject(403,'FORBIDDEN');
   const url=new URL(req.url,'http://127.0.0.1');
   if(url.origin!=='http://127.0.0.1')throw invalid();
   const path=url.pathname,m=req.method;
   if(await serveCustomerAsset(path,m,res))return;
   if(url.search&&!(['/api/v1/partners','/api/v1/villages'].includes(path)&&m==='GET'))throw invalid();
   if(path==='/api/v1/health'){
    if(m!=='GET')return allow(['GET']);
    await check();return send(200,{ok:true,stage:candidate??'3A.4B',mode:scope?'unified-customer-operational':reviewReadOnly?'unified-customer-review':candidate===unifiedCustomerStage?'unified-customer-candidate':'customer-candidate',...(scope?{scopeTag:scope.tag}:{})});
   }
   if(['/api/v1/auth/login','/api/v1/auth/me','/api/v1/auth/logout'].includes(path)){
    const method=path.endsWith('/me')?'GET':'POST';
    if(m!==method)return allow([method]);
    if(path.endsWith('/login')){const session=await auth.login(await body(req));if(scope)scope.actor(session.user);return send(200,{ok:true,...session});}
    if(path.endsWith('/me'))return send(200,{ok:true,user:await auth.session(req.headers.authorization)});
    auth.logout(req.headers.authorization);return send(200,{ok:true});
   }
   if(path==='/api/v1/villages'){
    if(m!=='GET')return allow(['GET']);
    const actor=await auth.session(req.headers.authorization);
    if(!['OWNER','ADMIN'].includes(actor.role))return reject(403,'FORBIDDEN');
    if(!validId(actor.id))return reject(401,'UNAUTHORIZED');
    if(scope)scope.actor(actor);
    const q=parseVillageQuery(url.searchParams);if(scope)q.q=scope.tag;
    return send(200,{ok:true,...await listVillages(pools.read,configs.read,actor.id,q)});
   }
   const match=/^\/api\/v1\/partners\/([^/]+)(?:\/(status|profile))?$/.exec(path);
   const collection=path==='/api/v1/partners';
   if(!collection&&!match)return reject(404,'NOT_FOUND');
   const id=match?.[1],sub=match?.[2];
   if(!collection&&!validId(id))throw invalid();
   const methods=collection?['GET','POST']:sub==='profile'?['GET']:['GET','PATCH'];
   if(!methods.includes(m))return allow(methods);
   const actor=await auth.session(req.headers.authorization);
   if(!['OWNER','ADMIN'].includes(actor.role))return reject(403,'FORBIDDEN');
   if(!validId(actor.id))return reject(401,'UNAUTHORIZED');
   if(scope)scope.actor(actor);
   if(reviewReadOnly&&m!=='GET')return reject(403,'FORBIDDEN');
   const a=actor.id,key=req.headers['idempotency-key'];
   if(collection&&m==='GET'){const q=parsePartnerQuery(url.searchParams);if(scope&&!q.q)q.q=scope.tag;return send(200,{ok:true,...await listPartners(pools.read,configs.read,a,q)});}
   if(collection){
    action='create';const p=parseCreate(await body(req),key);if(scope){p.name=scope.name(p.name);scope.village(p.villageId);}
    const r=await createPartner(pools.create,configs.create,a,p);
    return send(r.replayed?200:201,{ok:true,...r});
   }
   if(m==='GET'){
    const data=sub==='status'?await getStatus(pools.status,configs.status,a,id):sub==='profile'?await getProfile(pools.edit,configs.edit,a,id):await partnerDetail(pools.read,configs.read,a,id);
    return data?send(200,{ok:true,data}):reject(404,'NOT_FOUND');
   }
   action=sub==='status'?'status':'edit';
   const p=action==='status'?parseStatus(await body(req),key):parseEdit(await body(req),key);
   if(scope){scope.target(await getProfile(pools.edit,configs.edit,a,id));if(action==='edit'){if(Object.hasOwn(p.patch,'name'))p.patch.name=scope.name(p.patch.name);if(Object.hasOwn(p.patch,'villageId'))scope.village(p.patch.villageId);}}
   const r=action==='status'?await setStatus(pools.status,configs.status,a,id,p):await editPartner(pools.edit,configs.edit,a,id,p);
   return send(200,{ok:true,...r});
  }catch(e){
   const statuses={400:'INVALID_REQUEST',401:'UNAUTHORIZED',403:'FORBIDDEN',413:'BODY_TOO_LARGE',429:'RATE_LIMIT'};
   if(statuses[e?.status])return reject(e.status,statuses[e.status]);
   if(e?.code==='42501')return reject(403,'FORBIDDEN');
   if(e?.code==='23505')return reject(409,'REQUEST_CONFLICT');
   if(e?.code==='40001')return reject(409,'STALE_VERSION');
   if(e?.code==='55000')return reject(409,action==='status'?'OPEN_OBLIGATIONS':'INACTIVE_PARTNER');
   if(e?.code==='P0002')return reject(404,'NOT_FOUND');
   if(['23503','23514','22023','22P02','22003'].includes(e?.code))return reject(400,'INVALID_REQUEST');
   return reject(503,'UNIFIED_UNAVAILABLE');
  }
 });
}
