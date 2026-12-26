$ErrorActionPreference = 'Stop'
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$db = 'kopra_test_3a5b_20261226'
if (-not (Test-Path $psql)) { throw 'psql not found' }
foreach ($suffix in @('master_read','master_create','master_edit','master_status','auth')) {
    $role = $db + '_' + $suffix
    $view = 'v_' + $suffix + '_security'
    Write-Host "Testing $role (enter existing runtime password)"
    $sql = "BEGIN READ ONLY; SELECT current_user AS runtime_role, session_user AS login_role, current_database() AS database, current_setting('transaction_read_only') AS read_only; SELECT CASE WHEN current_user = '$role' AND session_user = '$role' AND current_database() = '$db' AND inet_server_port() = 5434 AND inet_server_addr() = '127.0.0.1'::inet AND current_setting('server_version_num')::int BETWEEN 180000 AND 189999 AND current_setting('transaction_read_only') = 'on' AND (SELECT passed FROM kopra.$view) IS TRUE THEN 'PASS' ELSE 'FAIL' END AS result; ROLLBACK;"
    $result = & $psql -X -h 127.0.0.1 -p 5434 -U $role -d $db -W -v ON_ERROR_STOP=1 -A -t -c $sql
    $exitCode = $LASTEXITCODE
    $result | Write-Host
    if ($exitCode -ne 0 -or $result -notcontains 'PASS') { throw "Runtime verification failed: $suffix" }
}
Write-Host 'PASS: 5/5 direct runtime sessions'
