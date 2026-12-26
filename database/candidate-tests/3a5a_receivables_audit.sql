\set ON_ERROR_STOP on
-- Audit only: real PostgreSQL functions on a new empty candidate, all fixture writes rolled back.
BEGIN READ WRITE;
SET LOCAL search_path=kopra,pg_catalog;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='45s';
SET LOCAL plpgsql.check_asserts=on;
DO $$ BEGIN
 IF current_database()<>'kopra_test_3a5a_20261226' OR current_user<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5434 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR lower(replace(current_setting('data_directory'),chr(92),'/'))<>'d:/project/kopra-audit-pg18'
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 OR (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ARRAY[1,2,3,4,5,6,7,8,9,10,11,12]
 OR EXISTS(SELECT FROM kopra.users) OR EXISTS(SELECT FROM kopra.partners) OR EXISTS(SELECT FROM kopra.villages)
 OR EXISTS(SELECT FROM kopra.advance_requests) OR EXISTS(SELECT FROM kopra.receivable_entries)
 OR EXISTS(SELECT FROM kopra.settlements) OR EXISTS(SELECT FROM kopra.cash_transactions)
 OR EXISTS(SELECT FROM kopra.purchases) OR EXISTS(SELECT FROM kopra.sales)
 OR EXISTS(SELECT FROM kopra.shifts) OR EXISTS(SELECT FROM kopra.journal_entries) OR EXISTS(SELECT FROM kopra.audit_logs)
 OR (SELECT count(*) FROM pg_catalog.pg_authid WHERE rolname::text=ANY(ARRAY[
 current_database()||'_api',current_database()||'_auth',current_database()||'_master_read',
 current_database()||'_master_create',current_database()||'_master_edit',current_database()||'_master_status'
 ]) AND rolpassword IS NULL AND rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit))<>6
 OR EXISTS(SELECT FROM kopra.cash_accounts WHERE balance<>0)
 OR EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0)
 THEN RAISE EXCEPTION 'STOP: expected empty isolated 3A.5A candidate 1-12'; END IF;
 IF NOT pg_try_advisory_xact_lock(19071223,335) THEN RAISE EXCEPTION 'STOP: concurrent audit'; END IF;
END $$;

DO $$
DECLARE
 owner_id bigint; admin_id bigint; cashier_id bigint; denied_id bigint; inactive_id bigint;
 collector bigint; petani bigint; buyer bigint; big_collector bigint; village bigint; wh bigint;
 a1 bigint; a2 bigint; pending_id bigint; rejected bigint; big_pending bigint; purchase bigint; purchase2 bigint; settlement bigint; competing bigint;
 c bigint; d bigint; failed boolean; constraint_hit text; error_message text; r text; f text; day_jayapura date:=(now() AT TIME ZONE 'Asia/Jayapura')::date;
BEGIN
 INSERT INTO users(username,name,password_hash,role_code) VALUES('test_ms_3a5a_owner','Audit Owner','TEST-NOT-LOGIN','OWNER') RETURNING id INTO owner_id;
 INSERT INTO users(username,name,password_hash,role_code) VALUES('test_ms_3a5a_admin','Audit Admin','TEST-NOT-LOGIN','ADMIN') RETURNING id INTO admin_id;
 INSERT INTO users(username,name,password_hash,role_code) VALUES('test_ms_3a5a_cashier','Audit Cashier','TEST-NOT-LOGIN','KASIR') RETURNING id INTO cashier_id;
 INSERT INTO users(username,name,password_hash,role_code) VALUES('test_ms_3a5a_denied','Audit Scale','TEST-NOT-LOGIN','TIMBANG') RETURNING id INTO denied_id;
 INSERT INTO users(username,name,password_hash,role_code,active) VALUES('test_ms_3a5a_inactive','Audit Inactive','TEST-NOT-LOGIN','OWNER',false) RETURNING id INTO inactive_id;
 INSERT INTO villages(name,island) VALUES('MS-AUDIT-3A5A Desa','Aru') RETURNING id INTO village;
 collector:=create_partner(owner_id,'PENGUMPUL','MS-AUDIT-3A5A Collector',village,NULL,NULL,20000000);
 petani:=create_partner(owner_id,'PETANI','MS-AUDIT-3A5A Petani',village);
 buyer:=create_partner(owner_id,'PEMBELI','MS-AUDIT-3A5A Buyer',village);
 big_collector:=create_partner(owner_id,'PENGUMPUL','MS-AUDIT-3A5A Bigint',village,NULL,NULL,9007199254740993);
 SELECT id INTO STRICT wh FROM warehouses WHERE code='GDG-001';
 PERFORM set_price(owner_id,'A',12000);
 PERFORM capital_deposit(owner_id,'CASH',30000000);
 PERFORM open_shift(cashier_id);
 ASSERT (SELECT outstanding=0 AND pending=0 AND available_limit=20000000 FROM v_kulakan_balances WHERE id=collector),'Initial balance';
 ASSERT NOT EXISTS(SELECT FROM v_kulakan_balances WHERE id IN(petani,buyer)),'Wrong kind in kulakan';
 failed:=false; BEGIN PERFORM new_advance(denied_id,collector,1,'Denied',day_jayapura); EXCEPTION WHEN insufficient_privilege THEN failed:=true; END; ASSERT failed,'Unauthorized request';
 failed:=false; BEGIN PERFORM new_advance(inactive_id,collector,1,'Denied',day_jayapura); EXCEPTION WHEN insufficient_privilege THEN failed:=true; END; ASSERT failed,'Inactive actor';
 failed:=false; BEGIN PERFORM new_advance(cashier_id,petani,1,'Denied',day_jayapura); EXCEPTION WHEN raise_exception THEN failed:=true; END; ASSERT failed,'Petani request';
 failed:=false; BEGIN PERFORM new_advance(cashier_id,buyer,1,'Denied',day_jayapura); EXCEPTION WHEN raise_exception THEN failed:=true; END; ASSERT failed,'Buyer request';
 RAISE NOTICE 'PASS 1/8: collector-only balance and role/kind rejection';

 a1:=new_advance(cashier_id,collector,6000000,'Old advance',day_jayapura-45);
 a2:=new_advance(admin_id,collector,4000000,'Current advance',day_jayapura+10);
 pending_id:=new_advance(cashier_id,collector,3000000,'Pending reserve',day_jayapura+30);
 rejected:=new_advance(cashier_id,collector,7000000,'Reject reserve',day_jayapura+30);
 ASSERT (SELECT outstanding=0 AND pending=20000000 AND available_limit=0 FROM v_kulakan_balances WHERE id=collector),'Pending reserves exact limit';
 failed:=false; BEGIN PERFORM new_advance(cashier_id,collector,1,'Over limit',day_jayapura); EXCEPTION WHEN raise_exception THEN failed:=true; END; ASSERT failed,'Over limit accepted';
 failed:=false; BEGIN PERFORM approve_advance(admin_id,a1); EXCEPTION WHEN insufficient_privilege THEN failed:=true; END; ASSERT failed,'Admin approval';
 failed:=false; BEGIN PERFORM disburse_advance(cashier_id,a1,'CASH','Fixture'); EXCEPTION WHEN raise_exception THEN failed:=true; END; ASSERT failed,'Unapproved disbursement';
 PERFORM approve_advance(owner_id,rejected,false);
 PERFORM approve_advance(owner_id,a1);PERFORM approve_advance(owner_id,a2);
 ASSERT (SELECT outstanding=0 AND pending=13000000 AND available_limit=7000000 FROM v_kulakan_balances WHERE id=collector),'Rejected/approved reserve accounting';
 ASSERT NOT EXISTS(SELECT FROM receivable_entries WHERE partner_id=collector),'Approval must not post receivable';
 ASSERT (SELECT balance=30000000 FROM cash_accounts WHERE code='CASH'),'Approval must not post cash';
 RAISE NOTICE 'PASS 2/8: exact limit, pending reservation, rejection release and approval roles';

 failed:=false; BEGIN PERFORM disburse_advance(cashier_id,a1,'BANK','Fixture'); EXCEPTION WHEN check_violation THEN failed:=true; END; ASSERT failed,'Bank insufficient funds';
 ASSERT (SELECT status='APPROVED' AND remaining=0 FROM advance_requests WHERE id=a1),'Disbursement rollback';
 ASSERT NOT EXISTS(SELECT FROM disbursements WHERE advance_id=a1),'Failed payout row';
 PERFORM disburse_advance(cashier_id,a1,'CASH','Fixture');
 PERFORM disburse_advance(cashier_id,a2,'CASH','Fixture');
 failed:=false; BEGIN PERFORM disburse_advance(cashier_id,a1,'CASH','Duplicate'); EXCEPTION WHEN raise_exception THEN failed:=true; END; ASSERT failed,'Duplicate disbursement';
 ASSERT (SELECT count(*)=2 FROM disbursements WHERE advance_id IN(a1,a2)),'Disbursement count';
 ASSERT (SELECT balance=20000000 FROM cash_accounts WHERE code='CASH'),'Cash payout';
 ASSERT (SELECT disbursed=10000000 AND repaid=0 AND outstanding=10000000 AND pending=3000000 AND available_limit=7000000 FROM v_kulakan_balances WHERE id=collector),'Balance after payout';
 ASSERT (SELECT current_amount=4000000 AND overdue_31_60=6000000 AND outstanding=10000000 FROM v_kulakan_aging WHERE partner_id=collector),'Aging buckets';
 ASSERT (SELECT balance=10000000 FROM v_trial_balance WHERE code='ADVANCE'),'Receivable journal';
 RAISE NOTICE 'PASS 3/8: cash disbursement, bank rollback, duplicate payout and aging';

 failed:=false; BEGIN PERFORM master_edit_partner(owner_id,collector,gen_random_uuid(),1,'{"creditLimit":"12999999"}'::jsonb); EXCEPTION WHEN check_violation THEN failed:=true; END; ASSERT failed,'Limit below outstanding plus reserved';
 failed:=false; BEGIN PERFORM master_set_partner_status(owner_id,collector,gen_random_uuid(),1,false); EXCEPTION WHEN SQLSTATE '55000' THEN failed:=true; END; ASSERT failed,'Open balance deactivation';
 ASSERT (SELECT active AND credit_limit=20000000 AND profile_version=1 FROM partners WHERE id=collector),'Customer protection unchanged';
 big_pending:=new_advance(cashier_id,big_collector,9007199254740993,'Exact bigint reserve',day_jayapura+7);
 ASSERT (SELECT pending=9007199254740993 AND available_limit=0 FROM v_kulakan_balances WHERE id=big_collector),'Exact bigint';
 failed:=false; BEGIN PERFORM new_advance(cashier_id,big_collector,1,'Bigint limit',day_jayapura); EXCEPTION WHEN raise_exception THEN failed:=true; END; ASSERT failed,'Bigint boundary';
 PERFORM approve_advance(owner_id,big_pending,false);
 RAISE NOTICE 'PASS 4/8: master credit/status protection and exact bigint';

 purchase:=new_purchase(owner_id,collector,wh,'A',1000000,20000,30,'Synthetic 7 percent');
 PERFORM validate_purchase(owner_id,purchase);
 ASSERT (SELECT total=10936800 AND shrink_g=68600 FROM purchases WHERE id=purchase),'Purchase 7 percent';
 settlement:=request_settlement(cashier_id,purchase,7000000);
 -- Same purchase: existing partial unique index must reject a second pending request.
 failed:=false;
 BEGIN
  PERFORM request_settlement(admin_id,purchase,6000000);
 EXCEPTION WHEN unique_violation THEN
  GET STACKED DIAGNOSTICS constraint_hit=CONSTRAINT_NAME;
  failed:=constraint_hit='only_one_pending_settlement';
 END;
 ASSERT failed,'Same purchase must reject second pending settlement via existing index';
 ASSERT (SELECT count(*)=1 FROM settlements WHERE purchase_id=purchase AND status='PENDING'),'Original pending settlement retained';
 -- Different purchases may independently fit available receivable before approval.
 purchase2:=new_purchase(owner_id,collector,wh,'A',1000000,20000,30,'Synthetic competing purchase');
 PERFORM validate_purchase(owner_id,purchase2);
 ASSERT (SELECT total=10936800 FROM purchases WHERE id=purchase2),'Second purchase payable';
 competing:=request_settlement(admin_id,purchase2,6000000);
 PERFORM approve_settlement(owner_id,settlement);
 failed:=false;
 BEGIN
  PERFORM approve_settlement(owner_id,competing);
 EXCEPTION WHEN raise_exception THEN
  GET STACKED DIAGNOSTICS error_message=MESSAGE_TEXT;
  failed:=error_message='Nominal melebihi piutang';
 END;
 ASSERT failed,'Different purchase competing approval must reject excess receivable';
 ASSERT (SELECT status='PENDING' FROM settlements WHERE id=competing),'Failed approval retained pending request';
 ASSERT (SELECT outstanding=10936800 FROM v_purchase_receivables WHERE id=purchase2),'Failed approval must not change second payable';
 ASSERT current_receivable(collector)=3000000,'Failed approval must not change receivable';
 PERFORM approve_settlement(owner_id,competing,false);
 ASSERT (SELECT status='REJECTED' FROM settlements WHERE id=competing),'Competing request rejection';
 failed:=false; BEGIN PERFORM approve_settlement(owner_id,settlement); EXCEPTION WHEN raise_exception THEN failed:=true; END; ASSERT failed,'Duplicate approval';
 ASSERT (SELECT remaining=0 FROM advance_requests WHERE id=a1),'Oldest advance FIFO';
 ASSERT (SELECT remaining=3000000 FROM advance_requests WHERE id=a2),'FIFO remainder';
 ASSERT (SELECT outstanding=3936800 FROM v_purchase_receivables WHERE id=purchase),'Net purchase payable';
 ASSERT (SELECT balance=20000000 FROM cash_accounts WHERE code='CASH'),'Offset must not post cash';
 ASSERT (SELECT outstanding=3000000 AND current_amount=3000000 AND overdue_31_60=0 FROM v_kulakan_aging WHERE partner_id=collector),'Aging after offset';
 RAISE NOTICE 'PASS 5/8: purchase offset, 7 percent, same-note pending guard, cross-note competing approval, FIFO and no cash posting';

 -- Observation, not a production transaction: identical cash repayment attempts are distinct.
 -- Roll back this subtransaction on purpose so the main fixture remains unchanged.
 BEGIN
  c:=repay_advance(cashier_id,collector,100000,'CASH','Repeated fixture');
  d:=repay_advance(cashier_id,collector,100000,'CASH','Repeated fixture');
  ASSERT c<>d AND current_receivable(collector)=2800000,'Raw repayment duplicate behavior changed; review audit contract';
  RAISE EXCEPTION SQLSTATE 'Z0001' USING MESSAGE='Rollback known-gap observation';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN NULL;
 END;
 ASSERT current_receivable(collector)=3000000 AND (SELECT balance=20000000 FROM cash_accounts WHERE code='CASH'),'Known-gap observation did not roll back';
 RAISE NOTICE 'FINDING: raw cash repayment has no idempotency key; write API must add guarded duplicate/replay contract';
 failed:=false; BEGIN PERFORM repay_advance(cashier_id,collector,3000001,'CASH','Overpay'); EXCEPTION WHEN raise_exception THEN failed:=true; END; ASSERT failed,'Overpayment accepted';
 failed:=false; BEGIN PERFORM repay_advance(cashier_id,collector,1000000,'BANK',''); EXCEPTION WHEN raise_exception THEN failed:=true; END; ASSERT failed,'Missing bank proof';
 ASSERT current_receivable(collector)=3000000,'Failed payment must roll back allocation';
 PERFORM repay_advance(cashier_id,collector,1000000,'CASH','Fixture');
 PERFORM repay_advance(cashier_id,collector,2000000,'BANK','Fixture bank');
 ASSERT current_receivable(collector)=0,'Final repayment';
 ASSERT (SELECT balance=21000000 FROM cash_accounts WHERE code='CASH'),'Cash repayment';
 ASSERT (SELECT balance=2000000 FROM cash_accounts WHERE code='BANK'),'Bank repayment';
 ASSERT (SELECT outstanding=0 AND repaid=10000000 AND pending=3000000 AND available_limit=17000000 FROM v_kulakan_balances WHERE id=collector),'Zero balance with pending reservation';
 PERFORM approve_advance(owner_id,pending_id,false);
 ASSERT (SELECT available_limit=20000000 AND pending=0 FROM v_kulakan_balances WHERE id=collector),'Released remaining reservation';
 RAISE NOTICE 'PASS 6/8: cash/bank repayment, overpayment/failed proof rollback, known gap reproduced and rolled back';

 ASSERT (SELECT count(*)=6 AND sum(amount)=0 FROM receivable_entries WHERE partner_id=collector),'Ledger row count/net';
 ASSERT (SELECT running_balance=0 FROM v_kulakan_card WHERE partner_id=collector ORDER BY id DESC LIMIT 1),'Card running balance';
 ASSERT NOT EXISTS(SELECT FROM v_kulakan_card WHERE partner_id=collector AND running_balance<0),'Negative running balance';
 ASSERT NOT EXISTS(SELECT entry_id FROM journal_lines GROUP BY entry_id HAVING sum(debit)<>sum(credit)),'Unbalanced journal';
 ASSERT (SELECT balance=0 FROM v_trial_balance WHERE code='ADVANCE'),'Final advance journal';
 ASSERT (SELECT count(*)=9 AND count(*) FILTER(WHERE difference IS DISTINCT FROM 0)=0 FROM v_reconciliation),'Reconciliation 9/9';
 RAISE NOTICE 'PASS 7/8: card, journal, balances and reconciliation 9/9';

 FOREACH r IN ARRAY ARRAY[current_database()||'_api',current_database()||'_auth',current_database()||'_master_read',current_database()||'_master_create',current_database()||'_master_edit',current_database()||'_master_status'] LOOP
  FOREACH f IN ARRAY ARRAY['kopra.new_advance(bigint,bigint,bigint,text,date)','kopra.approve_advance(bigint,bigint,boolean)','kopra.disburse_advance(bigint,bigint,text,text)','kopra.request_settlement(bigint,bigint,bigint)','kopra.approve_settlement(bigint,bigint,boolean)','kopra.repay_advance(bigint,bigint,bigint,text,text)'] LOOP
   ASSERT NOT has_function_privilege(r,f,'EXECUTE'),'Existing runtime role has financial write access';
  END LOOP;
 END LOOP;
 RAISE NOTICE 'PASS 8/8: existing restricted runtime roles have no finance mutation gateway';
END $$;
SET CONSTRAINTS ALL IMMEDIATE;
SELECT current_database()||'_api' AS report_role \gset
SET LOCAL ROLE :"report_role";
DO $$ BEGIN
 ASSERT (SELECT count(*)=11 AND bool_and(passed) FROM kopra.v_backend_security),'Report ACL';
 ASSERT (SELECT count(*)=9 AND count(*) FILTER(WHERE difference IS DISTINCT FROM 0)=0 FROM kopra.v_reconciliation),'Restricted report reconciliation';
 PERFORM id,credit_limit,outstanding,pending,available_limit FROM kopra.v_kulakan_balances;
 PERFORM partner_id,outstanding FROM kopra.v_kulakan_aging;
 PERFORM partner_id,amount,running_balance FROM kopra.v_kulakan_card;
END $$;
RESET ROLE;
ROLLBACK;
\echo PASS: 3A.5A finance foundation audit 8/8 and report ACL; all fixture rows rolled back; write API idempotency finding remains open
