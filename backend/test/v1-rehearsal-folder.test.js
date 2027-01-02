import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const s=readFileSync(new URL('../../scripts/check-kopra-v1-rehearsal-folder.ps1',import.meta.url),'utf8');
test('folder check is scoped to new rehearsal, stops for occupied ports or links',()=>{
 assert.match(s,/\$Cluster='D:\\PROJECT\\kopra-rehearsal-pg18'/);
 assert.match(s,/5438,3101/);
 assert.match(s,/NOT_FRESH_STOPPED_CLUSTER/);
 assert.match(s,/CLUSTER_REPARSE_POINT/);
 assert.doesNotMatch(s,/\b(?:5432|5433|5434|5435|5436|5437|3098|3099|3100)\b/);
});
test('root and descendant access results are validated, no repair or service change',()=>{
 assert.match(s,/\$ready=\$rootOwner -and \$protected -and \$extraRules -eq 0 -and \$rootCoverage -and \$checked -gt 0 -and \$needsReview -eq 0/);
 assert.match(s,/Get-Acl/);
 assert.match(s,/if \(!\$ready\) \{ throw 'REHEARSAL_FOLDER_ADMIN_REVIEW_REQUIRED' \}/);
 assert.doesNotMatch(s,/\b(?:Set-Acl|Remove-Item|New-Item|Set-Content|icacls|takeown|pg_ctl|psql|Stop-Process|Start-Service|Stop-Service)\b/i);
 assert.match(s,/serverStarted=\$false;backupCompleted=\$false;productionReady=\$false/);
});
