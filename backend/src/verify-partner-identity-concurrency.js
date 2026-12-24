// 3A.2 candidate only; real independent PostgreSQL transactions, all rolled back.
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
const database='kopra_test_3a2_20261225', host='127.0.0.1', port=5434;
const password=process.env.PGPASSWORD;
delete process.env.PGPASSWORD;
const config={host,port,database,user:'postgres',password,ssl:false,connectionTimeoutMillis:5000,
  statement_timeout:20000,query_timeout:25000,application_name:'kopra_3a2_candidate_test'};
const targetSql="SELECT current_database() AS db,current_user AS role,inet_server_port() AS port,inet_server_addr()::text AS host,current_setting('data_directory') AS dir,current_setting('server_version_num')::int AS ver,(SELECT array_agg(version ORDER BY version)::text FROM kopra.migrations) AS migrations";
async function guard(client){
  const {rows:[r]}=await client.query(targetSql);
  assert.equal(r.db,database); assert.equal(r.role,'postgres'); assert.equal(r.port,port);
  assert.ok(r.host==='127.0.0.1/32'||r.host==='127.0.0.1');
  assert.equal(r.dir.replaceAll('\\','/').toLowerCase(),'d:/project/kopra-audit-pg18');
  assert.ok(r.ver>=180000&&r.ver<190000); assert.equal(r.migrations,'{1,2,3,4,5,6,7}');
}
async function noFixtures(){
  const c=new pg.Client(config);
  try{
    await c.connect(); await c.query('BEGIN READ ONLY'); await guard(c);
    const {rows:[r]}=await c.query('SELECT (SELECT count(*) FROM kopra.partners)::int AS partners,(SELECT count(*) FROM kopra.users)::int AS users,(SELECT count(*) FROM kopra.audit_logs)::int AS logs,(SELECT count(*) FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0)::int AS diff');
    assert.deepEqual(r,{partners:0,users:0,logs:0,diff:0});
    await c.query('ROLLBACK');
  }finally{await c.end();}
}
const kinds=['PETANI','PENGUMPUL','PEMBELI','PETANI','PENGUMPUL','PEMBELI'];
const prefix={PETANI:'PTN-',PENGUMPUL:'PGL-',PEMBELI:'PBL-'};
const clients=[];
let phase='input/target';
try{
  assert.ok(password,'Missing local vault credential');
  await noFixtures();
  phase='prepare six independent transactions';
  // Establish all sessions before any concurrent create call is issued.
  for(const kind of kinds){
    const c=new pg.Client(config);
    const entry={c,kind}; clients.push(entry);
    await c.connect(); await c.query('BEGIN READ WRITE'); await guard(c);
    const {rows:[u]}=await c.query("INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES($1,'Concurrency simulation','TEST-NOT-LOGIN','OWNER') RETURNING id",['test_c_'+randomUUID()]);
    entry.actor=u.id;
  }
  phase='concurrent create requests';
  const outcomes=await Promise.allSettled(clients.map(async({c,kind,actor})=>{
    try{
      const {rows:[r]}=await c.query('SELECT kopra.create_partner($1::bigint,$2::text,$3::text) AS id',[actor,kind,'Concurrency test']);
      const {rows:[p]}=await c.query('SELECT code,kind FROM kopra.partners WHERE id=$1',[r.id]);
      assert.equal(p.kind,kind);
      assert.ok(new RegExp('^'+prefix[kind]+'[0-9]{5,}$').test(p.code));
      return p.code;
    } finally {await c.query('ROLLBACK');}
  }));
  assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,6);
  assert.equal(new Set(outcomes.map(r=>r.value)).size,6);
  phase='post-rollback fixture check';
  await noFixtures();
  console.log('PASS: 6/6 concurrent partner requests; 6 distinct codes; all fixtures rolled back');
}catch(e){
  console.error('STOP: 3A.2 concurrency '+phase+' ['+(/^[0-9A-Z]{5}$/.test(e.code??'')?e.code:'TEST_ASSERTION_FAILED')+']; no credentials or business data printed.');
  process.exitCode=1;
}finally{
  for(const {c} of clients){await c.query('ROLLBACK').catch(()=>{});await c.end().catch(()=>{process.exitCode=1;});}
}
