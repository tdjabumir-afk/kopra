[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
# Remediation of the reviewed inherited DACL on the fresh staging cluster only.
$Root=Split-Path -Parent $PSScriptRoot
$Cluster='D:\PROJECT\kopra-staging-pg18'
$SidType=[System.Security.Principal.SecurityIdentifier]
$Me=[System.Security.Principal.WindowsIdentity]::GetCurrent().User
$trusted=@($Me.Value,'S-1-5-18','S-1-5-32-544')
$reviewedInherited=@('S-1-5-18','S-1-5-32-544','S-1-5-11','S-1-5-32-545')
$phase='PREFLIGHT'
function PlainDirectory([string]$Path) {
    $item=Get-Item -LiteralPath $Path -Force
    if (!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'PATH_NOT_PLAIN' }
}
function Assert-Stopped {
    foreach($path in @('D:\','D:\PROJECT',$Root,$Cluster)) { PlainDirectory $path }
    $entries=@(Get-ChildItem -LiteralPath $Cluster -Force)
    if (@($entries | Where-Object {$_.Name -in @('postmaster.pid','postmaster.opts','kopra-staging-first-start.log')}).Count -ne 0) { throw 'NOT_FIRST_START' }
    if (@([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | Where-Object {$_.Port -in @(5437,3100)}).Count -ne 0) { throw 'STAGING_PORT_OCCUPIED' }
    if (@(Get-ChildItem -LiteralPath 'D:\PROJECT' -Force | Where-Object {$_.Name -ieq 'KOPRA-V1-STAGING'}).Count -ne 0) { throw 'STAGING_APP_PATH_OCCUPIED' }
    $version=Get-Item -LiteralPath (Join-Path $Cluster 'PG_VERSION') -Force
    if ($version.PSIsContainer -or ($version.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        (Get-Content -LiteralPath $version.FullName -Raw).Trim() -cne '18') { throw 'PG18_REQUIRED' }
}
function Assert-ReviewedRoot {
    $acl=Get-Acl -LiteralPath $Cluster
    if ($acl.GetOwner($SidType).Value -ne $Me.Value -or $acl.AreAccessRulesProtected) { throw 'ROOT_OWNER_OR_INHERITANCE_CHANGED' }
    $rules=@($acl.GetAccessRules($true,$true,$SidType))
    if ($rules.Count -eq 0 -or @($rules | Where-Object {
        !$_.IsInherited -or $_.AccessControlType -ne 'Allow' -or $_.IdentityReference.Value -notin $reviewedInherited
    }).Count -ne 0) { throw 'ROOT_DACL_DIFFERS_FROM_REVIEWED' }
    foreach($sid in $reviewedInherited) {
        if (@($rules | Where-Object {$_.IdentityReference.Value -eq $sid}).Count -eq 0) { throw 'ROOT_DACL_DIFFERS_FROM_REVIEWED' }
    }
    return $acl
}
function Inspect-Tree([bool]$After) {
    $pending=New-Object 'System.Collections.Generic.Stack[string]'
    $pending.Push($Cluster)
    $count=0
    while($pending.Count -gt 0) {
        foreach($item in Get-ChildItem -LiteralPath ($pending.Pop()) -Force) {
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'CLUSTER_REPARSE_POINT' }
            $acl=Get-Acl -LiteralPath $item.FullName
            if ($acl.AreAccessRulesProtected) { throw 'CHILD_PROTECTED_DACL_REVIEW_REQUIRED' }
            $rules=@($acl.GetAccessRules($true,$true,$SidType))
            if ($rules.Count -eq 0) { throw 'CHILD_DACL_EMPTY' }
            foreach($rule in $rules) {
                if ($rule.AccessControlType -ne 'Allow') { throw 'CHILD_DENY_REVIEW_REQUIRED' }
                if ($After) {
                    if ($rule.IdentityReference.Value -notin $trusted) { throw 'CHILD_UNEXPECTED_ACCESS_AFTER' }
                } elseif (!$rule.IsInherited -or $rule.IdentityReference.Value -notin $reviewedInherited) {
                    throw 'CHILD_DACL_DIFFERS_FROM_REVIEWED'
                }
            }
            if ($After) {
                foreach($sid in $trusted) {
                    if (@($rules | Where-Object {$_.IdentityReference.Value -eq $sid}).Count -eq 0) { throw 'CHILD_REQUIRED_ACCESS_MISSING' }
                }
            }
            if ($item.PSIsContainer) { $pending.Push($item.FullName) }
            $count++
        }
    }
    return $count
}
try {
    if ($env:OS -ne 'Windows_NT' -or $Root -ine 'D:\PROJECT\KOPRA-V1-AUDIT' -or $trusted.Count -ne 3 -or @($trusted | Select-Object -Unique).Count -ne 3 -or $Me.Value -notmatch '^S-1-5-21-') { throw 'WRONG_OPERATOR_OR_CHECKOUT' }
    Assert-Stopped
    $git=(Get-Command git -CommandType Application).Source
    $origin=& $git -C $Root remote get-url origin
    if ($LASTEXITCODE -ne 0 -or $origin -cnotmatch '^https://github\.com/tdjabumir-afk/kopra(?:\.git)?$') { throw 'WRONG_REPOSITORY' }
    $branch=& $git -C $Root branch --show-current
    if ($LASTEXITCODE -ne 0 -or $branch -cne 'build/kopra-v1') { throw 'WRONG_BRANCH' }
    $head=& $git -C $Root rev-parse HEAD
    if ($LASTEXITCODE -ne 0 -or $head -cnotmatch '^[0-9a-f]{40}$') { throw 'UNKNOWN_CHECKOUT' }
    $remote=& $git -C $Root rev-parse refs/remotes/origin/build/kopra-v1
    if ($LASTEXITCODE -ne 0 -or $remote -cne $head) { throw 'STALE_CHECKOUT' }
    $dirty=@(& $git -C $Root status --porcelain --untracked-files=no)
    if ($LASTEXITCODE -ne 0 -or $dirty.Count -ne 0) { throw 'TRACKED_CHECKOUT_NOT_CLEAN' }
    $before=Assert-ReviewedRoot
    $section=[System.Security.AccessControl.AccessControlSections]::Access
    $sddl=$before.GetSecurityDescriptorSddlForm($section)
    $count=Inspect-Tree $false
    Write-Host "Reviewed inherited-only DACL on staging root and $count descendants."
    Write-Host 'Only the staging cluster DACL will change; inheritance from parent will be disabled.'
    Write-Host 'Current owner, SYSTEM and Administrators will retain access. No service start or restart.'
    if ((Read-Host 'Type PROTECT_STAGING_ONLY to approve') -cne 'PROTECT_STAGING_ONLY') { throw 'CONFIRMATION_REQUIRED' }
    Assert-Stopped
    $current=Assert-ReviewedRoot
    if ($current.GetSecurityDescriptorSddlForm($section) -cne $sddl -or (Inspect-Tree $false) -ne $count) { throw 'DACL_OR_TREE_CHANGED' }
    # Store only original root DACL metadata, not data/passwords, in current local profile.
    $profileDir=[Environment]::GetFolderPath('LocalApplicationData')
    PlainDirectory $profileDir
    $backup=Join-Path $profileDir ('kopra-staging-root-dacl-'+[guid]::NewGuid().ToString('N')+'.sddl')
    [IO.File]::WriteAllText($backup,$sddl)
    if ([IO.File]::ReadAllText($backup) -cne $sddl) { throw 'DACL_BACKUP_FAILED' }
    Write-Host "Local original root DACL backup: $backup"
    $phase='APPLY'
    # Build complete protected root DACL before one write. No Deny ACEs or recursive reset.
    $current.SetAccessRuleProtection($true,$false)
    $inherit=[System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit
    foreach($sid in $trusted) {
        $rule=[System.Security.AccessControl.FileSystemAccessRule]::new(
            [System.Security.Principal.SecurityIdentifier]::new($sid),
            [System.Security.AccessControl.FileSystemRights]::FullControl,
            $inherit,[System.Security.AccessControl.PropagationFlags]::None,
            [System.Security.AccessControl.AccessControlType]::Allow)
        $current.AddAccessRule($rule)
    }
    $newRules=@($current.GetAccessRules($true,$true,$SidType))
    if ($newRules.Count -ne 3 -or @($newRules | Where-Object {$_.IdentityReference.Value -notin $trusted -or $_.AccessControlType -ne 'Allow'}).Count -ne 0) { throw 'NEW_DACL_UNEXPECTED' }
    Set-Acl -LiteralPath $Cluster -AclObject $current
    $phase='VERIFY'
    $after=Get-Acl -LiteralPath $Cluster
    $rules=@($after.GetAccessRules($true,$true,$SidType))
    if (!$after.AreAccessRulesProtected -or $after.GetOwner($SidType).Value -ne $Me.Value -or $rules.Count -ne 3) { throw 'ROOT_DACL_VERIFY_FAILED' }
    foreach($sid in $trusted) {
        $matchesForSid=@($rules | Where-Object {$_.IdentityReference.Value -eq $sid -and !$_.IsInherited -and $_.AccessControlType -eq 'Allow' -and $_.FileSystemRights -eq 'FullControl' -and $_.InheritanceFlags -eq $inherit -and $_.PropagationFlags -eq 'None'})
        if ($matchesForSid.Count -ne 1) { throw 'ROOT_DACL_VERIFY_FAILED' }
    }
    $verified=Inspect-Tree $true
    if ($verified -ne $count) { throw 'TREE_CHANGED_AFTER_APPLY' }
    Assert-Stopped
    [pscustomobject]@{scope='STAGING_DACL_ONLY_NO_START';checkout=$head;clusterFolder=$Cluster;rootProtected=$true;trustedRootRules=3;descendantsVerified=$verified;originalRootDaclSaved=$true;serverStarted=$false;applicationDatabaseCreated=$false;productionReady=$false;completed=$true} | ConvertTo-Json
} catch {
    $code=$_.Exception.Message
    if ($code -notmatch '^[A-Z][A-Z_0-9]+$') { $code='UNEXPECTED_ERROR' }
    Write-Host "STOP: $phase / $code. Preserve staged cluster and DACL backup if present; do not rerun, reset or start automatically."
    exit 1
}
