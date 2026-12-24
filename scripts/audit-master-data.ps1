[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$sql = Join-Path $root 'database\audits\3a1_master_data.sql'
$vault = Join-Path $env:LOCALAPPDATA 'KOPRA-Audit-5434\credentials.xml'

if (-not (Test-Path -LiteralPath $psql -PathType Leaf)) { throw 'PostgreSQL 18 psql not found.' }
if (-not (Test-Path -LiteralPath $sql -PathType Leaf)) { throw '3A.1 audit SQL not found.' }
if (-not (Test-Path -LiteralPath $vault -PathType Leaf)) { throw 'Existing encrypted KOPRA audit credential file not found. No database changes made.' }
$v = Import-Clixml -LiteralPath $vault
if ($v.Target -cne 'kopra_test_audit_20261224@127.0.0.1:5434/3091' -or
    $v.Admin -isnot [Security.SecureString] -or $v.Admin.Length -eq 0) {
    throw 'Credential target mismatch or invalid administrator credential.'
}

# Preserve any preexisting process-level variables; no password is put in argv or logs.
$oldPassword = [Environment]::GetEnvironmentVariable('PGPASSWORD','Process')
$oldTimeout = [Environment]::GetEnvironmentVariable('PGCONNECT_TIMEOUT','Process')
try {
    $env:PGPASSWORD = [System.Net.NetworkCredential]::new('', $v.Admin).Password
    $env:PGCONNECT_TIMEOUT = '5'
    Write-Host 'KOPRA 3A.1: 127.0.0.1:5434 / kopra_test_audit_20261224 (read-only)' -ForegroundColor Cyan
    & $psql -X -w -h 127.0.0.1 -p 5434 -U postgres -d kopra_test_audit_20261224 -v ON_ERROR_STOP=1 -f $sql
    if ($LASTEXITCODE -ne 0) { throw '3A.1 audit stopped. Send the error output only; do not share passwords.' }
} finally {
    [Environment]::SetEnvironmentVariable('PGPASSWORD',$oldPassword,'Process')
    [Environment]::SetEnvironmentVariable('PGCONNECT_TIMEOUT',$oldTimeout,'Process')
    $oldPassword = $null
    $v.Admin.Dispose()
    $v = $null
}
