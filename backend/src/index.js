import {readConfig,loadLocalEnv} from './config.js';
import {createPool,checkDatabase,safeDbError} from './db.js';
import {buildServer} from './http.js';
let pool,server;
try {
  loadLocalEnv();
  const config=readConfig();
  pool=createPool(config);
  const state=await checkDatabase(pool,config);
  console.log('PASS: koneksi database, migrasi 1-5, 11 hak akses, dan 9 rekonsiliasi KOPRA.');
  console.log(JSON.stringify(state,null,2));
  server=buildServer(pool,config);
  server.once('error',async error=>{
    console.error(error.code==='EADDRINUSE'?'Port backend sudah digunakan. Jangan hentikan aplikasi lain. Pilih port KOPRA lain.':'Gagal memulai server KOPRA.');
    await pool.end(); process.exitCode=1;
  });
  server.listen(config.http.port,config.http.host,()=>{
    console.log('KOPRA backend: http://'+config.http.host+':'+config.http.port+'/api/v1/health');
    console.log('Mode read-only. Tekan Ctrl+C untuk berhenti.');
  });
  let closing=false;
  const stop=()=>{if(closing)return; closing=true; server.close(async()=>{await pool.end();});};
  process.once('SIGINT',stop); process.once('SIGTERM',stop);
} catch(error) {
  const safe=error?.code?safeDbError(error):{code:'CONFIG_ERROR',message:error.message};
  console.error('STOP:',safe.code,safe.message);
  if(pool) await pool.end();
  process.exitCode=1;
}
