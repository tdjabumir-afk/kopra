[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
# Read-only, local operator-profile check. No backup contents or identity names printed.
try {
    $root=Split-Path -Parent $PSScriptRoot
    if ($env:OS -ne 'Windows_NT' -or $root -ine 'D:\PROJECT\KOPRA-V1-STAGING') { throw 'WRONG_STAGING_CHECKOUT' }
    if (!$env:LOCALAPPDATA -or $env:LOCALAPPDATA -ine [Environment]::GetFolderPath('LocalApplicationData')) { throw 'LOCAL_PROFILE_MISMATCH' }
    $profile=Join-Path $env:LOCALAPPDATA 'KOPRA-V1-STAGING'
    $backup=Join-Path $profile 'backups'
    foreach($path in @($env:LOCALAPPDATA,$profile,$backup)){
        $item=Get-Item -LiteralPath $path -Force
        if (!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'BACKUP_PATH_NOT_PLAIN' }
    }
    $me=[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $trusted=@($me,'S-1-5-18','S-1-5-32-544')
    $acl=Get-Acl -LiteralPath $backup
    $rules=@($acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier]))
    $ownerTrusted=$acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -in $trusted
    $extra=@($rules | Where-Object {$_.IdentityReference.Value -notin $trusted -or $_.AccessControlType -ne 'Allow'}).Count
    $inheritance=[System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit
    $covered=@($rules | Where-Object {$_.IdentityReference.Value -in $trusted -and $_.AccessControlType -eq 'Allow' -and $_.FileSystemRights -eq 'FullControl' -and ($_.InheritanceFlags -band $inheritance) -eq $inheritance -and $_.PropagationFlags -eq 'None'} | ForEach-Object {$_.IdentityReference.Value} | Sort-Object -Unique)
    $allTrustedCovered=@($trusted | Where-Object {$_ -notin $covered}).Count -eq 0
    $ready=$ownerTrusted -and $acl.AreAccessRulesProtected -and $extra -eq 0 -and $allTrustedCovered
    [pscustomobject]@{scope='STAGING_BACKUP_FOLDER_READ_ONLY';ownerTrusted=$ownerTrusted;protected=$acl.AreAccessRulesProtected;extraRules=$extra;trustedInheritanceComplete=$allTrustedCovered;ready=$ready;backupCompleted=$false;productionReady=$false} | ConvertTo-Json
    if (!$ready) { throw 'BACKUP_ROOT_ACL_REVIEW_REQUIRED' }
} catch {
    $code=$_.Exception.Message
    if ($code -notmatch '^[A-Z][A-Z_0-9]+$') { $code='BACKUP_FOLDER_CHECK_FAILED' }
    Write-Host "STOP: $code. Ask the authorized Windows administrator to review the dedicated backup folder. No automatic repair."
    exit 1
}
