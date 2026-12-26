\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL statement_timeout='15s';
DO $$ BEGIN
 IF current_database()<>'kopra_test_3a5a_20261226' OR current_user<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5434 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR lower(replace(current_setting('data_directory'),chr(92),'/'))<>'d:/project/kopra-audit-pg18'
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 OR (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ARRAY[1,2,3,4,5,6,7,8,9,10,11,12]
 THEN RAISE EXCEPTION 'STOP: unexpected audit target'; END IF;
END $$;
SELECT table_name,ordinal_position,column_name,data_type,udt_name
FROM information_schema.columns
WHERE table_schema='kopra' AND table_name IN ('v_kulakan_balances','v_kulakan_aging','v_kulakan_card','partners')
ORDER BY table_name,ordinal_position;
SELECT c.relname,pg_get_viewdef(c.oid,true) AS definition
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='kopra' AND c.relname IN ('v_kulakan_balances','v_kulakan_aging','v_kulakan_card')
ORDER BY c.relname;
SELECT datname,datacl FROM pg_database WHERE datname=current_database();
SELECT nspname,nspacl FROM pg_namespace WHERE nspname IN ('kopra','public');
SELECT count(*) AS reconciliation_checks,count(*) FILTER(WHERE difference IS DISTINCT FROM 0) AS differences FROM kopra.v_reconciliation;
ROLLBACK;
\echo Read-only preflight finished; no migration or acceptance PASS claimed.
