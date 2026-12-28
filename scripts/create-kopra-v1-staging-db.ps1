[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
# Create only the empty, private staging application database; no schema/role bootstrap.
$Root=Split-Path -Parent $PSScriptRoot
$Cluster='D:\PROJECT\kopra-staging-pg18'
$Bin='C:\Program Files\PostgreSQL\18\bin'
$Port=5437
$prior=@{}
$phase='PREFLIGHT'
function Plain([string]$Path,[bool]$Directory) {
    $item=Get-Item -LiteralPath $Path -Force
    if ([bool]$item.PSIsContainer -ne $Directory -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'PATH_NOT_PLAIN' }
}
function Confirm-Listener {
    foreach($d in @('D:\','D:\PROJECT',$Root,$Cluster,$Bin)) { Plain $d $true }
    $acl=Get-Acl -LiteralPath $Cluster
    $me=[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $trusted=@($me,'S-1-5-18','S-1-5-32-544')
    $rules=@($acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier]))
    if (!$acl.AreAccessRulesProtected -or $acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $me -or
        $rules.Count -ne 3 -or @($rules | Where-Object {$_.IdentityReference.Value -notin $trusted -or $_.AccessControlType -ne 'Allow' -or $_.IsInherited}).Count -ne 0) { throw 'STAGING_ACL_CHANGED' }
    $l=@(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop)
    if ($l.Count -ne 1 -or $l[0].LocalAddress -cne '127.0.0.1') { throw 'STAGING_LISTENER_MISMATCH' }
    Plain (Join-Path $Cluster 'postmaster.pid') $false
    $lines=@(Get-Content -LiteralPath (Join-Path $Cluster 'postmaster.pid'))
    if ($lines.Count -lt 4 -or $lines[0] -notmatch '^\d+$' -or [int]$lines[0] -ne $l[0].OwningProcess -or
        $lines[1].Replace('/','\') -ine $Cluster -or $lines[3] -ne '5437') { throw 'STAGING_POSTMASTER_MISMATCH' }
    $proc=Get-CimInstance Win32_Process -Filter ('ProcessId='+$l[0].OwningProcess)
    if ($proc.ExecutablePath -ine (Join-Path $Bin 'postgres.exe')) { throw 'STAGING_PROCESS_MISMATCH' }
    if (@([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | Where-Object {$_.Port -eq 3100}).Count -ne 0) { throw 'STAGING_HTTP_OCCUPIED' }
    return [int]$l[0].OwningProcess
}
try {
    if ($env:OS -ne 'Windows_NT' -or $Root -ine 'D:\PROJECT\KOPRA-V1-AUDIT') { throw 'WRONG_WINDOWS_CHECKOUT' }
    $pidBefore=Confirm-Listener
    $git=(Get-Command git -CommandType Application).Source
    $origin=& $git -C $Root remote get-url origin
    if ($LASTEXITCODE -ne 0 -or $origin -cnotmatch '^https://github\.com/tdjabumir-afk/kopra(?:\.git)?$') { throw 'WRONG_REPOSITORY' }
    $branch=& $git -C $Root branch --show-current
    if ($LASTEXITCODE -ne 0 -or $branch -cne 'build/kopra-v1') { throw 'WRONG_BRANCH' }
    $head=& $git -C $Root rev-parse HEAD
    if ($LASTEXITCODE -ne 0 -or $head -cnotmatch '^[0-9a-f]{40}$') { throw 'UNKNOWN_CHECKOUT' }
    $remote=& $git -C $Root rev-parse refs/remotes/origin/build/kopra-v1
    if ($LASTEXITCODE -ne 0 -or $remote -cne $head) { throw 'STALE_CHECKOUT' }
    $dirty=@(& $git -C $Root status --porcelain --untracked-files=no)
    if ($LASTEXITCODE -ne 0 -or $dirty.Count -ne 0) { throw 'TRACKED_CHECKOUT_NOT_CLEAN' }
    $psql=Join-Path $Bin 'psql.exe'
    Plain $psql $false
    $version=& $psql --version
    if ($LASTEXITCODE -ne 0 -or $version -notmatch '^psql \(PostgreSQL\) 18(?:\.|$)') { throw 'PSQL18_REQUIRED' }
    Write-Host '12C STAGING ONLY: create new empty kopra_stage_v1 in verified cluster 5437.'
    Write-Host 'No migrations, application accounts, server restart or production database. Database timezone: Asia/Jayapura.'
    if ((Read-Host 'Type CREATE_STAGING_DB_ONLY to approve') -cne 'CREATE_STAGING_DB_ONLY') { throw 'CONFIRMATION_REQUIRED' }
    foreach($item in Get-ChildItem Env: | Where-Object {$_.Name -match '^PG'}) {
        $prior[$item.Name]=$item.Value
        [Environment]::SetEnvironmentVariable($item.Name,$null,'Process')
    }
    if ((Confirm-Listener) -ne $pidBefore) { throw 'STAGING_LISTENER_CHANGED' }
    # All -c statements execute in ONE psql session; ON_ERROR_STOP prevents DDL after guard failure.
    $guard=@'
DO $guard$
BEGIN
 IF current_database() <> 'postgres' OR current_user <> 'postgres' OR session_user <> 'postgres'
 OR inet_server_port() IS DISTINCT FROM 5437 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR current_setting('listen_addresses') <> '127.0.0.1'
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 OR lower(replace(current_setting('data_directory'),chr(92),'/')) <> 'd:/project/kopra-staging-pg18'
 OR current_setting('server_encoding') <> 'UTF8'
 OR NOT EXISTS (SELECT FROM pg_roles WHERE rolname=current_user AND rolsuper)
 THEN RAISE EXCEPTION 'STAGING_IDENTITY_MISMATCH'; END IF;
 IF NOT pg_try_advisory_lock(883740137) THEN RAISE EXCEPTION 'STAGING_PROVISION_BUSY'; END IF;
 IF (SELECT array_agg(datname::text ORDER BY datname) FROM pg_database) IS DISTINCT FROM ARRAY['postgres','template0','template1']
 OR EXISTS(SELECT FROM pg_roles WHERE rolname <> 'postgres' AND rolname !~ '^pg_')
 OR EXISTS(SELECT FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND backend_type='client backend')
 THEN RAISE EXCEPTION 'STAGING_NOT_FRESH_OR_IN_USE'; END IF;
 IF NOT EXISTS (SELECT FROM pg_timezone_names WHERE name='Asia/Jayapura') THEN RAISE EXCEPTION 'WIT_TIMEZONE_UNAVAILABLE'; END IF;
END
$guard$;
'@
    $verify=@'
BEGIN READ ONLY;
DO $verify$
BEGIN
 IF (SELECT array_agg(datname::text ORDER BY datname) FROM pg_database) IS DISTINCT FROM ARRAY['kopra_stage_v1','postgres','template0','template1']
 OR NOT EXISTS (
 SELECT FROM pg_database d WHERE d.datname='kopra_stage_v1' AND pg_get_userbyid(d.datdba)='postgres'
 AND pg_encoding_to_char(d.encoding)='UTF8'
 AND shobj_description(d.oid,'pg_database')='KOPRA V1 isolated staging; fresh build only'
 AND NOT EXISTS(SELECT FROM aclexplode(COALESCE(d.datacl,acldefault('d',d.datdba))) a WHERE a.grantee=0)
 AND EXISTS(SELECT FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) setting(value) WHERE s.setdatabase=d.oid AND s.setrole=0 AND lower(split_part(setting.value,'=',1))='timezone' AND split_part(setting.value,'=',2)='Asia/Jayapura')
 ) THEN RAISE EXCEPTION 'STAGING_DB_VERIFY_FAILED'; END IF;
END
$verify$;
SELECT json_build_object('database','kopra_stage_v1','owner','postgres','privateFromPublic',true,'dbTimezone','Asia/Jayapura','encoding','UTF8','catalogVerified',true);
ROLLBACK;
'@
    $phase='CREATE_AND_VERIFY'
    Write-Host 'Enter the separate staging postgres password. Do not share it.'
    $raw=@(& $psql -X -qAt -W -v ON_ERROR_STOP=1 -d 'host=127.0.0.1 port=5437 dbname=postgres user=postgres sslmode=disable gssencmode=disable connect_timeout=5' `
        -c 'SET default_transaction_read_only=on; SET search_path=pg_catalog,pg_temp; SET statement_timeout=60000;' `
        -c $guard `
        -c 'SET default_transaction_read_only=off' `
        -c 'CREATE DATABASE kopra_stage_v1 WITH OWNER postgres TEMPLATE template0' `
        -c "BEGIN; REVOKE ALL ON DATABASE kopra_stage_v1 FROM PUBLIC; COMMENT ON DATABASE kopra_stage_v1 IS 'KOPRA V1 isolated staging; fresh build only'; ALTER DATABASE kopra_stage_v1 SET timezone TO 'Asia/Jayapura'; COMMIT;" `
        -c $verify)
    if ($LASTEXITCODE -ne 0 -or $raw.Count -ne 1) { throw 'STAGING_CREATE_OR_VERIFY_FAILED' }
    $result=$raw[0] | ConvertFrom-Json
    if ($result.database -cne 'kopra_stage_v1' -or !$result.catalogVerified -or !$result.privateFromPublic -or (Confirm-Listener) -ne $pidBefore) { throw 'STAGING_CREATE_RESULT_MISMATCH' }
    [pscustomobject]@{
        scope='STAGING_EMPTY_DATABASE_ONLY';checkout=$head;clusterFolder=$Cluster;dbPort=$Port
        database=$result.database;owner=$result.owner;privateFromPublic=$result.privateFromPublic
        dbTimezone=$result.dbTimezone;encoding=$result.encoding;catalogVerified=$true
        applicationDatabaseCreated=$true;migrationsApplied=0;applicationRolesCreated=$false
        productionReady=$false;completed=$true
    } | ConvertTo-Json
} catch {
    $code=$_.Exception.Message
    if ($code -notmatch '^[A-Z][A-Z_0-9]+$') { $code='UNEXPECTED_ERROR' }
    Write-Host "STOP: $phase / $code. Preserve staging database if created; do not drop, reset, rerun or stop any server."
    exit 1
} finally {
    foreach($key in $prior.Keys) { [Environment]::SetEnvironmentVariable($key,$prior[$key],'Process') }
}
