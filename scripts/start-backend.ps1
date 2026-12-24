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
$previousAuth = $env:KOPRA_AUTH_DB_PASSWORD
$previousUser = $env:KOPRA_DB_USER
try {
 Write-Host 'KOPRA Tahap 2B.3A - instalasi dependency terkunci' -ForegroundColor Cyan
 & $Npm ci --ignore-scripts --no-audit --no-fund
 if ($LASTEXITCODE -ne 0) { throw 'npm ci gagal; periksa koneksi internet dan kirim error.' }
 & $Npm test
 if ($LASTEXITCODE -ne 0) { throw 'Pengujian backend gagal. Backend tidak dijalankan.' }
 if (-not (Test-Path -LiteralPath '.env')) { Copy-Item -LiteralPath '.env.example' -Destination '.env' }
 # Override legacy .env username from 2A only for this local start.
 $env:KOPRA_DB_USER = 'kopra_test_20261223_api'
 $secure = Read-Host 'Password akun API KOPRA yang sudah ada (bukan postgres)' -AsSecureString
 $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try { $env:KOPRA_DB_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
 finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secure.Dispose() }
 $secureAuth=Read-Host 'Password role database AUTH KOPRA (berbeda dari API)' -AsSecureString
 $authPtr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureAuth)
 try { $env:KOPRA_AUTH_DB_PASSWORD=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($authPtr) }
 finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($authPtr); $secureAuth.Dispose() }
 Write-Host 'Memverifikasi database KOPRA dan memulai server read-only...' -ForegroundColor Cyan
 & $Node src/index.js --auto-report-token
 if ($LASTEXITCODE -ne 0) { throw 'Backend gagal dimulai. Periksa pesan STOP.' }
} finally {
 if ($null -eq $previousPassword) { Remove-Item Env:KOPRA_DB_PASSWORD -ErrorAction SilentlyContinue } else { $env:KOPRA_DB_PASSWORD = $previousPassword }
 if ($null -eq $previousUser) { Remove-Item Env:KOPRA_DB_USER -ErrorAction SilentlyContinue } else { $env:KOPRA_DB_USER = $previousUser }
 if ($null -eq $previousAuth) { Remove-Item Env:KOPRA_AUTH_DB_PASSWORD -ErrorAction SilentlyContinue } else { $env:KOPRA_AUTH_DB_PASSWORD = $previousAuth }
 $previousAuth=$null
 $previousPassword = $null
 Pop-Location
}
