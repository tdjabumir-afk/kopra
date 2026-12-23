[CmdletBinding()]
param(
 [string]$Database = 'kopra_test_concurrency_20261223',
 [string]$PgHost = '127.0.0.1',
 [int]$Port = 5433,
 [string]$PgUser = 'postgres',
 [string]$Psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
)
$ErrorActionPreference = 'Stop'
if ($Database -cnotmatch '^kopra_test_concurrency_[a-z0-9_]+$') { throw 'STOP: nama database wajib kopra_test_concurrency_...' }
if ($PgHost -notin @('127.0.0.1','localhost','::1')) { throw 'STOP: hanya PostgreSQL lokal.' }
if (-not (Test-Path -LiteralPath $Psql)) { $Psql = (Get-Command psql -ErrorAction Stop).Source }
$Root = Split-Path -Parent $PSScriptRoot
$Common = @('-X','-w','-v','ON_ERROR_STOP=1','-P','pager=off','-h',$PgHost,'-p',"$Port",'-U',$PgUser)
function Invoke-Pg {
 param([string[]]$PgArgs)
 & $Psql @Common @PgArgs
 if ($LASTEXITCODE -ne 0) { throw "psql gagal (exit $LASTEXITCODE). Periksa pesan sebelum melanjutkan." }
}
function Invoke-Race {
 param([string]$Name,[string]$Sql,[string]$ExpectedError)
 Write-Host "Uji dua koneksi: $Name" -ForegroundColor Cyan
 $jobs = @()
 try {
  # First process holds its transaction lock for 4 seconds after posting.
  # Both workers execute the same logical action with independent connections.
  foreach ($worker in 1,2) {
   $statement = "BEGIN; SET LOCAL lock_timeout='20s'; SET LOCAL statement_timeout='30s'; $Sql; SELECT pg_sleep(4); COMMIT;"
   $jobs += Start-Job -ScriptBlock {
    param($Exe,$HostName,$PortNumber,$UserName,$DbName,$Statement)
    $ErrorActionPreference = 'Continue'
    $out = & $Exe -X -w -v ON_ERROR_STOP=1 -P pager=off -h $HostName -p $PortNumber -U $UserName -d $DbName -c $Statement 2>&1
    $code = $LASTEXITCODE
    [pscustomobject]@{ExitCode=$code;Output=($out | Out-String)}
   } -ArgumentList $Psql,$PgHost,$Port,$PgUser,$Database,$statement
  }
  $done = Wait-Job -Job $jobs -Timeout 90
  if (@($done).Count -ne 2) { throw 'Timeout menunggu dua sesi.' }
  $results = @($jobs | ForEach-Object { Receive-Job -Job $_ -ErrorAction Stop })
  if ($results.Count -ne 2) { throw 'Output pengujian dua sesi tidak lengkap.' }
  $success = @($results | Where-Object { $_.ExitCode -eq 0 })
  $failed = @($results | Where-Object { $_.ExitCode -ne 0 -and $_.Output -match $ExpectedError })
  if ($success.Count -ne 1 -or $failed.Count -ne 1) {
   $results | Format-List | Out-Host
   throw "FAIL: $Name. Harus tepat satu berhasil dan satu ditolak dengan alasan bisnis yang diharapkan."
  }
  Write-Host "PASS: $Name | 1 berhasil, 1 ditolak" -ForegroundColor Green
 } finally {
  $jobs | Where-Object { $_.State -eq 'Running' } | Stop-Job -ErrorAction SilentlyContinue
  $jobs | Remove-Job -Force -ErrorAction SilentlyContinue
 }
}
Write-Host "Target database UJI BARU: $PgHost port $Port / $Database"
$previousPassword = $env:PGPASSWORD
$secure = Read-Host 'Password PostgreSQL (tidak ditampilkan)' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
 $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
} finally {
 [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
 $secure.Dispose()
}
try {
 $version = Invoke-Pg -PgArgs @('-d','postgres','-Atc','SHOW server_version_num')
 if ([int]($version | Select-Object -Last 1) -lt 180000 -or [int]($version | Select-Object -Last 1) -ge 190000) { throw 'STOP: PostgreSQL 18 diperlukan.' }
 $exists = Invoke-Pg -PgArgs @('-d','postgres','-Atc',"SELECT count(*) FROM pg_database WHERE datname='$Database'")
 if (($exists | Select-Object -Last 1) -ne '0') { throw 'STOP: database sudah ada. Gunakan nama kopra_test_concurrency_ baru. Tidak ada database yang ditimpa.' }
 Invoke-Pg -PgArgs @('-d','postgres','-c',"CREATE DATABASE $Database")
 $migrations = @(Get-ChildItem -LiteralPath (Join-Path $Root 'database\migrations') -Filter '*.sql' | Where-Object { $_.Name -match '^00[123]_' } | Sort-Object Name)
 if ($migrations.Count -ne 3) { throw 'Skrip ini dibuat untuk tiga migrasi fondasi.' }
 $migrationArgs = @('-d',$Database)
 foreach ($file in $migrations) { $migrationArgs += @('-f',$file.FullName) }
 Invoke-Pg -PgArgs $migrationArgs
 $fixture = @'
BEGIN;
SET LOCAL search_path=kopra,public;
DO $$
DECLARE o bigint; c bigint; b bigint; w bigint; p bigint;
BEGIN
 IF current_database() NOT LIKE 'kopra_test_concurrency_%' THEN RAISE EXCEPTION 'Database tidak diizinkan'; END IF;
 INSERT INTO users(username,name,password_hash,role_code) VALUES('race_owner','Owner Uji','TEST-NOT-LOGIN','OWNER') RETURNING id INTO o;
 INSERT INTO partners(code,name,kind,credit_limit) VALUES('RACE-C','Pengumpul Uji','PENGUMPUL',25000000) RETURNING id INTO c;
 INSERT INTO partners(code,name,kind) VALUES('RACE-B','Pembeli Uji','PEMBELI') RETURNING id INTO b;
 SELECT id INTO w FROM warehouses WHERE code='GDG-001';
 PERFORM set_price(o,'A',12000);
 PERFORM capital_deposit(o,'BANK',85000000,'Saldo awal simulasi');
 PERFORM approve_advance(o,new_advance(o,c,15000000,'Kulakan uji',current_date+30));
 p:=new_purchase(o,c,w,'A',1000000,20000);
 PERFORM validate_purchase(o,p);
END $$;
COMMIT;
'@
 Invoke-Pg -PgArgs @('-d',$Database,'-c',$fixture)
 $actor = "(SELECT id FROM kopra.users WHERE username='race_owner')"
 $collector = "(SELECT id FROM kopra.partners WHERE code='RACE-C')"
 $buyer = "(SELECT id FROM kopra.partners WHERE code='RACE-B')"
 $purchase = "(SELECT id FROM kopra.purchases WHERE partner_id=$collector)"
 $advance = "(SELECT id FROM kopra.advance_requests WHERE partner_id=$collector)"
 $lot = "(SELECT id FROM kopra.stock_lots WHERE purchase_id=$purchase)"
 Invoke-Race -Name 'Pembayaran nota penuh' -Sql "SELECT kopra.pay_purchase($actor,$purchase,10936800,'BANK','Bukti simulasi')" -ExpectedError 'Pembayaran tidak valid atau melebihi tagihan'
 Invoke-Race -Name 'Pencairan modal satu kali' -Sql "SELECT kopra.disburse_advance($actor,$advance,'BANK','Bukti simulasi')" -ExpectedError 'Modal belum disetujui atau sudah dicairkan'
 Invoke-Race -Name 'Reservasi 600 kg dari stok 980 kg' -Sql "SELECT kopra.new_sale($actor,$buyer,$lot,600000,15000,current_date+15)" -ExpectedError 'Stok tersedia tidak cukup'
 Invoke-Race -Name 'Pelunasan piutang penuh' -Sql "SELECT kopra.repay_advance($actor,$collector,15000000,'BANK','Bukti simulasi')" -ExpectedError 'Nominal melebihi piutang'
 $verify = @'
BEGIN;
SET LOCAL search_path=kopra,public;
SET LOCAL plpgsql.check_asserts=on;
DO $$
BEGIN
 ASSERT (SELECT count(*)=1 FROM payments),'Pembayaran duplikat';
 ASSERT (SELECT paid=10936800 FROM purchases),'Saldo tagihan salah';
 ASSERT (SELECT count(*)=1 FROM disbursements),'Pencairan duplikat';
 ASSERT (SELECT remaining=0 FROM advance_requests),'Pelunasan salah';
 ASSERT (SELECT count(*)=1 FROM sales WHERE status='DRAFT'),'Reservasi duplikat';
 ASSERT (SELECT qty_g=980000 FROM stock_lots),'Reservasi mengurangi fisik';
 ASSERT (SELECT balance=74063200 FROM cash_accounts WHERE code='BANK'),'Saldo bank salah';
 ASSERT NOT EXISTS(SELECT 1 FROM v_reconciliation WHERE difference<>0),'Rekonsiliasi gagal';
 RAISE NOTICE 'PASS: transaksi bersamaan dan seluruh rekonsiliasi';
END $$;
SELECT * FROM v_reconciliation ORDER BY check_name;
ROLLBACK;
'@
 Invoke-Pg -PgArgs @('-d',$Database,'-c',$verify)
 Write-Host 'PASS: 4 skenario dua koneksi dan 9 rekonsiliasi. Database uji sengaja dipertahankan untuk audit.' -ForegroundColor Green
} finally {
 if ($null -eq $previousPassword) { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue } else { $env:PGPASSWORD = $previousPassword }
 $previousPassword = $null
}
