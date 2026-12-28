import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const script=readFileSync(new URL('../../scripts/prepare-kopra-v1-staging-cluster.ps1',import.meta.url),'utf8');
test('staging init has fixed isolated path and ports, checks freshness and approval before native write',()=>{
 assert.match(script,/\$Cluster = 'D:\\PROJECT\\kopra-staging-pg18'/);
 assert.match(script,/\$App = 'D:\\PROJECT\\KOPRA-V1-STAGING'/);
 assert.match(script,/\$DbPort = 5437/);assert.match(script,/\$HttpPort = 3100/);
 assert.match(script,/GetActiveTcpListeners/);assert.match(script,/ReparsePoint/);
 assert.match(script,/build\/kopra-v1/);assert.match(script,/refs\/remotes\/origin\/build\/kopra-v1/);
 const approval=script.indexOf("-cne 'STAGING_ONLY'");
 const init=script.indexOf('& $initdb "--pgdata=$Cluster"');
 assert.ok(approval>0&&init>approval);
 assert.ok(script.slice(approval,init).includes('Assert-FreshTarget'));
});
test('initialization prompts for SCRAM credentials, preserves failures, and configures loopback only',()=>{
 assert.match(script,/--auth=scram-sha-256 --encoding=UTF8 --locale=C --pwprompt --no-clean --no-instructions/);
 assert.match(script,/Add-Content -LiteralPath \$config -Encoding ASCII/);
 assert.match(script,/listen_addresses = '127\.0\.0\.1'/);
 assert.match(script,/port = 5437/);
 assert.doesNotMatch(script,/\b(?:trust|PGPASSWORD|pwfile|Stop-Process|Start-Service|Stop-Service|Remove-Item|pg_ctl|psql|createdb|pg_restore|Invoke-RestMethod)\b/i);
});
test('completion scope explicitly excludes server start, application database and production readiness',()=>{
 assert.match(script,/scope='STAGING_CLUSTER_INIT_ONLY_NO_START'/);
 assert.match(script,/clusterConfigured=\$true; serverStarted=\$false; applicationDatabaseCreated=\$false/);
 assert.match(script,/productionReady=\$false; completed=\$true/);
 assert.doesNotMatch(script,/\b(?:5432|5433|5434|5436|3098|3099)\b/);
});
