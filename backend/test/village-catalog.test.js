import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseVillageQuery,checkVillageDatabase,listVillages,villageDatabase} from '../src/village-catalog.js';
const role=villageDatabase+'_master_read';
const config={db:{host:'127.0.0.1',port:5434,database:villageDatabase,user:role}};
const fixture=()=>{
 const row={db:villageDatabase,role,session_role:role,port:5434,host:'127.0.0.1',version:180000,ro:'on',migrations:Array.from({length:12},(_,i)=>i+1),passed:true};
 const calls=[];
 const pool={async connect(){return {async query(sql,params){calls.push([sql,params]);if(sql.includes('v_master_read_security'))return {rows:[row]};if(sql.includes('master_read_villages'))return {rows:[{id:'9007199254740993',name:'Marlasi',island:'Aru',private:'hidden'},{id:'9007199254740994',name:'Kompani',island:'Aru'}]};return {rows:[]};},release(){}};}};
 return {pool,row,calls};
};
test('catalog strict single search, bounded pagination',()=>{
 assert.deepEqual(parseVillageQuery(new URLSearchParams('q=%20Aru%20&limit=1&offset=2')),{q:'Aru',limit:1,offset:2});
 for(const q of ['q=x&q=y','unknown=1','limit=0','limit=101','offset=-1','offset=100001','q=%00'])assert.throws(()=>parseVillageQuery(new URLSearchParams(q)),{status:400});
});
test('catalog uses gated read-only transaction, parameterized gateway and exact projection',async()=>{
 const f=fixture();const q={q:'Aru',limit:1,offset:0};
 assert.deepEqual(await listVillages(f.pool,config,'1',q),{data:[{id:'9007199254740993',name:'Marlasi',island:'Aru'}],page:{limit:1,offset:0,hasMore:true}});
 assert.equal(f.calls[0][0],'BEGIN READ ONLY');
 assert.deepEqual(f.calls.find(([sql])=>sql.includes('master_read_villages'))[1],['1','Aru',1,0]);
 assert.equal(f.calls.at(-1)[0],'COMMIT');
});
test('catalog rejects every wrong candidate identity or manifest',async()=>{
 for(const [key,value] of [['db','kopra_test_3a35_20261225'],['port',5432],['host','192.0.2.1'],['passed',false],['migrations',[1,2,3]],['role','postgres']]){
  const f=fixture();f.row[key]=value;await assert.rejects(checkVillageDatabase(f.pool,config));assert.equal(f.calls.at(-1)[0],'ROLLBACK');
 }
});
