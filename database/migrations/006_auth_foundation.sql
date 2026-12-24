\set ON_ERROR_STOP on
BEGIN READ WRITE;
DO $$ BEGIN
 IF current_database() !~ '^kopra_test_(?!concurrency_)[a-z0-9_]+$'
 OR length(current_database())>58 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999 THEN
   RAISE EXCEPTION 'STOP: target bukan sandbox KOPRA PostgreSQL 18';
 END IF;
 IF coalesce((SELECT array_agg(version ORDER BY version) FROM kopra.migrations),ARRAY[]::integer[]) NOT IN (ARRAY[1,2,3,4,5],ARRAY[1,2,3,4,5,6]) THEN
   RAISE EXCEPTION 'Migrasi fondasi tidak sesuai';
 END IF;
END $$;
SELECT NOT EXISTS(SELECT 1 FROM kopra.migrations WHERE version=6) AS apply_006 \gset
\if :apply_006
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD NULL',current_database()||'_auth') \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I',current_database(),current_database()||'_auth') \gexec
SELECT format('ALTER ROLE %I IN DATABASE %I SET default_transaction_read_only=on',current_database()||'_auth',current_database()) \gexec
SELECT format('GRANT USAGE ON SCHEMA kopra TO %I',current_database()||'_auth') \gexec

-- A dedicated read-only credential gateway. No dynamic SQL; fixed search path.
CREATE FUNCTION kopra.auth_lookup(p_username text)
RETURNS TABLE(id bigint,username text,name text,role_code text,active boolean,password_hash text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp
AS $$ SELECT u.id,u.username,u.name,u.role_code,u.active,u.password_hash FROM kopra.users u WHERE u.username=p_username $$;
REVOKE ALL ON FUNCTION kopra.auth_lookup(text) FROM PUBLIC;
SELECT format('GRANT EXECUTE ON FUNCTION kopra.auth_lookup(text) TO %I',current_database()||'_auth') \gexec

CREATE VIEW kopra.v_auth_security AS
SELECT current_user=current_database()||'_auth'
 AND EXISTS(SELECT FROM pg_catalog.pg_roles r WHERE r.rolname=current_user AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls OR r.rolinherit))
 AND NOT EXISTS(SELECT FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles r ON r.oid=m.member WHERE r.rolname=current_user)
 AND has_database_privilege(current_user,current_database(),'CONNECT')
 AND NOT has_database_privilege(current_user,current_database(),'CREATE,TEMPORARY')
 AND has_schema_privilege(current_user,'kopra','USAGE')
 AND NOT EXISTS(SELECT FROM pg_catalog.pg_namespace n WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND has_schema_privilege(current_user,n.oid,'CREATE'))
 AND has_function_privilege(current_user,'kopra.auth_lookup(text)','EXECUTE')
 AND NOT EXISTS(SELECT FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='kopra' AND p.oid<>'kopra.auth_lookup(text)'::regprocedure AND has_function_privilege(current_user,p.oid,'EXECUTE'))
 AND NOT EXISTS(SELECT FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind IN ('r','p','v','m','f') AND ((c.relname<>'v_auth_security' AND has_any_column_privilege(current_user,c.oid,'SELECT')) OR has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES')))
 AND NOT EXISTS(SELECT FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind='S' AND has_sequence_privilege(current_user,c.oid,'USAGE,SELECT,UPDATE'))
 AS passed;
SELECT format('GRANT SELECT ON kopra.v_auth_security TO %I',current_database()||'_auth') \gexec
INSERT INTO kopra.migrations(version,name) VALUES(6,'fondasi autentikasi read-only');
\endif
SELECT format('SET LOCAL ROLE %I',current_database()||'_auth') \gexec
DO $$ BEGIN
 IF (SELECT passed FROM kopra.v_auth_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Hak akses autentikasi tidak sesuai'; END IF;
END $$;
RESET ROLE;
SELECT format('SET LOCAL ROLE %I',current_database()||'_api') \gexec
DO $$ BEGIN
 IF (SELECT count(*) FROM kopra.v_backend_security)<>11 OR EXISTS(SELECT FROM kopra.v_backend_security WHERE passed IS DISTINCT FROM true)
 OR (SELECT count(*) FROM kopra.v_reconciliation)<>9 OR EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0) THEN RAISE EXCEPTION 'Regresi keamanan laporan/rekonsiliasi'; END IF;
END $$;
COMMIT;
