[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
# OS discovery only, no database connection, service operation, or file writes.
$Root=Split-Path -Parent $PSScriptRoot
$targets=@(
    [pscustomobject]@{purpose='PRODUCTION_PROPOSED'; appFolder='D:\PROJECT\KOPRA-V1-PROD'; clusterFolder='D:\PROJECT\kopra-production-pg18'; database='kopra_prod_v1'; dbPort=5436; httpPort=3099}
)
try {
    Write-Host '12H PRODUCTION TARGET DISCOVERY ONLY: no activation; no DB connections, no service changes, no files written.'
    if ($Root -ine 'D:\PROJECT\KOPRA-V1-STAGING') { throw 'WRONG_STAGING_CHECKOUT' }
    $parent=Get-Item -LiteralPath 'D:\PROJECT'
    if (!$parent.PSIsContainer -or ($parent.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'PROJECT_PARENT_NOT_PLAIN_DIRECTORY' }
    $git=(Get-Command git -CommandType Application).Source
    $node=(Get-Command node -CommandType Application).Source
    $origin=& $git -C $Root remote get-url origin 2>$null
    if ($LASTEXITCODE -ne 0 -or $origin -cnotmatch '^https://github\.com/tdjabumir-afk/kopra(?:\.git)?$') { throw 'WRONG_KOPRA_REPOSITORY' }
    $head=& $git -C $Root rev-parse HEAD
    if ($LASTEXITCODE -ne 0 -or $head -cnotmatch '^[0-9a-f]{40}$') { throw 'CHECKOUT_UNKNOWN' }
    $remote=& $git -C $Root rev-parse refs/remotes/origin/build/kopra-v1
    if ($LASTEXITCODE -ne 0 -or $remote -cne $head) { throw 'STALE_CHECKOUT' }
    $branch=& $git -C $Root branch --show-current
    if ($LASTEXITCODE -ne 0 -or $branch -cne 'build/kopra-v1') { throw 'WRONG_CANDIDATE_BRANCH' }
    $dirty=@(& $git -C $Root status --porcelain --untracked-files=no)
    if ($LASTEXITCODE -ne 0 -or $dirty.Count -ne 0) { throw 'TRACKED_CHECKOUT_NOT_CLEAN' }
    $nodeVersion=& $node --version
    if ($LASTEXITCODE -ne 0 -or $nodeVersion -cnotmatch '^v24\.') { throw 'NODE24_REQUIRED' }
    $pgBin='C:\Program Files\PostgreSQL\18\bin'
    $tools=@('postgres.exe','initdb.exe','pg_ctl.exe','psql.exe','pg_dump.exe','pg_restore.exe','createdb.exe')
    foreach($name in $tools){ if (!(Test-Path -LiteralPath (Join-Path $pgBin $name) -PathType Leaf)) { throw 'PG18_TOOLS_MISSING' } }
    $pgExe=Join-Path $pgBin 'postgres.exe'
    $pgVersion=& $pgExe --version
    if ($LASTEXITCODE -ne 0 -or $pgVersion -notmatch '^postgres \(PostgreSQL\) 18(?:\.|$)') { throw 'PG18_REQUIRED' }
    # Consult the local OS socket table; never connect to any listener.
    $listeners=@([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners())
    $result=@(foreach($target in $targets){
        $appExists=Test-Path -LiteralPath $target.appFolder
        $clusterExists=Test-Path -LiteralPath $target.clusterFolder
        $dbListen=@($listeners | Where-Object {$_.Port -eq $target.dbPort}).Count
        $httpListen=@($listeners | Where-Object {$_.Port -eq $target.httpPort}).Count
        [pscustomobject]@{purpose=$target.purpose; appFolder=$target.appFolder; clusterFolder=$target.clusterFolder; database=$target.database; dbPort=$target.dbPort; httpPort=$target.httpPort; appFolderExists=$appExists; clusterFolderExists=$clusterExists; dbListenerCount=$dbListen; httpListenerCount=$httpListen; clear=(!$appExists -and !$clusterExists -and $dbListen -eq 0 -and $httpListen -eq 0)}
    })
    $clear=@($result | Where-Object {!$_.clear}).Count -eq 0
    $free=[System.IO.DriveInfo]::new('D:\').AvailableFreeSpace
    [pscustomobject]@{scope='12H_PRODUCTION_TARGET_OS_ONLY_NO_ACTIVATION'; checkout=$head; node=$nodeVersion; postgres=$pgVersion; proposedBind='127.0.0.1'; targets=$result; freeBytes=$free; status=$(if($clear){'PROPOSED_TARGETS_CLEAR_OS_ONLY'}else{'STOP_TARGET_OCCUPIED'}); sourceStagingUntouchedByScript=$true; productionReady=$false; completed=$clear} | ConvertTo-Json -Depth 5
    if(!$clear){throw 'TARGET_ALREADY_EXISTS_OR_LISTENING'}
} catch {
    # Never attempt repair, kill processes, expose credentials, or replace existing targets.
    Write-Error 'STOP: deployment discovery incomplete. Inspect result; do not create, reset, or stop any existing service.'
    exit 1
}
