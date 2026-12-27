[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$Root=Split-Path -Parent $PSScriptRoot
$names=@('KOPRA_V1_AUDIT','KOPRA_V1_OWNER_PASSWORD')
$prior=@{}
foreach ($n in $names) { $prior[$n]=[Environment]::GetEnvironmentVariable($n,'Process') }
function Read-Secret([string]$label) {
  $s=Read-Host $label -AsSecureString
  $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p);$s.Dispose() }
}
try {
  Write-Host 'AUDIT FINAL ONLY: synthetic writes on FRESH KOPRA V1 candidate at 127.0.0.1:3098. Audit records retained, never deletes. Do not run twice.'
  $env:KOPRA_V1_AUDIT='I_UNDERSTAND_SYNTHETIC_WRITE_ONLY'
  $env:KOPRA_V1_OWNER_PASSWORD=Read-Secret 'Password Owner sandbox V1'
  & node (Join-Path $Root 'backend\src\build-v1\audit-scenario.js') --run-synthetic
  if ($LASTEXITCODE -ne 0) { throw 'STOP: audit incomplete; inspect sandbox, never retry blindly.' }
}finally {
  foreach ($n in $names) { [Environment]::SetEnvironmentVariable($n,$prior[$n],'Process') }
}
