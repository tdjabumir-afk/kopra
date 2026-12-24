[CmdletBinding()]
param([switch]$TestPassword3)
$ErrorActionPreference='Stop'
$Root=Split-Path -Parent $PSScriptRoot
$oldAdmin=$env:KOPRA_ADMIN_PASSWORD
$oldOwner=$env:KOPRA_OWNER_PASSWORD
function Read-Secret([string]$label) {
 $s=Read-Host $label -AsSecureString
 $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
 try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) }
 finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p); $s.Dispose() }
}
try {
 Write-Host 'Hanya membuat owner pertama jika tabel users benar-benar kosong.'
 $env:KOPRA_ADMIN_PASSWORD=Read-Secret 'Password postgres port 5433'
 if ($TestPassword3) {
  Write-Host 'PERINGATAN: password 3 huruf hanya untuk sandbox read-only, bukan produksi.' -ForegroundColor Yellow
  $env:KOPRA_OWNER_PASSWORD=Read-Secret 'Password Owner UJI (tepat 3 huruf A-Z/a-z)'
  if ($env:KOPRA_OWNER_PASSWORD -cnotmatch '^[A-Za-z]{3}$') { throw 'Password uji harus tepat 3 huruf.' }
 } else {
  $env:KOPRA_OWNER_PASSWORD=Read-Secret 'Password BARU login aplikasi owner (minimal 12 karakter)'
 }
 $confirm=Read-Secret 'Ulangi password owner'
 if ($env:KOPRA_OWNER_PASSWORD -cne $confirm) { throw 'Password tidak sama; tidak ada perubahan.' }
 $confirm=$null
 if ($TestPassword3) {
  & node (Join-Path $Root 'backend\src\bootstrap-owner.js') --test-password-3
 } else {
  & node (Join-Path $Root 'backend\src\bootstrap-owner.js')
 }
 if ($LASTEXITCODE -ne 0) { throw 'Bootstrap tidak selesai. Jangan ubah akun lain.' }
} finally {
 $confirm=$null
 if ($null -eq $oldAdmin) { Remove-Item Env:KOPRA_ADMIN_PASSWORD -ErrorAction SilentlyContinue } else { $env:KOPRA_ADMIN_PASSWORD=$oldAdmin }
 if ($null -eq $oldOwner) { Remove-Item Env:KOPRA_OWNER_PASSWORD -ErrorAction SilentlyContinue } else { $env:KOPRA_OWNER_PASSWORD=$oldOwner }
}
