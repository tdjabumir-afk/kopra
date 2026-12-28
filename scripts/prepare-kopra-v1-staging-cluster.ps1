[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
# New staging cluster ONLY. Never starts postgres, creates an application DB, or changes a service.
$Root = Split-Path -Parent $PSScriptRoot
$Parent = 'D:\PROJECT'
$Cluster = 'D:\PROJECT\kopra-staging-pg18'
$App = 'D:\PROJECT\KOPRA-V1-STAGING'
$PgBin = 'C:\Program Files\PostgreSQL\18\bin'
$DbPort = 5437
$HttpPort = 3100

function Assert-PlainDirectory([string]$Path) {
    $item = Get-Item -LiteralPath $Path -Force
    if (!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'STOP: expected plain directory.'
    }
}
function Assert-FreshTarget {
    Assert-PlainDirectory 'D:\'
    Assert-PlainDirectory $Parent
    Assert-PlainDirectory $Root
    # Enumerate parent entries, including hidden entries and reparse points, without following them.
    $existing = @(Get-ChildItem -LiteralPath $Parent -Force | Where-Object {
        $_.Name -ieq (Split-Path -Leaf $Cluster) -or $_.Name -ieq (Split-Path -Leaf $App)
    })
    if ($existing.Count -ne 0) { throw 'STOP: staging path already exists. Preserve and inspect.' }
    $listeners = @([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners())
    if (@($listeners | Where-Object { $_.Port -in @($DbPort,$HttpPort) }).Count -ne 0) {
        throw 'STOP: staging port occupied. Do not stop existing processes.'
    }
    if ([System.IO.DriveInfo]::new('D:\').AvailableFreeSpace -lt 5GB) {
        throw 'STOP: insufficient staging disk headroom.'
    }
}
function Assert-PlainFile([string]$Path) {
    $item = Get-Item -LiteralPath $Path -Force
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'STOP: expected plain cluster file.'
    }
}
try {
    if ($env:OS -ne 'Windows_NT' -or $Root -ine 'D:\PROJECT\KOPRA-V1-AUDIT') {
        throw 'STOP: run only from the expected Windows audit checkout.'
    }
    Assert-FreshTarget
    $git = (Get-Command git -CommandType Application).Source
    $origin = & $git -C $Root remote get-url origin
    if ($LASTEXITCODE -ne 0 -or $origin -cnotmatch '^https://github\.com/tdjabumir-afk/kopra(?:\.git)?$') { throw 'STOP: wrong repository.' }
    $branch = & $git -C $Root branch --show-current
    if ($LASTEXITCODE -ne 0 -or $branch -cne 'build/kopra-v1') { throw 'STOP: wrong branch.' }
    $head = & $git -C $Root rev-parse HEAD
    if ($LASTEXITCODE -ne 0 -or $head -cnotmatch '^[0-9a-f]{40}$') { throw 'STOP: checkout unknown.' }
    $remoteHead = & $git -C $Root rev-parse refs/remotes/origin/build/kopra-v1
    if ($LASTEXITCODE -ne 0 -or $head -cne $remoteHead) { throw 'STOP: checkout not local remote-tracking head.' }
    $dirty = @(& $git -C $Root status --porcelain --untracked-files=no)
    if ($LASTEXITCODE -ne 0 -or $dirty.Count -ne 0) { throw 'STOP: tracked checkout not clean.' }
    $initdb = Join-Path $PgBin 'initdb.exe'
    Assert-PlainFile $initdb
    $version = & $initdb --version
    if ($LASTEXITCODE -ne 0 -or $version -notmatch '^initdb \(PostgreSQL\) 18(?:\.|$)') { throw 'STOP: PG18 initdb required.' }
    Write-Host '12C STAGING ONLY: initialize a NEW PG18 cluster at D:\PROJECT\kopra-staging-pg18.'
    Write-Host 'No ARUshop, production, audit database, application DB, or server startup.'
    Write-Host 'Use a new strong staging postgres password at the native password prompts. Do not share it.'
    if ((Read-Host 'Type STAGING_ONLY to approve new staging cluster initialization') -cne 'STAGING_ONLY') {
        throw 'STOP: confirmation required.'
    }
    # Recheck immediately before the sole initialization write. No port is reserved.
    Assert-FreshTarget
    & $initdb "--pgdata=$Cluster" --username=postgres --auth=scram-sha-256 --encoding=UTF8 --locale=C --pwprompt --no-clean --no-instructions
    if ($LASTEXITCODE -ne 0) { throw 'STOP: initdb incomplete. Preserve the target; never start or rerun blindly.' }
    Assert-PlainDirectory $Cluster
    $config = Join-Path $Cluster 'postgresql.conf'
    $hba = Join-Path $Cluster 'pg_hba.conf'
    $pgVersion = Join-Path $Cluster 'PG_VERSION'
    foreach ($file in @($config,$hba,$pgVersion)) { Assert-PlainFile $file }
    if ((Get-Content -LiteralPath $pgVersion -Raw).Trim() -cne '18') { throw 'STOP: cluster version mismatch.' }
    $rules = @(Get-Content -LiteralPath $hba | Where-Object { $_ -match '^\s*(local|host\w*)\s+' })
    if ($rules.Count -eq 0 -or @($rules | Where-Object { $_ -notmatch '\bscram-sha-256\s*(?:#.*)?$' }).Count -ne 0) {
        throw 'STOP: unexpected HBA authentication.'
    }
    if (Select-String -LiteralPath $config -Pattern '^\s*(port|listen_addresses)\s*=' -Quiet) {
        throw 'STOP: unexpected active port/bind configuration.'
    }
    Add-Content -LiteralPath $config -Encoding ASCII -Value @('', '# KOPRA isolated staging only', "listen_addresses = '127.0.0.1'", 'port = 5437')
    $active = @(Get-Content -LiteralPath $config | Where-Object { $_ -match '^\s*(port|listen_addresses)\s*=' })
    if ($active.Count -ne 2 -or $active -cnotcontains "listen_addresses = '127.0.0.1'" -or $active -cnotcontains 'port = 5437') {
        throw 'STOP: staging configuration verification failed.'
    }
    [pscustomobject]@{
        scope='STAGING_CLUSTER_INIT_ONLY_NO_START'; checkout=$head; clusterFolder=$Cluster
        proposedDatabase='kopra_stage_v1'; dbPort=$DbPort; httpPort=$HttpPort; bind='127.0.0.1'
        pgVersion=18; authentication='scram-sha-256'; encoding='UTF8'; locale='C'
        clusterConfigured=$true; serverStarted=$false; applicationDatabaseCreated=$false
        productionReady=$false; completed=$true
    } | ConvertTo-Json
} catch {
    Write-Error 'STOP: staging initialization not completed. If target exists, preserve it; do not reset, rerun, or start any server.'
    exit 1
}
