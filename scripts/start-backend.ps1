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
$previousToken = $env:KOPRA_REPORT_TOKEN
$previousUser = $env:KOPRA_DB_USER
try {
 Write-Host 'KOPRA Tahap 2B.2 - instalasi dependency terkunci' -ForegroundColor Cyan
 & $Npm ci --ignore-scripts --no-audit --no-fund
 if ($LASTEXITCODE -ne 0) { throw 'npm ci gagal; periksa koneksi internet dan kirim error.' }
 & $Npm test
 if ($LASTEXITCODE -ne 0) { throw 'Pengujian backend gagal. Backend tidak dijalankan.' }
 if (-not (Test-Path -LiteralPath '.env')) { Copy-Item -LiteralPath '.env.example' -Destination '.env' }
 # Override legacy .env username from 2A only for this local start.
 $env:KOPRA_DB_USER = 'kopra_test_20261223_api'
 $secure = Read-Host 'Password BARU akun API KOPRA (bukan postgres)' -AsSecureString
 $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try { $env:KOPRA_DB_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
 finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secure.Dispose() }
 $secureToken = Read-Host 'Kunci laporan lokal (minimal 24 karakter, berbeda dari password DB)' -AsSecureString
 $tokenPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
 try { $env:KOPRA_REPORT_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($tokenPtr) }
 finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($tokenPtr); $secureToken.Dispose() }
 Write-Host 'Memverifikasi database KOPRA dan memulai server read-only...' -ForegroundColor Cyan
 & $Node src/index.js
 if ($LASTEXITCODE -ne 0) { throw 'Backend gagal dimulai. Periksa pesan STOP.' }
} finally {
 if ($null -eq $previousPassword) { Remove-Item Env:KOPRA_DB_PASSWORD -ErrorAction SilentlyContinue } else { $env:KOPRA_DB_PASSWORD = $previousPassword }
 if ($null -eq $previousUser) { Remove-Item Env:KOPRA_DB_USER -ErrorAction SilentlyContinue } else { $env:KOPRA_DB_USER = $previousUser }
 if ($null -eq $previousToken) { Remove-Item Env:KOPRA_REPORT_TOKEN -ErrorAction SilentlyContinue } else { $env:KOPRA_REPORT_TOKEN = $previousToken }
 $previousToken = $null
 $previousPassword = $null
 Pop-Location
}
