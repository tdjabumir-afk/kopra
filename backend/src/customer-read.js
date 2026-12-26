// 3A.4B isolated PostgreSQL candidate adapter; prior 3A.3.7B source retained unchanged.
// Candidate 3A.3.7B adapter; original service unchanged.
// Separate candidate read-only master service; never imported by legacy index.js.
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {readTransaction} from './db.js';
import {customerTarget} from './customer-target.js';

export const masterDatabase='kopra_test_3a4b_20261226';
export function masterReadConfig({masterPassword,authPassword}){
  if(typeof masterPassword!=='string'||typeof authPassword!=='string'||masterPassword.length<16||authPassword.length<16||masterPassword===authPassword)throw Error('Candidate credentials invalid');
  const db={host:'127.0.0.1',port:5434,database:masterDatabase,user:masterDatabase+'_master_read',password:masterPassword};
  return {db,authDb:{...db,user:masterDatabase+'_auth',password:authPassword},http:{host:'127.0.0.1',port:3092}};
}
const kinds=new Set(['PETANI','PENGUMPUL','PEMBELI']);
const maxId=9223372036854775807n;
export const validId=s=>typeof s==='string'&&/^[1-9][0-9]{0,18}$/.test(s)&&BigInt(s)<=maxId;
const invalid=()=>Object.assign(Error('INVALID_QUERY'),{status:400,code:'INVALID_QUERY'});
export function parsePartnerQuery(params){
  for(const key of params.keys())if(!['q','kind','villageId','active','limit','offset'].includes(key)||params.getAll(key).length!==1)throw invalid();
  const rawQ=params.get('q')??'',q=rawQ.trim(),kind=params.get('kind'),villageId=params.get('villageId'),active=params.get('active');
  if(Array.from(rawQ).length>120||/[\x00-\x1f\x7f-\x9f]/u.test(rawQ)||(kind!==null&&!kinds.has(kind))||(villageId!==null&&!validId(villageId))||(active!==null&&!['true','false'].includes(active)))throw invalid();
  const l=params.get('limit')??'50',o=params.get('offset')??'0';
  if(!/^\d{1,3}$/.test(l)||!/^\d{1,6}$/.test(o)||Number(l)<1||Number(l)>100||Number(o)>100000)throw invalid();
  return {q:q||null,kind,villageId,active:active===null?null:active==='true',limit:Number(l),offset:Number(o)};
}
async function masterGate(c,config){
  const target=customerTarget(config.candidate);
  const {rows:[r]}=await c.query("SELECT current_database() AS db,current_user AS role,session_user AS session_role,inet_server_port() AS port,inet_server_addr()::text AS host,current_setting('server_version_num')::int AS version,current_setting('transaction_read_only') AS ro,migrations,passed FROM kopra.v_master_read_security");
  if(!r||config.db.database!==target||config.db.user!==target+'_master_read'||config.db.host!=='127.0.0.1'||config.db.port!==5434||r.db!==target||r.role!==config.db.user||r.session_role!==config.db.user||r.port!==5434||!['127.0.0.1','127.0.0.1/32'].includes(r.host)||!Number.isInteger(r.version)||r.version<180000||r.version>=190000||r.ro!=='on'||r.passed!==true||!Array.isArray(r.migrations)||r.migrations.length!==12||r.migrations.some((v,i)=>v!==i+1))throw Object.assign(Error('Master database gate failed'),{code:'MASTER_NOT_READY'});
}
export const checkMasterDatabase=(pool,config)=>readTransaction(pool,c=>masterGate(c,config));
const publicRow=r=>({id:String(r.id),code:r.code,name:r.name,kind:r.kind,villageId:r.village_id===null?null:String(r.village_id),village:r.village,island:r.island,active:r.active});
const detailRow=r=>({...publicRow(r),creditLimit:String(r.credit_limit),createdAt:r.created_at});
export async function listPartners(pool,config,actor,q){
  return readTransaction(pool,async c=>{
    await masterGate(c,config);
    const {rows}=await c.query('SELECT id,code,name,kind,village_id,village,island,active FROM kopra.master_read_list($1::bigint,$2::text,$3::text,$4::bigint,$5::boolean,$6::int,$7::int) ORDER BY id',[actor,q.q,q.kind,q.villageId,q.active,q.limit,q.offset]);
    return {data:rows.slice(0,q.limit).map(publicRow),page:{limit:q.limit,offset:q.offset,hasMore:rows.length>q.limit}};
  });
}
export async function partnerDetail(pool,config,actor,id){
  return readTransaction(pool,async c=>{
    await masterGate(c,config);
    const {rows}=await c.query('SELECT id,code,name,kind,village_id,village,island,active,credit_limit,created_at FROM kopra.master_read_detail($1::bigint,$2::bigint)',[actor,id]);
    return rows.length?detailRow(rows[0]):null;
  });
}
async function readLogin(req){
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))throw Object.assign(Error('INVALID_LOGIN'),{status:400,code:'INVALID_LOGIN'});
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>4096)throw Object.assign(Error('BODY_TOO_LARGE'),{status:413,code:'BODY_TOO_LARGE'});chunks.push(chunk);}
  let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Object.assign(Error('INVALID_LOGIN'),{status:400,code:'INVALID_LOGIN'});}
  if(!body||Array.isArray(body)||typeof body!=='object')throw Object.assign(Error('INVALID_LOGIN'),{status:400,code:'INVALID_LOGIN'});
  return body;
}
function errorResponse(e){
  const map={400:'INVALID_REQUEST',401:'UNAUTHORIZED',403:'FORBIDDEN',413:'BODY_TOO_LARGE',429:'RATE_LIMIT'};
  if(map[e?.status])return [e.status,map[e.status]];
  if(e?.code==='42501')return [403,'FORBIDDEN'];
  if(e?.code==='22023')return [400,'INVALID_QUERY'];
  return [503,'MASTER_UNAVAILABLE'];
}

export function buildMasterReadServer(pool,config,auth){
  return createServer(async(req,res)=>{
    const requestId=randomUUID();
    const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Request-ID':requestId});res.end(JSON.stringify({...data,requestId}));};
    const reject=(status,code)=>send(status,{ok:false,error:{code}});
    let url;
    try{if(!req.url?.startsWith('/'))throw invalid();url=new URL(req.url,'http://127.0.0.1');if(url.origin!=='http://127.0.0.1')throw invalid();}catch{return reject(400,'INVALID_REQUEST');}
    const path=url.pathname;
    try{
      if(path.startsWith('/api/v1/auth/')){
        const action=path.slice('/api/v1/auth/'.length),method={login:'POST',me:'GET',logout:'POST'}[action];
        if(!['login','me','logout'].includes(action))return reject(404,'NOT_FOUND');
        if(req.method!==method){res.setHeader('Allow',method);return reject(405,'METHOD_NOT_ALLOWED');}
        if(url.search)return reject(400,'INVALID_REQUEST');
        if(action==='login')return send(200,{ok:true,...await auth.login(await readLogin(req))});
        if(action==='me')return send(200,{ok:true,user:await auth.session(req.headers.authorization)});
        auth.logout(req.headers.authorization);return send(200,{ok:true});
      }
      if(req.method!=='GET'){res.setHeader('Allow','GET');return reject(405,'METHOD_NOT_ALLOWED');}
      if(path==='/api/v1/health'&&!url.search){await checkMasterDatabase(pool,config);return send(200,{ok:true,stage:'3A.3.2',mode:'read-only',status:'ready'});}
      if(path!=='/api/v1/partners'&&!path.startsWith('/api/v1/partners/'))return reject(404,'NOT_FOUND');
      const actor=await auth.session(req.headers.authorization);
      if(!['OWNER','ADMIN'].includes(actor.role))return reject(403,'FORBIDDEN');
      if(!validId(actor.id))return reject(401,'UNAUTHORIZED');
      if(path==='/api/v1/partners')return send(200,{ok:true,...await listPartners(pool,config,actor.id,parsePartnerQuery(url.searchParams))});
      const id=path.slice('/api/v1/partners/'.length);
      if(!validId(id)||url.search)throw invalid();
      const r=await partnerDetail(pool,config,actor.id,id);
      return r?send(200,{ok:true,data:r}):reject(404,'NOT_FOUND');
    }catch(e){
      const [status,code]=errorResponse(e);
      return reject(status,code);
    }
  });
}
