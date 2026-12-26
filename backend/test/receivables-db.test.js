import test from 'node:test';
import assert from 'node:assert/strict';
import {readReceivables,receivablesDatabase as db} from '../src/receivables-db.js';
const role=db+'_recv_read';
const config={db:{host:'127.0.0.1',port:5434,database:db,user:role}};
const actor={id:'1',role:'OWNER'};
const request={id:'9007199254740993',kind:'summary'};
function mock(overrides={},failure=false){
 const calls=[];
 const pool={async connect(){return {async query(sql,args){
 calls.push([sql,args]);
 if(sql.startsWith('SELECT current_database'))return {rows:[{db,role,session_role:role,port:5434,host:'127.0.0.1',version:180000,ro:'on',...overrides}]};
 if(sql.startsWith('SELECT kopra.receivables_read')){if(failure)throw Error('fixture error');return {rows:[{result:{applicable:false}}]};}
 return {rows:[]};
 },release(){calls.push(['release']);}};}};
 return {pool,calls};
}
test('receivables database uses read-only transaction and exact parameterized IDs',async()=>{
 const {pool,calls}=mock();
 assert.deepEqual(await readReceivables(pool,config,actor,request),{applicable:false});
 assert.equal(calls[0][0],'BEGIN READ ONLY');
 assert.deepEqual(calls[2][1],['1','9007199254740993','summary',50,0]);
 assert.equal(calls[3][0],'COMMIT');
 assert.equal(calls[4][0],'release');
});
test('receivables database rejects wrong runtime identity before gateway',async()=>{
 for(const overrides of [{db:'wrong'},{role:'postgres'},{session_role:'postgres'},{port:5432},{host:'192.0.2.1'},{version:170000},{ro:'off'}]){
 const {pool,calls}=mock(overrides);
 await assert.rejects(readReceivables(pool,config,actor,request),{code:'RECEIVABLES_NOT_READY'});
 assert.equal(calls[2][0],'ROLLBACK');
 assert.equal(calls[3][0],'release');
 }
});
test('receivables database rejects invalid actor and target before connecting',async()=>{
 const {pool,calls}=mock();
 await assert.rejects(readReceivables(pool,config,{id:'1',role:'KASIR'},request),{status:403});
 await assert.rejects(readReceivables(pool,{db:{...config.db,port:5432}},actor,request),{code:'RECEIVABLES_NOT_READY'});
 assert.deepEqual(calls,[]);
});
test('receivables database rolls back failed gateway',async()=>{
 const {pool,calls}=mock({},true);
 await assert.rejects(readReceivables(pool,config,actor,request),/fixture error/);
 assert.equal(calls[3][0],'ROLLBACK');
 assert.equal(calls[4][0],'release');
});
