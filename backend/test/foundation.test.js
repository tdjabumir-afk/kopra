import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readConfig} from '../src/config.js';
import {checkDatabase,readTransaction,safeDbError} from '../src/db.js';
import {buildServer} from '../src/http.js';

const config=readConfig({KOPRA_REPORT_TOKEN:'test-report-token-not-production',KOPRA_DB_PASSWORD:'test-only-password'});
const checks=['BANK','BERAT_STOK','KARTU_PIUTANG','KAS','NERACA','NILAI_STOK','PIUTANG_KULAKAN','PIUTANG_PEMBELI','UTANG_PEMBELIAN'];
const securityChecks=['DATABASE_PRIVILEGES','HEALTH_READ','IDENTITY','NO_FUNCTION_EXECUTE','NO_MEMBERSHIP','NO_OTHER_READ','NO_SEQUENCE_ACCESS','NO_TABLE_WRITE','REPORT_READ','ROLE_FLAGS','SCHEMA_PRIVILEGES'];
function fakePool({identity={},migrations=[1,2,3,4,5],securityFailed=false,securityMissing=false,difference='0',failure,rollbackError=false,reportError=false}={}) {
  const calls=[], parameters=[];
  let released;
  const client={
    async query(sql,params){
      parameters.push(params);
      calls.push(sql);
      if(sql==='ROLLBACK'&&rollbackError)throw Error('rollback error');
      if(failure&&sql.includes('current_database'))throw failure;
      if(sql.includes('current_database'))return {rows:[{database:config.db.database,port:5433,version_num:180004,version:'18.4',read_only:'on',db_role:config.db.user,session_role:config.db.user,...identity}]};
      if(sql.includes('kopra.migrations'))return {rows:migrations.map(version=>({version}))};
      if(sql.includes('kopra.v_backend_security'))return {rows:(securityMissing?securityChecks.slice(1):securityChecks).map((check_name,i)=>({check_name,passed:!(securityFailed&&i===0)}))};
      if(sql.includes('kopra.v_reconciliation'))return {rows:checks.map(check_name=>({check_name,difference}))};
      if(sql.startsWith('SELECT ') && sql.includes(' LIMIT $1 OFFSET $2')) { if(reportError) throw Object.assign(Error('secret'),{code:'42501'}); return {rows:[{total:'9007199254740993'},{total:'1'}]}; }
      return {rows:[]};
    },
    release(discard){released=discard;}
  };
  return {pool:{connect:async()=>client},calls,parameters,released:()=>released};
}
test('Konfigurasi hanya mengizinkan sandbox KOPRA dan host lokal',()=>{
  assert.equal(config.http.port,3090);assert.equal(config.db.port,5433);
  for(const name of ['arushop','postgres','kopra_test_concurrency_20261223','kopra_test_123;DROP DATABASE postgres'])assert.throws(()=>readConfig({KOPRA_REPORT_TOKEN:'test-report-token-not-production',KOPRA_DB_PASSWORD:'x',KOPRA_DB_NAME:name}),/sandbox KOPRA/);
  assert.throws(()=>readConfig({KOPRA_REPORT_TOKEN:'test-report-token-not-production',KOPRA_DB_PASSWORD:'x',KOPRA_DB_HOST:'8.8.8.8'}),/host lokal/);
  assert.throws(()=>readConfig({KOPRA_REPORT_TOKEN:'test-report-token-not-production',KOPRA_DB_PASSWORD:'x',KOPRA_HTTP_HOST:'0.0.0.0'}),/host lokal/);
  assert.throws(()=>readConfig({KOPRA_REPORT_TOKEN:'test-report-token-not-production'}),/password/);
  assert.throws(()=>readConfig({KOPRA_REPORT_TOKEN:'test-report-token-not-production',KOPRA_DB_PASSWORD:'x',KOPRA_HTTP_PORT:'5433'}),/Port API/);
});
test('Validasi DB, versi, migrasi, rekonsiliasi; transaksi hanya baca',async()=>{
  const f=fakePool();const r=await checkDatabase(f.pool,config);
  assert.equal(r.database,'kopra_test_20261223');assert.deepEqual(r.migrations,[1,2,3,4,5]);assert.deepEqual(r.security,{passed:11,total:11});assert.equal(r.dbRole,config.db.user);assert.deepEqual(r.reconciliation,{passed:9,total:9});
  assert.equal(f.calls[0],'BEGIN READ ONLY');assert.equal(f.calls.at(-1),'COMMIT');assert.equal(f.released(),false);
});
test('Target keliru, versi lama, mode write, migrasi tidak lengkap, selisih ditolak',async()=>{
  const cases=[[{identity:{database:'arushop'}},'KOPRA_TARGET_MISMATCH'],[{identity:{port:5432}},'KOPRA_TARGET_MISMATCH'],[{identity:{version_num:170005}},'KOPRA_VERSION_MISMATCH'],[{identity:{read_only:'off'}},'KOPRA_READ_ONLY_REQUIRED'],[{migrations:[1,2,3]},'KOPRA_MIGRATIONS_MISMATCH'],[{difference:'1'},'KOPRA_RECONCILIATION_FAILED']];
  for(const [opts,code] of cases){const f=fakePool(opts);await assert.rejects(checkDatabase(f.pool,config),{code});assert.equal(f.calls.at(-1),'ROLLBACK');assert.equal(f.released(),false);}
});
test('Role postgres atau role lain ditolak; hak akses berlebih gagal startup',async()=>{
  assert.equal(config.db.user,'kopra_test_20261223_api');
  for(const user of ['postgres','other','kopra_test_other_api'])assert.throws(()=>readConfig({KOPRA_REPORT_TOKEN:'test-report-token-not-production',KOPRA_DB_USER:user,KOPRA_DB_PASSWORD:'x'}),/akun API khusus/);
  for(const opts of [{identity:{db_role:'postgres'}},{identity:{session_role:'postgres'}}]){
    await assert.rejects(checkDatabase(fakePool(opts).pool,config),{code:'KOPRA_ROLE_MISMATCH'});
  }
  for(const opts of [{securityFailed:true},{securityMissing:true}]){
    const f=fakePool(opts);await assert.rejects(checkDatabase(f.pool,config),{code:'KOPRA_SECURITY_FAILED'});assert.equal(f.calls.at(-1),'ROLLBACK');
  }
});
test('Rollback dan release pool saat callback gagal',async()=>{
  const f=fakePool();
  await assert.rejects(readTransaction(f.pool,()=>{throw Error('uji')}));
  assert.deepEqual(f.calls,['BEGIN READ ONLY','ROLLBACK']);assert.equal(f.released(),false);
  const g=fakePool({rollbackError:true});await assert.rejects(readTransaction(g.pool,()=>{throw Error('uji')}));assert.equal(g.released(),true);
});
test('Endpoint health sukses, 404, metode tulis 405',async t=>{
  const f=fakePool(),server=buildServer(f.pool,config);
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(()=>new Promise(r=>server.close(r)));
  const url='http://127.0.0.1:'+server.address().port;
  const live=await fetch(url+'/health');assert.equal(live.status,200);
  const r=await fetch(url+'/api/v1/health');assert.equal(r.status,200);
  const body=await r.json();assert.equal(body.status,'ready');assert.equal(body.stage,'2B.2');assert.deepEqual(body.database.security,{passed:11,total:11});assert.equal(body.database.readOnly,true);
  assert.ok(!JSON.stringify(body).includes('test-only-password'));
  assert.equal((await fetch(url+'/api/v1/unknown')).status,404);
  assert.equal((await fetch(url+'/api/v1/health',{method:'POST'})).status,405);
});
test('HTTP 503 saat database gagal; detail rahasia tidak dikirim',async t=>{
  const f=fakePool({failure:Object.assign(new Error('password=secret'),{code:'28P01'})}),server=buildServer(f.pool,config);
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(()=>new Promise(r=>server.close(r)));
  const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/v1/health');
  assert.equal(r.status,503);const body=await r.json();assert.equal(body.error.code,'28P01');assert.ok(!JSON.stringify(body).includes('secret'));assert.equal(f.calls.at(-1),'ROLLBACK');
  assert.equal(safeDbError(new Error('secret')).code,'DB_UNAVAILABLE');
});
test('Kunci laporan wajib dan berbeda dari password DB',()=>{
  for (const token of ['', 'short', 'abcdefghijklmnopqrstuvwx y','test-only-password-test-only-password']){
    assert.throws(()=>readConfig({KOPRA_DB_PASSWORD:'test-only-password-test-only-password',KOPRA_REPORT_TOKEN:token}),/Kunci laporan/);
  }
});
test('11 endpoint laporan allowlist, token, batas halaman dan presisi rupiah',async t=>{
  const f=fakePool(),server=buildServer(f.pool,config);
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(()=>new Promise(r=>server.close(r)));
  const url='http://127.0.0.1:'+server.address().port+'/api/v1/reports/';
  const auth={Authorization:'Bearer '+config.reportToken};
  assert.equal((await fetch(url+'stock')).status,401);
  assert.equal((await fetch(url+'stock',{headers:{Authorization:'Bearer wrong'}})).status,401);
  assert.equal(f.calls.length,0);
  for(const suffix of ['?limit=0','?limit=101','?offset=-1','?limit=1&limit=2','?sql=SELECT','?limit=1%3BDELETE']){
    assert.equal((await fetch(url+'stock'+suffix,{headers:auth})).status,400);
  }
  assert.equal((await fetch(url+'users',{headers:auth})).status,404);
  for(const method of ['POST','PUT','PATCH','DELETE'])assert.equal((await fetch(url+'stock',{method,headers:auth})).status,405);
  assert.equal(f.calls.length,0);
  for(const name of ['purchase-payables','kulakan-balances','kulakan-aging','kulakan-card','stock','stock-shrink','sale-receivables','trial-balance','profit-monthly','balance-sheet','cash-flow-monthly']){
    const r=await fetch(url+name+'?limit=1&offset=2',{headers:auth});
    assert.equal(r.status,200);const b=await r.json();
    assert.equal(b.report,name);assert.deepEqual(b.page,{limit:1,offset:2,hasMore:true});
    assert.deepEqual(b.data,[{total:'9007199254740993'}]);
  }
  assert.equal(f.calls.filter(sql=>sql.includes(' LIMIT $1 OFFSET $2')).length,11);
  assert.equal(f.parameters.filter(p=>p?.[0]===2&&p?.[1]===2).length,11);
  assert.ok(f.calls.every(sql=>/^(BEGIN READ ONLY|SELECT |COMMIT)/.test(sql)));
});
test('Laporan 503 saat kueri gagal, rollback tanpa membocorkan detail',async t=>{
  const f=fakePool({reportError:true}),server=buildServer(f.pool,config);
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(()=>new Promise(r=>server.close(r)));
  const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/v1/reports/stock',{headers:{Authorization:'Bearer '+config.reportToken}});
  assert.equal(r.status,503);const body=await r.json();assert.equal(body.error.code,'REPORT_UNAVAILABLE');
  assert.ok(!JSON.stringify(body).includes('secret'));assert.equal(f.calls.at(-1),'ROLLBACK');
});

test('Self-test HTTP startup: token benar, 11 laporan, proteksi, tanpa data rahasia di log',async t=>{
  const {verifyReports}=await import('../src/verify-reports.js');
  const f=fakePool(),server=buildServer(f.pool,config),logs=[];
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(()=>new Promise(r=>server.close(r)));
  const base='http://127.0.0.1:'+server.address().port+'/api/v1';
  await verifyReports(base,config.reportToken,msg=>logs.push(msg));
  assert.equal(logs.at(-1),'PASS: HTTP 11/11 laporan (tanpa menampilkan data bisnis).');
  assert.ok(!logs.join('').includes(config.reportToken));
  assert.ok(!logs.join('').includes('9007199254740993'));
  await assert.rejects(verifyReports(base,'invalid-key',()=>{}),{code:'KOPRA_REPORT_VERIFY_FAILED'});
});
