[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
# First start of the newly initialized test-only cluster, no application DB or service registration.
$Root=Split-Path -Parent $PSScriptRoot
$Cluster='D:\PROJECT\kopra-staging-pg18'
$App='D:\PROJECT\KOPRA-V1-STAGING'
$Bin='C:\Program Files\PostgreSQL\18\bin'
$Port=5437
$HttpPort=3100
$Log=Join-Path $Cluster 'kopra-staging-first-start.log'
$prior=@{}
$phase='PREFLIGHT'

function Plain([string]$Path,[bool]$Directory) {
    $item=Get-Item -LiteralPath $Path -Force
    if ([bool]$item.PSIsContainer -ne $Directory -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'PATH_NOT_PLAIN'
    }
}
function Assert-NoBroadClusterAccess {
    # Conservative root ACL gate; this is not an exhaustive effective-access audit.
    $acl=Get-Acl -LiteralPath $Cluster
    $broad=@('S-1-1-0','S-1-5-11','S-1-5-32-545','S-1-5-32-546','S-1-5-7')
    $rules=$acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier])
    foreach($rule in $rules) {
        if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -in $broad -and
            -not ($rule.PropagationFlags -band [System.Security.AccessControl.PropagationFlags]::InheritOnly)) {
            throw 'BROAD_CLUSTER_ACL_REVIEW_REQUIRED'
        }
        if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -in $broad -and
            $rule.InheritanceFlags -ne [System.Security.AccessControl.InheritanceFlags]::None) {
            throw 'BROAD_INHERITABLE_CLUSTER_ACL_REVIEW_REQUIRED'
        }
    }
}
function Assert-StoppedAndClear {
    $entries=@(Get-ChildItem -LiteralPath $Cluster -Force)
    if (@($entries | Where-Object {$_.Name -in @('postmaster.pid','postmaster.opts','kopra-staging-first-start.log')}).Count -ne 0) {
        throw 'NOT_FIRST_START_PRESERVE_AND_INSPECT'
    }
    if (@(Get-ChildItem -LiteralPath 'D:\PROJECT' -Force | Where-Object {$_.Name -ieq (Split-Path -Leaf $App)}).Count -ne 0) {
        throw 'STAGING_APP_PATH_OCCUPIED'
    }
    $listeners=@([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners())
    if (@($listeners | Where-Object {$_.Port -in @($Port,$HttpPort)}).Count -ne 0) { throw 'STAGING_PORT_OCCUPIED' }
}
function Assert-InitialConfig {
    foreach($d in @('D:\','D:\PROJECT',$Root,$Cluster,$Bin)) { Plain $d $true }
    foreach($f in @('PG_VERSION','postgresql.conf','postgresql.auto.conf','pg_hba.conf','pg_ident.conf')) {
        Plain (Join-Path $Cluster $f) $false
    }
    if ((Get-Content -LiteralPath (Join-Path $Cluster 'PG_VERSION') -Raw).Trim() -cne '18') { throw 'PG_VERSION_MISMATCH' }
    foreach($d in @('base','global','pg_wal','pg_tblspc')) { Plain (Join-Path $Cluster $d) $true }
    if (@(Get-ChildItem -LiteralPath (Join-Path $Cluster 'pg_tblspc') -Force).Count -ne 0) { throw 'UNEXPECTED_TABLESPACES' }
    # Inspect tree without following any junctions or symlinks.
    $pending=New-Object 'System.Collections.Generic.Stack[string]'
    $pending.Push($Cluster)
    while($pending.Count -gt 0) {
        foreach($item in Get-ChildItem -LiteralPath ($pending.Pop()) -Force) {
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'UNEXPECTED_CLUSTER_REPARSE_POINT' }
            if ($item.PSIsContainer) { $pending.Push($item.FullName) }
        }
    }
    $config=@(Get-Content -LiteralPath (Join-Path $Cluster 'postgresql.conf') | Where-Object { $_ -notmatch '^\s*(?:#|$)' })
    # PG18 Windows initdb also emits log_file_mode (ignored on Windows) and autovacuum_worker_slots.
    # Keep the explicit allowlist; neither option changes connection targets or authentication.
    $safeKeys=@('listen_addresses','port','max_connections','shared_buffers','dynamic_shared_memory_type','max_wal_size','min_wal_size','log_file_mode','log_timezone','autovacuum_worker_slots','datestyle','timezone','lc_messages','lc_monetary','lc_numeric','lc_time','default_text_search_config')
    foreach($line in $config) {
        if ($line -cnotmatch '^\s*([a-z_]+)\s*=') {
            Write-Host 'Unexpected active configuration syntax (value withheld).'
            throw 'UNEXPECTED_ACTIVE_CONFIG_REVIEW_REQUIRED'
        }
        if ($Matches[1] -cnotin $safeKeys) {
            Write-Host ('Unexpected active configuration key: '+$Matches[1])
            throw 'UNEXPECTED_ACTIVE_CONFIG_REVIEW_REQUIRED'
        }
    }
    $active=@($config | Where-Object {$_ -match '^\s*(port|listen_addresses)\s*='})
    if ($active.Count -ne 2 -or $active -cnotcontains "listen_addresses = '127.0.0.1'" -or $active -cnotcontains 'port = 5437') { throw 'STAGING_BIND_CONFIG_MISMATCH' }
    if (@(Get-Content -LiteralPath (Join-Path $Cluster 'postgresql.auto.conf') | Where-Object {$_ -notmatch '^\s*(?:#|$)'}).Count -ne 0) { throw 'UNEXPECTED_AUTO_CONFIG' }
    $hba=@(Get-Content -LiteralPath (Join-Path $Cluster 'pg_hba.conf') | Where-Object {$_ -notmatch '^\s*(?:#|$)'})
    if ($hba.Count -eq 0 -or @($hba | Where-Object {
        $_ -notmatch '^\s*(?:local\s+(?:all|replication)\s+all|host\s+(?:all|replication)\s+all\s+(?:127\.0\.0\.1/32|::1/128))\s+scram-sha-256\s*(?:#.*)?$'
    }).Count -ne 0) { throw 'UNEXPECTED_HBA_RULES' }
    if (@(Get-Content -LiteralPath (Join-Path $Cluster 'pg_ident.conf') | Where-Object {$_ -notmatch '^\s*(?:#|$)'}).Count -ne 0) { throw 'UNEXPECTED_IDENT_MAP' }
}
function Confirm-Listener {
    $l=@(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop)
    if ($l.Count -ne 1 -or $l[0].LocalAddress -cne '127.0.0.1') { throw 'STAGING_LISTENER_MISMATCH' }
    Plain (Join-Path $Cluster 'postmaster.pid') $false
    $lines=@(Get-Content -LiteralPath (Join-Path $Cluster 'postmaster.pid'))
    if ($lines.Count -lt 4 -or $lines[0] -notmatch '^\d+$' -or
        [int]$lines[0] -ne $l[0].OwningProcess -or
        $lines[1].Replace('/','\') -ine $Cluster -or $lines[3] -ne '5437') { throw 'STAGING_POSTMASTER_IDENTITY_MISMATCH' }
    $proc=Get-CimInstance Win32_Process -Filter ('ProcessId='+$l[0].OwningProcess)
    if ($proc.ExecutablePath -ine (Join-Path $Bin 'postgres.exe')) { throw 'STAGING_PROCESS_EXECUTABLE_MISMATCH' }
    return [int]$l[0].OwningProcess
}
try {
    if ($env:OS -ne 'Windows_NT' -or $Root -ine 'D:\PROJECT\KOPRA-V1-AUDIT') { throw 'WRONG_WINDOWS_CHECKOUT' }
    Assert-InitialConfig
    Assert-StoppedAndClear
    Assert-NoBroadClusterAccess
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
    foreach($name in @('pg_ctl','postgres','psql')) {
        $exe=Join-Path $Bin ($name+'.exe')
        Plain $exe $false
        $version=& $exe --version
        if ($LASTEXITCODE -ne 0 -or $version -notmatch '^\w+ \(PostgreSQL\) 18(?:\.|$)') { throw 'PG18_TOOLS_REQUIRED' }
    }
    Write-Host '12C STAGING FIRST START ONLY: PostgreSQL 5437, local-only, no app database.'
    if ((Read-Host 'Type START_STAGING_ONLY to approve') -cne 'START_STAGING_ONLY') { throw 'CONFIRMATION_REQUIRED' }
    # Clear inherited PostgreSQL client settings in this process only; restore on exit.
    foreach($item in Get-ChildItem Env: | Where-Object {$_.Name -match '^PG'}) {
        $prior[$item.Name]=$item.Value
        [Environment]::SetEnvironmentVariable($item.Name,$null,'Process')
    }
    Assert-InitialConfig
    Assert-NoBroadClusterAccess
    Assert-StoppedAndClear
    $phase='START'
    $ctl=Join-Path $Bin 'pg_ctl.exe'
    & $ctl start -D $Cluster -l $Log -w -t 60 -o '-p 5437 -h 127.0.0.1'
    if ($LASTEXITCODE -ne 0) { throw 'STAGING_START_INCOMPLETE' }
    $phase='LISTENER'
    $pidBefore=Confirm-Listener
    $phase='READ_ONLY_IDENTITY'
    Write-Host 'Enter the NEW staging postgres password (never share it).'
    $sql="BEGIN READ ONLY; SELECT json_build_object('dataDirectory',current_setting('data_directory'),'address',host(inet_server_addr()),'port',inet_server_port(),'bind',current_setting('listen_addresses'),'version',current_setting('server_version_num')::int,'encoding',current_setting('server_encoding'),'timezone',current_setting('TimeZone'),'databases',(SELECT json_agg(datname ORDER BY datname) FROM pg_database)); ROLLBACK;"
    $psql=Join-Path $Bin 'psql.exe'
    $raw=@(& $psql -X -qAt -W -v ON_ERROR_STOP=1 -d 'host=127.0.0.1 port=5437 dbname=postgres user=postgres sslmode=disable gssencmode=disable connect_timeout=5' -c $sql)
    if ($LASTEXITCODE -ne 0 -or $raw.Count -ne 1) { throw 'STAGING_AUTH_OR_SQL_FAILED' }
    $id=$raw[0] | ConvertFrom-Json
    if ($id.dataDirectory.Replace('/','\') -ine $Cluster -or $id.address -cne '127.0.0.1' -or $id.port -ne 5437 -or
        $id.bind -cne '127.0.0.1' -or $id.version -lt 180000 -or $id.version -ge 190000 -or $id.encoding -cne 'UTF8' -or
        ($id.databases -join ',') -cne 'postgres,template0,template1' -or (Confirm-Listener) -ne $pidBefore) { throw 'STAGING_SQL_IDENTITY_MISMATCH' }
    [pscustomobject]@{
        scope='STAGING_CLUSTER_FIRST_START_READ_ONLY_IDENTITY'; checkout=$head
        clusterFolder=$Cluster; dbPort=$Port; proposedHttpPort=$HttpPort; bind=$id.bind
        pgVersion=$id.version; encoding=$id.encoding; timezone=$id.timezone
        databases=$id.databases; broadRootAclGatePassed=$true; listenerIdentityVerified=$true
        serverStarted=$true; applicationDatabaseCreated=$false; productionReady=$false; completed=$true
    } | ConvertTo-Json -Depth 4
} catch {
    $code=$_.Exception.Message
    if ($code -notmatch '^[A-Z][A-Z_0-9]+$') { $code='UNEXPECTED_ERROR' }
    Write-Host "STOP: $phase / $code. Preserve cluster and log. No automatic stop, restart, reset or ACL changes."
    exit 1
} finally {
    foreach($key in $prior.Keys) { [Environment]::SetEnvironmentVariable($key,$prior[$key],'Process') }
}
