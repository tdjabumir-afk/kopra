[CmdletBinding()]
param([string]$Psql='C:\Program Files\PostgreSQL\18\bin\psql.exe')
$ErrorActionPreference='Stop'
$Root=Split-Path -Parent $PSScriptRoot
if (-not (Test-Path -LiteralPath $Psql)) { $Psql=(Get-Command psql -ErrorAction Stop).Source }
$Common=@('-X','-W','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','5433','-U','postgres','-d','kopra_test_20261223')
Write-Host 'KOPRA 2B.3A: hanya sandbox kopra_test_20261223 port 5433.'
Write-Host 'Masukkan password postgres; kemudian buat password role AUTH baru, berbeda dari API.'
& $Psql @Common -f (Join-Path $Root 'database\migrations\006_auth_foundation.sql') -f (Join-Path $Root 'database\tests\005_auth_security.sql') -f (Join-Path $Root 'database\tests\003_backend_security.sql') -c 'BEGIN READ WRITE' -c "SET LOCAL password_encryption='scram-sha-256'" -c '\password kopra_test_20261223_auth' -c 'COMMIT'
if ($LASTEXITCODE -ne 0) { throw 'STOP: migrasi/audit atau setup password auth gagal. Jangan lanjut.' }
Write-Host 'PASS: migrasi 006 dan audit role AUTH; password API lama tidak diubah.' -ForegroundColor Green
