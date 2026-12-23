-- 2B.1: provision a unique cluster role for this KOPRA sandbox only.
-- psql migration, rerunnable after an interrupted password setup.
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
 IF current_database() !~ '^kopra_test_(?!concurrency_)[a-z0-9_]+$'
    OR length(current_database()) > 59 THEN
   RAISE EXCEPTION 'STOP: target bukan sandbox KOPRA biasa';
 END IF;
 IF current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999 THEN
   RAISE EXCEPTION 'PostgreSQL 18 diperlukan';
 END IF;
 IF coalesce((SELECT array_agg(version ORDER BY version) FROM kopra.migrations),ARRAY[]::integer[])
     NOT IN (ARRAY[1,2,3], ARRAY[1,2,3,4]) THEN
   RAISE EXCEPTION 'Migrasi fondasi tidak sesuai';
 END IF;
END $$;
SELECT NOT EXISTS(SELECT 1 FROM kopra.migrations WHERE version=4) AS apply_004 \gset
\if :apply_004
-- Fail if this role name is already in use; never adopt/reset an unrelated role.
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD NULL', current_database()||'_api') \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I',current_database(),current_database()||'_api') \gexec
-- This affects only the target KOPRA database, not any other database.
SELECT format('REVOKE TEMPORARY ON DATABASE %I FROM PUBLIC',current_database()) \gexec
SELECT format('ALTER ROLE %I IN DATABASE %I SET default_transaction_read_only=on',current_database()||'_api',current_database()) \gexec
SELECT format('GRANT USAGE ON SCHEMA kopra TO %I',current_database()||'_api') \gexec

-- Effective (including PUBLIC and column-level) privileges of the querying user.
-- This exposes boolean security metadata only, no user or financial records.
CREATE VIEW kopra.v_backend_security AS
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
 AND c.relname NOT IN ('migrations','v_reconciliation','v_backend_security')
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
 WHERE n.nspname='kopra' AND has_function_privilege(current_user,p.oid,'EXECUTE'));

SELECT format('GRANT SELECT ON kopra.migrations,kopra.v_reconciliation,kopra.v_backend_security TO %I',current_database()||'_api') \gexec
INSERT INTO kopra.migrations(version,name) VALUES(4,'hak akses minimum backend KOPRA');
\endif
COMMIT;
