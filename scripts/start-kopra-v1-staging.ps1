[CmdletBinding()]
param([switch]$PreflightOnly,[switch]$EnsureDatabase)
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
function Assert-StagingRoot {
    foreach($d in @('D:\','D:\PROJECT',$Root,$Cluster,$Bin)) { Plain $d $true }
    $acl=Get-Acl -LiteralPath $Cluster
    $me=[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $trusted=@($me,'S-1-5-18','S-1-5-32-544')
    $rules=@($acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier]))
    if (!$acl.AreAccessRulesProtected -or $acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $me -or
        $rules.Count -ne 3 -or @($rules | Where-Object {$_.IdentityReference.Value -notin $trusted -or $_.AccessControlType -ne 'Allow' -or $_.IsInherited}).Count -ne 0) { throw 'STAGING_ACL_CHANGED' }
}
function Confirm-Listener {
    Assert-StagingRoot
    $l=@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object {$_.LocalPort -eq $Port})
    if ($l.Count -eq 0) { throw 'STAGING_DATABASE_STOPPED' }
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
function Assert-ExistingConfig {
    foreach($d in @('D:\','D:\PROJECT',$Root,$Cluster,$Bin)) { Plain $d $true }
    foreach($f in @('PG_VERSION','postgresql.conf','postgresql.auto.conf','pg_hba.conf','pg_ident.conf')) {
        Plain (Join-Path $Cluster $f) $false
    }
    if ((Get-Content -LiteralPath (Join-Path $Cluster 'PG_VERSION') -Raw).Trim() -cne '18') { throw 'PG_VERSION_MISMATCH' }
    foreach($d in @('base','global','pg_wal','pg_tblspc')) { Plain (Join-Path $Cluster $d) $true }
    if (@(Get-ChildItem -LiteralPath (Join-Path $Cluster 'pg_tblspc') -Force).Count -ne 0) { throw 'UNEXPECTED_TABLESPACES' }
    # Inspect tree without following any junctions or symlinks.
    $pending=New-Object 'System.Collections.Generic.Stack[string]'
    $pending.Push($Cluster)
    while($pending.Count -gt 0) {
        foreach($item in Get-ChildItem -LiteralPath ($pending.Pop()) -Force) {
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'UNEXPECTED_CLUSTER_REPARSE_POINT' }
            if ($item.PSIsContainer) { $pending.Push($item.FullName) }
        }
    }
    $config=@(Get-Content -LiteralPath (Join-Path $Cluster 'postgresql.conf') | Where-Object { $_ -notmatch '^\s*(?:#|$)' })
    # PG18 Windows initdb also emits log_file_mode (ignored on Windows) and autovacuum_worker_slots.
    # Keep the explicit allowlist; neither option changes connection targets or authentication.
    $safeKeys=@('listen_addresses','port','max_connections','shared_buffers','dynamic_shared_memory_type','max_wal_size','min_wal_size','log_file_mode','log_timezone','autovacuum_worker_slots','datestyle','timezone','lc_messages','lc_monetary','lc_numeric','lc_time','default_text_search_config')
    foreach($line in $config) {
        if ($line -cnotmatch '^\s*([a-z_]+)\s*=') {
            Write-Host 'Unexpected active configuration syntax (value withheld).'
            throw 'UNEXPECTED_ACTIVE_CONFIG_REVIEW_REQUIRED'
        }
        if ($Matches[1] -cnotin $safeKeys) {
            Write-Host ('Unexpected active configuration key: '+$Matches[1])
            throw 'UNEXPECTED_ACTIVE_CONFIG_REVIEW_REQUIRED'
        }
    }
    $active=@($config | Where-Object {$_ -match '^\s*(port|listen_addresses)\s*='})
    if ($active.Count -ne 2 -or $active -cnotcontains "listen_addresses = '127.0.0.1'" -or $active -cnotcontains 'port = 5437') { throw 'STAGING_BIND_CONFIG_MISMATCH' }
    if (@(Get-Content -LiteralPath (Join-Path $Cluster 'postgresql.auto.conf') | Where-Object {$_ -notmatch '^\s*(?:#|$)'}).Count -ne 0) { throw 'UNEXPECTED_AUTO_CONFIG' }
    $hba=@(Get-Content -LiteralPath (Join-Path $Cluster 'pg_hba.conf') | Where-Object {$_ -notmatch '^\s*(?:#|$)'})
    if ($hba.Count -eq 0 -or @($hba | Where-Object {
        $_ -notmatch '^\s*(?:local\s+(?:all|replication)\s+all|host\s+(?:all|replication)\s+all\s+(?:127\.0\.0\.1/32|::1/128))\s+scram-sha-256\s*(?:#.*)?$'
    }).Count -ne 0) { throw 'UNEXPECTED_HBA_RULES' }
    if (@(Get-Content -LiteralPath (Join-Path $Cluster 'pg_ident.conf') | Where-Object {$_ -notmatch '^\s*(?:#|$)'}).Count -ne 0) { throw 'UNEXPECTED_IDENT_MAP' }
}
function Get-StagingPorts {
    $listeners=@([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners())
    return @($listeners | Where-Object {$_.Port -in @(5437,3100)})
}
function Assert-ResumeReady {
    Assert-StagingRoot
    Assert-ExistingConfig
    foreach($f in @('postmaster.opts','kopra-staging-first-start.log','global\pg_control')) { Plain (Join-Path $Cluster $f) $false }
    if (Test-Path -LiteralPath (Join-Path $Cluster 'postmaster.pid')) { throw 'STAGING_PID_FILE_PRESENT_REVIEW_REQUIRED' }
    if (@(Get-StagingPorts).Count -ne 0) { throw 'STAGING_PORT_OCCUPIED' }
    $ctl=Join-Path $Bin 'pg_ctl.exe'
    Plain $ctl $false
    $version=& $ctl --version
    if ($LASTEXITCODE -ne 0 -or $version -notmatch '^pg_ctl \(PostgreSQL\) 18(?:\.|$)') { throw 'PG18_TOOLS_REQUIRED' }
    $null=& $ctl status -D $Cluster
    if ($LASTEXITCODE -ne 3) { throw 'STAGING_NOT_CONFIRMED_STOPPED' }
    $log=Join-Path $Cluster 'kopra-staging-resume.log'
    if (Test-Path -LiteralPath $log) { Plain $log $false }
}
function Resume-StagingDatabase {
    Assert-ResumeReady
    Write-Host 'Existing KOPRA staging PostgreSQL is stopped. Start only its existing cluster on 127.0.0.1:5437.'
    if ((Read-Host 'Type START_EXISTING_STAGING_DB_ONLY to approve') -cne 'START_EXISTING_STAGING_DB_ONLY') { throw 'CONFIRMATION_REQUIRED' }
    Assert-ResumeReady
    $ctl=Join-Path $Bin 'pg_ctl.exe'
    $log=Join-Path $Cluster 'kopra-staging-resume.log'
    & $ctl start -D $Cluster -l $log -w -t 60 -o '-p 5437 -h 127.0.0.1'
    if ($LASTEXITCODE -ne 0) { throw 'STAGING_RESUME_INCOMPLETE_REVIEW_REQUIRED' }
    Write-Host 'PASS STAGING_DATABASE_RESUMED'
}

try {
    if ($env:OS -ne 'Windows_NT' -or $Root -ine 'D:\PROJECT\KOPRA-V1-STAGING') { throw 'WRONG_WINDOWS_CHECKOUT' }
    $phase='PREFLIGHT_ROOT'
    Assert-StagingRoot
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
    $phase='PREFLIGHT_LISTENER'
    $ports=@(Get-StagingPorts)
    if (@($ports | Where-Object {$_.Port -eq 3100}).Count -ne 0) { throw 'STAGING_HTTP_OCCUPIED' }
    if (@($ports | Where-Object {$_.Port -eq 5437}).Count -eq 0) {
        if (!$EnsureDatabase -or $PreflightOnly) { throw 'STAGING_DATABASE_STOPPED_USE_NPM_RUN_DEV' }
        $phase='STAGING_RESUME'
        Resume-StagingDatabase
    }
    $phase='PREFLIGHT_LISTENER'
    $pidBefore=Confirm-Listener
    if ($PreflightOnly) {
        Write-Host "PASS STAGING_PREFLIGHT_ONLY checkout=$head"
        return
    }
    $phase='STAGING_APPROVAL'
    Write-Host '12C STAGING HTTP ONLY: 127.0.0.1:3100 -> kopra_stage_v1:5437. TEST DATA ONLY.'
    Write-Host 'No ARUshop, production, migration, reset or database service changes. Ctrl+C ends the foreground launcher; check staging database status before reuse.'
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
