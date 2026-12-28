[CmdletBinding()]
param([string]$PgBin='C:\Program Files\PostgreSQL\18\bin')
$ErrorActionPreference='Stop'
$Root=Split-Path -Parent $PSScriptRoot
$names=@('KOPRA_V1_BACKUP_CONFIRM','KOPRA_V1_ADMIN_PASSWORD')
$prior=@{}
foreach ($n in $names) { $prior[$n]=[Environment]::GetEnvironmentVariable($n,'Process') }
function Read-Secret([string]$label) {
  $s=Read-Host $label -AsSecureString
  $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p); $s.Dispose() }
}
try {
  Write-Host '11L TEST ONLY: source kopra_test_v1_build, PostgreSQL 18 loopback 5434.'
  Write-Host 'Stop KOPRA HTTP 3098 first; leave PostgreSQL sandbox running. No ARUshop, no overwrite/drop/reset.'
  Write-Host 'A new private restore database and local backup will be retained. Backup includes sensitive data; do not upload it.'
  if ((Read-Host 'Type TEST_ONLY if source contains ONLY authorized test data and other clients are closed') -cne 'TEST_ONLY') { throw 'STOP: test-only confirmation required.' }
  $env:KOPRA_V1_BACKUP_CONFIRM='TEST_ONLY'
  $env:KOPRA_V1_ADMIN_PASSWORD=Read-Secret 'Password postgres khusus cluster sandbox 5434'
  & node (Join-Path $Root 'backend\src\build-v1\backup-restore.js') $PgBin
  if ($LASTEXITCODE -ne 0) { throw 'STOP: backup/restore audit incomplete; retain files and target, inspect before retry.' }
} finally {
  foreach ($n in $names) { [Environment]::SetEnvironmentVariable($n,$prior[$n],'Process') }
}
