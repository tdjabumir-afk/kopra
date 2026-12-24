import test from 'node:test';
import assert from 'node:assert/strict';
import {masterDatabase,masterReadConfig,validId,parsePartnerQuery,buildMasterReadServer,listPartners,partnerDetail,checkMasterDatabase} from '../src/master-read.js';
const cfg=masterReadConfig({masterPassword:'synthetic-master-secret-123',authPassword:'synthetic-auth-secret-123'});
const sample={id:'9007199254740993',code:'PTN-00001',name:'Synthetic',kind:'PETANI',village_id:null,village:null,island:null,active:true,credit_limit:'9007199254740993',created_at:'2026-12-25T00:00:00Z',phone:'MUST-NOT-RETURN',bank_account:'MUST-NOT-RETURN'};
const goodGate={db:masterDatabase,role:cfg.db.user,session_role:cfg.db.user,port:5434,version:180000,ro:'on',migrations:[1,2,3,4,5,6,7,8],passed:true};
function fakePool({gate=goodGate,rows=[sample],trace=[]}={}){
  return {connect:async()=>({release(){},async query(sql,args=[]){
    trace.push({sql,args});
    if(sql.includes('v_master_read_security'))return {rows:[gate]};
    if(sql.includes('master_read_list(')||sql.includes('master_read_detail('))return {rows};
    return {rows:[]};
  }})};
}
const auth={
  async session(h){if(h==='Bearer owner')return {id:'12',role:'OWNER'};if(h==='Bearer admin')return {id:'34',role:'ADMIN'};if(h==='Bearer cashier')return {id:'56',role:'KASIR'};throw Object.assign(Error('UNAUTHORIZED'),{status:401});},
  async login(){throw Object.assign(Error('INVALID_CREDENTIALS'),{status:401});},
  logout(){}
};
async function serve(pool,fn){const s=buildMasterReadServer(pool,cfg,auth);await new Promise((res,rej)=>{s.once('error',rej);s.listen(0,'127.0.0.1',res);});try{await fn('http://127.0.0.1:'+s.address().port+'/api/v1');}finally{await new Promise(resolve=>s.close(resolve));}}
async function http(base,path,status,who,method='GET'){const r=await fetch(base+path,{method,headers:who?{Authorization:'Bearer '+who}:{}});assert.equal(r.status,status);return r.json();}
test('fixed candidate config and distinct nontrivial passwords',()=>{assert.equal(cfg.db.port,5434);assert.equal(cfg.db.database,masterDatabase);assert.throws(()=>masterReadConfig({masterPassword:'abc',authPassword:'def'}));assert.throws(()=>masterReadConfig({masterPassword:'same-long-password',authPassword:'same-long-password'}));});
test('positive bigint strings and bounds',()=>{assert.ok(validId('9007199254740993'));assert.ok(validId('9223372036854775807'));for(const x of ['0','01','-1','1.2','9223372036854775808',1,null])assert.equal(validId(x),false);});
test('search query filters and pagination parse',()=>{assert.deepEqual(parsePartnerQuery(new URLSearchParams('q=%20abc%20&kind=PETANI&villageId=2&active=false&limit=1&offset=0')),{q:'abc',kind:'PETANI',villageId:'2',active:false,limit:1,offset:0});});
test('reject duplicate unknown invalid filters',()=>{for(const q of ['limit=0','limit=101','limit=1&limit=2','offset=100001','kind=X','active=1','villageId=0','actorId=3','q='+('x'.repeat(121)),'q=%00'])assert.throws(()=>parsePartnerQuery(new URLSearchParams(q)));});
test('gate exact version, role and read-only',async()=>{await checkMasterDatabase(fakePool(),cfg);for(const patch of [{migrations:[1,2,3,4,5,6,7]},{role:'postgres'},{ro:'off'},{passed:false},{db:'arushop'}])await assert.rejects(checkMasterDatabase(fakePool({gate:{...goodGate,...patch}}),cfg),{code:'MASTER_NOT_READY'});});
test('list binds actor and literal query, exact IDs, safe fields, pagination',async()=>{const trace=[],pool=fakePool({trace,rows:[sample,{...sample,id:'9007199254740994'}]});const q=parsePartnerQuery(new URLSearchParams({q:"%' OR 1=1 --",limit:'1'}));const r=await listPartners(pool,cfg,'12',q);assert.equal(r.data[0].id,sample.id);assert.equal(r.page.hasMore,true);assert.equal(r.data.length,1);assert.ok(!JSON.stringify(r).includes('MUST-NOT-RETURN'));assert.equal(r.data[0].creditLimit,undefined);const call=trace.find(x=>x.sql.includes('master_read_list('));assert.equal(call.args[0],'12');assert.equal(call.args[1],q.q);assert.ok(!call.sql.includes(q.q));assert.ok(trace.some(x=>x.sql==='BEGIN READ ONLY'));});
test('detail preserves exact rupiah and excludes contacts',async()=>{const d=await partnerDetail(fakePool(),cfg,'12',sample.id);assert.equal(d.creditLimit,sample.credit_limit);assert.ok(!JSON.stringify(d).includes('MUST-NOT-RETURN'));assert.equal(await partnerDetail(fakePool({rows:[]}),cfg,'12','1'),null);});
test('HTTP permission filtering, GET-only master routes',async()=>{const trace=[];await serve(fakePool({trace}),async base=>{await http(base,'/health',200);await http(base,'/partners',401);await http(base,'/partners',403,'cashier');await http(base,'/partners',200,'owner');await http(base,'/partners/'+sample.id,200,'admin');await http(base,'/partners?actorId=1',400,'owner');await http(base,'/partners/9223372036854775808',400,'owner');for(const m of ['POST','PATCH','DELETE'])await http(base,'/partners',405,'owner',m);await http(base,'/reports/stock',404,'owner');});assert.equal(trace.filter(x=>x.sql.includes('master_read_list(')).length,1);});
test('HTTP fails closed on incorrect migration gate',async()=>{await serve(fakePool({gate:{...goodGate,migrations:[1,2,3,4,5,6,7]}}),async base=>{await http(base,'/health',503);await http(base,'/partners',503,'owner');});});
