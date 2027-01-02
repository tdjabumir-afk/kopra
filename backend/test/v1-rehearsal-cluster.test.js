import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const s=readFileSync(new URL('../../scripts/prepare-kopra-v1-rehearsal-cluster.ps1',import.meta.url),'utf8');
test('fresh rehearsal init pins its new paths/ports and rechecks freshness after consent',()=>{
 assert.match(s,/\$Cluster = 'D:\\PROJECT\\kopra-rehearsal-pg18'/);
 assert.match(s,/\$App = 'D:\\PROJECT\\KOPRA-V1-REHEARSAL'/);
 assert.match(s,/\$DbPort = 5438/);assert.match(s,/\$HttpPort = 3101/);
 assert.match(s,/GetActiveTcpListeners/);assert.match(s,/ReparsePoint/);
 assert.match(s,/AvailableFreeSpace -lt 10GB/);
 assert.match(s,/refs\/remotes\/origin\/build\/kopra-v1/);
 const approval=s.indexOf("-cne 'INIT_NEW_REHEARSAL_ONLY'"),init=s.indexOf('& $initdb "--pgdata=$Cluster"');
 assert.ok(approval>0&&init>approval);
 assert.match(s.slice(approval,init),/Assert-FreshTarget/);
 assert.doesNotMatch(s,/\b(?:5432|5433|5434|5435|5436|5437|3098|3099|3100)\b/);
});
test('native password prompt, SCRAM and loopback configuration; no start, delete or access control modification',()=>{
 assert.match(s,/--auth=scram-sha-256 --encoding=UTF8 --locale=C --pwprompt --no-clean --no-instructions/);
 assert.match(s,/unexpected HBA authentication/);
 assert.match(s,/listen_addresses = '127\.0\.0\.1'/);
 assert.match(s,/port = 5438/);
 assert.doesNotMatch(s,/\b(?:trust|PGPASSWORD|pwfile|Stop-Process|Start-Service|Stop-Service|Remove-Item|Set-Acl|pg_ctl|psql|createdb|pg_restore)\b/i);
});
test('successful native init is not evidence of database start, old recovery or production',()=>{
 assert.match(s,/scope='REHEARSAL_CLUSTER_INIT_ONLY_NO_START'/);
 assert.match(s,/clusterConfigured=\$true; serverStarted=\$false; applicationDatabaseCreated=\$false/);
 assert.match(s,/priorStagingRecovered=\$false; backupCompleted=\$false; aclReviewRequired=\$true/);
 assert.match(s,/productionReady=\$false; completed=\$true/);
});
