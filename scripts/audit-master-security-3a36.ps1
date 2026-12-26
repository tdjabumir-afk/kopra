[CmdletBinding()]
param([switch]$UnifiedHttp,[switch]$CustomerUi,[switch]$CustomerBrowser)
if(@(@($UnifiedHttp.IsPresent,$CustomerUi.IsPresent,$CustomerBrowser.IsPresent) | Where-Object {$_}).Count -gt 1){throw "Choose one audit mode."}
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$psql='C:\Program Files\PostgreSQL\18\bin\psql.exe'
$node=(Get-Command node -ErrorAction Stop).Source
$db='kopra_test_3a35_20261225'
$vault=Join-Path $env:LOCALAPPDATA 'KOPRA-Audit-5434\credentials.xml'
$test=Join-Path $root 'backend\src\verify-master-security.js'
foreach($file in @($psql,$vault,$test)){if(-not(Test-Path -LiteralPath $file -PathType Leaf)){throw "Required file missing: $file"}}
if(-not(Test-Path -LiteralPath (Join-Path $root 'backend\node_modules\pg'))){throw 'Existing backend pg dependency missing.'}
# Run legacy and new offline tests before opening the existing audit candidate.
Push-Location (Join-Path $root 'backend')
try {
    & npm.cmd test
    if($LASTEXITCODE -ne 0){throw 'Backend unit regression failed; no candidate setup attempted.'}
} finally {Pop-Location}
$v=Import-Clixml -LiteralPath $vault
if($v.Target -cne 'kopra_test_audit_20261224@127.0.0.1:5434/3091' -or $v.Admin -isnot [Security.SecureString] -or $v.Admin.Length -eq 0){throw 'Existing credential target mismatch.'}
$common=@('-X','-w','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','5434','-U','postgres')
function Invoke-Pg([string[]]$PgArgs){
    & $psql @common @PgArgs
    if($LASTEXITCODE -ne 0){throw "Master security audit stopped: psql exit $LASTEXITCODE"}
}
$keys=@('PGPASSWORD','PGCONNECT_TIMEOUT','KOPRA_3A36_ADMIN')
$old=@{}
foreach($k in $keys){$old[$k]=[Environment]::GetEnvironmentVariable($k,'Process')}
try{
    $env:PGPASSWORD=[System.Net.NetworkCredential]::new('', $v.Admin).Password
    $env:PGCONNECT_TIMEOUT='5'
    foreach($target in @(@{Name='kopra_test_audit_20261224';Versions='{1,2,3,4,5,6}'},@{Name='kopra_test_3a2_20261225';Versions='{1,2,3,4,5,6,7}'},@{Name='kopra_test_3a32_20261225';Versions='{1,2,3,4,5,6,7,8}'},@{Name='kopra_test_3a33_20261225';Versions='{1,2,3,4,5,6,7,8,9}'},@{Name='kopra_test_3a34_20261225';Versions='{1,2,3,4,5,6,7,8,9,10}'})){
        $name=$target.Name;$versions=$target.Versions
        $guard="BEGIN READ ONLY; SELECT CASE WHEN current_database()='$name' AND current_user='postgres' AND inet_server_port()=5434 AND inet_server_addr()='127.0.0.1'::inet AND lower(replace(current_setting('data_directory'),chr(92),'/'))='d:/project/kopra-audit-pg18' AND current_setting('server_version_num')::int BETWEEN 180000 AND 189999 AND (SELECT array_agg(version ORDER BY version)::text FROM kopra.migrations)='$versions' THEN 'PASS' ELSE 'STOP' END; ROLLBACK;"
        $identity=(Invoke-Pg -PgArgs @('-d',$name,'-Atq','-c',$guard)) -join ''
        if($identity.Trim() -cne 'PASS'){throw 'Existing audit/candidate identity mismatch. No new database created.'}
    }
    if($CustomerUi -or $CustomerBrowser){
        $guard="BEGIN READ ONLY; SELECT CASE WHEN current_database()='kopra_test_3a35_20261225' AND current_user='postgres' AND inet_server_port()=5434 AND inet_server_addr()='127.0.0.1'::inet AND lower(replace(current_setting('data_directory'),chr(92),'/'))='d:/project/kopra-audit-pg18' AND current_setting('server_version_num')::int BETWEEN 180000 AND 189999 AND (SELECT array_agg(version ORDER BY version)::text FROM kopra.migrations)='{1,2,3,4,5,6,7,8,9,10,11}' THEN 'PASS' ELSE 'STOP' END; ROLLBACK;"
        $identity=(Invoke-Pg -PgArgs @('-d','kopra_test_3a35_20261225','-Atq','-c',$guard)) -join ''
        if($identity.Trim() -cne 'PASS'){throw 'Previous 3A.3.5 candidate identity mismatch.'}
        Write-Host 'PASS: prior six databases verified read-only; auditing new 3A.4B candidate only.' -ForegroundColor Green
    }else{
        Write-Host 'PASS: prior five databases verified read-only; auditing existing isolated 3A.3.5 candidate only.' -ForegroundColor Green
    }
    $env:KOPRA_3A36_ADMIN=$env:PGPASSWORD
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
    if($CustomerBrowser){& $node $test --customer-ui-browser}
    elseif($CustomerUi){& $node $test --customer-ui}
    elseif($UnifiedHttp){& $node $test --unified-http}
    else {& $node $test}
    if($LASTEXITCODE -ne 0){throw 'Master security audit failed. Send diagnostic output only; never share passwords.'}
}finally{
    foreach($k in $keys){[Environment]::SetEnvironmentVariable($k,$old[$k],'Process');$old[$k]=$null}
    $v.Admin.Dispose()
    $v=$null
}
