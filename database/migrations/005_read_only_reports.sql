\set ON_ERROR_STOP on
BEGIN READ WRITE;
DO $$ BEGIN
 IF current_database() !~ '^kopra_test_(?!concurrency_)[a-z0-9_]+$'
 OR length(current_database())>59 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999 THEN
   RAISE EXCEPTION 'STOP: target bukan sandbox KOPRA PostgreSQL 18';
 END IF;
 IF coalesce((SELECT array_agg(version ORDER BY version) FROM kopra.migrations),ARRAY[]::integer[]) NOT IN (ARRAY[1,2,3,4],ARRAY[1,2,3,4,5]) THEN
   RAISE EXCEPTION 'Migrasi fondasi tidak sesuai';
 END IF;
END $$;
SELECT NOT EXISTS(SELECT 1 FROM kopra.migrations WHERE version=5) AS apply_005 \gset
\if :apply_005
CREATE OR REPLACE VIEW kopra.v_backend_security AS
SELECT 'IDENTITY'::text AS check_name,
 current_user = current_database()||'_api' AS passed
UNION ALL SELECT 'ROLE_FLAGS', EXISTS (
 SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname=current_user
 AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole
 OR r.rolreplication OR r.rolbypassrls OR r.rolinherit))
UNION ALL SELECT 'NO_MEMBERSHIP', NOT EXISTS (
 SELECT 1 FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles r ON r.oid=m.member
 WHERE r.rolname=current_user)
UNION ALL SELECT 'DATABASE_PRIVILEGES',
 has_database_privilege(current_user,current_database(),'CONNECT')
 AND NOT has_database_privilege(current_user,current_database(),'CREATE,TEMPORARY')
UNION ALL SELECT 'SCHEMA_PRIVILEGES',
 has_schema_privilege(current_user,'kopra','USAGE')
 AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_namespace n
 WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema'
 AND has_schema_privilege(current_user,n.oid,'CREATE'))
UNION ALL SELECT 'HEALTH_READ',
 has_table_privilege(current_user,'kopra.migrations','SELECT')
 AND has_table_privilege(current_user,'kopra.v_reconciliation','SELECT')
 AND has_table_privilege(current_user,'kopra.v_backend_security','SELECT')
UNION ALL SELECT 'NO_OTHER_READ', NOT EXISTS (
 SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='kopra' AND c.relkind IN ('r','p','v','m','f')
 AND c.relname NOT IN ('migrations','v_reconciliation','v_backend_security','v_purchase_receivables','v_kulakan_balances','v_kulakan_aging','v_kulakan_card','v_stock','v_stock_shrink','v_sale_receivables','v_trial_balance','v_profit_monthly','v_balance_sheet','v_cash_flow_monthly')
 AND has_any_column_privilege(current_user,c.oid,'SELECT'))
UNION ALL SELECT 'NO_TABLE_WRITE', NOT EXISTS (
 SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='kopra' AND c.relkind IN ('r','p','v','m','f')
 AND (has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
 OR has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES')))
UNION ALL SELECT 'NO_SEQUENCE_ACCESS', NOT EXISTS (
 SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='kopra' AND c.relkind='S'
 AND has_sequence_privilege(current_user,c.oid,'USAGE,SELECT,UPDATE'))
UNION ALL SELECT 'NO_FUNCTION_EXECUTE', NOT EXISTS (
 SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='kopra' AND has_function_privilege(current_user,p.oid,'EXECUTE'))
UNION ALL SELECT 'REPORT_READ',
 has_table_privilege(current_user,'kopra.v_purchase_receivables','SELECT') AND
 has_table_privilege(current_user,'kopra.v_kulakan_balances','SELECT') AND
 has_table_privilege(current_user,'kopra.v_kulakan_aging','SELECT') AND
 has_table_privilege(current_user,'kopra.v_kulakan_card','SELECT') AND
 has_table_privilege(current_user,'kopra.v_stock','SELECT') AND
 has_table_privilege(current_user,'kopra.v_stock_shrink','SELECT') AND
 has_table_privilege(current_user,'kopra.v_sale_receivables','SELECT') AND
 has_table_privilege(current_user,'kopra.v_trial_balance','SELECT') AND
 has_table_privilege(current_user,'kopra.v_profit_monthly','SELECT') AND
 has_table_privilege(current_user,'kopra.v_balance_sheet','SELECT') AND
 has_table_privilege(current_user,'kopra.v_cash_flow_monthly','SELECT');
SELECT format('GRANT SELECT ON kopra.v_purchase_receivables,kopra.v_kulakan_balances,kopra.v_kulakan_aging,kopra.v_kulakan_card,kopra.v_stock,kopra.v_stock_shrink,kopra.v_sale_receivables,kopra.v_trial_balance,kopra.v_profit_monthly,kopra.v_balance_sheet,kopra.v_cash_flow_monthly TO %I',current_database()||'_api') \gexec
INSERT INTO kopra.migrations(version,name) VALUES(5,'akses read-only view laporan KOPRA');
\endif
SELECT format('SET LOCAL ROLE %I',current_database()||'_api') \gexec
DO $$ BEGIN
 IF (SELECT count(*) FROM kopra.v_backend_security)<>11
 OR EXISTS(SELECT 1 FROM kopra.v_backend_security WHERE passed IS DISTINCT FROM true)
 OR (SELECT count(*) FROM kopra.v_reconciliation)<>9
 OR EXISTS(SELECT 1 FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0) THEN
   RAISE EXCEPTION 'Audit akses/rekonsiliasi KOPRA gagal';
 END IF;
END $$;
COMMIT;
