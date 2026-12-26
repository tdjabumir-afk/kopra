import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCandidateConfigs,verifyCandidateRuntime} from '../src/unified-candidate-runtime.js';

const suffixes={read:'master_read',create:'master_create',edit:'master_edit',status:'master_status',auth:'auth'};
const passwords={read:'fixture-read',create:'fixture-create',edit:'fixture-edit',status:'fixture-status',auth:'fixture-auth'};
const target='kopra_test_3a5b_20261226';
const manifest=[1,2,3,4,5,6,7,8,9,10,11,12];
function transport({badKey,change={},failConnect=false,failRollback=false,failEnd=false}={}){
 const events=[];
 return {events,open(config){
  const key=Object.keys(suffixes).find(k=>config.db.user===target+'_'+suffixes[k]);
  assert.ok(key);
  events.push([key,'open']);
  return {
   async connect(){
    events.push([key,'connect']);
    if(key===badKey&&failConnect)throw Error('secret must not leak');
    return {async query(sql){
     events.push([key,sql]);
     if(sql==='BEGIN READ ONLY')return {};
     if(sql==='ROLLBACK'){if(key===badKey&&failRollback)throw Error('rollback');return {};}
     assert.match(sql,new RegExp('kopra\\.v_'+suffixes[key]+'_security'));
     assert.match(sql,/session_user/);assert.match(sql,/current_database/);
     const row={db:target,role:target+'_'+suffixes[key],session_role:target+'_'+suffixes[key],port:5434,host:'127.0.0.1/32',version:180004,ro:'on',passed:true,...(key==='auth'?{}:{migrations:[...manifest]})};
     return {rows:[{...row,...(key===badKey?change:{})}]};
    },release(discard){events.push([key,'release',discard]);}};
   },
   async end(){events.push([key,'end']);if(key===badKey&&failEnd)throw Error('end');}
  };
 }};
}

test('config fixes all five independent connections to the one isolated target',()=>{
 const c=buildCandidateConfigs(passwords);
 assert.deepEqual(Object.keys(c),['read','create','edit','status','auth']);
 for(const [key,suffix] of Object.entries(suffixes)){
  assert.deepEqual(c[key].db,{host:'127.0.0.1',port:5434,database:target,user:target+'_'+suffix,password:passwords[key]});
 }
 assert.equal(new Set(Object.values(c).map(x=>x.db)).size,5);
});
test('missing, empty, extra or non-string credentials rejected before connecting',async()=>{
 for(const p of [{...passwords,auth:''},{...passwords,auth:undefined},{...passwords,host:'elsewhere'},{...passwords,read:123},null]){
  let connections=0;
  await assert.rejects(()=>verifyCandidateRuntime({passwords:p,openPool(){connections++;}}),/Invalid runtime credentials/);
  assert.equal(connections,0);
 }
});
test('five verified pools are rolled back, released and closed; output has no credentials',async()=>{
 const t=transport();const result=await verifyCandidateRuntime({passwords,openPool:t.open});
 assert.deepEqual(result,['read','create','edit','status','auth']);
 for(const key of result){
  const e=t.events.filter(x=>x[0]===key);
  assert.equal(e[2][1],'BEGIN READ ONLY');assert.equal(e[4][1],'ROLLBACK');
  assert.deepEqual(e.slice(5),[[key,'release',false],[key,'end']]);
 }
 assert.ok(!JSON.stringify(result).includes('fixture-'));
});
test('identity, server, ACL and exact manifest mismatch fail closed, before later pools',async()=>{
 for(const change of [{db:'kopra_test_3a4b_20261226'},{role:'postgres'},{session_role:'postgres'},{port:5432},{host:'::1'},{version:170000},{ro:'off'},{passed:false},{migrations:[...manifest,13]},{migrations:manifest.slice(0,11)},{migrations:undefined}]){
  const t=transport({badKey:'create',change});
  await assert.rejects(()=>verifyCandidateRuntime({passwords,openPool:t.open}),/Runtime preflight failed: create/);
  assert.ok(t.events.some(x=>x[0]==='create'&&x[1]==='ROLLBACK'));
  assert.ok(t.events.some(x=>x[0]==='create'&&x[1]==='end'));
  assert.ok(!t.events.some(x=>x[0]==='edit'));
 }
});
test('auth gate cannot be skipped even after four successful manifest checks',async()=>{
 const t=transport({badKey:'auth',change:{passed:false}});
 await assert.rejects(()=>verifyCandidateRuntime({passwords,openPool:t.open}),/Runtime preflight failed: auth/);
 assert.ok(t.events.some(x=>x[0]==='auth'&&x[1]==='end'));
});
test('connection failure closes pool without leaking server error',async()=>{
 const t=transport({badKey:'read',failConnect:true});
 await assert.rejects(()=>verifyCandidateRuntime({passwords,openPool:t.open}),e=>e.message==='Runtime preflight failed: read');
 assert.deepEqual(t.events,[['read','open'],['read','connect'],['read','end']]);
});
test('rollback failure discards connection and fails preflight',async()=>{
 const t=transport({badKey:'read',failRollback:true});
 await assert.rejects(()=>verifyCandidateRuntime({passwords,openPool:t.open}),/Runtime preflight failed: read/);
 assert.ok(t.events.some(x=>x[0]==='read'&&x[1]==='release'&&x[2]===true));
 assert.ok(t.events.some(x=>x[0]==='read'&&x[1]==='end'));
});
test('pool close failure cannot report success',async()=>{
 const t=transport({badKey:'read',failEnd:true});
 await assert.rejects(()=>verifyCandidateRuntime({passwords,openPool:t.open}),/Runtime preflight failed: read/);
 assert.ok(!t.events.some(x=>x[0]==='create'));
});
