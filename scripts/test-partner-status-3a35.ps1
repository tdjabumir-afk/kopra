[CmdletBinding()]
param([switch]$Resume)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$psql='C:\Program Files\PostgreSQL\18\bin\psql.exe'
$node=(Get-Command node -ErrorAction Stop).Source
$db='kopra_test_3a35_20261225'
$vault=Join-Path $env:LOCALAPPDATA 'KOPRA-Audit-5434\credentials.xml'
$seven=Join-Path $root 'database\candidates\007_partner_identity.sql'
$eight=Join-Path $root 'database\candidates\008_master_read.sql'
$nine=Join-Path $root 'database\candidates\009_master_create.sql'
$ten=Join-Path $root 'database\candidates\010_master_edit.sql'
$eleven=Join-Path $root 'database\candidates\011_partner_status.sql'
$sqlTest=Join-Path $root 'database\candidate-tests\3a35_partner_status.sql'
$test=Join-Path $root 'backend\src\verify-partner-status.js'
foreach($file in @($psql,$vault,$seven,$eight,$nine,$ten,$eleven,$sqlTest,$test)){if(-not(Test-Path -LiteralPath $file -PathType Leaf)){throw "Required file missing: $file"}}
if(-not(Test-Path -LiteralPath (Join-Path $root 'backend\node_modules\pg'))){throw 'Existing backend pg dependency missing.'}
# Run legacy and new offline tests before creating the candidate database.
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
    if($LASTEXITCODE -ne 0){throw "Partner status candidate stopped: psql exit $LASTEXITCODE"}
}
$keys=@('PGPASSWORD','PGCONNECT_TIMEOUT','KOPRA_3A35_ADMIN')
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
    Write-Host 'PASS: prior five databases verified read-only; preparing separate 3A.3.5 database.' -ForegroundColor Green
    $exists=(Invoke-Pg -PgArgs @('-d','postgres','-Atq','-c',"SELECT count(*) FROM pg_database WHERE datname='$db'")) -join ''
    if($exists.Trim() -eq '0'){
        if($Resume){throw 'No candidate database to resume.'}
        & (Join-Path $root 'scripts\setup-local.ps1') -Database $db -PgHost '127.0.0.1' -Port 5434 -PgUser 'postgres' -Psql $psql
    }elseif($exists.Trim() -eq '1'){
        if(-not $Resume){throw 'Candidate exists. Use -Resume only for the existing 3A.3.5 candidate; no overwrite.'}
    }else{throw 'Unexpected candidate database count.'}
    $version=(Invoke-Pg -PgArgs @('-d',$db,'-Atq','-c','SELECT array_agg(version ORDER BY version)::text FROM kopra.migrations')) -join ''
    if($version.Trim() -ceq '{1,2,3,4,5,6}'){
        Invoke-Pg -PgArgs @('-d',$db,'-f',$seven)
        $version='{1,2,3,4,5,6,7}'
    }
    if($version.Trim() -ceq '{1,2,3,4,5,6,7}'){
        Invoke-Pg -PgArgs @('-d',$db,'-f',$eight)
        $version='{1,2,3,4,5,6,7,8}'
    }
    if($version.Trim() -ceq '{1,2,3,4,5,6,7,8}'){
        Invoke-Pg -PgArgs @('-d',$db,'-f',$nine)
        $version='{1,2,3,4,5,6,7,8,9}'
    }
    if($version.Trim() -ceq '{1,2,3,4,5,6,7,8,9}'){
        Invoke-Pg -PgArgs @('-d',$db,'-f',$ten)
        $version='{1,2,3,4,5,6,7,8,9,10}'
    }
    if($version.Trim() -ceq '{1,2,3,4,5,6,7,8,9,10}'){
        Invoke-Pg -PgArgs @('-d',$db,'-f',$eleven)
    }elseif($version.Trim() -cne '{1,2,3,4,5,6,7,8,9,10,11}'){throw 'Incomplete candidate baseline. Stop; no cleanup attempted.'}
    Invoke-Pg -PgArgs @('-d',$db,'-f',$sqlTest)
    $env:KOPRA_3A35_ADMIN=$env:PGPASSWORD
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
    & $node $test
    if($LASTEXITCODE -ne 0){throw 'Partner status API test failed. Send diagnostic output only; never share passwords.'}
}finally{
    foreach($k in $keys){[Environment]::SetEnvironmentVariable($k,$old[$k],'Process');$old[$k]=$null}
    $v.Admin.Dispose()
    $v=$null
}
