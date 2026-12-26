// 3A.4B isolated PostgreSQL candidate adapter; prior 3A.3.7B source retained unchanged.
// Candidate 3A.3.7B adapter; original service unchanged.
// Isolated candidate creation service; not imported by legacy or 3A.3.2 backend.
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {validId} from './master-read.js';
import {readTransaction} from './db.js';
import {customerTarget} from './customer-target.js';
export const createDatabase='kopra_test_3a4b_20261226';
const role=createDatabase+'_master_create';
const err=(status,code)=>Object.assign(Error(code),{status,code});
const invalid=()=>err(400,'INVALID_REQUEST');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const controls=/[\x00-\x1f\x7f-\x9f]/u;
export function createConfig({writePassword,authPassword}){
 if([writePassword,authPassword].some(p=>typeof p!=='string'||p.length<16)||writePassword===authPassword)throw Error('Candidate credentials invalid');
 const db={host:'127.0.0.1',port:5434,database:createDatabase,user:role,password:writePassword};
 return {db,authDb:{...db,user:createDatabase+'_auth',password:authPassword},http:{host:'127.0.0.1',port:3093}};
}
export function parseCreate(body,key){
 if(typeof key!=='string'||!uuid.test(key)||!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['kind','name','villageId','phone','bankAccount','creditLimit'].includes(k)))throw invalid();
 const {kind,name,villageId=null,phone=null,bankAccount=null,creditLimit='0'}=body;
 const check=(v,n)=>v===null||(typeof v==='string'&&Array.from(v).length<=n&&!controls.test(v));
 if(!['PETANI','PENGUMPUL','PEMBELI'].includes(kind)||typeof name!=='string'||!name.trim()||!check(name,160)||!check(phone,40)||!check(bankAccount,100)||(villageId!==null&&!validId(villageId))||typeof creditLimit!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(creditLimit)||BigInt(creditLimit)>9223372036854775807n||(kind!=='PENGUMPUL'&&creditLimit!=='0'))throw invalid();
 return {key:key.toLowerCase(),kind,name:name.trim(),villageId,phone:phone?.trim()||null,bankAccount:bankAccount?.trim()||null,creditLimit};
}
async function gate(c,config,mode){
 const target=customerTarget(config.candidate),role=target+'_master_create';
 const {rows:[r]}=await c.query("SELECT current_database() AS db,current_user AS role,session_user AS session_role,inet_server_port() AS port,inet_server_addr()::text AS host,current_setting('server_version_num')::int AS version,current_setting('transaction_read_only') AS ro,migrations,passed FROM kopra.v_master_create_security");
 if(config.db.host!=='127.0.0.1'||config.db.port!==5434||config.db.database!==target||config.db.user!==role||!r||r.db!==target||r.role!==role||r.session_role!==role||r.port!==5434||!['127.0.0.1','127.0.0.1/32'].includes(r.host)||!Number.isInteger(r.version)||r.version<180000||r.version>=190000||r.ro!==mode||r.passed!==true||!Array.isArray(r.migrations)||r.migrations.length!==12||r.migrations.some((n,i)=>n!==i+1))throw Error('Candidate gate failed');
}
export const checkCreateDatabase=(pool,cfg)=>readTransaction(pool,c=>gate(c,cfg,'on'));
export async function createPartner(pool,cfg,actor,p){
 const c=await pool.connect();let begun=false,discard=false;
 try{
  await c.query('BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE');begun=true;
  await gate(c,cfg,'off');
  const {rows:[r]}=await c.query('SELECT kopra.master_create_partner($1::bigint,$2::uuid,$3::text,$4::text,$5::bigint,$6::text,$7::text,$8::bigint) AS result',[actor,p.key,p.kind,p.name,p.villageId,p.phone,p.bankAccount,p.creditLimit]);
  const x=r?.result,d=x?.data;
  if(typeof x?.replayed!=='boolean'||!d||!validId(d.id)||!validId(actor)||typeof d.code!=='string'||typeof d.creditLimit!=='string')throw Error('Invalid gateway result');
  const result={replayed:x.replayed,data:{id:d.id,code:d.code,name:d.name,kind:d.kind,villageId:d.villageId,active:d.active,creditLimit:d.creditLimit,createdAt:d.createdAt}};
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
 if(['23503','23514','22023','22P02','22003'].includes(e?.code))return [400,'INVALID_REQUEST'];
 return [503,'CREATE_UNAVAILABLE'];
}
export function buildCreateServer(pool,cfg,auth){
 return createServer(async(req,res)=>{
  const requestId=randomUUID();
  const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Request-ID':requestId});res.end(JSON.stringify({...data,requestId}))};
  const reject=(status,code)=>send(status,{ok:false,error:{code}});
  try{
   if(!req.url?.startsWith('/'))throw invalid();
   const url=new URL(req.url,'http://127.0.0.1');
   if(url.origin!=='http://127.0.0.1'||url.search)throw invalid();
   const path=url.pathname;
   if(path==='/api/v1/health'){
    if(req.method!=='GET'){res.setHeader('Allow','GET');return reject(405,'METHOD_NOT_ALLOWED')}
    await checkCreateDatabase(pool,cfg);return send(200,{ok:true,stage:'3A.3.3',mode:'create-only-candidate'});
   }
   if(['/api/v1/auth/login','/api/v1/auth/me','/api/v1/auth/logout'].includes(path)){
    const method=path.endsWith('/me')?'GET':'POST';
    if(req.method!==method){res.setHeader('Allow',method);return reject(405,'METHOD_NOT_ALLOWED')}
    if(path.endsWith('/login'))return send(200,{ok:true,...await auth.login(await body(req))});
    if(path.endsWith('/me'))return send(200,{ok:true,user:await auth.session(req.headers.authorization)});
    auth.logout(req.headers.authorization);return send(200,{ok:true});
   }
   if(path!=='/api/v1/partners')return reject(404,'NOT_FOUND');
   if(req.method!=='POST'){res.setHeader('Allow','POST');return reject(405,'METHOD_NOT_ALLOWED')}
   const actor=await auth.session(req.headers.authorization);
   if(!['OWNER','ADMIN'].includes(actor.role))return reject(403,'FORBIDDEN');
   if(!validId(actor.id))return reject(401,'UNAUTHORIZED');
   const p=parseCreate(await body(req),req.headers['idempotency-key']);
   const result=await createPartner(pool,cfg,actor.id,p);
   return send(result.replayed?200:201,{ok:true,...result});
  }catch(e){const [status,code]=responseError(e);return reject(status,code);}
 });
}
