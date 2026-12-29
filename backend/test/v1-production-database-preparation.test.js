import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

const moduleUrl=new URL('../../scripts/prepare-kopra-v1-production-database.mjs',import.meta.url);
const sha=s=>createHash('sha256').update(s).digest('hex');
const run=(...args)=>spawnSync(process.execPath,[fileURLToPath(moduleUrl),...args],{encoding:'utf8',timeout:15000});

test('production session uses an independent fresh database and verifies initial emptiness before schema writes',async()=>{
 const {compileProductionSession}=await import(moduleUrl);
 const {sql}=await compileProductionSession();
 assert.match(sql,/current_database\(\)<>'kopra_prod_v1'/);
 assert.match(sql,/inet_server_port\(\) IS DISTINCT FROM 5436/);
 assert.match(sql,/data_directory[^\n]+d:\/project\/kopra-production-pg18/);
 assert.match(sql,/KOPRA V1 isolated production; fresh build only/);
 assert.match(sql,/pg_try_advisory_lock\(883740138\)/);
 assert.ok(sql.indexOf('PRODUCTION_NOT_EMPTY')>=0);
 assert.ok(sql.indexOf('PRODUCTION_NOT_EMPTY')<sql.indexOf('CREATE SCHEMA kopra'));
 assert.doesNotMatch(sql,/kopra_stage_v1|kopra_test_|kopra-(?:staging|audit)-pg18|\b(?:5434|5437|3100)\b|STAGING_/i);
});
test('all reviewed migration bodies occur in order and final accounting gates remain after migration 14',async()=>{
 const {compileProductionSession}=await import(moduleUrl);
 const {sql,migrations}=await compileProductionSession();
 assert.deepEqual(migrations.map(x=>x.version),Array.from({length:14},(_,i)=>i+1));
 const markers=[...sql.matchAll(/\\echo PRODUCTION_MIGRATION_PASS_(\d\d)/g)];
 assert.deepEqual(markers.map(x=>Number(x[1])),Array.from({length:14},(_,i)=>i+1));
 assert.ok(markers[13].index<sql.indexOf('PRODUCTION_FINAL_REVIEW_FAILED'));
 assert.match(sql,/rolpassword IS NOT NULL/);
 assert.match(sql,/EXISTS\(SELECT FROM kopra.users\)/);
 assert.match(sql,/kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0/);
 assert.doesNotMatch(sql,/test_3a5b_owner|Functional fixtures/);
 assert.match(sql,/ROLLBACK;\s*$/);
});
test('operation flags are rejected and CLI reports metadata without executable SQL',()=>{
 const r=run();
 assert.equal(r.status,0,r.stderr);
 const m=JSON.parse(r.stdout);
 assert.equal(m.scope,'PRODUCTION_DATABASE_PREPARATION_ONLY');
 assert.equal(m.databaseExecution,false);
 assert.equal(m.productionReady,false);
 assert.equal(m.migrationCount,14);
 assert.match(m.sessionSha256,/^[0-9a-f]{64}$/);
 assert.doesNotMatch(r.stdout,/CREATE SCHEMA|CREATE ROLE|\\\\set ON_ERROR_STOP/);
 for(const arg of ['--apply','--sql','--start']){
  const refused=run(arg);
  assert.notEqual(refused.status,0);
  assert.equal(refused.stdout,'');
  assert.match(refused.stderr,/PREPARATION_ONLY_NO_ARGUMENTS/);
 }
});
test('session digest is reproducible and tampered source fails closed',async()=>{
 const {compileProductionSession}=await import(moduleUrl);
 const {sql}=await compileProductionSession();
 const r=run();
 assert.equal(JSON.parse(r.stdout).sessionSha256,sha(sql));
 const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8')+(p.endsWith('001_schema.sql')?'\n-- changed':'');
 await assert.rejects(()=>compileProductionSession(read),/SOURCE_CHECKSUM_1/);
});
