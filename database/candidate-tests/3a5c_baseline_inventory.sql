\set ON_ERROR_STOP on
BEGIN READ ONLY;
DO $audit$
BEGIN
 IF current_database() <> 'kopra_test_3a5b_20261226'
 OR inet_server_port() IS DISTINCT FROM 5434
 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 THEN RAISE EXCEPTION 'STOP: incorrect candidate target'; END IF;
END $audit$;
SELECT current_database(), current_setting('transaction_read_only') AS read_only;
SELECT version FROM kopra.migrations ORDER BY version;
SELECT table_name, table_type FROM information_schema.tables WHERE table_schema='kopra' ORDER BY table_name;
SELECT name, to_regclass('kopra.'||name) IS NOT NULL AS present
FROM unnest(ARRAY['v_master_read_security','v_master_create_security','v_master_edit_security','v_master_status_security','v_auth_security','v_reconciliation']) AS t(name);
SELECT proname, pg_get_function_identity_arguments(p.oid) AS arguments
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='kopra' AND (proname LIKE 'master_%' OR proname LIKE 'auth_%' OR proname='receivables_read') ORDER BY proname, arguments;
SELECT count(*) AS reconciliation_checks, count(*) FILTER (WHERE difference=0) AS balanced_checks FROM kopra.v_reconciliation;
ROLLBACK;
