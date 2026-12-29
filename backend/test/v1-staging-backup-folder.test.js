import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const code=readFileSync(new URL('../../scripts/check-kopra-v1-backup-folder.ps1',import.meta.url),'utf8');
test('backup folder diagnostic is scoped and read-only, no database, ACL or service mutation',()=>{
 assert.match(code,/D:\\PROJECT\\KOPRA-V1-STAGING/);
 assert.match(code,/GetFolderPath\('LocalApplicationData'\)/);
 assert.match(code,/Join-Path \$profile 'backups'/);
 assert.match(code,/ReparsePoint/);
 assert.doesNotMatch(code,/\b(?:Set-Acl|New-Item|Remove-Item|Stop-Process|SetAccessRuleProtection|icacls|pg_ctl|psql|pg_dump|pg_restore)\b/i);
});
test('diagnostic requires protected trusted owner and inheritable trusted access, no identity output',()=>{
 assert.match(code,/\$ownerTrusted -and \$acl.AreAccessRulesProtected -and \$extra -eq 0 -and \$allTrustedCovered/);
 assert.match(code,/ContainerInherit.*ObjectInherit/);
 assert.match(code,/backupCompleted=\$false;productionReady=\$false/);
 assert.match(code,/if \(!\$ready\) \{ throw 'BACKUP_ROOT_ACL_REVIEW_REQUIRED'/);
 assert.doesNotMatch(code,/Write-Host.*\$(?:me|rules|trusted|acl|owner)/);
});
