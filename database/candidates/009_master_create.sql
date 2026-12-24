\set ON_ERROR_STOP on
BEGIN READ WRITE;
SET LOCAL search_path=pg_catalog,kopra;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $$ BEGIN
 IF current_database()<>'kopra_test_3a33_20261225' OR current_user<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5434 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR lower(replace(current_setting('data_directory'),chr(92),'/'))<>'d:/project/kopra-audit-pg18'
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 OR (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ARRAY[1,2,3,4,5,6,7,8]
 OR EXISTS(SELECT FROM kopra.users) OR EXISTS(SELECT FROM kopra.partners)
 THEN RAISE EXCEPTION 'STOP: expected empty independent candidate 1-8'; END IF;
END $$;
-- Candidate business rule: identical normalized name/kind/village (including NULL), even inactive.
-- No fuzzy matching, no merge or delete. Production rule awaits review.
CREATE UNIQUE INDEX partner_candidate_identity_uq ON kopra.partners
 (lower(btrim(regexp_replace(name,'[[:space:]]+',' ','g'))),kind,(coalesce(village_id,0)));
CREATE ROLE kopra_test_3a33_20261225_master_create_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE ROLE kopra_test_3a33_20261225_master_create LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD NULL;
GRANT CONNECT ON DATABASE kopra_test_3a33_20261225 TO kopra_test_3a33_20261225_master_create;
ALTER ROLE kopra_test_3a33_20261225_master_create IN DATABASE kopra_test_3a33_20261225 SET default_transaction_read_only=on;
GRANT USAGE ON SCHEMA kopra TO kopra_test_3a33_20261225_master_create,kopra_test_3a33_20261225_master_create_owner;
GRANT CREATE ON SCHEMA kopra TO kopra_test_3a33_20261225_master_create_owner;
GRANT SELECT(id,active,role_code) ON kopra.users TO kopra_test_3a33_20261225_master_create_owner;
GRANT SELECT(id,code,name,kind,village_id,active,credit_limit,created_at),INSERT(code,name,kind,village_id,phone,bank_account,credit_limit) ON kopra.partners TO kopra_test_3a33_20261225_master_create_owner;
GRANT INSERT(actor_id,action,reference,detail) ON kopra.audit_logs TO kopra_test_3a33_20261225_master_create_owner;
GRANT SELECT(actor_id,request_id,action,payload_hash,result),INSERT(actor_id,request_id,action,payload_hash,result) ON kopra.idempotency_keys TO kopra_test_3a33_20261225_master_create_owner;
GRANT USAGE ON SEQUENCE kopra.partner_petani_seq,kopra.partner_pengumpul_seq,kopra.partner_pembeli_seq,kopra.partners_id_seq,kopra.audit_logs_id_seq TO kopra_test_3a33_20261225_master_create_owner;
GRANT EXECUTE ON FUNCTION kopra.check_actor(bigint,text[]),kopra.validate_partner_identity(text,text,text,text,bigint),kopra.create_partner(bigint,text,text,bigint,text,text,bigint),kopra.log_event(bigint,text,text,jsonb),kopra.record_request(bigint,uuid,text,text,jsonb) TO kopra_test_3a33_20261225_master_create_owner;
CREATE FUNCTION kopra.master_create_partner(p_actor bigint,p_key uuid,p_kind text,p_name text,p_village bigint,p_phone text,p_bank text,p_credit bigint)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v_id bigint; v_hash text; v_old_hash text; v_action text; v_result jsonb;
BEGIN
 -- Existing transaction advisory lock and active actor check, OWNER or ADMIN only.
 PERFORM kopra.check_actor(p_actor,ARRAY['ADMIN']);
 IF p_key IS NULL OR (p_village IS NOT NULL AND p_village<=0) THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
 PERFORM kopra.validate_partner_identity(p_kind,p_name,p_phone,p_bank,p_credit);
 p_name:=btrim(regexp_replace(p_name,'[[:space:]]+',' ','g'));
 p_phone:=nullif(btrim(p_phone),''); p_bank:=nullif(btrim(p_bank),'');
 v_hash:=encode(sha256(convert_to(jsonb_build_array(p_kind,p_name,p_village,p_phone,p_bank,p_credit)::text,'UTF8')),'hex');
 SELECT action,payload_hash,result INTO v_action,v_old_hash,v_result FROM kopra.idempotency_keys WHERE actor_id=p_actor AND request_id=p_key;
 IF FOUND THEN
   IF v_action<>'MASTER_PARTNER_CREATE' OR v_old_hash<>v_hash THEN RAISE EXCEPTION 'Request key conflict' USING ERRCODE='23505'; END IF;
   RETURN jsonb_build_object('replayed',true,'data',v_result);
 END IF;
 v_id:=kopra.create_partner(p_actor,p_kind,p_name,p_village,p_phone,p_bank,p_credit);
 SELECT jsonb_build_object('id',id::text,'code',code,'name',name,'kind',kind,'villageId',village_id::text,'active',active,'creditLimit',credit_limit::text,'createdAt',created_at) INTO v_result FROM kopra.partners WHERE id=v_id;
 PERFORM kopra.record_request(p_actor,p_key,'MASTER_PARTNER_CREATE',v_hash,v_result);
 RETURN jsonb_build_object('replayed',false,'data',v_result);
END $$;
REVOKE ALL ON FUNCTION kopra.master_create_partner(bigint,uuid,text,text,bigint,text,text,bigint) FROM PUBLIC;
ALTER FUNCTION kopra.master_create_partner(bigint,uuid,text,text,bigint,text,text,bigint) OWNER TO kopra_test_3a33_20261225_master_create_owner;
REVOKE CREATE ON SCHEMA kopra FROM kopra_test_3a33_20261225_master_create_owner;
GRANT EXECUTE ON FUNCTION kopra.master_create_partner(bigint,uuid,text,text,bigint,text,text,bigint) TO kopra_test_3a33_20261225_master_create;
CREATE VIEW kopra.v_master_create_security AS
SELECT (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) AS migrations,
 current_user=current_database()||'_master_create'
 AND EXISTS(SELECT FROM pg_roles r WHERE r.rolname=current_user AND r.rolcanlogin AND NOT(r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolinherit OR r.rolreplication OR r.rolbypassrls) AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid))
 AND has_database_privilege(current_user,current_database(),'CONNECT') AND NOT has_database_privilege(current_user,current_database(),'CREATE,TEMPORARY')
 AND has_schema_privilege(current_user,'kopra','USAGE')
 AND NOT EXISTS(SELECT FROM pg_namespace n WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND has_schema_privilege(current_user,n.oid,'CREATE'))
 AND NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind IN ('r','p','v','m','f') AND ((c.relname<>'v_master_create_security' AND has_any_column_privilege(current_user,c.oid,'SELECT')) OR has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES')))
 AND NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind='S' AND has_sequence_privilege(current_user,c.oid,'USAGE,SELECT,UPDATE'))
 AND has_function_privilege(current_user,'kopra.master_create_partner(bigint,uuid,text,text,bigint,text,text,bigint)','EXECUTE')
 AND NOT EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='kopra' AND p.oid<>'kopra.master_create_partner(bigint,uuid,text,text,bigint,text,text,bigint)'::regprocedure AND has_function_privilege(current_user,p.oid,'EXECUTE'))
 AND EXISTS(SELECT FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner WHERE p.oid='kopra.master_create_partner(bigint,uuid,text,text,bigint,text,text,bigint)'::regprocedure AND p.prosecdef AND r.rolname=current_database()||'_master_create_owner' AND NOT(r.rolcanlogin OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolinherit OR r.rolreplication OR r.rolbypassrls) AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid) AND EXISTS(SELECT FROM unnest(p.proconfig) a WHERE replace(a,' ','')='search_path=pg_catalog,pg_temp') AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE'))
 AS passed;
REVOKE ALL ON kopra.v_master_create_security FROM PUBLIC;
GRANT SELECT ON kopra.v_master_create_security TO kopra_test_3a33_20261225_master_create;
INSERT INTO kopra.migrations(version,name) VALUES(9,'candidate restricted partner create gateway');
SET LOCAL ROLE kopra_test_3a33_20261225_master_create;
DO $$ BEGIN IF (SELECT passed FROM kopra.v_master_create_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Create ACL failed'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE kopra_test_3a33_20261225_master_read;
DO $$ BEGIN IF (SELECT passed FROM kopra.v_master_read_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Read ACL regression'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE kopra_test_3a33_20261225_api;
DO $$ BEGIN IF (SELECT count(*) FROM kopra.v_backend_security)<>11 OR EXISTS(SELECT FROM kopra.v_backend_security WHERE passed IS DISTINCT FROM true) OR (SELECT count(*) FROM kopra.v_reconciliation)<>9 OR EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0) THEN RAISE EXCEPTION 'Report regression'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE kopra_test_3a33_20261225_auth;
DO $$ BEGIN IF (SELECT passed FROM kopra.v_auth_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Auth regression'; END IF; END $$;
RESET ROLE;
COMMIT;
\echo PASS: candidate 009 restricted create gateway; read/report/auth ACL preserved
