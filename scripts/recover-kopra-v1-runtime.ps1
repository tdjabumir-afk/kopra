[CmdletBinding()]
param([switch]$Resume)
$ErrorActionPreference='Stop'
$Root=Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'kopra-v1-local-credentials.ps1')
$names=@('KOPRA_V1_SANDBOX','KOPRA_V1_ADMIN_PASSWORD','KOPRA_V1_AUTH_PASSWORD','KOPRA_V1_OPS_PASSWORD')
$prior=@{}
foreach ($n in $names) { $prior[$n]=[Environment]::GetEnvironmentVariable($n,'Process') }
try {
  Write-Host 'Recovery KOPRA V1 ONLY: 127.0.0.1:5434, kopra_test_v1_build. Tutup server KOPRA dahulu. Owner dan ARUshop tidak diubah.'
  $env:KOPRA_V1_ADMIN_PASSWORD=Read-KopraSecret 'Password postgres khusus sandbox 5434 (yang lama)'
  if ($Resume) {
    if (!(Test-Path -LiteralPath $KopraCredentialFile -PathType Leaf)) { throw 'File recovery tidak ada.' }
    $creds=Read-KopraCredentials
  } else {
    if (Test-Path -LiteralPath $KopraCredentialFile) { throw 'File kredensial sudah ada. Jangan timpa; gunakan -Resume jika recovery sebelumnya gagal.' }
    $rng=[System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
      $bytes=New-Object byte[] 32
      $rng.GetBytes($bytes); $auth=[Convert]::ToBase64String($bytes)
      do { $rng.GetBytes($bytes); $ops=[Convert]::ToBase64String($bytes) } while ($ops -ceq $auth)
      [Array]::Clear($bytes,0,$bytes.Length)
    } finally { $rng.Dispose() }
    $encrypted=[ordered]@{ version=1; auth=(ConvertTo-SecureString $auth -AsPlainText -Force | ConvertFrom-SecureString); ops=(ConvertTo-SecureString $ops -AsPlainText -Force | ConvertFrom-SecureString) }
    $null=New-Item -ItemType Directory -Force -Path (Split-Path -Parent $KopraCredentialFile)
    # CreateNew prevents overwriting a previous recovery; encrypted file is saved before changing DB.
    $stream=[IO.File]::Open($KopraCredentialFile,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try {
      $payload=[Text.Encoding]::UTF8.GetBytes(($encrypted | ConvertTo-Json -Compress))
      $stream.Write($payload,0,$payload.Length); $stream.Flush()
    } finally { $stream.Dispose() }
    $creds=Read-KopraCredentials
    if ($creds.auth -cne $auth -or $creds.ops -cne $ops) { throw 'Verifikasi penyimpanan lokal gagal.' }
  }
  $env:KOPRA_V1_SANDBOX='I_UNDERSTAND_CANDIDATE_ONLY'
  $env:KOPRA_V1_AUTH_PASSWORD=$creds.auth
  $env:KOPRA_V1_OPS_PASSWORD=$creds.ops
  & node (Join-Path $Root 'backend\src\build-v1\provision.js') --rotate-runtime-credentials
  if ($LASTEXITCODE -ne 0) { throw 'Recovery gagal. File terenkripsi dipertahankan; jangan reset database. Periksa pesan STOP sebelum -Resume.' }
  Write-Host 'PASS: role auth dan ops berhasil diverifikasi. Jalankan scripts\start-kopra-v1.ps1 tanpa mengetik password role.'
} finally {
  $auth=$null; $ops=$null; $creds=$null
  foreach ($n in $names) { [Environment]::SetEnvironmentVariable($n,$prior[$n],'Process') }
}
