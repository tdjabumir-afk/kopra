\set ON_ERROR_STOP on
BEGIN READ WRITE;
SET LOCAL search_path=pg_catalog,kopra;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $$ BEGIN
 IF current_database()<>'kopra_test_3a4b_20261226' OR current_user<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5434 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR lower(replace(current_setting('data_directory'),chr(92),'/'))<>'d:/project/kopra-audit-pg18'
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 OR (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ARRAY[1,2,3,4,5,6,7,8,9,10,11]
 OR EXISTS(SELECT FROM kopra.users) OR EXISTS(SELECT FROM kopra.partners) OR EXISTS(SELECT FROM kopra.villages)
 THEN RAISE EXCEPTION 'STOP: expected empty independent 3A.4B candidate 1-11'; END IF;
END $$;
SELECT current_database()||'_master_read' AS mr,current_database()||'_master_read_owner' AS mr_owner,current_database()||'_master_create' AS mc,current_database()||'_master_edit' AS me,current_database()||'_master_status' AS ms,current_database()||'_api' AS report_role,current_database()||'_auth' AS auth_role \gset

-- The prior read identity/ACL must pass before expanding its exact function allowlist.
SET LOCAL ROLE :"mr";
DO $$ BEGIN
 IF (SELECT passed FROM kopra.v_master_read_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Prior master read ACL rejected'; END IF;
END $$;
RESET ROLE;

-- Reuse the existing restricted NOLOGIN owner, which already has SELECT(id,name,island) on villages.
GRANT CREATE ON SCHEMA kopra TO :"mr_owner";
CREATE FUNCTION kopra.master_read_villages(p_actor bigint,p_q text,p_limit integer,p_offset integer)
RETURNS TABLE(id bigint,name text,island text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM kopra.users u WHERE u.id=p_actor AND u.active AND u.role_code IN ('OWNER','ADMIN'))
 THEN RAISE EXCEPTION 'Master access denied' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000
 OR (p_q IS NOT NULL AND (length(p_q)>120 OR p_q~'[[:cntrl:]]'))
 THEN RAISE EXCEPTION 'Invalid village search' USING ERRCODE='22023'; END IF;
 RETURN QUERY SELECT v.id,v.name,v.island FROM kopra.villages v
 WHERE p_q IS NULL OR p_q='' OR strpos(lower(v.name),lower(p_q))>0 OR strpos(lower(v.island),lower(p_q))>0
 ORDER BY v.id LIMIT (p_limit+1) OFFSET p_offset;
END $$;
REVOKE ALL ON FUNCTION kopra.master_read_villages(bigint,text,integer,integer) FROM PUBLIC;
ALTER FUNCTION kopra.master_read_villages(bigint,text,integer,integer) OWNER TO :"mr_owner";
REVOKE CREATE ON SCHEMA kopra FROM :"mr_owner";
GRANT EXECUTE ON FUNCTION kopra.master_read_villages(bigint,text,integer,integer) TO :"mr";

CREATE OR REPLACE VIEW kopra.v_master_read_security AS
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
 AND has_function_privilege(current_user,'kopra.master_read_villages(bigint,text,integer,integer)','EXECUTE')
 AND NOT EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='kopra' AND p.oid NOT IN ('kopra.master_read_list(bigint,text,text,bigint,boolean,integer,integer)'::regprocedure,'kopra.master_read_detail(bigint,bigint)'::regprocedure,'kopra.master_read_villages(bigint,text,integer,integer)'::regprocedure) AND has_function_privilege(current_user,p.oid,'EXECUTE'))
 AND (SELECT count(*) FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner WHERE p.oid IN ('kopra.master_read_list(bigint,text,text,bigint,boolean,integer,integer)'::regprocedure,'kopra.master_read_detail(bigint,bigint)'::regprocedure,'kopra.master_read_villages(bigint,text,integer,integer)'::regprocedure) AND p.prosecdef AND r.rolname=current_database()||'_master_read_owner' AND NOT r.rolcanlogin AND NOT r.rolsuper AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolinherit AND NOT r.rolreplication AND NOT r.rolbypassrls AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid) AND EXISTS(SELECT FROM unnest(p.proconfig) a WHERE replace(a,' ','')='search_path=pg_catalog,pg_temp') AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE'))=3
 AS passed;
REVOKE ALL ON kopra.v_master_read_security FROM PUBLIC;
GRANT SELECT ON kopra.v_master_read_security TO :"mr";
INSERT INTO kopra.migrations(version,name) VALUES(12,'candidate restricted village catalog gateway');
SET LOCAL ROLE :"mr";
DO $$ BEGIN
 IF (SELECT passed FROM kopra.v_master_read_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Village read ACL failed'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE :"mc";
DO $$ BEGIN IF (SELECT passed FROM kopra.v_master_create_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Create ACL regression'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE :"me";
DO $$ BEGIN IF (SELECT passed FROM kopra.v_master_edit_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Edit ACL regression'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE :"ms";
DO $$ BEGIN IF (SELECT passed FROM kopra.v_master_status_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Status ACL regression'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE :"auth_role";
DO $$ BEGIN IF (SELECT passed FROM kopra.v_auth_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Auth ACL regression'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE :"report_role";
DO $$ BEGIN
 IF (SELECT count(*) FROM kopra.v_backend_security)<>11 OR EXISTS(SELECT FROM kopra.v_backend_security WHERE passed IS DISTINCT FROM true)
 OR (SELECT count(*) FROM kopra.v_reconciliation)<>9 OR EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0)
 THEN RAISE EXCEPTION 'Report ACL/reconciliation regression'; END IF;
END $$;
RESET ROLE;
COMMIT;
\echo PASS: candidate 012 village catalog; all previous ACL and reconciliation preserved
