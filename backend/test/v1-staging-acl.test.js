import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const s=readFileSync(new URL('../../scripts/protect-kopra-v1-staging-acl.ps1',import.meta.url),'utf8');
test('ACL remediation is scoped to fresh stopped staging and reviewed inherited ACL',()=>{
 assert.match(s,/\$Cluster='D:\\PROJECT\\kopra-staging-pg18'/);
 assert.match(s,/\$reviewedInherited=@\('S-1-5-18','S-1-5-32-544','S-1-5-11','S-1-5-32-545'\)/);
 assert.match(s,/GetOwner\(\$SidType\)\.Value -ne \$Me\.Value/);
 assert.match(s,/CHILD_PROTECTED_DACL_REVIEW_REQUIRED/);
 assert.match(s,/CLUSTER_REPARSE_POINT/);
 assert.match(s,/GetActiveTcpListeners/);
 assert.doesNotMatch(s,/\b(?:5432|5433|5434|5436|3098|3099)\b/);
});
test('one DACL write follows explicit approval, backup and complete protected trusted rules',()=>{
 const approve=s.indexOf("-cne 'PROTECT_STAGING_ONLY'");
 const backup=s.indexOf('[IO.File]::WriteAllText($backup,$sddl)');
 const write=s.indexOf('Set-Acl -LiteralPath $Cluster -AclObject $current');
 assert.ok(approve>0&&backup>approve&&write>backup);
 assert.equal([...s.matchAll(/\bSet-Acl\b/g)].length,1);
 assert.match(s,/SetAccessRuleProtection\(\$true,\$false\)/);
 assert.match(s,/\$trusted=@\(\$Me.Value,'S-1-5-18','S-1-5-32-544'\)/);
 assert.match(s,/FileSystemRights\]::FullControl/);
 assert.match(s,/ContainerInherit -bor .*ObjectInherit/);
});
test('root and descendants verified; no startup or other service or ACL writes',()=>{
 assert.match(s,/ROOT_DACL_VERIFY_FAILED/);
 assert.match(s,/Inspect-Tree \$true/);
 assert.match(s,/CHILD_UNEXPECTED_ACCESS_AFTER/);
 assert.match(s,/scope='STAGING_DACL_ONLY_NO_START'/);
 assert.match(s,/serverStarted=\$false;applicationDatabaseCreated=\$false;productionReady=\$false;completed=\$true/);
 assert.doesNotMatch(s,/\b(?:icacls|takeown|Stop-Process|Start-Service|Stop-Service|pg_ctl|psql|createdb|Remove-Item)\b/i);
});
