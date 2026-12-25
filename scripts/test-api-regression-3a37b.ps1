[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$git=(Get-Command git -ErrorAction Stop).Source
Push-Location $root
try {
    $head=& $git rev-parse HEAD
    if($LASTEXITCODE -ne 0){throw 'Cannot identify checkout.'}
    Write-Host "Checkout: $head"
    $dirty=& $git status --porcelain --untracked-files=no
    if($LASTEXITCODE -ne 0 -or $dirty){throw 'STOP: tracked working tree must be clean.'}
    Write-Host 'Gate 1/2: isolated candidate unified HTTP integration'
    & (Join-Path $PSScriptRoot 'audit-master-security-3a36.ps1') -UnifiedHttp
    Write-Host 'PASS 1/2: unified HTTP candidate audit and cleanup'
    Write-Host 'Gate 2/2: previous isolated backend Owner, reports and RBAC'
    & (Join-Path $PSScriptRoot 'audit-local.ps1') -VerifyAll
    Write-Host 'PASS 2/2: legacy regression'
    Write-Host 'PASS: KOPRA 3A.3.7B unified HTTP integration and legacy regression 2/2.' -ForegroundColor Green
} finally {Pop-Location}
