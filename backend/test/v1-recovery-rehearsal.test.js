import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compileRehearsal,rehearsalSummary} from '../../scripts/prepare-kopra-v1-recovery-rehearsal.mjs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('new rehearsal compilation is deterministic, fixed to a separate target and keeps all 14 migrations',()=>{
 const a=compileRehearsal(),b=compileRehearsal();
 assert.equal(a.sql,b.sql);
 assert.deepEqual(a.migrations.map(m=>m.version),Array.from({length:14},(_,i)=>i+1));
 assert.equal(a.target.database,'kopra_rehearsal_v1');
 assert.equal(a.target.dbPort,5438);
 assert.equal(a.target.httpPort,3101);
 assert.match(a.sql,/current_database\(\)<>'kopra_rehearsal_v1'/);
 assert.match(a.sql,/REHEARSAL_NOT_EMPTY/);
 assert.doesNotMatch(a.sql,/kopra_stage_v1|kopra_prod_v1|kopra_test_|kopra-(?:staging|audit|production)-pg18|\b(?:5434|5436|5437|3099|3100)\b/);
});
test('changed migration bytes are rejected, not silently accepted',()=>{
 assert.throws(()=>compileRehearsal(p=>read(p)+'\n-- tampered'),/SOURCE_CHECKSUM/);
});
test('source-only completion never claims recovery, execution, backup or production',()=>{
 const x=rehearsalSummary();
 for(const k of ['priorStagingRecovered','databaseExecution','backupCompleted','productionReady'])assert.equal(x[k],false);
 assert.equal(x.migrationCount,14);
 assert.equal(x.completed,true);
});
test('Windows target discovery uses fixed distinct names and ports, checks occupation without mutations',()=>{
 const s=read('scripts/check-kopra-v1-recovery-target.ps1');
 assert.match(s,/\$App='D:\\PROJECT\\KOPRA-V1-REHEARSAL'/);
 assert.match(s,/\$Cluster='D:\\PROJECT\\kopra-rehearsal-pg18'/);
 assert.match(s,/\$DbPort=5438/);assert.match(s,/\$HttpPort=3101/);
 assert.match(s,/GetActiveTcpListeners/);assert.match(s,/ReparsePoint/);
 assert.match(s,/\$clear=!\(\$occupied -or \$dbOccupied -or \$httpOccupied\) -and \$diskOk/);
 assert.match(s,/if \(!\$clear\) \{ exit 1 \}/);
 assert.doesNotMatch(s,/\b(?:initdb|pg_ctl|psql|Stop-Process|Start-Service|Stop-Service|Remove-Item|Set-Content|New-Item|Set-Acl|Invoke-WebRequest)\b/i);
});
