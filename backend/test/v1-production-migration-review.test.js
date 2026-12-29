import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('../../scripts/check-kopra-v1-production-migrations.mjs',import.meta.url));
const run=(...args)=>spawnSync(process.execPath,[script,...args],{encoding:'utf8',timeout:15000});

test('offline review emits 14 ordered fingerprints, production target and no readiness claim',()=>{
 const r=run();
 assert.equal(r.status,0,r.stderr);
 const m=JSON.parse(r.stdout);
 assert.equal(m.scope,'PRODUCTION_MIGRATION_SOURCE_REVIEW_ONLY');
 assert.deepEqual(m.target,{database:'kopra_prod_v1',dbPort:5436,bind:'127.0.0.1',clusterFolder:'D:/PROJECT/kopra-production-pg18'});
 assert.deepEqual(m.migrations.map(x=>x.version),[1,2,3,4,5,6,7,8,9,10,11,12,13,14]);
 assert.ok(m.migrations.every(x=>/^[a-f0-9]{64}$/.test(x.candidateSha256)));
 assert.equal(m.productionReady,false);
 assert.equal(m.databaseExecution,false);
 assert.equal(m.fixturesExcluded,true);
 assert.doesNotMatch(r.stdout,/CREATE SCHEMA|CREATE ROLE|kopra_stage_v1/);
 assert.equal(run().stdout,r.stdout);
});
test('review refuses operational arguments',()=>{
 for(const arg of ['--apply','--sql','--target=other']){
  const r=run(arg);
  assert.notEqual(r.status,0);
  assert.equal(r.stdout,'');
  assert.match(r.stderr,/REVIEW_ONLY_NO_ARGUMENTS/);
 }
});
test('changed migration input is rejected before a manifest is returned',async()=>{
 const {review}=await import('../../scripts/check-kopra-v1-production-migrations.mjs');
 const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8')+(p.endsWith('001_schema.sql')?'\n-- changed':'');
 await assert.rejects(()=>review(read),/SOURCE_CHECKSUM_1/);
});
test('CRLF checkout does not change candidate fingerprints',async()=>{
 const {review}=await import('../../scripts/check-kopra-v1-production-migrations.mjs');
 const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8').replace(/\r?\n/g,'\r\n');
 assert.deepEqual(await review(read),await review());
});
