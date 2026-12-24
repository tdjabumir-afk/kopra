import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {readConfig,loadLocalEnv} from './config.js';
import {createPool,checkDatabase,safeDbError} from './db.js';
import {buildServer} from './http.js';
import {verifyReports} from './verify-reports.js';

let pool,server,closing=false;
const stop=async()=>{
  if(closing)return;
  closing=true;
  if(server?.listening)await new Promise(resolve=>server.close(resolve));
  if(pool)await pool.end();
};
try {
  loadLocalEnv();
  // Automatic sandbox key overrides any stale .env key; never printed, copied or saved.
  const auto=process.argv.includes('--auto-report-token');
  const env=auto?{...process.env,KOPRA_REPORT_TOKEN:randomBytes(32).toString('hex')}:process.env;
  let config;
  try { config=readConfig(env); }
  catch(error){throw Object.assign(error,{code:'KOPRA_CONFIG_ERROR'});}
  if(auto)console.log('Kunci laporan acak dibuat otomatis di memori.');
  pool=createPool(config);
  const state=await checkDatabase(pool,config);
  console.log('PASS: koneksi database, migrasi 1-5, 11 hak akses, dan 9 rekonsiliasi KOPRA.');
  console.log(JSON.stringify(state,null,2));
  server=buildServer(pool,config);
  const ready=once(server,'listening');
  server.listen(config.http.port,config.http.host);
  await ready;
  process.once('SIGINT',stop); process.once('SIGTERM',stop);
  const address=server.address();
  const host=address.family==='IPv6'?'['+address.address+']':address.address;
  const base='http://'+host+':'+address.port+'/api/v1';
  await verifyReports(base,config.reportToken);
  console.log('KOPRA backend: '+base+'/health');
  console.log('Mode read-only. Tekan Ctrl+C untuk berhenti.');
} catch(error) {
  const safe=error?.code?safeDbError(error):{code:'STARTUP_ERROR',message:'Validasi startup gagal.'};
  console.error('STOP:',error?.code==='EADDRINUSE'?'Port backend sudah digunakan. Jangan hentikan aplikasi lain.':safe.code+' '+safe.message);
  await stop();
  process.exitCode=1;
}
