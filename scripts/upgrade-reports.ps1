[CmdletBinding()]
param([string]$Psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe')
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path -LiteralPath $Psql)) { $Psql = (Get-Command psql -ErrorAction Stop).Source }
$Common = @('-X','-W','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','5433','-U','postgres','-d','kopra_test_20261223')
Write-Host 'KOPRA 2B.2 - sandbox 5433 / kopra_test_20261223. Password postgres, bukan API.'
# No password reset, no fixture, no database creation; audit runs within migration transaction.
& $Psql @Common -f (Join-Path $Root 'database\migrations\005_read_only_reports.sql') -f (Join-Path $Root 'database\tests\003_backend_security.sql') -f (Join-Path $Root 'database\tests\004_reports.sql')
if ($LASTEXITCODE -ne 0) { throw 'STOP: migrasi atau audit 2B.2 gagal. Jangan lanjut startup.' }
Write-Host 'PASS: migrasi 005, 11 hak akses, 9 rekonsiliasi, 11 view laporan.' -ForegroundColor Green
