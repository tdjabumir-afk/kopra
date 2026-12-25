\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE;
SET LOCAL search_path=pg_catalog,kopra;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $$
BEGIN
 IF NOT pg_try_advisory_xact_lock(19071223,335) THEN RAISE EXCEPTION 'STOP: audit already running'; END IF;
 IF current_database()<>'kopra_test_3a35_20261225' OR current_user<>'postgres' OR inet_server_port() IS DISTINCT FROM 5434
 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR lower(replace(current_setting('data_directory'),chr(92),'/'))<>'d:/project/kopra-audit-pg18'
 OR (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ARRAY[1,2,3,4,5,6,7,8,9,10,11]
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 OR EXISTS(SELECT FROM kopra.users WHERE active OR left(username,8)<>'test_ms_') OR EXISTS(SELECT FROM kopra.partners WHERE active OR left(name,9)<>'MS-AUDIT-')
 OR EXISTS(SELECT FROM kopra.cash_transactions) OR EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0)
 THEN RAISE EXCEPTION 'STOP: isolated status test target mismatch'; END IF;
END $$;
CREATE FUNCTION pg_temp.expect_status_blocked(p_actor bigint,p_partner bigint,p_version bigint)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 BEGIN
  PERFORM kopra.master_set_partner_status(p_actor,p_partner,gen_random_uuid(),p_version,false);
  RAISE EXCEPTION 'Expected obligation rejection';
 EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
 END;
 IF NOT EXISTS(SELECT FROM kopra.partners WHERE id=p_partner AND active AND profile_version=p_version)
 THEN RAISE EXCEPTION 'Status changed despite obligation'; END IF;
END $$;
DO $$
DECLARE a bigint; kasir bigint; p bigint; buyer bigint; wid bigint; adv bigint; pur bigint; lot bigint; sl bigint; s bigint; v bigint;
 tag text:='MS-SQL-'||gen_random_uuid()::text; k uuid:=gen_random_uuid(); r jsonb; price bigint; n bigint;
BEGIN
 INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES(tag||'-o',tag,'disabled-fixture','OWNER') RETURNING id INTO a;
 INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES(tag||'-k',tag,'disabled-fixture','KASIR') RETURNING id INTO kasir;
 p:=kopra.create_partner(a,'PENGUMPUL',tag||' supplier',NULL,'fixture','fixture',1000);
 buyer:=kopra.create_partner(a,'PEMBELI',tag||' buyer');
 SELECT id INTO wid FROM kopra.warehouses WHERE code='GDG-001';
 r:=kopra.master_set_partner_status(a,p,k,1,false);
 IF r->'data'->>'version'<>'2' OR r->'data'->>'active'<>'false' OR NOT (r->>'changed')::boolean THEN RAISE EXCEPTION 'Deactivate failed'; END IF;
 r:=kopra.master_set_partner_status(a,p,gen_random_uuid(),2,false);
 IF (r->>'changed')::boolean OR r->'data'->>'version'<>'2' THEN RAISE EXCEPTION 'No-op failed'; END IF;
 r:=kopra.master_set_partner_status(a,p,gen_random_uuid(),2,true);
 IF r->'data'->>'version'<>'3' OR r->'data'->>'active'<>'true' THEN RAISE EXCEPTION 'Reactivate failed'; END IF;
 r:=kopra.master_set_partner_status(a,p,k,1,false);
 IF NOT (r->>'replayed')::boolean OR r->'data'->>'version'<>'2' THEN RAISE EXCEPTION 'Replay failed'; END IF;
 BEGIN PERFORM kopra.master_set_partner_status(a,p,k,3,false); RAISE EXCEPTION 'Expected key conflict'; EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN PERFORM kopra.master_set_partner_status(a,p,gen_random_uuid(),2,false); RAISE EXCEPTION 'Expected stale'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN PERFORM kopra.master_set_partner_status(kasir,p,gen_random_uuid(),3,false); RAISE EXCEPTION 'Expected actor denial'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT count(*) FROM kopra.audit_logs WHERE actor_id=a AND action='PARTNER_STATUS')<>2 OR (SELECT count(*) FROM kopra.idempotency_keys WHERE actor_id=a AND action='MASTER_PARTNER_STATUS')<>3 THEN RAISE EXCEPTION 'Audit/key count'; END IF;
 adv:=kopra.new_advance(a,p,200,'synthetic',current_date+7);
 PERFORM pg_temp.expect_status_blocked(a,p,3);
 PERFORM kopra.approve_advance(a,adv,true);
 PERFORM pg_temp.expect_status_blocked(a,p,3);
 PERFORM kopra.capital_deposit(a,'BANK',10000,'synthetic');
 PERFORM kopra.disburse_advance(kasir,adv,'BANK','synthetic');
 PERFORM pg_temp.expect_status_blocked(a,p,3);
 PERFORM kopra.repay_advance(kasir,p,200,'BANK','synthetic');
 INSERT INTO kopra.purchase_prices(grade,price_per_kg,set_by,starts_at) VALUES('A',1000,a,clock_timestamp()-interval '1 second');
 pur:=kopra.new_purchase(a,p,wid,'A',1000,0,0,'synthetic');
 PERFORM pg_temp.expect_status_blocked(a,p,3);
 lot:=kopra.validate_purchase(a,pur);
 PERFORM pg_temp.expect_status_blocked(a,p,3);
 SELECT total INTO price FROM kopra.purchases WHERE id=pur;
 PERFORM kopra.pay_purchase(kasir,pur,price,'BANK','synthetic');
 -- Isolate the settlement predicate with a synthetic pending row; NOT a real business operation.
 INSERT INTO kopra.settlements(purchase_id,amount,status,created_by) VALUES(pur,1,'PENDING',a) RETURNING id INTO s;
 PERFORM pg_temp.expect_status_blocked(a,p,3);
 UPDATE kopra.settlements SET status='REJECTED',approved_by=a,approved_at=now() WHERE id=s;
 r:=kopra.master_set_partner_status(a,p,gen_random_uuid(),3,false);
 IF r->'data'->>'active'<>'false' OR NOT EXISTS(SELECT FROM kopra.purchases WHERE id=pur) OR NOT EXISTS(SELECT FROM kopra.advance_requests WHERE id=adv AND remaining=0) THEN RAISE EXCEPTION 'Settled history not retained'; END IF;
 sl:=kopra.new_sale(a,buyer,lot,100,2000,current_date+7,'synthetic');
 PERFORM pg_temp.expect_status_blocked(a,buyer,1);
 PERFORM kopra.deliver_sale(a,sl,tag,'synthetic');
 PERFORM pg_temp.expect_status_blocked(a,buyer,1);
 SELECT total INTO price FROM kopra.sales WHERE id=sl;
 PERFORM kopra.receive_sale(kasir,sl,price,'BANK','synthetic');
 r:=kopra.master_set_partner_status(a,buyer,gen_random_uuid(),1,false);
 IF r->'data'->>'active'<>'false' OR NOT EXISTS(SELECT FROM kopra.sales WHERE id=sl) THEN RAISE EXCEPTION 'Sale history not retained'; END IF;
 IF EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0) THEN RAISE EXCEPTION 'Financial reconciliation'; END IF;
 RAISE NOTICE 'PASS: status SQL, pending/approved/disbursed, draft/unpaid purchases and sales, pending settlement, settled history, audit and role gates (rollback)';
END $$;
ROLLBACK;
BEGIN ISOLATION LEVEL REPEATABLE READ READ WRITE;
DO $isolation$ BEGIN
 BEGIN
  PERFORM kopra.master_set_partner_status(1,1,gen_random_uuid(),1,false);
  RAISE EXCEPTION 'Expected snapshot isolation rejection';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
END $isolation$;
ROLLBACK;
\echo PASS: KOPRA 3A.3.5 SQL obligations and history rollback
