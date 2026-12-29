[CmdletBinding()]
param([switch]$VerifyOnly)
$ErrorActionPreference='Stop'
$Root=Split-Path -Parent $PSScriptRoot
$Cluster='D:\PROJECT\kopra-staging-pg18'
$savedPgOptions=$null
$isolatePgOptions=$false
try {
    if ($env:OS -ne 'Windows_NT' -or $Root -ine 'D:\PROJECT\KOPRA-V1-STAGING') { throw 'WRONG_STAGING_CHECKOUT' }
    foreach($p in @('D:\','D:\PROJECT',$Root,$Cluster,(Join-Path $Root '.git'))) {
        $d=Get-Item -LiteralPath $p -Force
        if (!$d.PSIsContainer -or ($d.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'PATH_NOT_PLAIN' }
    }
    $git=(Get-Command git -CommandType Application).Source
    $origin=& $git -C $Root remote get-url origin
    if ($LASTEXITCODE -ne 0 -or $origin -cnotmatch '^https://github\.com/tdjabumir-afk/kopra(?:\.git)?$') { throw 'WRONG_REPOSITORY' }
    $branch=& $git -C $Root branch --show-current
    if ($LASTEXITCODE -ne 0 -or $branch -cne 'build/kopra-v1') { throw 'WRONG_BRANCH' }
    $head=& $git -C $Root rev-parse HEAD
    if ($LASTEXITCODE -ne 0 -or $head -cnotmatch '^[0-9a-f]{40}$') { throw 'BAD_HEAD' }
    $remote=& $git -C $Root rev-parse refs/remotes/origin/build/kopra-v1
    if ($LASTEXITCODE -ne 0 -or $remote -cne $head) { throw 'STALE_CHECKOUT' }
    $dirty=@(& $git -C $Root status --porcelain --untracked-files=no)
    if ($LASTEXITCODE -ne 0 -or $dirty.Count -ne 0) { throw 'TRACKED_CHECKOUT_NOT_CLEAN' }
    if (!(Test-Path -LiteralPath (Join-Path $Root '.git\kopra-stage12g-attempt') -PathType Leaf)) { throw 'SIMULATION_EVIDENCE_REQUIRED' }
    # The backup uses explicitly fixed PostgreSQL settings; isolate inherited PGOPTIONS.
    # Preserve all other environment gates and restore the original value on exit.
    $savedPgOptions=[Environment]::GetEnvironmentVariable('PGOPTIONS','Process')
    if ($null -ne $savedPgOptions) {
        $isolatePgOptions=$true
        [Environment]::SetEnvironmentVariable('PGOPTIONS',$null,'Process')
        Write-Host 'PASS PGOPTIONS_ISOLATED'
    }
    if (@(Get-ChildItem Env: | Where-Object {$_.Name -match '^(PG|NODE_OPTIONS$|NODE_PATH$|KOPRA_)'}).Count -ne 0) { throw 'EXISTING_RUNTIME_ENVIRONMENT' }
    $node=(Get-Command node -CommandType Application).Source
    $bin='C:\Program Files\PostgreSQL\18\bin'
    foreach($f in @('pg_dump.exe','pg_restore.exe')) { $item=Get-Item -LiteralPath (Join-Path $bin $f); if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'PG_TOOL_NOT_PLAIN' } }
    $version=& $node --version
    if ($LASTEXITCODE -ne 0 -or $version -notmatch '^v24\.') { throw 'NODE24_REQUIRED' }
    $ports=@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object {$_.LocalPort -in @(5437,3100)})
    if ($ports.Count -ne 1 -or @($ports | Where-Object {$_.LocalAddress -cne '127.0.0.1'}).Count -ne 0) { throw 'STOP_STAGING_HTTP_KEEP_PG5437' }
    $db=@($ports | Where-Object {$_.LocalPort -eq 5437})
    $http=@($ports | Where-Object {$_.LocalPort -eq 3100})
    if($db.Count -ne 1 -or $http.Count -ne 0) { throw 'STAGING_LISTENER_MISMATCH' }
    $pidFile=Get-Item -LiteralPath (Join-Path $Cluster 'postmaster.pid') -Force
    if($pidFile.PSIsContainer -or ($pidFile.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'PID_FILE_NOT_PLAIN' }
    $lines=@(Get-Content -LiteralPath $pidFile.FullName)
    if($lines.Count -lt 4 -or $lines[0] -ne [string]$db[0].OwningProcess -or $lines[1].Replace('/','\') -ine $Cluster -or $lines[3] -ne '5437') { throw 'STAGING_POSTMASTER_MISMATCH' }
    $dbProc=Get-CimInstance Win32_Process -Filter ('ProcessId='+$db[0].OwningProcess)
    if($dbProc.ExecutablePath -ine 'C:\Program Files\PostgreSQL\18\bin\postgres.exe') { throw 'STAGING_PROCESS_MISMATCH' }

    # Backup files only inside the current operator profile; require trusted ACLs before writing any data.
    if (!$env:LOCALAPPDATA -or $env:LOCALAPPDATA -ine [Environment]::GetFolderPath('LocalApplicationData')) { throw 'LOCAL_PROFILE_MISMATCH' }
    $profileRoot=Join-Path $env:LOCALAPPDATA 'KOPRA-V1-STAGING'
    $backupRoot=Join-Path $profileRoot 'backups'
    foreach($p in @($env:LOCALAPPDATA,$profileRoot)) {
        $d=Get-Item -LiteralPath $p -Force
        if (!$d.PSIsContainer -or ($d.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'BACKUP_PATH_NOT_PLAIN' }
    }
    Write-Host "STAGING_CHECKOUT $head"
    $approval='BACKUP_STAGING_ONLY'
    if ($VerifyOnly) {
        $approval='VERIFY_STAGING_BACKUP_ONLY'
        Write-Host '12G READ-ONLY verification of existing staging only: no archive or restore database will be created.'
    } else {
        Write-Host '12G BACKUP/RESTORE: verified existing PG5437 only. Create one new private restore database in the staging cluster. No source writes, no services, no production.'
        Write-Host 'Backup contains synthetic account hashes; keep it local and never upload dump/evidence files. This is logical recovery rehearsal, NOT independent disaster recovery.'
    }
    if ((Read-Host "Type $approval to approve") -cne $approval) { throw 'CONFIRMATION_REQUIRED' }
    if (!(Test-Path -LiteralPath $backupRoot)) {
        if ($VerifyOnly) { throw 'BACKUP_ROOT_REVIEW_REQUIRED' }
        $null=New-Item -ItemType Directory -Path $backupRoot
    }
    $d=Get-Item -LiteralPath $backupRoot -Force
    if (!$d.PSIsContainer -or ($d.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'BACKUP_PATH_NOT_PLAIN' }
    $me=[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $trusted=@($me,'S-1-5-18','S-1-5-32-544')
    $acl=Get-Acl -LiteralPath $backupRoot
    $rules=@($acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier]))
    if ($acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -notin $trusted -or $rules.Count -eq 0 -or @($rules | Where-Object {$_.IdentityReference.Value -notin $trusted -or $_.AccessControlType -ne 'Allow'}).Count -ne 0) { throw 'BACKUP_ROOT_ACL_REVIEW_REQUIRED' }
    $secret=Read-Host 'Existing postgres password ONLY for staging port 5437 (not Owner or runtime)' -AsSecureString
    $bstr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    try {
        $env:KOPRA_STAGE_BACKUP_CONFIRM=$approval
        $env:KOPRA_STAGE_BACKUP_PASSWORD=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
        $backupArgs=@((Join-Path $Root 'backend\src\build-v1\backup-restore-staging.js'),$bin)
        if ($VerifyOnly) { $backupArgs += '--verify-only' }
        & $node @backupArgs
        if ($LASTEXITCODE -ne 0) {
            if ($VerifyOnly) { throw 'STAGING_BACKUP_PREFLIGHT_INCOMPLETE' }
            throw 'STAGING_BACKUP_INCOMPLETE'
        }
    } finally {
        [Environment]::SetEnvironmentVariable('KOPRA_STAGE_BACKUP_CONFIRM',$null,'Process')
        [Environment]::SetEnvironmentVariable('KOPRA_STAGE_BACKUP_PASSWORD',$null,'Process')
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
        $secret.Dispose()
    }
} catch {
    $code=$_.Exception.Message
    if ($code -notmatch '^[A-Z][A-Z_0-9]+$') { $code='UNEXPECTED_ERROR' }
    Write-Host "STOP: $code. Preserve staging and any restore attempt; do not reset or retry."
    exit 1
} finally {
    if ($isolatePgOptions) { [Environment]::SetEnvironmentVariable('PGOPTIONS',$savedPgOptions,'Process') }
}
