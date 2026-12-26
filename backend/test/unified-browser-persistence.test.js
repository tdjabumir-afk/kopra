import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyBrowserStoredCustomer} from '../src/unified-browser-persistence.js';
const tag='MS-AUDIT-abcdef123456';
const input={tag,id:'9007199254740993',code:'PGP-12345',village:'11',otherVillage:'12'};
const expected={
 created:['Initial','11','1',true],
 duplicateRejected:['Initial','11','1',true],
 edited:['Edited','12','2',true],
 staleRejected:['Edited','12','2',true],
 inactive:['Edited','12','3',false],
 reactivated:['Edited','12','4',true]
};
function result(phase){
 const [name,villageId,version,active]=expected[phase];
 return {db:'kopra_test_3a5b_20261226',role:'postgres',session_role:'postgres',port:5434,host:'127.0.0.1/32',version_num:180004,ro:'on',id:input.id,code:input.code,name:tag+' Browser '+name,kind:'PENGUMPUL',village_id:villageId,credit_limit:'9007199254740993',profile_version:version,active};
}
test('six browser checkpoints verify stored identity, exact bigint, village, version and status with bound SQL',async()=>{
 for(const phase of Object.keys(expected)){
  let calls=0;
  await verifyBrowserStoredCustomer({...input,phase,query:async(sql,args)=>{
   calls++;
   assert.match(sql,/FROM kopra\.partners/);
   assert.match(sql,/WHERE id=\$1::bigint AND name=\$2::text/);
   assert.deepEqual(args,[input.id,tag+' Browser '+expected[phase][0]]);
   assert.ok(!sql.includes(tag));
   return {rows:[result(phase)]};
  }});
  assert.equal(calls,1);
 }
});
test('persistence verification rejects wrong cluster, session, row, version, rupiah or status',async()=>{
 for(const change of [{db:'kopra_test_3a4b_20261226'},{port:5432},{host:'::1'},{session_role:'other'},{role:'other'},{version_num:170000},{ro:'off'},{id:'1'},{code:'other'},{name:'other'},{kind:'PETANI'},{village_id:'11'},{credit_limit:'9007199254740992'},{profile_version:'1'},{active:false}]){
  await assert.rejects(verifyBrowserStoredCustomer({...input,phase:'edited',query:async()=>({rows:[{...result('edited'),...change}]})}),/BROWSER_PERSISTENCE_MISMATCH/);
 }
 for(const rows of [[],[result('edited'),result('edited')]])await assert.rejects(verifyBrowserStoredCustomer({...input,phase:'edited',query:async()=>({rows})}),/BROWSER_PERSISTENCE_MISMATCH/);
});
test('unsafe browser fixture, invalid ID and unknown phase cannot issue SQL',async()=>{
 for(const change of [{tag:'real-user'},{id:'0'},{phase:'other'},{otherVillage:'9223372036854775808'},{code:''}]){
  let calls=0;
  await assert.rejects(verifyBrowserStoredCustomer({...input,phase:'edited',...change,query:async()=>{calls++;}}),/BROWSER_PERSISTENCE_TARGET/);
  assert.equal(calls,0);
 }
});
