[CmdletBinding()]
param(
  [ValidateSet('Provision','Initialize','Inspect')][string]$Mode='Inspect',
  [string]$PsqlPath='C:\Program Files\PostgreSQL\18\bin\psql.exe'
)
$ErrorActionPreference='Stop'
$Root=Split-Path -Parent $PSScriptRoot
$names=@('KOPRA_V1_SANDBOX','KOPRA_V1_ADMIN_PASSWORD','KOPRA_V1_OWNER_PASSWORD','KOPRA_V1_AUTH_PASSWORD','KOPRA_V1_OPS_PASSWORD')
$prior=@{}
foreach ($n in $names) { $prior[$n]=[Environment]::GetEnvironmentVariable($n,'Process') }
function Read-Secret([string]$label) {
  $secret=Read-Host $label -AsSecureString
  $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secret.Dispose() }
}
try {
  Write-Host 'KOPRA V1 test only: PostgreSQL 18, 127.0.0.1:5434, D:/PROJECT/kopra-audit-pg18, kopra_test_v1_build.'
  Write-Host 'Tidak mengubah database atau sistem ARUshop. Tidak menghapus/reset sandbox yang lama.'
  $env:KOPRA_V1_SANDBOX='I_UNDERSTAND_CANDIDATE_ONLY'
  $env:KOPRA_V1_ADMIN_PASSWORD=Read-Secret 'Password postgres khusus cluster sandbox 5434'
  if ($Mode -eq 'Inspect') {
    & node (Join-Path $Root 'backend\src\build-v1\provision.js') --inspect
  } else {
    $env:KOPRA_V1_OWNER_PASSWORD=Read-Secret 'Password Owner baru, minimum 12 karakter'
    $confirm=Read-Secret 'Ulangi password Owner'
    if ($confirm -cne $env:KOPRA_V1_OWNER_PASSWORD) { throw 'Password Owner tidak cocok; tidak ada perubahan.' }
    $confirm=$null
    $env:KOPRA_V1_AUTH_PASSWORD=Read-Secret 'Password role auth baru, minimum 16 ASCII printable tanpa spasi'
    $env:KOPRA_V1_OPS_PASSWORD=Read-Secret 'Password role ops baru (berbeda), minimum 16 ASCII printable tanpa spasi'
    if ($Mode -eq 'Provision') {
      & node (Join-Path $Root 'backend\src\build-v1\provision.js') --provision-fresh $PsqlPath
    } else {
      & node (Join-Path $Root 'backend\src\build-v1\provision.js') --initialize-fresh-credentials
    }
  }
  if ($LASTEXITCODE -ne 0) { throw 'STOP: provision/inspect gagal; tidak mereplay atau mereset otomatis.' }
} finally {
  $confirm=$null
  foreach ($n in $names) { [Environment]::SetEnvironmentVariable($n,$prior[$n],'Process') }
}
