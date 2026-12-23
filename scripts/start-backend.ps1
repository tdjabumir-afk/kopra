[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root 'backend'
$Node = (Get-Command node -ErrorAction Stop).Source
$Npm = (Get-Command npm.cmd -ErrorAction Stop).Source
$version = & $Node -p 'process.versions.node'
if ($LASTEXITCODE -ne 0 -or $version -notmatch '^24\.') { throw 'Node.js 24 diperlukan. Periksa node -v.' }
Push-Location $Backend
$previousPassword = $env:KOPRA_DB_PASSWORD
try {
 Write-Host 'KOPRA Tahap 2A - instalasi dependency terkunci' -ForegroundColor Cyan
 & $Npm ci --ignore-scripts --no-audit --no-fund
 if ($LASTEXITCODE -ne 0) { throw 'npm ci gagal; periksa koneksi internet dan kirim error.' }
 & $Npm test
 if ($LASTEXITCODE -ne 0) { throw 'Pengujian backend gagal. Backend tidak dijalankan.' }
 if (-not (Test-Path -LiteralPath '.env')) { Copy-Item -LiteralPath '.env.example' -Destination '.env' }
 $secure = Read-Host 'Password PostgreSQL KOPRA (tidak ditampilkan)' -AsSecureString
 $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try { $env:KOPRA_DB_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
 finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secure.Dispose() }
 Write-Host 'Memverifikasi database KOPRA dan memulai server read-only...' -ForegroundColor Cyan
 & $Node src/index.js
 if ($LASTEXITCODE -ne 0) { throw 'Backend gagal dimulai. Periksa pesan STOP.' }
} finally {
 if ($null -eq $previousPassword) { Remove-Item Env:KOPRA_DB_PASSWORD -ErrorAction SilentlyContinue } else { $env:KOPRA_DB_PASSWORD = $previousPassword }
 $previousPassword = $null
 Pop-Location
}
