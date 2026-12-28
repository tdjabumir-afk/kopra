import test from 'node:test';
import assert from 'node:assert/strict';
import {audit,inspectDatabase,inspectHttp,localGet,scopeSql,identitySql,target} from '../src/build-v1/standalone-isolation.js';
const identity={db:target.database,role:'postgres',session_role:'postgres',port:5434,host:'127.0.0.1',version:180001,cluster:'d:/project/kopra-audit-pg18',superuser:true,owner:'postgres',marker:'KOPRA V1 isolated candidate; fresh build only',ro:'on',isolation:'repeatable read'};
const scope=Object.fromEntries(['databases_ok','roles_ok','schemas_ok','external_ok','extensions_ok','public_data_ok','foreign_tables_ok','cross_schema_fk_ok','runtime_db_acl_ok'].map(k=>[k,true]));
const recon=['BANK','BERAT_STOK','KARTU_PIUTANG','KAS','NERACA','NILAI_STOK','PIUTANG_KULAKAN','PIUTANG_PEMBELI','UTANG_PEMBELIAN'].map(check_name=>({check_name,difference:'0'}));
function mock({id=identity,state=scope,versions=Array.from({length:14},(_,i)=>({version:i+1})),rows=recon}={}){
 const calls=[];let config,ended=false;
 const factory=c=>{config=c;return{connect:async()=>{},end:async()=>{ended=true},query:async sql=>{calls.push(sql);if(sql===identitySql)return{rows:[id]};if(sql===scopeSql)return{rows:[state]};if(sql.startsWith('SELECT version'))return{rows:versions};if(sql.startsWith('SELECT check_name'))return{rows};if(['BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY','COMMIT','ROLLBACK'].includes(sql))return{rows:[]};throw Error('Unexpected query');}}};
 return{factory,calls,get config(){return config},get ended(){return ended}};
}
const response=(status,data)=>({status,body:Buffer.from(JSON.stringify(data))});
const expectedAsset=Buffer.from('test asset');
const loadAsset=async()=>expectedAsset;
const goodGet=async path=>path==='/api/v1/health'?response(200,{ok:true,mode:'sandbox-v1-build'}):path==='/api/v1/workbench/dashboard'?response(401,{error:{code:'UNAUTHORIZED'}}):{status:200,body:expectedAsset};
test('database audit is fixed target read-only, reports no raw data and closes connection',async()=>{
 const m=mock(),out=await inspectDatabase('local-test',{clientFactory:m.factory});
 assert.equal(m.config.host,'127.0.0.1');assert.equal(m.config.database,target.database);assert.equal(m.config.port,5434);assert.equal(m.config.user,'postgres');assert.match(m.config.options,/default_transaction_read_only=on/);
 assert.equal(m.calls[0],'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');assert.equal(m.calls.at(-1),'COMMIT');assert.ok(m.calls.slice(1,-1).every(q=>/^SELECT\s/.test(q)));assert.ok(m.ended);assert.equal(out.reconciliation,9);assert.equal(out.catalogChecks,9);assert.ok(!JSON.stringify(out).includes('local-test'));
});
test('wrong identity stops before catalog and HTTP, even with valid credentials',async()=>{
 for(const change of [{db:'wrong'},{port:5432},{port:5433},{port:5435},{cluster:'d:/wrong'},{host:'192.0.2.1'},{marker:'wrong'},{ro:'off'},{isolation:'read committed'},{role:'other'},{version:170001}]){
  const m=mock({id:{...identity,...change}});let http=0;
  await assert.rejects(audit('local-test',{clientFactory:m.factory,get:async()=>{http++;return goodGet('/')}}));
  assert.deepEqual(m.calls,['BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',identitySql,'ROLLBACK']);assert.equal(http,0);assert.ok(m.ended);
 }
});
test('all catalog gates fail closed, no reconciliation or HTTP on failure',async()=>{
 for(const key of Object.keys(scope)){
  const m=mock({state:{...scope,[key]:false}});await assert.rejects(inspectDatabase('test',{clientFactory:m.factory}),{auditCode:'SCOPE_'+key.toUpperCase()});assert.equal(m.calls.at(-1),'ROLLBACK');assert.equal(m.calls.length,4);
 }
});
test('manifest and named zero reconciliation reject drift',async()=>{
 for(const opt of [{versions:[{version:1}]},{rows:recon.slice(1)},{rows:recon.map((r,i)=>i===0?{...r,difference:'1'}:r)}]){
  const m=mock(opt);await assert.rejects(inspectDatabase('test',{clientFactory:m.factory}));assert.equal(m.calls.at(-1),'ROLLBACK');
 }
});
test('HTTP matches local assets, health mode, rejects unauthenticated report, allows only fixed paths',async()=>{
 const called=[];const r=await inspectHttp({get:async p=>{called.push(p);return goodGet(p)},loadAsset});assert.deepEqual(called,['/api/v1/health','/','/app.js','/api/v1/workbench/dashboard']);assert.equal(r.unauthenticatedReport,401);assert.throws(()=>localGet('http://example.invalid'),{auditCode:'INVALID_HTTP_PATH'});
 for(const [path,value] of [['/api/v1/health',response(200,{ok:true,mode:'other'})],['/api/v1/health',response(302,{})],['/app.js',{status:200,body:Buffer.from('other')}],['/api/v1/workbench/dashboard',response(200,{})]]){
  await assert.rejects(inspectHttp({get:p=>p===path?value:goodGet(p),loadAsset}));
 }
});
test('combined success only after all database and HTTP checks',async()=>{
 const m=mock(),passes=[];const out=await audit('local-test',{clientFactory:m.factory,get:goodGet,loadAsset,progress:s=>passes.push(s)});
 assert.equal(passes.length,7);assert.equal(out.completed,true);assert.equal(out.scope,'KOPRA_SANDBOX_READ_ONLY_ISOLATION');
});
