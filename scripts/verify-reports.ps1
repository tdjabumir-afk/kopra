[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$base='http://127.0.0.1:3090/api/v1'
$health=Invoke-RestMethod "$base/health"
if ($health.stage -ne '2B.3A' -or $health.status -ne 'ready' -or $health.database.database -ne 'kopra_test_20261223' -or $health.database.port -ne 5433 -or $health.database.readOnly -ne $true -or $health.database.security.passed -ne 11 -or $health.database.reconciliation.passed -ne 9) { throw 'STOP: health target tidak sesuai.' }
$secure=Read-Host 'Kunci laporan lokal yang sama dengan saat server dimulai' -AsSecureString
$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
 $headers=@{Authorization=('Bearer '+[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr))}
 foreach ($name in @('purchase-payables','kulakan-balances','kulakan-aging','kulakan-card','stock','stock-shrink','sale-receivables','trial-balance','profit-monthly','balance-sheet','cash-flow-monthly')) {
  $r=Invoke-RestMethod -Uri "$base/reports/${name}?limit=1" -Headers $headers
  if ($r.ok -ne $true -or $r.report -ne $name -or $r.page.limit -ne 1) { throw "Laporan gagal: $name" }
  Write-Host "PASS: $name" -ForegroundColor Green
 }
 Write-Host 'PASS: HTTP 11/11 laporan, tanpa menampilkan data bisnis.' -ForegroundColor Green
} finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secure.Dispose(); $headers=$null }
