[CmdletBinding()]
param([switch]$PreflightOnly)
$ErrorActionPreference='Stop'
# Staging HTTP only; preserve existing staging database and other targets.
$Root=Split-Path -Parent $PSScriptRoot
$Cluster='D:\PROJECT\kopra-staging-pg18'
$Bin='C:\Program Files\PostgreSQL\18\bin'
$Port=5437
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
    if ($env:OS -ne 'Windows_NT' -or $Root -ine 'D:\PROJECT\KOPRA-V1-STAGING') { throw 'WRONG_WINDOWS_CHECKOUT' }
    $phase='PREFLIGHT_LISTENER'
    $pidBefore=Confirm-Listener
    $phase='PREFLIGHT_REPOSITORY'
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
    $phase='PREFLIGHT_NODE'
    if (@(Get-ChildItem Env: | Where-Object {$_.Name -match '^(PG|NODE_OPTIONS$|NODE_PATH$|KOPRA_)'}).Count -ne 0) { throw 'EXISTING_RUNTIME_ENVIRONMENT' }
    $node=(Get-Command node -CommandType Application).Source
    $adapter=Join-Path $Root 'backend\src\build-v1\start-staging.js'
    Plain $adapter $false
    $version=& $node --version
    if ($LASTEXITCODE -ne 0 -or $version -notmatch '^v24\.') { throw 'NODE24_REQUIRED' }
    $phase='PREFLIGHT_PG_LOCK'
    $checker=Join-Path $PSScriptRoot 'check-kopra-v1-staging-lock.mjs'
    foreach($file in @($checker,(Join-Path $Root 'backend\package-lock.json'),(Join-Path $Root 'backend\node_modules\pg\package.json'))) { Plain $file $false }
    # Node handles npm lockfile v3's empty root key on Windows PowerShell 5.1.
    $lockResult=& $node $checker
    if ($LASTEXITCODE -ne 0 -or $lockResult -cne 'PASS STAGING_PG_LOCK') { throw 'PG_LOCK_MISMATCH' }
    Write-Host 'PASS STAGING_PG_LOCK'
    if ($PreflightOnly) {
        Write-Host "PASS STAGING_PREFLIGHT_ONLY checkout=$head"
        return
    }
    $phase='STAGING_APPROVAL'
    Write-Host '12C STAGING HTTP ONLY: 127.0.0.1:3100 -> kopra_stage_v1:5437. TEST DATA ONLY.'
    Write-Host 'No ARUshop, production, migration, reset or database service changes. Ctrl+C closes staging HTTP only.'
    if ((Read-Host 'Type START_STAGING_HTTP_ONLY to approve') -cne 'START_STAGING_HTTP_ONLY') { throw 'CONFIRMATION_REQUIRED' }
    function Read-Hidden([string]$Prompt) {
        $secret=Read-Host $Prompt -AsSecureString
        $bstr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
        try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
        finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr); $secret.Dispose() }
    }
    $names=@('KOPRA_STAGE_AUTH_PASSWORD','KOPRA_STAGE_OPS_PASSWORD','KOPRA_STAGE_HTTP_APPROVAL')
    try {
        $env:KOPRA_STAGE_AUTH_PASSWORD=Read-Hidden 'Existing staging Runtime Auth password (not Owner)'
        $env:KOPRA_STAGE_OPS_PASSWORD=Read-Hidden 'Existing staging Runtime Ops password (not Owner)'
        if ($env:KOPRA_STAGE_AUTH_PASSWORD -cnotmatch '^[\x21-\x7e]{16,128}$' -or $env:KOPRA_STAGE_OPS_PASSWORD -cnotmatch '^[\x21-\x7e]{16,128}$' -or $env:KOPRA_STAGE_AUTH_PASSWORD -ceq $env:KOPRA_STAGE_OPS_PASSWORD) { throw 'RUNTIME_PASSWORD_FORMAT' }
        $phase='STAGING_RECHECK_LISTENER'
        if ((Confirm-Listener) -ne $pidBefore) { throw 'STAGING_LISTENER_CHANGED' }
        $env:KOPRA_STAGE_HTTP_APPROVAL='START_STAGING_HTTP_ONLY'
        $phase='STAGING_HTTP'
        Write-Host "STAGING_CHECKOUT $head"
        & $node $adapter
        if ($LASTEXITCODE -ne 0) { throw 'STAGING_HTTP_FAILED' }
    } finally { foreach($name in $names) { Remove-Item ("Env:"+$name) -ErrorAction SilentlyContinue } }
} catch {
    $code=$_.Exception.Message
    if ($code -notmatch '^[A-Z][A-Z_0-9]+$') { $code='UNEXPECTED_ERROR' }
    $line=[int]$_.InvocationInfo.ScriptLineNumber
    Write-Host "STOP: $phase / $code (script line $line). Preserve staging; do not reset or stop other services."
    exit 1
}
