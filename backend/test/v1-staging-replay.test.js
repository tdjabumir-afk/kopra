import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildReplay,buildSession} from '../../scripts/replay-kopra-v1-staging.mjs';
test('all fourteen pinned sources adapt only to independent staging',()=>{
 const r=buildReplay();
 assert.deepEqual(r.map(x=>x.n),Array.from({length:14},(_,i)=>i+1));
 for(const x of r) assert.doesNotMatch(x.sql,/kopra_test_|kopra-audit-pg18|\b5434\b/);
 assert.doesNotMatch(r[12].sql,/test_3a5b_owner|Functional fixtures|ROLLBACK;/);
 assert.match(r[12].sql,/COMMIT;\s*$/);
 assert.match(r[13].sql,/session_user<>'kopra_stage_v1_ops'/);
 assert.match(r[13].sql,/COMMIT;\s*$/);
});
test('altered source is refused before replay',()=>{
 assert.throws(()=>buildReplay(()=>''),/SOURCE_CHECKSUM_1/);
});
test('all migration gates and final verification are sequenced',()=>{
 const s=buildSession();
 assert.match(s,/pg_try_advisory_lock\(883740137\)/);
 assert.match(s,/STAGING_NOT_EMPTY/);
 assert.match(s,/KOPRA V1 isolated staging; fresh build only/);
 assert.match(s,/inet_server_port\(\) IS DISTINCT FROM 5437/);
 assert.equal([...s.matchAll(/\\echo STAGING_MIGRATION_PASS_/g)].length,14);
 assert.ok(s.indexOf('STAGING_NOT_EMPTY')<s.indexOf('CREATE SCHEMA kopra'));
 assert.ok(s.indexOf('STAGING_MIGRATION_PASS_14')<s.indexOf('STAGING_FINAL_REVIEW_FAILED'));
 assert.match(s,/rolpassword IS NOT NULL/);
});
test('Windows wrapper validates listener and clean repository before explicit approval',()=>{
 const s=readFileSync(new URL('../../scripts/replay-kopra-v1-staging.ps1',import.meta.url),'utf8');
 for(const gate of ['STAGING_ACL_CHANGED','STAGING_POSTMASTER_MISMATCH','TRACKED_CHECKOUT_NOT_CLEAN','REPLAY_STAGING_ONLY','ZeroFreeBSTR','PASS STAGING_LISTENER_STABLE'])assert.ok(s.includes(gate));
 assert.ok(s.indexOf('--check')<s.indexOf('REPLAY_STAGING_ONLY'));
 assert.ok(s.indexOf('REPLAY_STAGING_ONLY')<s.indexOf('--apply'));
 assert.doesNotMatch(s,/\b(?:5432|5433|5434|5436|3098|3099)\b/);
});
