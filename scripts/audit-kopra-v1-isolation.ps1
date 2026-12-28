[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$Root=Split-Path -Parent $PSScriptRoot
$names=@('KOPRA_11M_CONFIRM','KOPRA_11M_ADMIN_PASSWORD')
$prior=@{}
foreach ($n in $names) { $prior[$n]=[Environment]::GetEnvironmentVariable($n,'Process') }
function Read-Secret([string]$label) {
  $s=Read-Host $label -AsSecureString
  $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p); $s.Dispose() }
}
function Get-LoopbackListener([int]$Port) {
  $listeners=@(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
  if ($listeners.Count -ne 1 -or $listeners[0].LocalAddress -ne '127.0.0.1') { throw "STOP: expected one IPv4 loopback listener on KOPRA port $Port." }
  return $listeners[0].OwningProcess
}
try {
  Write-Host '11M KOPRA ONLY: read-only PostgreSQL 5434 and HTTP GET 3098. No ARUshop, no changes, no automatic repair.'
  if ((Read-Host 'Type KOPRA_SANDBOX_ONLY if this is the isolated test candidate') -cne 'KOPRA_SANDBOX_ONLY') { throw 'STOP: confirmation required.' }
  $head=& git -C $Root rev-parse --verify HEAD
  if ($LASTEXITCODE -ne 0 -or $head -notmatch '^[a-f0-9]{40}$') { throw 'STOP: Git revision unavailable.' }
  $dirty=@(& git -C $Root status --porcelain --untracked-files=no)
  if ($LASTEXITCODE -ne 0 -or $dirty.Count -ne 0) { throw 'STOP: tracked checkout changes; inspect before audit.' }
  Write-Host "CHECKOUT $head"
  $cluster=Get-Item -LiteralPath 'D:\PROJECT\kopra-audit-pg18' -Force
  $clusterParent=Get-Item -LiteralPath 'D:\PROJECT' -Force
  if (-not $cluster.PSIsContainer -or ($cluster.Attributes -band [IO.FileAttributes]::ReparsePoint) -or ($clusterParent.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'STOP: expected dedicated non-reparse cluster directory.' }
  $pgListener=Get-LoopbackListener 5434
  $httpListener=Get-LoopbackListener 3098
  $pgProcess=Get-CimInstance Win32_Process -Filter ("ProcessId="+$pgListener)
  $httpProcess=Get-CimInstance Win32_Process -Filter ("ProcessId="+$httpListener)
  $entry=Join-Path $Root 'backend\src\build-v1\start.js'
  $entryPattern='(?:^|[\s"])'+[regex]::Escape($entry)+'(?:$|[\s"])'
  if ($pgProcess.Name -ne 'postgres.exe' -or $httpProcess.Name -ne 'node.exe' -or $httpProcess.CommandLine -notmatch $entryPattern) { throw 'STOP: KOPRA listener process identity could not be established. Do not stop services automatically.' }
  Write-Host 'PASS 00 KOPRA_LOOPBACK_LISTENERS_AND_ENTRYPOINT'
  $env:KOPRA_11M_CONFIRM='KOPRA_SANDBOX_ONLY'
  $env:KOPRA_11M_ADMIN_PASSWORD=Read-Secret 'Password postgres khusus cluster sandbox 5434'
  & node (Join-Path $Root 'backend\src\build-v1\standalone-isolation.js')
  if ($LASTEXITCODE -ne 0) { throw 'STOP: isolation audit incomplete; inspect output, no automatic repair.' }
  if ((Get-LoopbackListener 5434) -ne $pgListener -or (Get-LoopbackListener 3098) -ne $httpListener) { throw 'STOP: listener changed during audit; do not accept interim results.' }
  Write-Host 'PASS 08 LISTENERS_STABLE_AUDIT_COMPLETE'
} finally {
  foreach ($n in $names) { [Environment]::SetEnvironmentVariable($n,$prior[$n],'Process') }
}
