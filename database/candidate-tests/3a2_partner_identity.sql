\set ON_ERROR_STOP on
BEGIN READ WRITE;
SET LOCAL search_path=pg_catalog,kopra;
SET LOCAL plpgsql.check_asserts=on;
SET LOCAL statement_timeout='30s';
SET LOCAL lock_timeout='5s';
DO $$
DECLARE owner_id bigint; admin_id bigint; cashier_id bigint; disabled_id bigint; farmer bigint; collector bigint;
 buyer bigint; village bigint; legacy_num bigint; legacy_code text; code_farmer text; advance_id bigint;
BEGIN
 IF current_database()<>'kopra_test_3a2_20261225' OR current_user<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5434 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR lower(replace(current_setting('data_directory'),chr(92),'/'))<>'d:/project/kopra-audit-pg18'
 OR (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ARRAY[1,2,3,4,5,6,7]
 THEN RAISE EXCEPTION 'STOP: wrong candidate target'; END IF;
 ASSERT NOT EXISTS(SELECT FROM kopra.partners), 'Candidate must have no persistent partners';
 INSERT INTO users(username,name,password_hash,role_code) VALUES('test_owner_'||gen_random_uuid(),'Test owner','TEST-NOT-LOGIN','OWNER') RETURNING id INTO owner_id;
 INSERT INTO users(username,name,password_hash,role_code) VALUES('test_admin_'||gen_random_uuid(),'Test admin','TEST-NOT-LOGIN','ADMIN') RETURNING id INTO admin_id;
 INSERT INTO users(username,name,password_hash,role_code) VALUES('test_cashier_'||gen_random_uuid(),'Test cashier','TEST-NOT-LOGIN','KASIR') RETURNING id INTO cashier_id;
 INSERT INTO users(username,name,password_hash,role_code,active) VALUES('test_disabled_'||gen_random_uuid(),'Test disabled','TEST-NOT-LOGIN','ADMIN',false) RETURNING id INTO disabled_id;
 INSERT INTO villages(name,island) VALUES('Test village '||gen_random_uuid(),'Aru') RETURNING id INTO village;

 -- Deliberate normalized collision with the next sequence value, even after a prior rollback.
 SELECT CASE WHEN is_called THEN last_value+1 ELSE last_value END INTO legacy_num FROM kopra.partner_petani_seq;
 legacy_code:='ptn-'||lpad(legacy_num::text,greatest(5,length(legacy_num::text)),'0');
 INSERT INTO partners(code,name,kind) VALUES(legacy_code,'Legacy simulation','PETANI');
 farmer:=kopra.create_partner(owner_id,'PETANI',' Farmer ',village);
 collector:=kopra.create_partner(admin_id,'PENGUMPUL','Collector',village,' 08123 ',' 12345 ',1000);
 buyer:=kopra.create_partner(owner_id,'PEMBELI','Buyer');
 SELECT code INTO code_farmer FROM partners WHERE id=farmer;
 ASSERT code_farmer~'^PTN-[0-9]{5,}$' AND lower(code_farmer)<>legacy_code,'PTN code collision';
 ASSERT (SELECT code~'^PGL-[0-9]{5,}$' AND phone='08123' AND bank_account='12345' AND credit_limit=1000 FROM partners WHERE id=collector),'PGL fields';
 ASSERT (SELECT code~'^PBL-[0-9]{5,}$' AND credit_limit=0 AND active FROM partners WHERE id=buyer),'PBL fields';
 ASSERT (SELECT name='Farmer' AND village_id=village FROM partners WHERE id=farmer),'Farmer identity';
 RAISE NOTICE 'PASS 1/8: generated PTN/PGL/PBL, legacy collision skipped, fields normalized';

 BEGIN INSERT INTO partners(code,name,kind) VALUES(upper(legacy_code),'Duplicate','PETANI'); RAISE EXCEPTION 'duplicate accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN INSERT INTO partners(code,name,kind) VALUES('','Blank','PETANI'); RAISE EXCEPTION 'blank accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO partners(code,name,kind) VALUES('A B','Space','PETANI'); RAISE EXCEPTION 'space accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 RAISE NOTICE 'PASS 2/8: normalized duplicate, blank code, whitespace code rejected';

 BEGIN PERFORM kopra.create_partner(owner_id,'INVALID','Bad'); RAISE EXCEPTION 'bad kind accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN PERFORM kopra.create_partner(owner_id,'PETANI','   '); RAISE EXCEPTION 'blank name accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN PERFORM kopra.create_partner(owner_id,'PETANI','Bad',NULL,NULL,NULL,1); RAISE EXCEPTION 'farmer credit accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN PERFORM kopra.create_partner(owner_id,'PEMBELI','Bad',NULL,NULL,NULL,1); RAISE EXCEPTION 'buyer credit accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN PERFORM kopra.create_partner(owner_id,'PENGUMPUL','Bad',NULL,NULL,NULL,-1); RAISE EXCEPTION 'negative credit accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN PERFORM kopra.create_partner(owner_id,'PETANI','Bad',-1); RAISE EXCEPTION 'invalid village accepted'; EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 RAISE NOTICE 'PASS 3/8: invalid kind/name/credit/village rejected';

 BEGIN PERFORM kopra.create_partner(cashier_id,'PETANI','Denied'); RAISE EXCEPTION 'cashier accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM kopra.create_partner(disabled_id,'PETANI','Denied'); RAISE EXCEPTION 'disabled actor accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM kopra.update_partner(cashier_id,farmer,'Denied',village,NULL,NULL,0,true); RAISE EXCEPTION 'cashier update accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS 4/8: OWNER/ADMIN allowed, unauthorized and inactive actors denied';

 BEGIN UPDATE partners SET code='REWRITE' WHERE id=farmer; RAISE EXCEPTION 'code rewrite accepted'; EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
 BEGIN UPDATE partners SET kind='PEMBELI' WHERE id=farmer; RAISE EXCEPTION 'kind rewrite accepted'; EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
 BEGIN DELETE FROM partners WHERE id=farmer; RAISE EXCEPTION 'delete accepted'; EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
 PERFORM kopra.update_partner(admin_id,farmer,'Farmer edited',village,NULL,NULL,0,false);
 ASSERT (SELECT code=code_farmer AND kind='PETANI' AND NOT active AND name='Farmer edited' FROM partners WHERE id=farmer),'soft deactivate failed';
 PERFORM kopra.update_partner(owner_id,farmer,'Farmer edited',village,NULL,NULL,0,true);
 ASSERT (SELECT active FROM partners WHERE id=farmer),'reactivation failed';
 RAISE NOTICE 'PASS 5/8: irreversible identity, deletion rejected, soft activation/deactivation';

 advance_id:=kopra.new_advance(owner_id,collector,500,'Simulation',current_date+30);
 BEGIN PERFORM kopra.update_partner(owner_id,collector,'Collector',village,NULL,NULL,499,true); RAISE EXCEPTION 'pending credit reduction accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN PERFORM kopra.update_partner(owner_id,collector,'Collector',village,NULL,NULL,1000,false); RAISE EXCEPTION 'pending deactivation accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 PERFORM kopra.capital_deposit(owner_id,'BANK',1000,'Test proof');
 PERFORM kopra.approve_advance(owner_id,advance_id);
 PERFORM kopra.disburse_advance(owner_id,advance_id,'BANK','Test proof');
 BEGIN PERFORM kopra.update_partner(owner_id,collector,'Collector',village,NULL,NULL,499,true); RAISE EXCEPTION 'outstanding credit reduction accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 PERFORM kopra.update_partner(owner_id,collector,'Collector',village,NULL,NULL,500,false);
 ASSERT kopra.current_receivable(collector)=500,'outstanding changed';
 ASSERT EXISTS(SELECT FROM advance_requests WHERE id=advance_id AND partner_id=collector),'history lost';
 ASSERT (SELECT NOT active FROM partners WHERE id=collector),'inactive collector expected';
 BEGIN PERFORM kopra.new_advance(owner_id,collector,1,'Denied',current_date+30); RAISE EXCEPTION 'inactive advance accepted' USING ERRCODE='P0002'; EXCEPTION WHEN SQLSTATE 'P0001' THEN NULL; END;
 RAISE NOTICE 'PASS 6/8: pending/outstanding protections and preserved receivable history';

 ASSERT (SELECT count(*) FROM audit_logs WHERE action='PARTNER_CREATE')=3,'create audit missing';
 ASSERT (SELECT count(*) FROM audit_logs WHERE action='PARTNER_UPDATE')=3,'update audit missing';
 ASSERT NOT EXISTS(SELECT FROM audit_logs WHERE action LIKE 'PARTNER_%' AND (detail ? 'phone' OR detail ? 'bank_account')),'sensitive fields in audit';
 RAISE NOTICE 'PASS 7/8: create/update audit trail without raw contact/bank data';
 ASSERT (SELECT count(*) FROM v_reconciliation)=9 AND NOT EXISTS(SELECT FROM v_reconciliation WHERE difference IS DISTINCT FROM 0),'reconciliation regression';
 RAISE NOTICE 'PASS 8/8: financial reconciliation 9/9';
END $$;
SET CONSTRAINTS ALL IMMEDIATE;
ROLLBACK;

BEGIN READ ONLY;
SELECT format('SET LOCAL ROLE %I',current_database()||'_api') \gexec
DO $$ BEGIN
 IF (SELECT count(*) FROM kopra.v_backend_security)<>11 OR EXISTS(SELECT FROM kopra.v_backend_security WHERE passed IS DISTINCT FROM true)
 THEN RAISE EXCEPTION 'API ACL regression'; END IF;
END $$;
RESET ROLE;
SELECT format('SET LOCAL ROLE %I',current_database()||'_auth') \gexec
DO $$ BEGIN
 IF (SELECT passed FROM kopra.v_auth_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'AUTH ACL regression'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF EXISTS(SELECT FROM kopra.partners) OR EXISTS(SELECT FROM kopra.users) OR EXISTS(SELECT FROM kopra.audit_logs)
 THEN RAISE EXCEPTION 'Test fixtures persisted'; END IF;
 IF (SELECT count(*) FROM kopra.v_reconciliation)<>9 OR EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0)
 THEN RAISE EXCEPTION 'Post-rollback reconciliation mismatch'; END IF;
END $$;
ROLLBACK;
\echo PASS: KOPRA 3A.2 SQL 8/8, API/AUTH ACL and rollback
