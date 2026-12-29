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

    # The simulation uses HTTP only; strip the observed PGOPTIONS from this process only.
    # Preserve all other environment gates and restore the original value on exit.
    $savedPgOptions=[Environment]::GetEnvironmentVariable('PGOPTIONS','Process')
    if ($null -ne $savedPgOptions) {
        $isolatePgOptions=$true
        [Environment]::SetEnvironmentVariable('PGOPTIONS',$null,'Process')
        Write-Host 'PASS PGOPTIONS_ISOLATED'
    }
    if (@(Get-ChildItem Env: | Where-Object {$_.Name -match '^(PG|NODE_OPTIONS$|NODE_PATH$|KOPRA_)'}).Count -ne 0) { throw 'EXISTING_RUNTIME_ENVIRONMENT' }
    $node=(Get-Command node -CommandType Application).Source
    $version=& $node --version
    if ($LASTEXITCODE -ne 0 -or $version -notmatch '^v24\.') { throw 'NODE24_REQUIRED' }
    $ports=@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object {$_.LocalPort -in @(5437,3100)})
    if ($ports.Count -ne 2 -or @($ports | Where-Object {$_.LocalAddress -cne '127.0.0.1'}).Count -ne 0) { throw 'STAGING_LISTENERS_REQUIRED' }
    $db=@($ports | Where-Object {$_.LocalPort -eq 5437})
    $http=@($ports | Where-Object {$_.LocalPort -eq 3100})
    if($db.Count -ne 1 -or $http.Count -ne 1) { throw 'STAGING_LISTENER_MISMATCH' }
    $pidFile=Get-Item -LiteralPath (Join-Path $Cluster 'postmaster.pid') -Force
    if($pidFile.PSIsContainer -or ($pidFile.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'PID_FILE_NOT_PLAIN' }
    $lines=@(Get-Content -LiteralPath $pidFile.FullName)
    if($lines.Count -lt 4 -or $lines[0] -ne [string]$db[0].OwningProcess -or $lines[1].Replace('/','\') -ine $Cluster -or $lines[3] -ne '5437') { throw 'STAGING_POSTMASTER_MISMATCH' }
    $dbProc=Get-CimInstance Win32_Process -Filter ('ProcessId='+$db[0].OwningProcess)
    $httpProc=Get-CimInstance Win32_Process -Filter ('ProcessId='+$http[0].OwningProcess)
    if($dbProc.ExecutablePath -ine 'C:\Program Files\PostgreSQL\18\bin\postgres.exe' -or $httpProc.ExecutablePath -ine $node -or $httpProc.CommandLine -notmatch [regex]::Escape((Join-Path $Root 'backend\src\build-v1\start-staging.js'))) { throw 'STAGING_PROCESS_MISMATCH' }
    Write-Host "STAGING_CHECKOUT $head"
    Write-Host '12I STAGING MONITOR: local read-only financial checks and diagnostic metadata; no transactions, no automatic repair.'
    if ((Read-Host 'Type MONITOR_STAGING_ONLY to approve') -cne 'MONITOR_STAGING_ONLY') { throw 'CONFIRMATION_REQUIRED' }
    $secret=Read-Host 'Existing staging Owner login password (not Runtime Auth/Ops)' -AsSecureString
    $bstr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    $oldEncoding=$OutputEncoding
    try {
        $OutputEncoding=New-Object System.Text.UTF8Encoding($false)
        [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) | & $node (Join-Path $PSScriptRoot 'check-kopra-v1-staging-monitor.mjs')
        if ($LASTEXITCODE -ne 0) { throw 'STAGING_MONITOR_STOPPED' }
    } finally { $OutputEncoding=$oldEncoding; [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr); $secret.Dispose() }
} catch {
    $code=$_.Exception.Message
    if ($code -notmatch '^[A-Z][A-Z_0-9]+$') { $code='UNEXPECTED_ERROR' }
    Write-Host "STOP: $code. Review staging only; no automatic repair."
    exit 1
} finally {
    if ($isolatePgOptions) { [Environment]::SetEnvironmentVariable('PGOPTIONS',$savedPgOptions,'Process') }
}
