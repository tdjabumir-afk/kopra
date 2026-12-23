[CmdletBinding()]
param(
  [string]$Database = 'kopra_test_20261223',
  [string]$PgHost = '127.0.0.1',
  [int]$Port = 5433,
  [string]$PgUser = 'postgres',
  [string]$Psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
)
$ErrorActionPreference = 'Stop'
if ($Database -cnotmatch '^kopra_test_(?!concurrency_)[a-z0-9_]+$' -or $Database.Length -gt 59) { throw 'Nama database wajib kopra_test_... agar ARUshop tidak tersentuh.' }
if ($PgHost -notin @('127.0.0.1','localhost','::1')) { throw 'Skrip hanya untuk PostgreSQL lokal.' }
if (-not (Test-Path -LiteralPath $Psql)) { $Psql = (Get-Command psql -ErrorAction Stop).Source }
$Root = Split-Path -Parent $PSScriptRoot
$Common = @('-X','-v','ON_ERROR_STOP=1','-h',$PgHost,'-p',"$Port",'-U',$PgUser)
function Invoke-Pg {
    param([string[]]$PgArgs)
    & $Psql @Common @PgArgs
    if ($LASTEXITCODE -ne 0) { throw "psql gagal; exit $LASTEXITCODE. Tidak ada database ARUshop yang diubah." }
}
Write-Host "Target khusus KOPRA: $PgHost port $Port / $Database" -ForegroundColor Cyan
$version = Invoke-Pg -PgArgs @('-d','postgres','-Atc','SHOW server_version_num')
if ([int]($version | Select-Object -Last 1) -lt 180000 -or [int]($version | Select-Object -Last 1) -ge 190000) { throw 'Diperlukan PostgreSQL 18 untuk pengujian ini.' }
$exists = Invoke-Pg -PgArgs @('-d','postgres','-Atc',"SELECT count(*) FROM pg_database WHERE datname='$Database'")
if (($exists | Select-Object -Last 1) -ne '0') { throw "Database $Database sudah ada. Gunakan nama kopra_test_ baru untuk replay; skrip tidak akan menimpa atau menghapus." }
Invoke-Pg -PgArgs @('-d','postgres','-c',"CREATE DATABASE $Database")
foreach ($file in Get-ChildItem -LiteralPath (Join-Path $Root 'database\migrations') -Filter '*.sql' | Sort-Object Name) {
 Write-Host "Migrasi: $($file.Name)" -ForegroundColor Yellow
 Invoke-Pg -PgArgs @('-d',$Database,'-f',$file.FullName)
}
foreach ($file in Get-ChildItem -LiteralPath (Join-Path $Root 'database\tests') -Filter '*.sql' | Sort-Object Name) {
 Write-Host "Uji: $($file.Name)" -ForegroundColor Yellow
 Invoke-Pg -PgArgs @('-d',$Database,'-f',$file.FullName)
}
Write-Host 'SUKSES: migrasi dan pengujian database KOPRA selesai. Akun API baru belum memiliki password.' -ForegroundColor Green
