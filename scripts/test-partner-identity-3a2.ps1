[CmdletBinding()]
param([switch]$Resume)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$psql='C:\Program Files\PostgreSQL\18\bin\psql.exe'
$database='kopra_test_3a2_20261225'
$vault=Join-Path $env:LOCALAPPDATA 'KOPRA-Audit-5434\credentials.xml'
$node=(Get-Command node -ErrorAction Stop).Source
$candidate=Join-Path $root 'database\candidates\007_partner_identity.sql'
$tests=Join-Path $root 'database\candidate-tests\3a2_partner_identity.sql'
$concurrent=Join-Path $root 'backend\src\verify-partner-identity-concurrency.js'
foreach($file in @($psql,$vault,$candidate,$tests,$concurrent)){if(-not(Test-Path -LiteralPath $file -PathType Leaf)){throw "Required file missing: $file"}}
if(-not(Test-Path -LiteralPath (Join-Path $root 'backend\node_modules\pg'))){throw 'Existing backend pg dependency missing. Install backend dependencies before candidate setup.'}
$v=Import-Clixml -LiteralPath $vault
if($v.Target -cne 'kopra_test_audit_20261224@127.0.0.1:5434/3091' -or $v.Admin -isnot [Security.SecureString] -or $v.Admin.Length -eq 0){throw 'Existing DPAPI credential target mismatch.'}
$common=@('-X','-w','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','5434','-U','postgres')
function Invoke-Pg([string[]]$PgArgs){
    & $psql @common @PgArgs
    if($LASTEXITCODE -ne 0){throw "Candidate audit stopped: psql exit $LASTEXITCODE"}
}
$oldPassword=[Environment]::GetEnvironmentVariable('PGPASSWORD','Process')
$oldTimeout=[Environment]::GetEnvironmentVariable('PGCONNECT_TIMEOUT','Process')
try{
    $env:PGPASSWORD=[System.Net.NetworkCredential]::new('', $v.Admin).Password
    $env:PGCONNECT_TIMEOUT='5'
    # Read-only identity verification of the existing audit database BEFORE any candidate creation.
    $guard="BEGIN READ ONLY; SELECT CASE WHEN current_database()='kopra_test_audit_20261224' AND current_user='postgres' AND inet_server_port()=5434 AND inet_server_addr()='127.0.0.1'::inet AND lower(replace(current_setting('data_directory'),chr(92),'/'))='d:/project/kopra-audit-pg18' AND current_setting('server_version_num')::int BETWEEN 180000 AND 189999 AND (SELECT array_agg(version ORDER BY version) FROM kopra.migrations)=ARRAY[1,2,3,4,5,6] THEN 'PASS' ELSE 'STOP' END; ROLLBACK;"
    $identity=(Invoke-Pg -PgArgs @('-d','kopra_test_audit_20261224','-Atq','-c',$guard)) -join ''
    if($identity.Trim() -cne 'PASS'){throw 'Wrong isolated audit cluster. No candidate database created.'}
    Write-Host 'PASS: existing audit database verified read-only; using separate 3A.2 candidate database.' -ForegroundColor Green
    $exists=(Invoke-Pg -PgArgs @('-d','postgres','-Atq','-c',"SELECT count(*) FROM pg_database WHERE datname='$database'")) -join ''
    if($exists.Trim() -eq '0'){
        if($Resume){throw 'No candidate database to resume.'}
        & (Join-Path $root 'scripts\setup-local.ps1') -Database $database -PgHost '127.0.0.1' -Port 5434 -PgUser 'postgres' -Psql $psql
    }elseif($exists.Trim() -eq '1'){
        if(-not $Resume){throw 'Candidate database already exists. Use -Resume only for the existing 3A.2 candidate; nothing overwritten.'}
    }else{throw 'Unexpected candidate database count.'}
    $version=(Invoke-Pg -PgArgs @('-d',$database,'-Atq','-c','SELECT array_agg(version ORDER BY version)::text FROM kopra.migrations')) -join ''
    if($version.Trim() -ceq '{1,2,3,4,5,6}'){
        Invoke-Pg -PgArgs @('-d',$database,'-f',$candidate)
    }elseif($version.Trim() -cne '{1,2,3,4,5,6,7}'){
        throw 'Candidate baseline incomplete. Stop and send screenshot; no cleanup attempted.'
    }
    Invoke-Pg -PgArgs @('-d',$database,'-f',$tests)
    # Baseline financial smoke once more against the candidate; its fixtures roll back.
    Invoke-Pg -PgArgs @('-d',$database,'-f',(Join-Path $root 'database\tests\001_smoke.sql'))
    Invoke-Pg -PgArgs @('-d',$database,'-f',(Join-Path $root 'database\tests\004_reports.sql'))
    & $node $concurrent
    if($LASTEXITCODE -ne 0){throw 'Candidate concurrency verification failed.'}
    Write-Host 'PASS: KOPRA 3A.2 candidate SQL, ACL, finance regression, 6/6 concurrency; existing backend unchanged.' -ForegroundColor Green
}finally{
    [Environment]::SetEnvironmentVariable('PGPASSWORD',$oldPassword,'Process')
    [Environment]::SetEnvironmentVariable('PGCONNECT_TIMEOUT',$oldTimeout,'Process')
    $oldPassword=$null
    $v.Admin.Dispose()
    $v=$null
}
