[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$OutputPath)
$ErrorActionPreference='Stop'
$Root=Split-Path -Parent $PSScriptRoot
$names=@('KOPRA_INTEGRATION_COPY','KOPRA_INTEGRATION_COPY_ADMIN_PASSWORD')
$prior=@{}
foreach ($n in $names) { $prior[$n]=[Environment]::GetEnvironmentVariable($n,'Process') }
function Read-Secret([string]$label) {
  $s=Read-Host $label -AsSecureString
  $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p);$s.Dispose() }
}
try {
  if (Test-Path -LiteralPath $OutputPath) { throw 'Output file exists; choose a new path.' }
  Write-Host 'Read-only metadata on approved COPY only: 127.0.0.1:5435 / kopra_arushop_copy_v1. Original ARUshop is never connected.'
  $env:KOPRA_INTEGRATION_COPY='I_UNDERSTAND_RESTORED_COPY_ONLY'
  $env:KOPRA_INTEGRATION_COPY_ADMIN_PASSWORD=Read-Secret 'Password admin cluster integration copy 5435'
  & node (Join-Path $Root 'backend\src\build-v1\integration\preflight.js') --snapshot $OutputPath
  if ($LASTEXITCODE -ne 0) { throw 'STOP: copy identity or metadata snapshot failed; no writes.' }
}finally {
  foreach ($n in $names) { [Environment]::SetEnvironmentVariable($n,$prior[$n],'Process') }
}
