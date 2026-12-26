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
 OR (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ARRAY[1,2,3,4,5,6,7,8,9,10,11,12]
 OR EXISTS(SELECT FROM kopra.users WHERE active OR left(username,8)<>'test_ms_')
 OR EXISTS(SELECT FROM kopra.partners WHERE active OR left(name,9)<>'MS-AUDIT-')
 OR EXISTS(SELECT FROM kopra.villages WHERE left(name,9)<>'MS-AUDIT-')
 OR EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0)
 THEN RAISE EXCEPTION 'STOP: wrong or active 3A.4B candidate'; END IF;
 IF (SELECT count(*) FROM pg_authid WHERE rolname=ANY(ARRAY[current_database()||'_master_read',current_database()||'_master_create',current_database()||'_master_edit',current_database()||'_master_status',current_database()||'_auth']) AND rolpassword IS NULL)<>5
 THEN RAISE EXCEPTION 'STOP: runtime role password present'; END IF;
 IF NOT pg_try_advisory_xact_lock(19071223,335) THEN RAISE EXCEPTION 'STOP: audit already running'; END IF;
END $$;
SELECT current_database()||'_master_read' AS mr,current_database()||'_api' AS report_role \gset
-- Rollback-only actors; no usable login hashes or role password changes.
INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES('test_ms_ui_catalog_owner','UI-CATALOG Owner','fixture-not-a-login-hash','OWNER') RETURNING id AS owner_id \gset
INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES('test_ms_ui_catalog_admin','UI-CATALOG Admin','fixture-not-a-login-hash','ADMIN') RETURNING id AS admin_id \gset
INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES('test_ms_ui_catalog_kasir','UI-CATALOG Kasir','fixture-not-a-login-hash','KASIR') RETURNING id AS cashier_id \gset
INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES('test_ms_ui_catalog_timbang','UI-CATALOG Timbang','fixture-not-a-login-hash','TIMBANG') RETURNING id AS scale_id \gset
INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES('test_ms_ui_catalog_gudang','UI-CATALOG Gudang','fixture-not-a-login-hash','GUDANG') RETURNING id AS warehouse_id \gset
INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES('test_ms_ui_catalog_akuntan','UI-CATALOG Akuntan','fixture-not-a-login-hash','AKUNTAN') RETURNING id AS accountant_id \gset
INSERT INTO kopra.users(username,name,password_hash,role_code,active) VALUES('test_ms_ui_catalog_inactive','UI-CATALOG Inactive','fixture-not-a-login-hash','OWNER',false) RETURNING id AS inactive_id \gset
INSERT INTO kopra.villages(name,island) VALUES('UI-CATALOG Desa A','UI-CATALOG Pulau 1') RETURNING id AS village_a \gset
INSERT INTO kopra.villages(name,island) VALUES('UI-CATALOG Desa B','UI-CATALOG Pulau 2');
SELECT set_config('kopra.audit_owner',:'owner_id',true),set_config('kopra.audit_admin',:'admin_id',true),
 set_config('kopra.audit_denied',concat_ws(',',:'cashier_id',:'scale_id',:'warehouse_id',:'accountant_id',:'inactive_id'),true),
 set_config('kopra.audit_village',:'village_a',true);
SET LOCAL ROLE :"mr";
DO $$
DECLARE owner_id bigint:=current_setting('kopra.audit_owner')::bigint; admin_id bigint:=current_setting('kopra.audit_admin')::bigint;
 denied bigint; first_id bigint:=current_setting('kopra.audit_village')::bigint;
BEGIN
 IF (SELECT passed FROM kopra.v_master_read_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL village role ACL'; END IF;
 IF (SELECT count(*) FROM kopra.master_read_villages(owner_id,'UI-CATALOG',100,0))<>2
 OR (SELECT count(*) FROM kopra.master_read_villages(admin_id,'ui-catalog pulau 2',100,0))<>1
 OR (SELECT count(*) FROM kopra.master_read_villages(owner_id,'UI-CATALOG',1,0))<>2
 OR (SELECT count(*) FROM kopra.master_read_villages(owner_id,'UI-CATALOG',1,1))<>1
 OR (SELECT id FROM kopra.master_read_villages(owner_id,'UI-CATALOG Desa A',100,0)) IS DISTINCT FROM first_id
 OR EXISTS(SELECT FROM kopra.master_read_villages(owner_id,'UI-NOT-FOUND',100,0))
 THEN RAISE EXCEPTION 'FAIL village search, ID or pagination'; END IF;
 FOREACH denied IN ARRAY string_to_array(current_setting('kopra.audit_denied'),',')::bigint[] LOOP
  BEGIN PERFORM kopra.master_read_villages(denied,NULL,100,0); RAISE EXCEPTION 'FAIL actor was allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 BEGIN PERFORM kopra.master_read_villages(owner_id,NULL,101,0); RAISE EXCEPTION 'FAIL invalid limit accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM kopra.master_read_villages(owner_id,NULL,100,-1); RAISE EXCEPTION 'FAIL invalid offset accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM kopra.master_read_villages(owner_id,chr(10),100,0); RAISE EXCEPTION 'FAIL control accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM id FROM kopra.villages; RAISE EXCEPTION 'FAIL direct village table read permitted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ DECLARE r text; BEGIN
 FOREACH r IN ARRAY ARRAY[current_database()||'_api',current_database()||'_auth',current_database()||'_master_create',current_database()||'_master_edit',current_database()||'_master_status'] LOOP
  IF has_function_privilege(r,'kopra.master_read_villages(bigint,text,integer,integer)','EXECUTE') THEN RAISE EXCEPTION 'FAIL cross role function grant'; END IF;
 END LOOP;
END $$;
SET LOCAL ROLE :"report_role";
DO $$ BEGIN
 IF (SELECT count(*) FROM kopra.v_backend_security)<>11 OR EXISTS(SELECT FROM kopra.v_backend_security WHERE passed IS DISTINCT FROM true)
 OR (SELECT count(*) FROM kopra.v_reconciliation)<>9 OR EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0)
 THEN RAISE EXCEPTION 'FAIL legacy ACL/reconciliation'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
\echo PASS: 3A.4B village catalog SQL, role isolation, search, pagination, exact ID, reconciliations; rollback complete
