[CmdletBinding()]
param(
 [string]$Psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path -LiteralPath $Psql)) { $Psql = (Get-Command psql -ErrorAction Stop).Source }
# Fixed target for Timo's existing sandbox. Never connect to ARUshop.
$Database = 'kopra_test_20261223'
$Role = $Database + '_api'
$Common = @('-X','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','5433','-U','postgres','-d',$Database)
$Migration = Join-Path $Root 'database\migrations\004_backend_security.sql'
$Test = Join-Path $Root 'database\tests\003_backend_security.sql'
Write-Host "KOPRA 2B.1: $Database / $Role / port 5433" -ForegroundColor Cyan
Write-Host 'Masukkan password postgres lama, kemudian password BARU khusus akun API (dua kali).'
Write-Host 'Gunakan password baru yang kuat, berbeda dari postgres. Password tidak dikirim ke GitHub.'
# psql \password encrypts locally and prompts without echo. No plaintext argv/files.
& $Psql @Common -f $Migration -f $Test -c 'SET password_encryption = ''scram-sha-256''' -c "\password $Role"
if ($LASTEXITCODE -ne 0) { throw 'Setup keamanan belum selesai. Periksa error; akun API belum tentu siap.' }
Write-Host 'PASS: setup dan audit keamanan KOPRA. Jalankan start-backend.ps1 dengan password API BARU.' -ForegroundColor Green
