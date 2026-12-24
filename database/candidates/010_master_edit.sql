\set ON_ERROR_STOP on
BEGIN READ WRITE;
SET LOCAL search_path=pg_catalog,kopra;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $$ BEGIN
 IF current_database()<>'kopra_test_3a34_20261225' OR current_user<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5434 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR lower(replace(current_setting('data_directory'),chr(92),'/'))<>'d:/project/kopra-audit-pg18'
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 OR (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ARRAY[1,2,3,4,5,6,7,8,9]
 OR EXISTS(SELECT FROM kopra.users) OR EXISTS(SELECT FROM kopra.partners)
 THEN RAISE EXCEPTION 'STOP: expected empty independent edit candidate 1-9'; END IF;
END $$;
ALTER TABLE kopra.partners ADD COLUMN profile_version bigint NOT NULL DEFAULT 1 CHECK(profile_version>0);
CREATE FUNCTION kopra.bump_partner_version() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN NEW.profile_version:=OLD.profile_version+1; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION kopra.bump_partner_version() FROM PUBLIC;
CREATE TRIGGER partner_version_bump BEFORE UPDATE ON kopra.partners FOR EACH ROW EXECUTE FUNCTION kopra.bump_partner_version();
CREATE ROLE kopra_test_3a34_20261225_master_edit_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE ROLE kopra_test_3a34_20261225_master_edit LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD NULL;
GRANT CONNECT ON DATABASE kopra_test_3a34_20261225 TO kopra_test_3a34_20261225_master_edit;
ALTER ROLE kopra_test_3a34_20261225_master_edit IN DATABASE kopra_test_3a34_20261225 SET default_transaction_read_only=on;
GRANT USAGE ON SCHEMA kopra TO kopra_test_3a34_20261225_master_edit,kopra_test_3a34_20261225_master_edit_owner;
GRANT CREATE ON SCHEMA kopra TO kopra_test_3a34_20261225_master_edit_owner;
GRANT SELECT(id,active,role_code) ON kopra.users TO kopra_test_3a34_20261225_master_edit_owner;
-- Existing 007 update function reads the complete partner row and preserves active status.
GRANT SELECT,UPDATE(name,village_id,phone,bank_account,credit_limit,active) ON kopra.partners TO kopra_test_3a34_20261225_master_edit_owner;
GRANT SELECT(partner_id,status,remaining,amount) ON kopra.advance_requests TO kopra_test_3a34_20261225_master_edit_owner;
GRANT INSERT(actor_id,action,reference,detail) ON kopra.audit_logs TO kopra_test_3a34_20261225_master_edit_owner;
GRANT SELECT(actor_id,request_id,action,payload_hash,result),INSERT(actor_id,request_id,action,payload_hash,result) ON kopra.idempotency_keys TO kopra_test_3a34_20261225_master_edit_owner;
GRANT USAGE ON SEQUENCE kopra.audit_logs_id_seq TO kopra_test_3a34_20261225_master_edit_owner;
GRANT EXECUTE ON FUNCTION kopra.check_actor(bigint,text[]),kopra.validate_partner_identity(text,text,text,text,bigint),kopra.update_partner(bigint,bigint,text,bigint,text,text,bigint,boolean),kopra.log_event(bigint,text,text,jsonb),kopra.record_request(bigint,uuid,text,text,jsonb) TO kopra_test_3a34_20261225_master_edit_owner;

CREATE FUNCTION kopra.master_edit_snapshot(p_actor bigint,p_id bigint)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v jsonb;
BEGIN
 IF NOT EXISTS(SELECT FROM kopra.users WHERE id=p_actor AND active AND role_code IN ('OWNER','ADMIN'))
 THEN RAISE EXCEPTION 'Master access denied' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_id<=0 THEN RAISE EXCEPTION 'Invalid identity' USING ERRCODE='22023'; END IF;
 SELECT jsonb_build_object('id',id::text,'code',code,'name',name,'kind',kind,'villageId',village_id::text,'active',active,'creditLimit',credit_limit::text,'createdAt',created_at,'version',profile_version::text,'hasPhone',phone IS NOT NULL,'hasBankAccount',bank_account IS NOT NULL)
 INTO v FROM kopra.partners WHERE id=p_id;
 RETURN v;
END $$;

CREATE FUNCTION kopra.master_edit_partner(p_actor bigint,p_id bigint,p_key uuid,p_version bigint,p_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE oldrow kopra.partners%ROWTYPE; n text; v bigint; ph text; bank text; credit bigint;
 v_hash text; v_old_hash text; v_action text; v_result jsonb; v_changed boolean;
BEGIN
 PERFORM kopra.check_actor(p_actor,ARRAY['ADMIN']);
 IF p_id IS NULL OR p_id<=0 OR p_key IS NULL OR p_version IS NULL OR p_version<=0
 OR p_patch IS NULL OR jsonb_typeof(p_patch)<>'object' OR p_patch='{}'::jsonb
 OR p_patch-ARRAY['name','villageId','phone','bankAccount','creditLimit']::text[]<>'{}'::jsonb
 THEN RAISE EXCEPTION 'Invalid edit' USING ERRCODE='22023'; END IF;
 IF (p_patch?'name' AND jsonb_typeof(p_patch->'name')<>'string')
 OR (p_patch?'phone' AND jsonb_typeof(p_patch->'phone') NOT IN ('string','null'))
 OR (p_patch?'bankAccount' AND jsonb_typeof(p_patch->'bankAccount') NOT IN ('string','null'))
 OR (p_patch?'villageId' AND (jsonb_typeof(p_patch->'villageId') NOT IN ('string','null') OR (p_patch->>'villageId' IS NOT NULL AND p_patch->>'villageId' !~ '^[1-9][0-9]{0,18}$')))
 OR (p_patch?'creditLimit' AND (jsonb_typeof(p_patch->'creditLimit')<>'string' OR p_patch->>'creditLimit' !~ '^(0|[1-9][0-9]{0,18})$'))
 THEN RAISE EXCEPTION 'Invalid edit field' USING ERRCODE='22023'; END IF;
 v_hash:=encode(sha256(convert_to(jsonb_build_array(p_id,p_version,p_patch)::text,'UTF8')),'hex');
 SELECT action,payload_hash,result INTO v_action,v_old_hash,v_result FROM kopra.idempotency_keys WHERE actor_id=p_actor AND request_id=p_key;
 IF FOUND THEN
   IF v_action<>'MASTER_PARTNER_EDIT' OR v_old_hash<>v_hash THEN RAISE EXCEPTION 'Request key conflict' USING ERRCODE='23505'; END IF;
   RETURN v_result||jsonb_build_object('replayed',true);
 END IF;
 SELECT * INTO oldrow FROM kopra.partners WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Partner not found' USING ERRCODE='P0002'; END IF;
 IF oldrow.profile_version<>p_version THEN RAISE EXCEPTION 'Stale profile version' USING ERRCODE='40001'; END IF;
 IF NOT oldrow.active THEN RAISE EXCEPTION 'Inactive partner' USING ERRCODE='55000'; END IF;
 n:=CASE WHEN p_patch?'name' THEN p_patch->>'name' ELSE oldrow.name END;
 v:=CASE WHEN p_patch?'villageId' THEN (p_patch->>'villageId')::bigint ELSE oldrow.village_id END;
 ph:=CASE WHEN p_patch?'phone' THEN p_patch->>'phone' ELSE oldrow.phone END;
 bank:=CASE WHEN p_patch?'bankAccount' THEN p_patch->>'bankAccount' ELSE oldrow.bank_account END;
 credit:=CASE WHEN p_patch?'creditLimit' THEN (p_patch->>'creditLimit')::bigint ELSE oldrow.credit_limit END;
 PERFORM kopra.validate_partner_identity(oldrow.kind,n,ph,bank,credit);
 IF p_patch?'name' THEN n:=btrim(regexp_replace(n,'[[:space:]]+',' ','g')); END IF;
 IF p_patch?'phone' THEN ph:=nullif(btrim(ph),''); END IF;
 IF p_patch?'bankAccount' THEN bank:=nullif(btrim(bank),''); END IF;
 v_changed:=ROW(n,v,ph,bank,credit) IS DISTINCT FROM ROW(oldrow.name,oldrow.village_id,oldrow.phone,oldrow.bank_account,oldrow.credit_limit);
 IF v_changed THEN
   -- 007 locks and checks outstanding + pending exposure; 009 enforces normalized uniqueness.
   PERFORM kopra.update_partner(p_actor,p_id,n,v,ph,bank,credit,oldrow.active);
 END IF;
 SELECT jsonb_build_object('changed',v_changed,'data',jsonb_build_object('id',id::text,'code',code,'name',name,'kind',kind,'villageId',village_id::text,'active',active,'creditLimit',credit_limit::text,'createdAt',created_at,'version',profile_version::text,'hasPhone',phone IS NOT NULL,'hasBankAccount',bank_account IS NOT NULL)) INTO v_result FROM kopra.partners WHERE id=p_id;
 PERFORM kopra.record_request(p_actor,p_key,'MASTER_PARTNER_EDIT',v_hash,v_result);
 RETURN v_result||jsonb_build_object('replayed',false);
END $$;
REVOKE ALL ON FUNCTION kopra.master_edit_snapshot(bigint,bigint),kopra.master_edit_partner(bigint,bigint,uuid,bigint,jsonb) FROM PUBLIC;
ALTER FUNCTION kopra.master_edit_snapshot(bigint,bigint) OWNER TO kopra_test_3a34_20261225_master_edit_owner;
ALTER FUNCTION kopra.master_edit_partner(bigint,bigint,uuid,bigint,jsonb) OWNER TO kopra_test_3a34_20261225_master_edit_owner;
REVOKE CREATE ON SCHEMA kopra FROM kopra_test_3a34_20261225_master_edit_owner;
GRANT EXECUTE ON FUNCTION kopra.master_edit_snapshot(bigint,bigint),kopra.master_edit_partner(bigint,bigint,uuid,bigint,jsonb) TO kopra_test_3a34_20261225_master_edit;
CREATE VIEW kopra.v_master_edit_security AS
SELECT (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) AS migrations,
 current_user=current_database()||'_master_edit'
 AND EXISTS(SELECT FROM pg_roles r WHERE r.rolname=current_user AND r.rolcanlogin AND NOT(r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolinherit OR r.rolreplication OR r.rolbypassrls) AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid))
 AND has_database_privilege(current_user,current_database(),'CONNECT') AND NOT has_database_privilege(current_user,current_database(),'CREATE,TEMPORARY')
 AND has_schema_privilege(current_user,'kopra','USAGE')
 AND NOT EXISTS(SELECT FROM pg_namespace n WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND has_schema_privilege(current_user,n.oid,'CREATE'))
 AND NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind IN ('r','p','v','m','f') AND ((c.relname<>'v_master_edit_security' AND has_any_column_privilege(current_user,c.oid,'SELECT')) OR has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES')))
 AND NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind='S' AND has_sequence_privilege(current_user,c.oid,'USAGE,SELECT,UPDATE'))
 AND has_function_privilege(current_user,'kopra.master_edit_partner(bigint,bigint,uuid,bigint,jsonb)','EXECUTE')
 AND has_function_privilege(current_user,'kopra.master_edit_snapshot(bigint,bigint)','EXECUTE')
 AND NOT EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='kopra' AND p.oid NOT IN ('kopra.master_edit_partner(bigint,bigint,uuid,bigint,jsonb)'::regprocedure,'kopra.master_edit_snapshot(bigint,bigint)'::regprocedure) AND has_function_privilege(current_user,p.oid,'EXECUTE'))
 AND (SELECT count(*) FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner WHERE p.oid IN ('kopra.master_edit_partner(bigint,bigint,uuid,bigint,jsonb)'::regprocedure,'kopra.master_edit_snapshot(bigint,bigint)'::regprocedure) AND p.prosecdef AND r.rolname=current_database()||'_master_edit_owner' AND NOT(r.rolcanlogin OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolinherit OR r.rolreplication OR r.rolbypassrls) AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid) AND EXISTS(SELECT FROM unnest(p.proconfig) a WHERE replace(a,' ','')='search_path=pg_catalog,pg_temp') AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE'))=2
 AS passed;
REVOKE ALL ON kopra.v_master_edit_security FROM PUBLIC;
GRANT SELECT ON kopra.v_master_edit_security TO kopra_test_3a34_20261225_master_edit;
INSERT INTO kopra.migrations(version,name) VALUES(10,'candidate restricted versioned partner edit gateway');
SET LOCAL ROLE kopra_test_3a34_20261225_master_edit;
DO $$ BEGIN IF (SELECT passed FROM kopra.v_master_edit_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Edit ACL failed'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE kopra_test_3a34_20261225_master_create;
DO $$ BEGIN IF (SELECT passed FROM kopra.v_master_create_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Create ACL failed'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE kopra_test_3a34_20261225_master_read;
DO $$ BEGIN IF (SELECT passed FROM kopra.v_master_read_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Read ACL regression'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE kopra_test_3a34_20261225_api;
DO $$ BEGIN IF (SELECT count(*) FROM kopra.v_backend_security)<>11 OR EXISTS(SELECT FROM kopra.v_backend_security WHERE passed IS DISTINCT FROM true) OR (SELECT count(*) FROM kopra.v_reconciliation)<>9 OR EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0) THEN RAISE EXCEPTION 'Report regression'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE kopra_test_3a34_20261225_auth;
DO $$ BEGIN IF (SELECT passed FROM kopra.v_auth_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Auth regression'; END IF; END $$;
RESET ROLE;
COMMIT;
\echo PASS: candidate 010 restricted versioned edit gateway; create/read/report/auth ACL preserved
