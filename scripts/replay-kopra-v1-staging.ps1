[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
# Replay only the verified empty staging application database; no runtime credentials or server start.
$Root=Split-Path -Parent $PSScriptRoot
$Cluster='D:\PROJECT\kopra-staging-pg18'
$Bin='C:\Program Files\PostgreSQL\18\bin'
$Port=5437
$prior=@{}
$phase='PREFLIGHT'
function Plain([string]$Path,[bool]$Directory) {
    $item=Get-Item -LiteralPath $Path -Force
    if ([bool]$item.PSIsContainer -ne $Directory -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'PATH_NOT_PLAIN' }
}
function Confirm-Listener {
    foreach($d in @('D:\','D:\PROJECT',$Root,$Cluster,$Bin)) { Plain $d $true }
    $acl=Get-Acl -LiteralPath $Cluster
    $me=[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $trusted=@($me,'S-1-5-18','S-1-5-32-544')
    $rules=@($acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier]))
    if (!$acl.AreAccessRulesProtected -or $acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $me -or
        $rules.Count -ne 3 -or @($rules | Where-Object {$_.IdentityReference.Value -notin $trusted -or $_.AccessControlType -ne 'Allow' -or $_.IsInherited}).Count -ne 0) { throw 'STAGING_ACL_CHANGED' }
    $l=@(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop)
    if ($l.Count -ne 1 -or $l[0].LocalAddress -cne '127.0.0.1') { throw 'STAGING_LISTENER_MISMATCH' }
    Plain (Join-Path $Cluster 'postmaster.pid') $false
    $lines=@(Get-Content -LiteralPath (Join-Path $Cluster 'postmaster.pid'))
    if ($lines.Count -lt 4 -or $lines[0] -notmatch '^\d+$' -or [int]$lines[0] -ne $l[0].OwningProcess -or
        $lines[1].Replace('/','\') -ine $Cluster -or $lines[3] -ne '5437') { throw 'STAGING_POSTMASTER_MISMATCH' }
    $proc=Get-CimInstance Win32_Process -Filter ('ProcessId='+$l[0].OwningProcess)
    if ($proc.ExecutablePath -ine (Join-Path $Bin 'postgres.exe')) { throw 'STAGING_PROCESS_MISMATCH' }
    if (@([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | Where-Object {$_.Port -eq 3100}).Count -ne 0) { throw 'STAGING_HTTP_OCCUPIED' }
    return [int]$l[0].OwningProcess
}
try {
    if ($env:OS -ne 'Windows_NT' -or $Root -ine 'D:\PROJECT\KOPRA-V1-AUDIT') { throw 'WRONG_WINDOWS_CHECKOUT' }
    $pidBefore=Confirm-Listener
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
    $psql=Join-Path $Bin 'psql.exe'
    Plain $psql $false
    $version=& $psql --version
    if ($LASTEXITCODE -ne 0 -or $version -notmatch '^psql \(PostgreSQL\) 18(?:\.|$)') { throw 'PSQL18_REQUIRED' }
    $node=(Get-Command node -CommandType Application).Source
    $adapter=Join-Path $PSScriptRoot 'replay-kopra-v1-staging.mjs'
    Plain $adapter $false
    & $node $adapter --check
    if ($LASTEXITCODE -ne 0) { throw 'STAGING_SOURCE_CHECK_FAILED' }
    Write-Host '12C STAGING ONLY: replay 14 audited migrations in empty kopra_stage_v1 on 5437.'
    Write-Host 'No production, sandbox, ARUshop, fixtures, credentials, or server restart.'
    if ((Read-Host 'Type REPLAY_STAGING_ONLY to approve') -cne 'REPLAY_STAGING_ONLY') { throw 'CONFIRMATION_REQUIRED' }
    if (Test-Path Env:KOPRA_STAGE_ADMIN_PASSWORD) { throw 'EXISTING_PASSWORD_ENVIRONMENT' }
    if (Test-Path Env:KOPRA_STAGE_REPLAY_APPROVAL) { throw 'EXISTING_APPROVAL_ENVIRONMENT' }
    $secret=Read-Host 'Enter separate staging postgres password (never share)' -AsSecureString
    $bstr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    try {
        $env:KOPRA_STAGE_ADMIN_PASSWORD=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
        $env:KOPRA_STAGE_REPLAY_APPROVAL='REPLAY_STAGING_ONLY'
        $phase='MIGRATION_REPLAY'
        if ((Confirm-Listener) -ne $pidBefore) { throw 'STAGING_LISTENER_CHANGED' }
        & $node $adapter --apply
        if ($LASTEXITCODE -ne 0) { throw 'STAGING_REPLAY_FAILED' }
        if ((Confirm-Listener) -ne $pidBefore) { throw 'STAGING_LISTENER_CHANGED' }
        Write-Host "PASS STAGING_LISTENER_STABLE checkout=$head"
    } finally {
        Remove-Item Env:KOPRA_STAGE_ADMIN_PASSWORD,Env:KOPRA_STAGE_REPLAY_APPROVAL -ErrorAction SilentlyContinue
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
        $secret.Dispose()
    }
} catch {
    $code=$_.Exception.Message
    if ($code -notmatch '^[A-Z][A-Z_0-9]+$') { $code='UNEXPECTED_ERROR' }
    Write-Host "STOP: $phase / $code. Preserve staging database; no drop, reset, rerun or stop any server."
    exit 1
}
