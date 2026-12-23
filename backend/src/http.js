import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {checkDatabase,safeDbError} from './db.js';

export function buildServer(pool,config) {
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
    if (req.method!=='GET') {
      res.setHeader('Allow','GET');
      return send(405,{ok:false,error:{code:'METHOD_NOT_ALLOWED',message:'Tahap 2B.1 hanya menyediakan pembacaan.'},requestId});
    }
    if(path==='/'||path==='/health') return send(200,{ok:true,service:'kopra-backend',stage:'2B.1',mode:'read-only',databaseHealth:'/api/v1/health',requestId});
    if(path==='/api/v1/health'){
      try{
        const database=await checkDatabase(pool,config);
        return send(200,{ok:true,service:'kopra-backend',stage:'2B.1',status:'ready',database,requestId});
      }catch(error){
        const safe=safeDbError(error);
        console.error('KOPRA health:',requestId,safe.code);
        return send(503,{ok:false,service:'kopra-backend',stage:'2B.1',status:'not_ready',error:safe,requestId});
      }
    }
    send(404,{ok:false,error:{code:'NOT_FOUND',message:'Endpoint tidak ditemukan.'},requestId});
  });
}
