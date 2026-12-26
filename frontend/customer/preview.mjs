// Demo only. In-memory synthetic fixtures, no PostgreSQL connections or persistent data.
// Existing backend validators are reused; createPool is never called.
import {createServer} from 'node:http';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {parsePartnerQuery,validId} from '../../backend/src/unified-read.js';
import {parseCreate} from '../../backend/src/unified-create.js';
import {parseEdit} from '../../backend/src/unified-edit.js';
import {parseStatus} from '../../backend/src/partner-status.js';
import {parseVillageQuery} from '../../backend/src/village-catalog.js';

const PREVIEW_PORT=3096;
const assets=new Map([['/',['index.html','text/html; charset=utf-8']],['/index.html',['index.html','text/html; charset=utf-8']],['/style.css',['style.css','text/css; charset=utf-8']],['/app.mjs',['app.mjs','text/javascript; charset=utf-8']],['/client.mjs',['client.mjs','text/javascript; charset=utf-8']]]);
assets.set('/receivables-preview.html',['receivables-preview.html','text/html; charset=utf-8']);
assets.set('/receivables-preview.css',['receivables-preview.css','text/css; charset=utf-8']);
assets.set('/receivables-preview.js',['receivables-preview.js','text/javascript; charset=utf-8']);
const kinds={PETANI:'PTN',PENGUMPUL:'PGL',PEMBELI:'PBL'};
const villages={'1':['Marlasi','Aru'],'2':['Kompani','Aru'],'3':['Batu Goyang','Aru']};
const user={id:'1',username:'demo',name:'Admin Demo',role:'ADMIN'};
function seed(){
 const names=['Mitra Contoh Marlasi','Pengumpul Contoh Kompani','Pembeli Contoh Dobo','Mitra Contoh Batu Goyang','Pengumpul Contoh Aru','Petani Contoh A','Petani Contoh B','Pengumpul Contoh B','Pembeli Contoh B','Petani Contoh C','Mitra Contoh Nonaktif','Petani Contoh D'];
 return new Map(names.map((name,i)=>{
  const id=String(i+1),kind=i===2||i===8?'PEMBELI':[1,4,7].includes(i)?'PENGUMPUL':'PETANI';
  return [id,{id,code:kinds[kind]+'-'+id.padStart(5,'0'),name,kind,villageId:i===2?null:String(i%3+1),active:i!==10,version:'1',creditLimit:kind==='PENGUMPUL'?(i===1?'9007199254740993':'5000000'):'0',phone:i===1?'fixture':null,bankAccount:i===1?'fixture':null,createdAt:'2026-12-26T00:00:00.000Z',obligation:i===1}];
 }));
}
const row=d=>({id:d.id,code:d.code,name:d.name,kind:d.kind,villageId:d.villageId,village:villages[d.villageId]?.[0]??null,island:villages[d.villageId]?.[1]??null,active:d.active});
const detail=d=>({...row(d),creditLimit:d.creditLimit,createdAt:d.createdAt});
const profile=d=>({id:d.id,code:d.code,name:d.name,kind:d.kind,villageId:d.villageId,active:d.active,creditLimit:d.creditLimit,createdAt:d.createdAt,version:d.version,hasPhone:!!d.phone,hasBankAccount:!!d.bankAccount});
const status=d=>({id:d.id,code:d.code,name:d.name,kind:d.kind,active:d.active,version:d.version});
const normalize=s=>s.trim().replace(/\s+/g,' ').toLowerCase();
const err=(httpStatus,code)=>{throw Object.assign(Error(code),{httpStatus,code});};
async function jsonBody(req){
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))err(400,'INVALID_REQUEST');
 const chunks=[];let size=0;
 for await(const chunk of req){size+=chunk.length;if(size>8192)err(413,'BODY_TOO_LARGE');chunks.push(chunk);}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{err(400,'INVALID_REQUEST');}
}
export function createPreviewServer(){
 const data=seed(),sessions=new Set(),requests=new Map();let next=13;
 return createServer(async(req,res)=>{
  const send=(httpStatus,value)=>{res.writeHead(httpStatus,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify({...value,requestId:randomUUID()}));};
  const reject=(httpStatus,code)=>send(httpStatus,{ok:false,error:{code}});
  try{
   if(!req.url?.startsWith('/')||!/^127\.0\.0\.1:\d+$/.test(req.headers.host??''))return reject(400,'INVALID_REQUEST');
   const origin='http://'+req.headers.host;if(req.headers.origin&&req.headers.origin!==origin)return reject(403,'FORBIDDEN');
   const url=new URL(req.url,origin),path=url.pathname,m=req.method;
   if(url.origin!==origin)return reject(400,'INVALID_REQUEST');
   if(assets.has(path)&&m==='GET'){
    const [file,type]=assets.get(path);
    const bytes=await readFile(new URL(file,import.meta.url));
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});
    return res.end(bytes);
   }
   if(path==='/preview/info'&&m==='GET')return send(200,{ok:true,demo:true});
   if(path==='/preview/session'&&m==='POST'){
    const token=randomBytes(32).toString('hex');sessions.add(token);
    return send(200,{ok:true,token,user});
   }
   // No real credential login in this demo.
   if(path==='/api/v1/auth/login'&&m==='POST')return reject(401,'UNAUTHORIZED');
   if(path==='/api/v1/health'&&m==='GET')return send(200,{ok:true,mode:'demo',stage:'3A.4-preview'});
   const token=req.headers.authorization?.startsWith('Bearer ')?req.headers.authorization.slice(7):null;
   if(!sessions.has(token))return reject(401,'UNAUTHORIZED');
   if(path==='/api/v1/auth/me'&&m==='GET')return send(200,{ok:true,user});
   if(path==='/api/v1/auth/logout'&&m==='POST'){sessions.delete(token);return send(200,{ok:true});}
   if(path==='/api/v1/villages'){
    if(m!=='GET')return reject(405,'METHOD_NOT_ALLOWED');
    const q=parseVillageQuery(url.searchParams);
    const found=Object.entries(villages).map(([id,[name,island]])=>({id,name,island})).filter(v=>!q.q||normalize(v.name+' '+v.island).includes(normalize(q.q)));
    return send(200,{ok:true,data:found.slice(q.offset,q.offset+q.limit),page:{limit:q.limit,offset:q.offset,hasMore:found.length>q.offset+q.limit}});
   }
   const match=/^\/api\/v1\/partners\/([^/]+)(?:\/(profile|status))?$/.exec(path),collection=path==='/api/v1/partners';
   if(!match&&!collection)return reject(404,'NOT_FOUND');
   const id=match?.[1],sub=match?.[2];
   if(!collection&&!validId(id))return reject(400,'INVALID_REQUEST');
   if(url.search&&!(collection&&m==='GET'))return reject(400,'INVALID_REQUEST');
   if(collection&&m==='GET'){
    const q=parsePartnerQuery(url.searchParams),found=[...data.values()].filter(d=>(!q.q||normalize(d.name+' '+d.code).includes(normalize(q.q)))&&(!q.kind||d.kind===q.kind)&&(!q.villageId||d.villageId===q.villageId)&&(q.active===null||d.active===q.active));
    return send(200,{ok:true,data:found.slice(q.offset,q.offset+q.limit).map(row),page:{limit:q.limit,offset:q.offset,hasMore:found.length>q.offset+q.limit}});
   }
   const item=data.get(id);
   if(m==='GET'){
    if(!item)return reject(404,'NOT_FOUND');
    return send(200,{ok:true,data:sub==='profile'?profile(item):sub==='status'?status(item):detail(item)});
   }
   if(!(collection&&m==='POST')&&!(!collection&&m==='PATCH'&&sub!=='profile'))return reject(405,'METHOD_NOT_ALLOWED');
   const key=req.headers['idempotency-key'],body=await jsonBody(req);
   const parsed=collection?parseCreate(body,key):sub==='status'?parseStatus(body,key):parseEdit(body,key);
   const signature=JSON.stringify([path,m,parsed]);
   if(requests.has(parsed.key)){
    const previous=requests.get(parsed.key);
    if(previous.signature!==signature)return reject(409,'REQUEST_CONFLICT');
    return send(200,{ok:true,...previous.result,replayed:true});
   }
   const duplicate=(name,kind,villageId,skip)=>[...data.values()].some(d=>d.id!==skip&&normalize(d.name)===normalize(name)&&d.kind===kind&&d.villageId===villageId);
   let result;
   if(collection){
    if(parsed.villageId&&!villages[parsed.villageId])return reject(400,'INVALID_REQUEST');
    if(duplicate(parsed.name,parsed.kind,parsed.villageId))return reject(409,'REQUEST_CONFLICT');
    const id=String(next++),d={id,code:kinds[parsed.kind]+'-'+id.padStart(5,'0'),name:parsed.name,kind:parsed.kind,villageId:parsed.villageId,creditLimit:parsed.creditLimit,phone:parsed.phone,bankAccount:parsed.bankAccount,active:true,version:'1',createdAt:new Date().toISOString(),obligation:false};
    data.set(id,d);result={replayed:false,data:{id:d.id,code:d.code,name:d.name,kind:d.kind,villageId:d.villageId,active:d.active,creditLimit:d.creditLimit,createdAt:d.createdAt}};
   }else{
    if(!item)return reject(404,'NOT_FOUND');
    if(item.version!==parsed.version)return reject(409,'STALE_VERSION');
    if(sub==='status'){
     if(!parsed.active&&item.obligation)return reject(409,'OPEN_OBLIGATIONS');
     const changed=parsed.active!==item.active;if(changed){item.active=parsed.active;item.version=String(BigInt(item.version)+1n);}
     result={replayed:false,changed,data:status(item)};
    }else{
     if(!item.active)return reject(409,'INACTIVE_PARTNER');
     const patch=parsed.patch;
     if(patch.villageId&&!villages[patch.villageId])return reject(400,'INVALID_REQUEST');
     if(item.kind!=='PENGUMPUL'&&patch.creditLimit&&patch.creditLimit!=='0')return reject(400,'INVALID_REQUEST');
     if(duplicate(patch.name??item.name,item.kind,Object.hasOwn(patch,'villageId')?patch.villageId:item.villageId,id))return reject(409,'REQUEST_CONFLICT');
     const changed=Object.entries(patch).some(([k,v])=>item[k]!==v);
     if(changed){Object.assign(item,patch);item.version=String(BigInt(item.version)+1n);}
     result={replayed:false,changed,data:profile(item)};
    }
   }
   requests.set(parsed.key,{signature,result});return send(collection?201:200,{ok:true,...result});
  }catch(e){return reject(e.httpStatus??e.status??503,e.httpStatus?e.code:e.status?'INVALID_REQUEST':'UNIFIED_UNAVAILABLE');}
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv.length!==2)throw Error('Preview accepts no arguments; loopback only.');
 const server=createPreviewServer();server.listen(PREVIEW_PORT,'127.0.0.1',()=>console.log('KOPRA UI demo only: http://127.0.0.1:'+PREVIEW_PORT+' (no DB)'));
}
