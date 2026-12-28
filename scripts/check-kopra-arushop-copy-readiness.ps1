[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
# 11M.1: OS-only discovery. Never connect to a database or stop/start a service.
$cluster = 'D:\PROJECT\kopra-integration-pg18'
$port = 5435
try {
    $pg = 'C:\Program Files\PostgreSQL\18\bin'
    $toolsReady = @('psql.exe','pg_restore.exe','pg_ctl.exe','initdb.exe','pg_dump.exe' |
        Where-Object { -not (Test-Path -LiteralPath (Join-Path $pg $_) -PathType Leaf) }).Count -eq 0
    $clusterPresent = Test-Path -LiteralPath $cluster -PathType Container
    $versionFilePresent = $false
    $clusterReparse = $false
    if ($clusterPresent) {
        $clusterReparse = [bool]((Get-Item -LiteralPath $cluster -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)
        if (-not $clusterReparse) {
            $versionFilePresent = Test-Path -LiteralPath (Join-Path $cluster 'PG_VERSION') -PathType Leaf
        }
    }
    $listeners = @([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() |
        Where-Object { $_.Port -eq $port })
    $loopbackOnly = $listeners.Count -gt 0 -and @($listeners |
        Where-Object { $_.Address.ToString() -ne '127.0.0.1' }).Count -eq 0
    if ($clusterReparse) { $status = 'STOP_CLUSTER_REPARSE_POINT' }
    elseif ($listeners.Count -gt 0 -and -not $loopbackOnly) { $status = 'STOP_PORT_NOT_IPV4_LOOPBACK_ONLY' }
    elseif ($listeners.Count -gt 0 -and -not $versionFilePresent) { $status = 'STOP_PORT_IN_USE_UNVERIFIED' }
    elseif ($clusterPresent -and -not $versionFilePresent) { $status = 'STOP_EXISTING_DIRECTORY_UNVERIFIED' }
    elseif (-not $toolsReady) { $status = 'CHECK_PG18_TOOL_PATH' }
    elseif (-not $clusterPresent) { $status = 'COPY_CLUSTER_NOT_FOUND' }
    elseif ($listeners.Count -eq 0) { $status = 'CLUSTER_DIRECTORY_PRESENT_PORT_IDLE' }
    else { $status = 'CANDIDATE_PRESENT_IDENTITY_UNVERIFIED' }
    [ordered]@{
        scope = 'OS_DISCOVERY_ONLY_NO_DB_CONNECTION'
        expectedPort = $port
        expectedDatabase = 'kopra_arushop_copy_v1'
        expectedCluster = $cluster
        pg18ToolsAtExpectedPath = $toolsReady
        clusterDirectoryPresent = $clusterPresent
        pgVersionFilePresent = $versionFilePresent
        clusterReparsePoint = $clusterReparse
        listenerCount = $listeners.Count
        ipv4LoopbackOnly = $loopbackOnly
        status = $status
        databaseIdentityVerified = $false
        approvedCopyVerified = $false
    } | ConvertTo-Json
} catch {
    throw 'STOP: OS discovery failed. No database connection attempted. Do not start, stop, restore or reset anything.'
}
