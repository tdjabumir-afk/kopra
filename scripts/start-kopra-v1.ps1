[CmdletBinding()]
param([switch]$Manual)
$ErrorActionPreference='Stop'
$Root=Split-Path -Parent $PSScriptRoot
$names=@('KOPRA_V1_SANDBOX','KOPRA_V1_AUTH_PASSWORD','KOPRA_V1_OPS_PASSWORD')
$prior=@{}
foreach ($n in $names) { $prior[$n]=[Environment]::GetEnvironmentVariable($n,'Process') }
. (Join-Path $PSScriptRoot 'kopra-v1-local-credentials.ps1')
try {
  Write-Host 'KOPRA V1 sandbox ONLY: PostgreSQL 5434, HTTP 3098, Ctrl+C untuk tutup. Tidak mengubah ARUshop.'
  $env:KOPRA_V1_SANDBOX='I_UNDERSTAND_CANDIDATE_ONLY'
  if (!$Manual -and (Test-Path -LiteralPath $KopraCredentialFile -PathType Leaf)) {
    $creds=Read-KopraCredentials
    $env:KOPRA_V1_AUTH_PASSWORD=$creds.auth
    $env:KOPRA_V1_OPS_PASSWORD=$creds.ops
    $creds=$null
    Write-Host 'Menggunakan kredensial lokal Windows terenkripsi.'
  } else {
    $env:KOPRA_V1_AUTH_PASSWORD=Read-KopraSecret 'Password role auth sandbox V1'
    $env:KOPRA_V1_OPS_PASSWORD=Read-KopraSecret 'Password role ops sandbox V1'
  }
  & node (Join-Path $Root 'backend\src\build-v1\start.js')
  if ($LASTEXITCODE -ne 0) { throw 'STOP: startup gagal; jangan ubah database lain.' }
} finally {
  foreach ($n in $names) { [Environment]::SetEnvironmentVariable($n,$prior[$n],'Process') }
}
