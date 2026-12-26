// 3A.4B isolated PostgreSQL candidate adapter; prior 3A.3.7B source retained unchanged.
// Candidate 3A.3.7B adapter; original service unchanged.
// Isolated candidate edit service; not imported by legacy or 3A.3.2 backend.
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {validId} from './master-read.js';
import {readTransaction} from './db.js';
import {customerTarget} from './customer-target.js';
export const editDatabase='kopra_test_3a4b_20261226';
const role=editDatabase+'_master_edit';
const err=(status,code)=>Object.assign(Error(code),{status,code});
const invalid=()=>err(400,'INVALID_REQUEST');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const controls=/[\x00-\x1f\x7f-\x9f]/u;
export function editConfig({writePassword,authPassword}){
 if([writePassword,authPassword].some(p=>typeof p!=='string'||p.length<16)||writePassword===authPassword)throw Error('Candidate credentials invalid');
 const db={host:'127.0.0.1',port:5434,database:editDatabase,user:role,password:writePassword};
 return {db,authDb:{...db,user:editDatabase+'_auth',password:authPassword},http:{host:'127.0.0.1',port:3094}};
}
export function parseEdit(body,key){
 if(typeof key!=='string'||!uuid.test(key)||!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['expectedVersion','name','villageId','phone','bankAccount','creditLimit'].includes(k))||!validId(body.expectedVersion))throw invalid();
 const patch={};const check=(v,n)=>typeof v==='string'&&Array.from(v).length<=n&&!controls.test(v);
 for(const k of ['name','villageId','phone','bankAccount','creditLimit']){
  if(!Object.hasOwn(body,k))continue;
  const v=body[k];
  if(k==='name'&&(!check(v,160)||!v.trim()))throw invalid();
  if(k==='villageId'&&v!==null&&!validId(v))throw invalid();
  if(k==='phone'&&v!==null&&!check(v,40))throw invalid();
  if(k==='bankAccount'&&v!==null&&!check(v,100))throw invalid();
  if(k==='creditLimit'&&(typeof v!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(v)||BigInt(v)>9223372036854775807n))throw invalid();
  patch[k]=v;
 }
 if(!Object.keys(patch).length)throw invalid();
 return {key:key.toLowerCase(),version:body.expectedVersion,patch};
}
async function gate(c,config,mode){
 const target=customerTarget(config.candidate),role=target+'_master_edit';
 const {rows:[r]}=await c.query("SELECT current_database() AS db,current_user AS role,session_user AS session_role,inet_server_port() AS port,inet_server_addr()::text AS host,current_setting('server_version_num')::int AS version,current_setting('transaction_read_only') AS ro,migrations,passed FROM kopra.v_master_edit_security");
 if(config.db.host!=='127.0.0.1'||config.db.port!==5434||config.db.database!==target||config.db.user!==role||!r||r.db!==target||r.role!==role||r.session_role!==role||r.port!==5434||!['127.0.0.1','127.0.0.1/32'].includes(r.host)||!Number.isInteger(r.version)||r.version<180000||r.version>=190000||r.ro!==mode||r.passed!==true||!Array.isArray(r.migrations)||r.migrations.length!==12||r.migrations.some((n,i)=>n!==i+1))throw Error('Candidate gate failed');
}
export const checkEditDatabase=(pool,cfg)=>readTransaction(pool,c=>gate(c,cfg,'on'));
function publicProfile(d){
 if(!d||!validId(d.id)||!validId(d.version)||typeof d.code!=='string'||typeof d.creditLimit!=='string'||typeof d.hasPhone!=='boolean'||typeof d.hasBankAccount!=='boolean')throw Error('Invalid snapshot');
 return {id:d.id,code:d.code,name:d.name,kind:d.kind,villageId:d.villageId,active:d.active,creditLimit:d.creditLimit,createdAt:d.createdAt,version:d.version,hasPhone:d.hasPhone,hasBankAccount:d.hasBankAccount};
}
export function getProfile(pool,cfg,actor,id){
 return readTransaction(pool,async c=>{
  await gate(c,cfg,'on');
  const {rows:[r]}=await c.query('SELECT kopra.master_edit_snapshot($1::bigint,$2::bigint) AS data',[actor,id]);
  if(r?.data===null)return null;return publicProfile(r?.data);
 });
}
export async function editPartner(pool,cfg,actor,id,p){
 const c=await pool.connect();let begun=false,discard=false;
 try{
  await c.query('BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE');begun=true;
  await gate(c,cfg,'off');
  const {rows:[r]}=await c.query('SELECT kopra.master_edit_partner($1::bigint,$2::bigint,$3::uuid,$4::bigint,$5::jsonb) AS result',[actor,id,p.key,p.version,JSON.stringify(p.patch)]);
  const x=r?.result;
  if(typeof x?.replayed!=='boolean'||typeof x?.changed!=='boolean'||!validId(actor)||x.data?.id!==id)throw Error('Invalid gateway result');
  const result={replayed:x.replayed,changed:x.changed,data:publicProfile(x.data)};
  await c.query('COMMIT');begun=false;return result;
 }catch(e){if(begun){try{await c.query('ROLLBACK')}catch{discard=true}}else discard=true;throw e;}
 finally{c.release(discard);}
}
async function body(req){
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))throw invalid();
 const chunks=[];let n=0;for await(const b of req){n+=b.length;if(n>8192)throw err(413,'BODY_TOO_LARGE');chunks.push(b)}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))}catch{throw invalid()}
}
function responseError(e){
 if([400,401,403,413,429].includes(e?.status))return [e.status,({400:'INVALID_REQUEST',401:'UNAUTHORIZED',403:'FORBIDDEN',413:'BODY_TOO_LARGE',429:'RATE_LIMIT'})[e.status]];
 if(e?.code==='42501')return [403,'FORBIDDEN'];
 if(e?.code==='23505')return [409,'DUPLICATE_OR_REQUEST_CONFLICT'];
 if(e?.code==='40001')return [409,'STALE_VERSION'];
 if(e?.code==='55000')return [409,'INACTIVE_PARTNER'];
 if(e?.code==='P0002')return [404,'NOT_FOUND'];
 if(['23503','23514','22023','22P02','22003'].includes(e?.code))return [400,'INVALID_REQUEST'];
 return [503,'EDIT_UNAVAILABLE'];
}
export function buildEditServer(pool,cfg,auth,{onDiagnostic=()=>{}}={}){
 return createServer(async(req,res)=>{
  const requestId=randomUUID();
  const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Request-ID':requestId});res.end(JSON.stringify({...data,requestId}))};
  const reject=(status,code)=>send(status,{ok:false,error:{code}});
  let endpoint='ROUTING';
  try{
   if(!req.url?.startsWith('/'))throw invalid();
   const url=new URL(req.url,'http://127.0.0.1');
   if(url.origin!=='http://127.0.0.1'||url.search)throw invalid();
   const path=url.pathname;
   if(path==='/api/v1/health'){
    endpoint='HEALTH';
    if(req.method!=='GET'){res.setHeader('Allow','GET');return reject(405,'METHOD_NOT_ALLOWED')}
    await checkEditDatabase(pool,cfg);return send(200,{ok:true,stage:'3A.3.4',mode:'edit-only-candidate'});
   }
   if(['/api/v1/auth/login','/api/v1/auth/me','/api/v1/auth/logout'].includes(path)){
    endpoint=path.endsWith('/login')?'LOGIN':path.endsWith('/me')?'ME':'LOGOUT';
    const method=path.endsWith('/me')?'GET':'POST';
    if(req.method!==method){res.setHeader('Allow',method);return reject(405,'METHOD_NOT_ALLOWED')}
    if(path.endsWith('/login'))return send(200,{ok:true,...await auth.login(await body(req))});
    if(path.endsWith('/me'))return send(200,{ok:true,user:await auth.session(req.headers.authorization)});
    auth.logout(req.headers.authorization);return send(200,{ok:true});
   }
   const m=/^\/api\/v1\/partners\/([^/]+)$/.exec(path);
   if(!m)return reject(404,'NOT_FOUND');
   endpoint=req.method==='GET'?'PROFILE_GET':req.method==='PATCH'?'PROFILE_PATCH':'PROFILE_OTHER';
   const id=m[1];
   if(!validId(id))throw invalid();
   if(!['GET','PATCH'].includes(req.method)){res.setHeader('Allow','GET, PATCH');return reject(405,'METHOD_NOT_ALLOWED')}
   const actor=await auth.session(req.headers.authorization);
   if(!['OWNER','ADMIN'].includes(actor.role))return reject(403,'FORBIDDEN');
   if(!validId(actor.id))return reject(401,'UNAUTHORIZED');
   if(req.method==='GET'){
    const data=await getProfile(pool,cfg,actor.id,id);
    return data?send(200,{ok:true,data}):reject(404,'NOT_FOUND');
   }
   const p=parseEdit(await body(req),req.headers['idempotency-key']);
   const result=await editPartner(pool,cfg,actor.id,id,p);
   return send(200,{ok:true,...result});
  }catch(e){const [status,code]=responseError(e);
   // Candidate runner callback only: fixed route label, status, allowlisted internal code; never message, SQL, request or data.
   const safeCode=typeof e?.code==='string'&&(/^[0-9A-Z]{5}$/.test(e.code)||['INVALID_REQUEST','INVALID_LOGIN','INVALID_CREDENTIALS','UNAUTHORIZED','BODY_TOO_LARGE','LOGIN_RATE_LIMIT','SESSION_LIMIT'].includes(e.code))?e.code:'UNCLASSIFIED';
   try{onDiagnostic({endpoint,status,code:safeCode});}catch{}
   return reject(status,code);
  }
 });
}
