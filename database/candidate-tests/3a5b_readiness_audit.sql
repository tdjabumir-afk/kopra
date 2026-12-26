\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL search_path=pg_catalog;
DO $audit$
DECLARE rr text:=current_database()||'_recv_read'; ro text:=current_database()||'_recv_owner'; f oid; versions integer[];
BEGIN
 IF current_database()<>'kopra_test_3a5b_20261226' OR current_user<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5434 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR lower(replace(current_setting('data_directory'),chr(92),'/'))<>'d:/project/kopra-audit-pg18'
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 THEN RAISE EXCEPTION 'STOP: wrong audit target'; END IF;
 SELECT array_agg(version ORDER BY version) INTO versions FROM kopra.migrations;
 IF versions IS DISTINCT FROM ARRAY[1,2,3,4,5,6,7,8,9,10,11,12,13]
 THEN RAISE EXCEPTION 'NOT READY: manifest must contain exactly 1 through 13'; END IF;
 f:=to_regprocedure('kopra.receivables_read(bigint,bigint,text,integer,integer)');
 IF f IS NULL THEN RAISE EXCEPTION 'NOT READY: gateway absent'; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname=rr AND rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls))
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname=ro AND NOT (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls))
 OR EXISTS(SELECT FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member OR r.oid=m.roleid WHERE r.rolname IN (rr,ro))
 THEN RAISE EXCEPTION 'NOT READY: role flags or membership'; END IF;
 IF NOT has_database_privilege(rr,current_database(),'CONNECT')
 OR has_database_privilege(rr,current_database(),'CREATE,TEMPORARY')
 OR EXISTS(SELECT FROM pg_namespace n WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND has_schema_privilege(rr,n.oid,'CREATE'))
 OR EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind IN ('r','p','v','m','f') AND (has_any_column_privilege(rr,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') OR has_table_privilege(rr,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')))
 OR EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind='S' AND has_sequence_privilege(rr,c.oid,'USAGE,SELECT,UPDATE'))
 OR NOT has_function_privilege(rr,f,'EXECUTE')
 OR EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='kopra' AND p.oid<>f AND has_function_privilege(rr,p.oid,'EXECUTE'))
 THEN RAISE EXCEPTION 'NOT READY: runtime effective ACL'; END IF;
 IF NOT EXISTS(SELECT FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner WHERE p.oid=f AND r.rolname=ro AND p.prosecdef AND p.provolatile='s' AND EXISTS(SELECT FROM unnest(p.proconfig) a WHERE replace(a,' ','')='search_path=pg_catalog,pg_temp') AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE'))
 THEN RAISE EXCEPTION 'NOT READY: gateway ownership or ACL'; END IF;
 IF NOT (SELECT count(*)=9 AND count(*) FILTER (WHERE difference=0)=9 FROM kopra.v_reconciliation)
 THEN RAISE EXCEPTION 'NOT READY: reconciliation'; END IF;
 RAISE NOTICE 'PASS: manifest, runtime ACL, gateway ownership and reconciliation (catalog audit only)';
END $audit$;
ROLLBACK;
