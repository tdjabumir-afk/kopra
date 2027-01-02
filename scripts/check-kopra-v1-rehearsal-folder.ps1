[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
# Read-only validation of the new synthetic cluster. No identities or file contents in output.
$Root=Split-Path -Parent $PSScriptRoot
$Cluster='D:\PROJECT\kopra-rehearsal-pg18'
$Sid=[System.Security.Principal.SecurityIdentifier]
function PlainDirectory([string]$Path) {
    $item=Get-Item -LiteralPath $Path -Force
    if (!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'UNEXPECTED_DIRECTORY' }
}
try {
    if ($env:OS -ne 'Windows_NT' -or $Root -ine 'D:\PROJECT\KOPRA-V1-STAGING') { throw 'WRONG_CHECKOUT' }
    foreach($p in @('D:\','D:\PROJECT',$Root,$Cluster)) { PlainDirectory $p }
    if (@([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | Where-Object {$_.Port -in @(5438,3101)}).Count -ne 0) { throw 'REHEARSAL_PORT_OCCUPIED' }
    if (@(Get-ChildItem -LiteralPath $Cluster -Force | Where-Object {$_.Name -in @('postmaster.pid','postmaster.opts')}).Count -ne 0) { throw 'NOT_FRESH_STOPPED_CLUSTER' }
    $v=Get-Item -LiteralPath (Join-Path $Cluster 'PG_VERSION') -Force
    if ($v.PSIsContainer -or ($v.Attributes -band [IO.FileAttributes]::ReparsePoint) -or (Get-Content -LiteralPath $v.FullName -Raw).Trim() -cne '18') { throw 'PG18_REQUIRED' }
    $me=[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $trusted=@($me,'S-1-5-18','S-1-5-32-544')
    if (@($trusted | Sort-Object -Unique).Count -ne 3) { throw 'OPERATOR_REVIEW_REQUIRED' }
    $rootAcl=Get-Acl -LiteralPath $Cluster
    $rootOwner=$rootAcl.GetOwner($Sid).Value -eq $me
    $protected=$rootAcl.AreAccessRulesProtected
    $rootRules=@($rootAcl.GetAccessRules($true,$true,$Sid))
    $extraRules=@($rootRules | Where-Object {$_.IdentityReference.Value -notin $trusted -or $_.AccessControlType -ne 'Allow'}).Count
    $inherit=[System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit
    $covered=@($rootRules | Where-Object {$_.IdentityReference.Value -in $trusted -and $_.AccessControlType -eq 'Allow' -and $_.FileSystemRights -eq 'FullControl' -and ($_.InheritanceFlags -band $inherit) -eq $inherit -and $_.PropagationFlags -eq 'None' -and !$_.IsInherited} | ForEach-Object {$_.IdentityReference.Value} | Sort-Object -Unique)
    $rootCoverage=@($trusted | Where-Object {$_ -notin $covered}).Count -eq 0
    $pending=New-Object 'System.Collections.Generic.Stack[string]'
    $pending.Push($Cluster)
    $checked=0
    $needsReview=0
    while($pending.Count -gt 0) {
        foreach($item in Get-ChildItem -LiteralPath ($pending.Pop()) -Force) {
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'CLUSTER_REPARSE_POINT' }
            $acl=Get-Acl -LiteralPath $item.FullName
            $rules=@($acl.GetAccessRules($true,$true,$Sid))
            $allow=@($rules | Where-Object {$_.IdentityReference.Value -in $trusted -and $_.AccessControlType -eq 'Allow' -and $_.FileSystemRights -eq 'FullControl' -and ($_.PropagationFlags -band [System.Security.AccessControl.PropagationFlags]::InheritOnly) -eq 0} | ForEach-Object {$_.IdentityReference.Value} | Sort-Object -Unique)
            if ($acl.GetOwner($Sid).Value -notin $trusted -or @($rules | Where-Object {$_.IdentityReference.Value -notin $trusted -or $_.AccessControlType -ne 'Allow'}).Count -ne 0 -or @($trusted | Where-Object {$_ -notin $allow}).Count -ne 0) { $needsReview++ }
            $checked++
            if ($item.PSIsContainer) { $pending.Push($item.FullName) }
        }
    }
    $ready=$rootOwner -and $protected -and $extraRules -eq 0 -and $rootCoverage -and $checked -gt 0 -and $needsReview -eq 0
    [pscustomobject]@{scope='REHEARSAL_CLUSTER_FOLDER_READ_ONLY';rootOwnerMatchesOperator=$rootOwner;rootProtected=$protected;extraRootRules=$extraRules;rootCoverageComplete=$rootCoverage;descendantsChecked=$checked;descendantsNeedingReview=$needsReview;folderReady=$ready;serverStarted=$false;backupCompleted=$false;productionReady=$false} | ConvertTo-Json
    if (!$ready) { throw 'REHEARSAL_FOLDER_ADMIN_REVIEW_REQUIRED' }
} catch {
    $code=$_.Exception.Message
    if ($code -notmatch '^[A-Z][A-Z_0-9]+$') { $code='REHEARSAL_FOLDER_CHECK_FAILED' }
    Write-Host "STOP: $code. Ask the authorized Windows administrator to review the new dedicated folder. No automatic repair."
    exit 1
}
