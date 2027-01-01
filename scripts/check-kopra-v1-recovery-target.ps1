[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
# Read-only OS discovery for an entirely new synthetic rehearsal.
$Root=Split-Path -Parent $PSScriptRoot
$Parent='D:\PROJECT'
$App='D:\PROJECT\KOPRA-V1-REHEARSAL'
$Cluster='D:\PROJECT\kopra-rehearsal-pg18'
$DbPort=5438
$HttpPort=3101
function Assert-PlainDirectory([string]$Path) {
    $i=Get-Item -LiteralPath $Path -Force
    if (!$i.PSIsContainer -or ($i.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'PATH_NOT_PLAIN' }
}
try {
    if ($env:OS -ne 'Windows_NT' -or $Root -ine 'D:\PROJECT\KOPRA-V1-STAGING') { throw 'WRONG_CHECKOUT' }
    foreach($p in @('D:\',$Parent,$Root)) { Assert-PlainDirectory $p }
    $git=(Get-Command git -CommandType Application).Source
    $origin=& $git -C $Root remote get-url origin
    if ($LASTEXITCODE -ne 0 -or $origin -cnotmatch '^https://github\.com/tdjabumir-afk/kopra(?:\.git)?$') { throw 'WRONG_REPOSITORY' }
    $branch=& $git -C $Root branch --show-current
    if ($LASTEXITCODE -ne 0 -or $branch -cne 'build/kopra-v1') { throw 'WRONG_BRANCH' }
    $head=& $git -C $Root rev-parse HEAD
    if ($LASTEXITCODE -ne 0 -or $head -cnotmatch '^[0-9a-f]{40}$') { throw 'CHECKOUT_UNKNOWN' }
    $remote=& $git -C $Root rev-parse refs/remotes/origin/build/kopra-v1
    if ($LASTEXITCODE -ne 0 -or $remote -cne $head) { throw 'STALE_CHECKOUT' }
    $dirty=@(& $git -C $Root status --porcelain --untracked-files=no)
    if ($LASTEXITCODE -ne 0 -or $dirty.Count -ne 0) { throw 'TRACKED_CHECKOUT_NOT_CLEAN' }
    # Only examine the proposed names, without following matching entries.
    $occupied=@(Get-ChildItem -LiteralPath $Parent -Force | Where-Object {
        $_.Name -ieq (Split-Path -Leaf $App) -or $_.Name -ieq (Split-Path -Leaf $Cluster)
    }).Count -ne 0
    $listeners=@([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners())
    $dbOccupied=@($listeners | Where-Object {$_.Port -eq $DbPort}).Count -ne 0
    $httpOccupied=@($listeners | Where-Object {$_.Port -eq $HttpPort}).Count -ne 0
    $diskOk=[System.IO.DriveInfo]::new('D:\').AvailableFreeSpace -ge 10GB
    $clear=!($occupied -or $dbOccupied -or $httpOccupied) -and $diskOk
    [pscustomobject]@{
        scope='NEW_SYNTHETIC_REHEARSAL_OS_ONLY'; checkout=$head
        proposedDbPort=$DbPort; proposedHttpPort=$HttpPort; proposedBind='127.0.0.1'
        proposedPathsOccupied=$occupied; proposedDbPortOccupied=$dbOccupied
        proposedHttpPortOccupied=$httpOccupied; diskHeadroomOk=$diskOk
        targetClear=$clear; priorStagingRecovered=$false
        databaseExecution=$false; backupCompleted=$false; productionReady=$false; completed=$clear
    } | ConvertTo-Json
    if (!$clear) { exit 1 }
} catch {
    Write-Error 'STOP: rehearsal target discovery incomplete. Preserve all existing environments.'
    exit 1
}
