import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {readConfig,loadLocalEnv} from './config.js';
import {createPool,checkDatabase,safeDbError} from './db.js';
import {buildServer} from './http.js';
import {authConfig,checkAuthDatabase,createAuth,lookupUser} from './auth.js';
import {verifyReports} from './verify-reports.js';

let pool,authPool,server,closing=false;
const stop=async()=>{
  if(closing)return;
  closing=true;
  if(server?.listening)await new Promise(resolve=>server.close(resolve));
  if(pool)await pool.end();
  if(authPool)await authPool.end();
};
try {
  loadLocalEnv();
  // Automatic sandbox key overrides any stale .env key; never printed, copied or saved.
  const auto=process.argv.includes('--auto-report-token');
  const env=auto?{...process.env,KOPRA_REPORT_TOKEN:randomBytes(32).toString('hex')}:process.env;
  let config;
  try { config=authConfig(readConfig(env),env); }
  catch(error){throw Object.assign(error,{code:'KOPRA_CONFIG_ERROR'});}
  if(auto)console.log('Kunci laporan acak dibuat otomatis di memori.');
  pool=createPool(config);
  authPool=createPool({...config,db:config.authDb});
  await checkAuthDatabase(authPool,config);
  console.log('PASS: role autentikasi terpisah, read-only.');
  const state=await checkDatabase(pool,config);
  console.log('PASS: koneksi database, migrasi 1-6, 11 hak akses, dan 9 rekonsiliasi KOPRA.');
  console.log(JSON.stringify(state,null,2));
  const legacyTest=config.db.database==='kopra_test_20261223'&&config.db.port===5433;
  const isolatedTest=env.KOPRA_AUDIT_TEST_PASSWORD3==='1'&&config.db.database==='kopra_test_audit_20261224'&&config.db.host==='127.0.0.1'&&config.db.port===5434&&config.http.host==='127.0.0.1'&&config.http.port===3091;
  server=buildServer(pool,config,createAuth(username=>lookupUser(authPool,username),{allowTestPassword:legacyTest||isolatedTest}));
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
