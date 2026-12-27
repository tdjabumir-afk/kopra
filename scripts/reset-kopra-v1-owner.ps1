[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$Root=Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'kopra-v1-local-credentials.ps1')
$names=@('KOPRA_V1_SANDBOX','KOPRA_V1_ADMIN_PASSWORD','KOPRA_V1_OWNER_PASSWORD','KOPRA_V1_AUTH_PASSWORD','KOPRA_V1_OPS_PASSWORD')
$prior=@{}
foreach ($n in $names) { $prior[$n]=[Environment]::GetEnvironmentVariable($n,'Process') }
try {
  Write-Host 'KOPRA V1 sandbox ONLY: reset Owner di kopra_test_v1_build port 5434. Server KOPRA harus berhenti. Tidak mengubah ARUshop.'
  $creds=Read-KopraCredentials
  $env:KOPRA_V1_ADMIN_PASSWORD=Read-KopraSecret 'Password postgres sandbox 5434 yang lama (3 karakter jika sebelumnya demikian)'
  $env:KOPRA_V1_OWNER_PASSWORD=Read-KopraSecret 'Buat password Owner baru, minimum 12 karakter'
  $confirm=Read-KopraSecret 'Ulangi password Owner baru'
  if ($confirm -cne $env:KOPRA_V1_OWNER_PASSWORD) { throw 'Password Owner tidak sama, tidak ada perubahan.' }
  $confirm=$null
  $env:KOPRA_V1_AUTH_PASSWORD=$creds.auth
  $env:KOPRA_V1_OPS_PASSWORD=$creds.ops
  $env:KOPRA_V1_SANDBOX='I_UNDERSTAND_CANDIDATE_ONLY'
  & node (Join-Path $Root 'backend\src\build-v1\provision.js') --reset-owner
  if ($LASTEXITCODE -ne 0) { throw 'STOP: reset Owner belum terverifikasi; jangan ulangi tanpa memeriksa pesan STOP.' }
} finally {
  $confirm=$null; $creds=$null
  foreach ($n in $names) { [Environment]::SetEnvironmentVariable($n,$prior[$n],'Process') }
}
