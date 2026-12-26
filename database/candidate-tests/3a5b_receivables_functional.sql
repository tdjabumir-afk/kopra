\set ON_ERROR_STOP on
BEGIN READ WRITE;
DO $guard$
BEGIN
 IF current_database()<>'kopra_test_3a5b_20261226' OR current_user<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5434 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR lower(replace(current_setting('data_directory'),chr(92),'/'))<>'d:/project/kopra-audit-pg18'
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 THEN RAISE EXCEPTION 'STOP: wrong candidate'; END IF;
 IF (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ARRAY[1,2,3,4,5,6,7,8,9,10,11,12,13]
 THEN RAISE EXCEPTION 'STOP: migration 013 not installed'; END IF;
 IF EXISTS(SELECT FROM kopra.users) OR EXISTS(SELECT FROM kopra.partners) OR EXISTS(SELECT FROM kopra.villages) OR EXISTS(SELECT FROM kopra.advance_requests) OR EXISTS(SELECT FROM kopra.receivable_entries) OR EXISTS(SELECT FROM kopra.settlements) OR EXISTS(SELECT FROM kopra.cash_transactions) OR EXISTS(SELECT FROM kopra.purchases) OR EXISTS(SELECT FROM kopra.sales) OR EXISTS(SELECT FROM kopra.audit_logs) OR EXISTS(SELECT FROM kopra.journal_entries) OR EXISTS(SELECT FROM kopra.shifts) OR EXISTS(SELECT FROM kopra.cash_accounts WHERE balance<>0)
 THEN RAISE EXCEPTION 'STOP: candidate not empty'; END IF;
END $guard$;
SET LOCAL search_path=kopra,pg_catalog;
SET LOCAL plpgsql.check_asserts=on;
DO $fixture$
DECLARE o bigint; a bigint; k bigint; p bigint; b bigint; v bigint; x bigint; i integer; d jsonb; denied boolean; day0 date:=(now() AT TIME ZONE 'Asia/Jayapura')::date;
BEGIN
 INSERT INTO users(username,name,password_hash,role_code) VALUES('test_3a5b_owner','Owner','TEST-NOT-LOGIN','OWNER') RETURNING id INTO o;
 INSERT INTO users(username,name,password_hash,role_code) VALUES('test_3a5b_admin','Admin','TEST-NOT-LOGIN','ADMIN') RETURNING id INTO a;
 INSERT INTO users(username,name,password_hash,role_code) VALUES('test_3a5b_cashier','Cashier','TEST-NOT-LOGIN','KASIR') RETURNING id INTO k;
 INSERT INTO villages(name,island) VALUES('TEST-3A5B','Aru') RETURNING id INTO v;
 p:=create_partner(o,'PENGUMPUL','TEST-3A5B Collector',v,NULL,NULL,9007199254740993);
 b:=create_partner(o,'PETANI','TEST-3A5B Farmer',v);
 ASSERT receivables_read(o,p,'summary',50,0)->'data'->>'creditLimit'='9007199254740993','Exact limit';
 ASSERT receivables_read(a,p,'summary',50,0)->'data'->>'outstanding'='0','Initial balance';
 ASSERT receivables_read(o,b,'summary',50,0)->>'applicable'='false','Noncollector';
 denied:=false; BEGIN PERFORM receivables_read(k,p,'summary',50,0); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END; ASSERT denied,'Cashier denied';
 PERFORM capital_deposit(o,'CASH',30000000);
 PERFORM open_shift(k);
 FOREACH i IN ARRAY ARRAY[0,15,45,75,100] LOOP
  x:=new_advance(k,p,1000000,'Fixture',day0-i);
  PERFORM approve_advance(o,x);
  PERFORM disburse_advance(k,x,'CASH','Fixture');
 END LOOP;
 x:=new_advance(k,p,2000000,'Pending fixture',day0+10);
 d:=receivables_read(a,p,'summary',50,0)->'data';
 ASSERT d->>'outstanding'='5000000' AND d->>'pending'='2000000' AND d->>'availableLimit'='9007199247740993','Summary';
 d:=receivables_read(o,p,'aging',50,0)->'data';
 ASSERT d->>'currentAmount'='1000000' AND d->>'overdue1To30'='1000000' AND d->>'overdue31To60'='1000000' AND d->>'overdue61To90'='1000000' AND d->>'overdueOver90'='1000000','All aging buckets';
 d:=receivables_read(o,p,'card',2,2)->'data';
 ASSERT jsonb_array_length(d)=3 AND d->0->>'runningBalance'='3000000','Pagination lookahead and full running balance';
 PERFORM repay_advance(k,p,1000000,'CASH','Fixture');
 ASSERT receivables_read(o,p,'summary',50,0)->'data'->>'outstanding'='4000000','Repayment';
 ASSERT (SELECT count(*)=9 AND bool_and(difference=0) FROM v_reconciliation),'Reconciliation';
 RAISE NOTICE 'PASS: functional projection fixtures (summary, aging, card, repayment, precision, actor rejection)';
END $fixture$;
ROLLBACK;
\echo Functional fixtures rolled back; independent cleanup verification required.
