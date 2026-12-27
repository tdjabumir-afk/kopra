[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$Root=Split-Path -Parent $PSScriptRoot
$names=@('KOPRA_V1_SANDBOX','KOPRA_V1_AUTH_PASSWORD','KOPRA_V1_OPS_PASSWORD')
$prior=@{}
foreach ($n in $names) { $prior[$n]=[Environment]::GetEnvironmentVariable($n,'Process') }
function Read-Secret([string]$label) {
  $secret=Read-Host $label -AsSecureString
  $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secret.Dispose() }
}
try {
  Write-Host 'KOPRA V1 sandbox ONLY: PostgreSQL 5434, HTTP 3098, Ctrl+C untuk tutup. Tidak mengubah ARUshop.'
  $env:KOPRA_V1_SANDBOX='I_UNDERSTAND_CANDIDATE_ONLY'
  $env:KOPRA_V1_AUTH_PASSWORD=Read-Secret 'Password role auth sandbox V1'
  $env:KOPRA_V1_OPS_PASSWORD=Read-Secret 'Password role ops sandbox V1'
  & node (Join-Path $Root 'backend\src\build-v1\start.js')
  if ($LASTEXITCODE -ne 0) { throw 'STOP: startup gagal; jangan ubah database lain.' }
} finally {
  foreach ($n in $names) { [Environment]::SetEnvironmentVariable($n,$prior[$n],'Process') }
}
