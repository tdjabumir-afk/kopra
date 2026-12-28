import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const s=readFileSync(new URL('../../scripts/start-kopra-v1-staging-cluster.ps1',import.meta.url),'utf8');
test('first staging start checks fixed target, initial config, fresh ports and approval',()=>{
 assert.match(s,/\$Cluster='D:\\PROJECT\\kopra-staging-pg18'/);
 assert.match(s,/\$Port=5437/);assert.match(s,/\$HttpPort=3100/);
 assert.match(s,/GetActiveTcpListeners/);assert.match(s,/postgresql\.auto\.conf/);
 assert.match(s,/UNEXPECTED_CLUSTER_REPARSE_POINT/);assert.match(s,/Get-Acl/);
 const confirm=s.indexOf("-cne 'START_STAGING_ONLY'");
 const start=s.indexOf("& $ctl start -D $Cluster");
 assert.ok(confirm>0&&start>confirm);
 for(const gate of ['Assert-InitialConfig','Assert-NoBroadClusterAccess','Assert-StoppedAndClear'])assert.ok(s.slice(confirm,start).includes(gate));
 assert.match(s,/-o '-p 5437 -h 127\.0\.0\.1'/);
});
test('read-only identity checks process, PID, exact database catalog, and loopback before password prompt',()=>{
 const first=s.indexOf('$pidBefore=Confirm-Listener');
 assert.ok(first>0&&first<s.indexOf("Write-Host 'Enter the NEW"));
 assert.match(s,/postmaster\.pid/);assert.match(s,/OwningProcess/);assert.match(s,/ExecutablePath/);
 assert.match(s,/BEGIN READ ONLY;/);assert.match(s,/ROLLBACK;/);
 assert.match(s,/host=127\.0\.0\.1 port=5437 dbname=postgres user=postgres/);
 assert.match(s,/postgres,template0,template1/);
 assert.match(s,/\(Confirm-Listener\) -ne \$pidBefore/);
});
test('startup never writes application schema, services, other targets or ACLs',()=>{
 assert.doesNotMatch(s,/\b(?:5432|5433|5434|5436|3098|3099)\b/);
 assert.doesNotMatch(s,/\b(?:Stop-Process|Start-Service|Stop-Service|Set-Acl|Remove-Item|createdb|pg_restore|CREATE DATABASE|DROP DATABASE)\b/i);
 assert.match(s,/serverStarted=\$true; applicationDatabaseCreated=\$false; productionReady=\$false; completed=\$true/);
 assert.match(s,/No automatic stop, restart, reset or ACL changes/);
});
