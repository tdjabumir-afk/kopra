import test from 'node:test';
import assert from 'node:assert/strict';
import {checkCopyIdentity,copyTarget,compareSnapshots,digestInventory,inventories,snapshot} from '../src/build-v1/integration/preflight.js';
const identity={database:copyTarget.database,role:'postgres',session_role:'postgres',port:5435,host:'127.0.0.1',cluster:copyTarget.cluster,marker:copyTarget.marker,version:180001,read_only:'on',isolation:'repeatable read',superuser:true};
const before={format:'kopra-copy-inventory-v1',target:copyTarget.database,port:5435,copyId:'a'.repeat(64),kopraSchema:false,reservedRoles:0,crossSchemaFks:0,inventories:Object.fromEntries(Object.keys(inventories).map(name=>[name,digestInventory([{a:'baseline metadata'}])]))};
const after={...before,kopraSchema:true,reservedRoles:14};
test('integration preflight only accepts exact restored copy, no original ARUshop or KOPRA database',()=>{assert.doesNotThrow(()=>checkCopyIdentity(identity));for(const [key,value] of Object.entries({database:'arushop',port:5432,cluster:'d:/project/arushop',role:'other',session_role:'other',marker:'',read_only:'off',isolation:'read committed',host:'192.0.2.1',version:170001,superuser:false}))assert.throws(()=>checkCopyIdentity({...identity,[key]:value}),{code:'NOT_APPROVED_INTEGRATION_COPY'});});
test('baseline detects schema/role collisions and catalog drift, only compares same restored copy',()=>{
 assert.equal(compareSnapshots(before,after).result,'NON_KOPRA_METADATA_UNCHANGED');assert.equal(compareSnapshots(before,before).result,'KOPRA_SCHEMA_MISSING');
 const changed={...after,inventories:{...after.inventories,indexes:digestInventory([{a:'changed'}])}};assert.deepEqual(compareSnapshots(before,changed).changed,['indexes']);
 assert.throws(()=>compareSnapshots({...before,kopraSchema:true},after),{code:'BASELINE_COLLISION'});assert.throws(()=>compareSnapshots({...before,reservedRoles:1},after),{code:'BASELINE_COLLISION'});assert.throws(()=>compareSnapshots(before,{...after,copyId:'b'.repeat(64)}),{code:'DIFFERENT_COPY'});assert.equal(compareSnapshots(before,{...after,crossSchemaFks:1}).result,'CROSS_SCHEMA_FOREIGN_KEYS');
});
test('metadata snapshot is read-only, hashes definitions without outputting business data, and rolls back wrong target',async()=>{
 const calls=[];let config;
 const factory=(wrong=false)=>c=>{config=c;return {connect:async()=>{},end:async()=>{},query:async sql=>{calls.push(sql);if(sql.startsWith('SELECT current_database()'))return {rows:[wrong?{...identity,database:'arushop'}:identity]};if(sql.includes('pg_control_system()'))return {rows:[{cluster_id:'123',database_oid:'456',kopra_schema:false,reserved_roles:0,cross_schema_fks:0}]};return {rows:[{definition:'private metadata text'}]}}};};
 const result=await snapshot('dummy-local-password',{clientFactory:factory()});assert.equal(config.database,copyTarget.database);assert.equal(config.port,5435);assert.equal(calls[0],'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');assert.equal(calls.at(-1),'COMMIT');assert.ok(!JSON.stringify(result).includes('private metadata text'));assert.deepEqual(result.inventories.functions,digestInventory([{definition:'private metadata text'}]));assert.ok(calls.slice(1,-1).every(q=>q.startsWith('SELECT ')));
 calls.length=0;await assert.rejects(snapshot('test',{clientFactory:factory(true)}),{code:'NOT_APPROVED_INTEGRATION_COPY'});assert.equal(calls.length,3);assert.equal(calls.at(-1),'ROLLBACK');
});
