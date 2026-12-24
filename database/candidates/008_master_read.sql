\set ON_ERROR_STOP on
BEGIN READ WRITE;
SET LOCAL search_path=pg_catalog,kopra;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $$ BEGIN
 IF current_database()<>'kopra_test_3a32_20261225' OR current_user<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5434 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR lower(replace(current_setting('data_directory'),chr(92),'/'))<>'d:/project/kopra-audit-pg18'
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 OR (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ARRAY[1,2,3,4,5,6,7]
 THEN RAISE EXCEPTION 'STOP: wrong dedicated master-read candidate'; END IF;
 IF EXISTS(SELECT FROM kopra.partners) OR EXISTS(SELECT FROM kopra.users)
 THEN RAISE EXCEPTION 'STOP: expected empty candidate before installing 008'; END IF;
END $$;
CREATE ROLE kopra_test_3a32_20261225_master_read_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE ROLE kopra_test_3a32_20261225_master_read LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD NULL;
GRANT CONNECT ON DATABASE kopra_test_3a32_20261225 TO kopra_test_3a32_20261225_master_read;
ALTER ROLE kopra_test_3a32_20261225_master_read IN DATABASE kopra_test_3a32_20261225 SET default_transaction_read_only=on;
GRANT USAGE ON SCHEMA kopra TO kopra_test_3a32_20261225_master_read,kopra_test_3a32_20261225_master_read_owner;
GRANT CREATE ON SCHEMA kopra TO kopra_test_3a32_20261225_master_read_owner;
GRANT SELECT(id,role_code,active) ON kopra.users TO kopra_test_3a32_20261225_master_read_owner;
GRANT SELECT(id,code,name,kind,village_id,active,credit_limit,created_at) ON kopra.partners TO kopra_test_3a32_20261225_master_read_owner;
GRANT SELECT(id,name,island) ON kopra.villages TO kopra_test_3a32_20261225_master_read_owner;

-- Only the trusted backend may supply p_actor from a verified session.
-- SQL has an independent actor/role check; the role can invoke only these two gateways.
CREATE FUNCTION kopra.master_read_list(p_actor bigint,p_q text,p_kind text,p_village bigint,p_active boolean,p_limit integer,p_offset integer)
RETURNS TABLE(id bigint,code text,name text,kind text,village_id bigint,village text,island text,active boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM kopra.users u WHERE u.id=p_actor AND u.active AND u.role_code IN ('OWNER','ADMIN'))
 THEN RAISE EXCEPTION 'Master access denied' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000
 OR (p_q IS NOT NULL AND (length(p_q)>120 OR p_q~'[[:cntrl:]]'))
 OR (p_kind IS NOT NULL AND p_kind NOT IN ('PETANI','PENGUMPUL','PEMBELI')) OR (p_village IS NOT NULL AND p_village<=0)
 THEN RAISE EXCEPTION 'Invalid search' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT p.id,p.code,p.name,p.kind,p.village_id,v.name,v.island,p.active
 FROM kopra.partners p LEFT JOIN kopra.villages v ON v.id=p.village_id
 WHERE (p_kind IS NULL OR p.kind=p_kind)
 AND (p_village IS NULL OR p.village_id=p_village)
 AND (p_active IS NULL OR p.active=p_active)
 AND (p_q IS NULL OR p_q='' OR strpos(lower(p.code),lower(p_q))>0 OR strpos(lower(p.name),lower(p_q))>0)
 ORDER BY p.id LIMIT (p_limit+1) OFFSET p_offset;
END $$;

CREATE FUNCTION kopra.master_read_detail(p_actor bigint,p_id bigint)
RETURNS TABLE(id bigint,code text,name text,kind text,village_id bigint,village text,island text,active boolean,credit_limit bigint,created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM kopra.users u WHERE u.id=p_actor AND u.active AND u.role_code IN ('OWNER','ADMIN'))
 THEN RAISE EXCEPTION 'Master access denied' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_id<=0 THEN RAISE EXCEPTION 'Invalid partner identity' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT p.id,p.code,p.name,p.kind,p.village_id,v.name,v.island,p.active,p.credit_limit,p.created_at
 FROM kopra.partners p LEFT JOIN kopra.villages v ON v.id=p.village_id WHERE p.id=p_id;
END $$;
REVOKE ALL ON FUNCTION kopra.master_read_list(bigint,text,text,bigint,boolean,integer,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION kopra.master_read_detail(bigint,bigint) FROM PUBLIC;
ALTER FUNCTION kopra.master_read_list(bigint,text,text,bigint,boolean,integer,integer) OWNER TO kopra_test_3a32_20261225_master_read_owner;
ALTER FUNCTION kopra.master_read_detail(bigint,bigint) OWNER TO kopra_test_3a32_20261225_master_read_owner;
REVOKE CREATE ON SCHEMA kopra FROM kopra_test_3a32_20261225_master_read_owner;
GRANT EXECUTE ON FUNCTION kopra.master_read_list(bigint,text,text,bigint,boolean,integer,integer),kopra.master_read_detail(bigint,bigint) TO kopra_test_3a32_20261225_master_read;

CREATE VIEW kopra.v_master_read_security AS
SELECT (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) AS migrations,
 current_user=current_database()||'_master_read'
 AND EXISTS(SELECT FROM pg_roles r WHERE r.rolname=current_user AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolinherit OR r.rolreplication OR r.rolbypassrls))
 AND NOT EXISTS(SELECT FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname=current_user)
 AND NOT EXISTS(SELECT FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.roleid WHERE r.rolname=current_user)
 AND has_database_privilege(current_user,current_database(),'CONNECT')
 AND NOT has_database_privilege(current_user,current_database(),'CREATE,TEMPORARY')
 AND has_schema_privilege(current_user,'kopra','USAGE')
 AND NOT EXISTS(SELECT FROM pg_namespace n WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND has_schema_privilege(current_user,n.oid,'CREATE'))
 AND NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind IN ('r','p','v','m','f') AND ((c.relname<>'v_master_read_security' AND has_any_column_privilege(current_user,c.oid,'SELECT')) OR has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES')))
 AND NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind='S' AND has_sequence_privilege(current_user,c.oid,'USAGE,SELECT,UPDATE'))
 AND has_function_privilege(current_user,'kopra.master_read_list(bigint,text,text,bigint,boolean,integer,integer)','EXECUTE')
 AND has_function_privilege(current_user,'kopra.master_read_detail(bigint,bigint)','EXECUTE')
 AND NOT EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='kopra' AND p.oid NOT IN ('kopra.master_read_list(bigint,text,text,bigint,boolean,integer,integer)'::regprocedure,'kopra.master_read_detail(bigint,bigint)'::regprocedure) AND has_function_privilege(current_user,p.oid,'EXECUTE'))
 AND (SELECT count(*) FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner WHERE p.oid IN ('kopra.master_read_list(bigint,text,text,bigint,boolean,integer,integer)'::regprocedure,'kopra.master_read_detail(bigint,bigint)'::regprocedure) AND p.prosecdef AND r.rolname=current_database()||'_master_read_owner' AND NOT r.rolcanlogin AND NOT r.rolsuper AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolinherit AND NOT r.rolreplication AND NOT r.rolbypassrls AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid) AND EXISTS(SELECT FROM unnest(p.proconfig) a WHERE replace(a,' ','')='search_path=pg_catalog,pg_temp') AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE'))=2
 AS passed;
REVOKE ALL ON kopra.v_master_read_security FROM PUBLIC;
GRANT SELECT ON kopra.v_master_read_security TO kopra_test_3a32_20261225_master_read;
INSERT INTO kopra.migrations(version,name) VALUES(8,'candidate restricted master read gateway');

SET LOCAL ROLE kopra_test_3a32_20261225_master_read;
DO $$ BEGIN
 IF (SELECT passed FROM kopra.v_master_read_security) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Master read ACL gate failed'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE kopra_test_3a32_20261225_api;
DO $$ BEGIN
 IF (SELECT count(*) FROM kopra.v_backend_security)<>11 OR EXISTS(SELECT FROM kopra.v_backend_security WHERE passed IS DISTINCT FROM true)
 OR (SELECT count(*) FROM kopra.v_reconciliation)<>9 OR EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0)
 THEN RAISE EXCEPTION 'Report ACL/reconciliation regression'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE kopra_test_3a32_20261225_auth;
DO $$ BEGIN
 IF (SELECT passed FROM kopra.v_auth_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Auth ACL regression'; END IF;
END $$;
RESET ROLE;
COMMIT;
\echo PASS: candidate 008 restricted master-read gateways, old ACL preserved
