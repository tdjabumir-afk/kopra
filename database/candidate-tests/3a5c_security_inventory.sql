\set ON_ERROR_STOP on
BEGIN READ ONLY;
DO $audit$
BEGIN
 IF current_database() <> 'kopra_test_3a5b_20261226'
 OR current_user <> 'postgres'
 OR inet_server_port() IS DISTINCT FROM 5434
 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR lower(replace(current_setting('data_directory'),chr(92),'/')) <> 'd:/project/kopra-audit-pg18'
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 THEN RAISE EXCEPTION 'STOP: incorrect candidate target'; END IF;
END $audit$;
SELECT 'master_read' AS module, passed FROM kopra.v_master_read_security
UNION ALL SELECT 'master_create', passed FROM kopra.v_master_create_security
UNION ALL SELECT 'master_edit', passed FROM kopra.v_master_edit_security
UNION ALL SELECT 'master_status', passed FROM kopra.v_master_status_security
UNION ALL SELECT 'auth', passed FROM kopra.v_auth_security;
SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls
FROM pg_roles WHERE rolname LIKE 'kopra_test_3a5b_20261226%' ORDER BY rolname;
SELECT array_agg(version ORDER BY version) AS manifest FROM kopra.migrations;
SELECT to_regprocedure('kopra.receivables_read(bigint,bigint,text,integer,integer)') IS NOT NULL AS receivables_gateway_present;
ROLLBACK;
