import {createServer} from 'node:http';
import {randomUUID,timingSafeEqual} from 'node:crypto';
import {checkDatabase,safeDbError,readTransaction} from './db.js';

import {hasReport,parsePage,readReport} from './reports.js';

async function readLogin(req){
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))throw Object.assign(Error('INVALID_LOGIN'),{status:400});
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>4096)throw Object.assign(Error('BODY_TOO_LARGE'),{status:413});chunks.push(chunk);}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Object.assign(Error('INVALID_LOGIN'),{status:400});}
}
export function buildServer(pool,config,auth) {
  const stage=auth?'2B.3A':'2B.2';
  return createServer(async (req,res) => {
    const requestId=randomUUID();
    const send=(status,data)=>{
      res.writeHead(status,{
        'Content-Type':'application/json; charset=utf-8',
        'Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff',
        'X-Request-ID':requestId
      });
      res.end(JSON.stringify(data,null,2));
    };
    const path=req.url?.split('?')[0];
    if(auth&&path?.startsWith('/api/v1/auth/')){
      const action=path.slice('/api/v1/auth/'.length);
      const method={login:'POST',me:'GET',logout:'POST'}[action];
      if(!['login','me','logout'].includes(action))return send(404,{ok:false,error:{code:'NOT_FOUND'},requestId});
      if(req.method!==method){res.setHeader('Allow',method);return send(405,{ok:false,error:{code:'METHOD_NOT_ALLOWED'},requestId});}
      try{
        if(action==='login')return send(200,{ok:true,...await auth.login(await readLogin(req)),requestId});
        if(action==='me')return send(200,{ok:true,user:await auth.session(req.headers.authorization),requestId});
        // Revocation is idempotent; no business transaction.
        auth.logout(req.headers.authorization);return send(200,{ok:true,requestId});
      }catch(error){
        const status=[400,401,413,429].includes(error.status)?error.status:503;
        return send(status,{ok:false,error:{code:status===503?'AUTH_UNAVAILABLE':error.code??'INVALID_REQUEST'},requestId});
      }
    }
    if (req.method!=='GET') {
      res.setHeader('Allow','GET');
      return send(405,{ok:false,error:{code:'METHOD_NOT_ALLOWED',message:'Tahap 2B.2 hanya menyediakan pembacaan.'},requestId});
    }
    if(path==='/'||path==='/health') return send(200,{ok:true,service:'kopra-backend',stage,mode:'read-only',databaseHealth:'/api/v1/health',requestId});
    if(path==='/api/v1/health'){
      try{
        const database=await checkDatabase(pool,config);
        return send(200,{ok:true,service:'kopra-backend',stage,status:'ready',database,requestId});
      }catch(error){
        const safe=safeDbError(error);
        console.error('KOPRA health:',requestId,safe.code);
        return send(503,{ok:false,service:'kopra-backend',stage,status:'not_ready',error:safe,requestId});
      }
    }
    const match=/^\/api\/v1\/reports\/([a-z-]+)$/.exec(path);
    if(match && hasReport(match[1])){
      const provided=Buffer.from(req.headers.authorization??'');
      const expected=Buffer.from('Bearer '+config.reportToken);
      if(provided.length!==expected.length||!timingSafeEqual(provided,expected)){
        if(!auth)return send(401,{ok:false,error:{code:'UNAUTHORIZED'},requestId});
        try{
          const user=await auth.session(req.headers.authorization);
          if(!user.permissions.includes('reports:read'))return send(403,{ok:false,error:{code:'FORBIDDEN'},requestId});
        }catch(error){return send(error.status===401?401:503,{ok:false,error:{code:error.status===401?'UNAUTHORIZED':'AUTH_UNAVAILABLE'},requestId});}
      }
      const page=parsePage(new URL(req.url,'http://127.0.0.1').searchParams);
      if(!page)return send(400,{ok:false,error:{code:'INVALID_PAGE',message:'limit 1-100, offset 0-100000.'},requestId});
      try{
        await checkDatabase(pool,config);
        const result=await readTransaction(pool,client=>readReport(client,match[1],page));
        return send(200,{ok:true,report:match[1],...result,requestId});
      }catch(error){
        console.error('KOPRA report:',requestId,safeDbError(error).code);
        return send(503,{ok:false,error:{code:'REPORT_UNAVAILABLE',message:'Laporan belum tersedia.'},requestId});
      }
    }
    send(404,{ok:false,error:{code:'NOT_FOUND',message:'Endpoint tidak ditemukan.'},requestId});
  });
}
