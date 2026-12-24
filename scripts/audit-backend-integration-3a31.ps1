[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$node=(Get-Command node -ErrorAction Stop).Source
$script=Join-Path $root 'backend\src\verify-3a3-integration.js'
$vault=Join-Path $env:LOCALAPPDATA 'KOPRA-Audit-5434\credentials.xml'
if(-not(Test-Path -LiteralPath $script -PathType Leaf)){throw 'Integration audit script missing.'}
if(-not(Test-Path -LiteralPath $vault -PathType Leaf)){throw 'Existing KOPRA DPAPI vault missing. No changes made.'}
if(-not(Test-Path -LiteralPath (Join-Path $root 'backend\node_modules\pg'))){throw 'Backend pg dependency missing.'}
$v=Import-Clixml -LiteralPath $vault
if($v.Target -cne 'kopra_test_audit_20261224@127.0.0.1:5434/3091'){throw 'Credential target mismatch. No changes made.'}
foreach($k in @('Admin','Api','Auth')){
    if($v.$k -isnot [Security.SecureString] -or $v.$k.Length -eq 0){throw 'Invalid audit credential. No changes made.'}
}
$keys=@('KOPRA_3A31_ADMIN','KOPRA_3A31_API','KOPRA_3A31_AUTH')
$old=@{}
foreach($k in $keys){$old[$k]=[Environment]::GetEnvironmentVariable($k,'Process')}
try{
    $env:KOPRA_3A31_ADMIN=[System.Net.NetworkCredential]::new('', $v.Admin).Password
    $env:KOPRA_3A31_API=[System.Net.NetworkCredential]::new('', $v.Api).Password
    $env:KOPRA_3A31_AUTH=[System.Net.NetworkCredential]::new('', $v.Auth).Password
    Write-Host '3A.3.1: auditing two isolated KOPRA databases on 127.0.0.1:5434; no writes or service restart.' -ForegroundColor Cyan
    & $node $script
    if($LASTEXITCODE -ne 0){throw 'Integration audit stopped. Send diagnostic lines only; never share credentials.'}
}finally{
    foreach($k in $keys){[Environment]::SetEnvironmentVariable($k,$old[$k],'Process');$old[$k]=$null}
    foreach($s in @($v.Admin,$v.Api,$v.Auth)){$s.Dispose()}
    $v=$null
}
