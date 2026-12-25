\set ON_ERROR_STOP on
BEGIN READ WRITE;
SET LOCAL search_path=pg_catalog,kopra;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $$ BEGIN
 IF current_database()<>'kopra_test_3a35_20261225' OR current_user<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5434 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR lower(replace(current_setting('data_directory'),chr(92),'/'))<>'d:/project/kopra-audit-pg18'
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 OR (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ARRAY[1,2,3,4,5,6,7,8,9,10]
 OR EXISTS(SELECT FROM kopra.users) OR EXISTS(SELECT FROM kopra.partners)
 THEN RAISE EXCEPTION 'STOP: expected empty independent status candidate 1-10'; END IF;
END $$;
SELECT current_database() AS candidate_db,current_database()||'_master_status' AS ms,current_database()||'_master_status_owner' AS ms_owner,current_database()||'_master_edit' AS me,current_database()||'_master_create' AS mc,current_database()||'_master_read' AS mr,current_database()||'_api' AS report_role,current_database()||'_auth' AS auth_role \gset
CREATE ROLE :"ms_owner" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE ROLE :"ms" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD NULL;
GRANT CONNECT ON DATABASE :"candidate_db" TO :"ms";
ALTER ROLE :"ms" IN DATABASE :"candidate_db" SET default_transaction_read_only=on;
GRANT USAGE ON SCHEMA kopra TO :"ms",:"ms_owner";
GRANT CREATE ON SCHEMA kopra TO :"ms_owner";
GRANT SELECT(id,active,role_code) ON kopra.users TO :"ms_owner";
GRANT SELECT(id,code,name,kind,active,profile_version),UPDATE(active) ON kopra.partners TO :"ms_owner";
GRANT SELECT(partner_id,status,remaining) ON kopra.advance_requests TO :"ms_owner";
GRANT SELECT(id,partner_id,status,total,paid,offset_amount) ON kopra.purchases TO :"ms_owner";
GRANT SELECT(purchase_id,status) ON kopra.settlements TO :"ms_owner";
GRANT SELECT(buyer_id,status,total,paid) ON kopra.sales TO :"ms_owner";
GRANT INSERT(actor_id,action,reference,detail) ON kopra.audit_logs TO :"ms_owner";
GRANT SELECT(actor_id,request_id,action,payload_hash,result),INSERT(actor_id,request_id,action,payload_hash,result) ON kopra.idempotency_keys TO :"ms_owner";
GRANT USAGE ON SEQUENCE kopra.audit_logs_id_seq TO :"ms_owner";
GRANT EXECUTE ON FUNCTION kopra.check_actor(bigint,text[]),kopra.log_event(bigint,text,text,jsonb),kopra.record_request(bigint,uuid,text,text,jsonb) TO :"ms_owner";
CREATE FUNCTION kopra.master_status_snapshot(p_actor bigint,p_id bigint)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v jsonb;
BEGIN
 IF NOT EXISTS(SELECT FROM kopra.users WHERE id=p_actor AND active AND role_code IN ('OWNER','ADMIN')) THEN RAISE EXCEPTION 'Master access denied' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_id<=0 THEN RAISE EXCEPTION 'Invalid identity' USING ERRCODE='22023'; END IF;
 SELECT jsonb_build_object('id',id::text,'code',code,'name',name,'kind',kind,'active',active,'version',profile_version::text) INTO v FROM kopra.partners WHERE id=p_id;
 RETURN v;
END $$;

CREATE FUNCTION kopra.master_set_partner_status(p_actor bigint,p_id bigint,p_key uuid,p_version bigint,p_active boolean)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE old_active boolean; old_version bigint; old_code text; v_hash text; v_old_hash text; v_action text; v_result jsonb; v_changed boolean;
BEGIN
 -- READ COMMITTED is required so each post-lock statement sees committed obligations.
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Status requires read committed' USING ERRCODE='22023'; END IF;
 -- Same transaction lock as every financial mutation. Check after acquiring lock.
 PERFORM kopra.check_actor(p_actor,ARRAY['ADMIN']);
 IF p_id IS NULL OR p_id<=0 OR p_key IS NULL OR p_version IS NULL OR p_version<=0 OR p_active IS NULL THEN
  RAISE EXCEPTION 'Invalid status request' USING ERRCODE='22023'; END IF;
 v_hash:=encode(sha256(convert_to(jsonb_build_array(p_id,p_version,p_active)::text,'UTF8')),'hex');
 SELECT action,payload_hash,result INTO v_action,v_old_hash,v_result FROM kopra.idempotency_keys WHERE actor_id=p_actor AND request_id=p_key;
 IF FOUND THEN
  IF v_action<>'MASTER_PARTNER_STATUS' OR v_old_hash<>v_hash THEN RAISE EXCEPTION 'Request key conflict' USING ERRCODE='23505'; END IF;
  RETURN v_result||jsonb_build_object('replayed',true);
 END IF;
 SELECT active,profile_version,code INTO old_active,old_version,old_code FROM kopra.partners WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Partner not found' USING ERRCODE='P0002'; END IF;
 IF old_version<>p_version THEN RAISE EXCEPTION 'Stale profile version' USING ERRCODE='40001'; END IF;
 v_changed:=old_active IS DISTINCT FROM p_active;
 IF v_changed AND NOT p_active AND (
  EXISTS(SELECT FROM kopra.advance_requests a WHERE a.partner_id=p_id AND (a.status IN ('PENDING','APPROVED') OR (a.status='DISBURSED' AND a.remaining>0)))
  OR EXISTS(SELECT FROM kopra.purchases p WHERE p.partner_id=p_id AND (p.status='DRAFT' OR (p.status='VALIDATED' AND p.total-p.paid-p.offset_amount>0)))
  OR EXISTS(SELECT FROM kopra.settlements s JOIN kopra.purchases p ON p.id=s.purchase_id WHERE p.partner_id=p_id AND s.status='PENDING')
  OR EXISTS(SELECT FROM kopra.sales s WHERE s.buyer_id=p_id AND (s.status='DRAFT' OR (s.status='DELIVERED' AND s.total-s.paid>0)))
 ) THEN RAISE EXCEPTION 'Open partner obligations' USING ERRCODE='55000'; END IF;
 IF v_changed THEN
  UPDATE kopra.partners SET active=p_active WHERE id=p_id;
  PERFORM kopra.log_event(p_actor,'PARTNER_STATUS',old_code,jsonb_build_object('oldActive',old_active,'newActive',p_active));
 END IF;
 SELECT jsonb_build_object('changed',v_changed,'data',jsonb_build_object('id',id::text,'code',code,'name',name,'kind',kind,'active',active,'version',profile_version::text)) INTO v_result FROM kopra.partners WHERE id=p_id;
 PERFORM kopra.record_request(p_actor,p_key,'MASTER_PARTNER_STATUS',v_hash,v_result);
 RETURN v_result||jsonb_build_object('replayed',false);
END $$;
REVOKE ALL ON FUNCTION kopra.master_status_snapshot(bigint,bigint),kopra.master_set_partner_status(bigint,bigint,uuid,bigint,boolean) FROM PUBLIC;
ALTER FUNCTION kopra.master_status_snapshot(bigint,bigint) OWNER TO :"ms_owner";
ALTER FUNCTION kopra.master_set_partner_status(bigint,bigint,uuid,bigint,boolean) OWNER TO :"ms_owner";
REVOKE CREATE ON SCHEMA kopra FROM :"ms_owner";
GRANT EXECUTE ON FUNCTION kopra.master_status_snapshot(bigint,bigint),kopra.master_set_partner_status(bigint,bigint,uuid,bigint,boolean) TO :"ms";
CREATE VIEW kopra.v_master_status_security AS
SELECT (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) AS migrations,
 current_user=current_database()||'_master_status'
 AND EXISTS(SELECT FROM pg_roles r WHERE r.rolname=current_user AND r.rolcanlogin AND NOT(r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolinherit OR r.rolreplication OR r.rolbypassrls) AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid))
 AND has_database_privilege(current_user,current_database(),'CONNECT') AND NOT has_database_privilege(current_user,current_database(),'CREATE,TEMPORARY')
 AND has_schema_privilege(current_user,'kopra','USAGE')
 AND NOT EXISTS(SELECT FROM pg_namespace n WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND has_schema_privilege(current_user,n.oid,'CREATE'))
 AND NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind IN ('r','p','v','m','f') AND ((c.relname<>'v_master_status_security' AND has_any_column_privilege(current_user,c.oid,'SELECT')) OR has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES')))
 AND NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind='S' AND has_sequence_privilege(current_user,c.oid,'USAGE,SELECT,UPDATE'))
 AND has_function_privilege(current_user,'kopra.master_set_partner_status(bigint,bigint,uuid,bigint,boolean)','EXECUTE')
 AND has_function_privilege(current_user,'kopra.master_status_snapshot(bigint,bigint)','EXECUTE')
 AND NOT EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='kopra' AND p.oid NOT IN ('kopra.master_set_partner_status(bigint,bigint,uuid,bigint,boolean)'::regprocedure,'kopra.master_status_snapshot(bigint,bigint)'::regprocedure) AND has_function_privilege(current_user,p.oid,'EXECUTE'))
 AND (SELECT count(*) FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner WHERE p.oid IN ('kopra.master_set_partner_status(bigint,bigint,uuid,bigint,boolean)'::regprocedure,'kopra.master_status_snapshot(bigint,bigint)'::regprocedure) AND p.prosecdef AND r.rolname=current_database()||'_master_status_owner' AND NOT(r.rolcanlogin OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolinherit OR r.rolreplication OR r.rolbypassrls) AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid) AND EXISTS(SELECT FROM unnest(p.proconfig) a WHERE replace(a,' ','')='search_path=pg_catalog,pg_temp') AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE'))=2
 AS passed;
REVOKE ALL ON kopra.v_master_status_security FROM PUBLIC;
GRANT SELECT ON kopra.v_master_status_security TO :"ms";
INSERT INTO kopra.migrations(version,name) VALUES(11,'candidate restricted partner activation gateway');
SET LOCAL ROLE :"ms";
DO $$ BEGIN IF (SELECT passed FROM kopra.v_master_status_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Status ACL regression'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE :"me";
DO $$ BEGIN IF (SELECT passed FROM kopra.v_master_edit_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Edit ACL regression'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE :"mc";
DO $$ BEGIN IF (SELECT passed FROM kopra.v_master_create_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Create ACL failed'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE :"mr";
DO $$ BEGIN IF (SELECT passed FROM kopra.v_master_read_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Read ACL regression'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE :"report_role";
DO $$ BEGIN IF (SELECT count(*) FROM kopra.v_backend_security)<>11 OR EXISTS(SELECT FROM kopra.v_backend_security WHERE passed IS DISTINCT FROM true) OR (SELECT count(*) FROM kopra.v_reconciliation)<>9 OR EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0) THEN RAISE EXCEPTION 'Report regression'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE :"auth_role";
DO $$ BEGIN IF (SELECT passed FROM kopra.v_auth_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Auth regression'; END IF; END $$;
RESET ROLE;
COMMIT;
\echo PASS: candidate 011 restricted status gateway; edit/create/read/report/auth ACL preserved
