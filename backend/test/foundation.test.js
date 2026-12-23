import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readConfig} from '../src/config.js';
import {checkDatabase,readTransaction,safeDbError} from '../src/db.js';
import {buildServer} from '../src/http.js';

const config=readConfig({KOPRA_DB_PASSWORD:'test-only-password'});
const checks=['BANK','BERAT_STOK','KARTU_PIUTANG','KAS','NERACA','NILAI_STOK','PIUTANG_KULAKAN','PIUTANG_PEMBELI','UTANG_PEMBELIAN'];
const securityChecks=['DATABASE_PRIVILEGES','HEALTH_READ','IDENTITY','NO_FUNCTION_EXECUTE','NO_MEMBERSHIP','NO_OTHER_READ','NO_SEQUENCE_ACCESS','NO_TABLE_WRITE','ROLE_FLAGS','SCHEMA_PRIVILEGES'];
function fakePool({identity={},migrations=[1,2,3,4],securityFailed=false,securityMissing=false,difference='0',failure,rollbackError=false}={}) {
  const calls=[];
  let released;
  const client={
    async query(sql){
      calls.push(sql);
      if(sql==='ROLLBACK'&&rollbackError)throw Error('rollback error');
      if(failure&&sql.includes('current_database'))throw failure;
      if(sql.includes('current_database'))return {rows:[{database:config.db.database,port:5433,version_num:180004,version:'18.4',read_only:'on',db_role:config.db.user,session_role:config.db.user,...identity}]};
      if(sql.includes('kopra.migrations'))return {rows:migrations.map(version=>({version}))};
      if(sql.includes('kopra.v_backend_security'))return {rows:(securityMissing?securityChecks.slice(1):securityChecks).map((check_name,i)=>({check_name,passed:!(securityFailed&&i===0)}))};
      if(sql.includes('kopra.v_reconciliation'))return {rows:checks.map(check_name=>({check_name,difference}))};
      return {rows:[]};
    },
    release(discard){released=discard;}
  };
  return {pool:{connect:async()=>client},calls,released:()=>released};
}
test('Konfigurasi hanya mengizinkan sandbox KOPRA dan host lokal',()=>{
  assert.equal(config.http.port,3090);assert.equal(config.db.port,5433);
  for(const name of ['arushop','postgres','kopra_test_concurrency_20261223','kopra_test_123;DROP DATABASE postgres'])assert.throws(()=>readConfig({KOPRA_DB_PASSWORD:'x',KOPRA_DB_NAME:name}),/sandbox KOPRA/);
  assert.throws(()=>readConfig({KOPRA_DB_PASSWORD:'x',KOPRA_DB_HOST:'8.8.8.8'}),/host lokal/);
  assert.throws(()=>readConfig({KOPRA_DB_PASSWORD:'x',KOPRA_HTTP_HOST:'0.0.0.0'}),/host lokal/);
  assert.throws(()=>readConfig({}),/password/);
  assert.throws(()=>readConfig({KOPRA_DB_PASSWORD:'x',KOPRA_HTTP_PORT:'5433'}),/Port API/);
});
test('Validasi DB, versi, migrasi, rekonsiliasi; transaksi hanya baca',async()=>{
  const f=fakePool();const r=await checkDatabase(f.pool,config);
  assert.equal(r.database,'kopra_test_20261223');assert.deepEqual(r.migrations,[1,2,3,4]);assert.deepEqual(r.security,{passed:10,total:10});assert.equal(r.dbRole,config.db.user);assert.deepEqual(r.reconciliation,{passed:9,total:9});
  assert.equal(f.calls[0],'BEGIN READ ONLY');assert.equal(f.calls.at(-1),'COMMIT');assert.equal(f.released(),false);
});
test('Target keliru, versi lama, mode write, migrasi tidak lengkap, selisih ditolak',async()=>{
  const cases=[[{identity:{database:'arushop'}},'KOPRA_TARGET_MISMATCH'],[{identity:{port:5432}},'KOPRA_TARGET_MISMATCH'],[{identity:{version_num:170005}},'KOPRA_VERSION_MISMATCH'],[{identity:{read_only:'off'}},'KOPRA_READ_ONLY_REQUIRED'],[{migrations:[1,2,3]},'KOPRA_MIGRATIONS_MISMATCH'],[{difference:'1'},'KOPRA_RECONCILIATION_FAILED']];
  for(const [opts,code] of cases){const f=fakePool(opts);await assert.rejects(checkDatabase(f.pool,config),{code});assert.equal(f.calls.at(-1),'ROLLBACK');assert.equal(f.released(),false);}
});
test('Role postgres atau role lain ditolak; hak akses berlebih gagal startup',async()=>{
  assert.equal(config.db.user,'kopra_test_20261223_api');
  for(const user of ['postgres','other','kopra_test_other_api'])assert.throws(()=>readConfig({KOPRA_DB_USER:user,KOPRA_DB_PASSWORD:'x'}),/akun API khusus/);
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
  const body=await r.json();assert.equal(body.status,'ready');assert.equal(body.stage,'2B.1');assert.deepEqual(body.database.security,{passed:10,total:10});assert.equal(body.database.readOnly,true);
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
