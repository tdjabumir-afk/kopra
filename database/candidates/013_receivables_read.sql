\set ON_ERROR_STOP on
BEGIN READ WRITE;
SET LOCAL search_path=pg_catalog,kopra;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $$ BEGIN
 IF current_database()<>'kopra_test_3a5b_20261226' OR current_user<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5434 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR lower(replace(current_setting('data_directory'),chr(92),'/'))<>'d:/project/kopra-audit-pg18'
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 OR (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ARRAY[1,2,3,4,5,6,7,8,9,10,11,12]
 OR EXISTS(SELECT FROM kopra.users) OR EXISTS(SELECT FROM kopra.partners)
 OR EXISTS(SELECT FROM kopra.receivable_entries) OR EXISTS(SELECT FROM kopra.advance_requests)
 THEN RAISE EXCEPTION 'STOP: expected empty independent 3A.5B candidate'; END IF;
END $$;
SELECT current_database()||'_recv_read' AS rr,current_database()||'_recv_owner' AS ro \gset
CREATE ROLE :"rr" LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD NULL;
CREATE ROLE :"ro" NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
SELECT current_database() AS db \gset
GRANT CONNECT ON DATABASE :"db" TO :"rr";
GRANT USAGE ON SCHEMA kopra TO :"rr",:"ro";
GRANT SELECT(id,active,role_code) ON kopra.users TO :"ro";
GRANT SELECT(id,kind) ON kopra.partners TO :"ro";
GRANT SELECT(id,credit_limit,disbursed,repaid,outstanding,pending,available_limit) ON kopra.v_kulakan_balances TO :"ro";
GRANT SELECT(partner_id,current_amount,overdue_1_30,overdue_31_60,overdue_61_90,overdue_over_90,outstanding) ON kopra.v_kulakan_aging TO :"ro";
GRANT SELECT(id,partner_id,advance_id,kind,reference,amount,created_at,running_balance) ON kopra.v_kulakan_card TO :"ro";
GRANT CREATE ON SCHEMA kopra TO :"ro";
-- Projection columns confirmed by operator read-only preflight; ACL acceptance remains pending.
CREATE FUNCTION kopra.receivables_read(p_actor bigint,p_partner bigint,p_kind text,p_limit integer,p_offset integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE result jsonb; partner_kind text;
BEGIN
 IF NOT EXISTS(SELECT FROM kopra.users u WHERE u.id=p_actor AND u.active AND u.role_code IN ('OWNER','ADMIN'))
 THEN RAISE EXCEPTION 'Receivables access denied' USING ERRCODE='42501'; END IF;
 IF p_partner IS NULL OR p_partner<=0 OR p_kind IS NULL OR p_kind NOT IN ('summary','aging','card')
 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000
 THEN RAISE EXCEPTION 'Invalid query' USING ERRCODE='22023'; END IF;
 SELECT p.kind::text INTO partner_kind FROM kopra.partners p WHERE p.id=p_partner;
 IF NOT FOUND THEN RAISE EXCEPTION 'Partner not found' USING ERRCODE='P0002'; END IF;
 IF partner_kind<>'PENGUMPUL' THEN RETURN jsonb_build_object('applicable',false); END IF;
 IF p_kind='summary' THEN
 SELECT jsonb_build_object('creditLimit',b.credit_limit::text,'disbursed',b.disbursed::text,'repaid',b.repaid::text,'outstanding',b.outstanding::text,'pending',b.pending::text,'availableLimit',b.available_limit::text)
 INTO STRICT result FROM kopra.v_kulakan_balances b WHERE b.id=p_partner;
 ELSIF p_kind='aging' THEN
 SELECT jsonb_build_object('currentAmount',a.current_amount::text,'overdue1To30',a.overdue_1_30::text,'overdue31To60',a.overdue_31_60::text,'overdue61To90',a.overdue_61_90::text,'overdueOver90',a.overdue_over_90::text,'outstanding',a.outstanding::text)
 INTO STRICT result FROM kopra.v_kulakan_aging a WHERE a.partner_id=p_partner;
 ELSE
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id::text,'advanceId',c.advance_id::text,'kind',c.kind,'reference',c.reference,'createdAt',c.created_at,'amount',c.amount::text,'runningBalance',c.running_balance::text) ORDER BY c.id),'[]'::jsonb)
 INTO result FROM (SELECT id,advance_id,kind,reference,created_at,amount,running_balance FROM kopra.v_kulakan_card WHERE partner_id=p_partner ORDER BY id LIMIT p_limit+1 OFFSET p_offset) c;
 END IF;
 RETURN jsonb_build_object('applicable',true,'data',result);
END $$;
REVOKE ALL ON FUNCTION kopra.receivables_read(bigint,bigint,text,integer,integer) FROM PUBLIC;
ALTER FUNCTION kopra.receivables_read(bigint,bigint,text,integer,integer) OWNER TO :"ro";
REVOKE CREATE ON SCHEMA kopra FROM :"ro";
GRANT EXECUTE ON FUNCTION kopra.receivables_read(bigint,bigint,text,integer,integer) TO :"rr";
-- Fail closed if the dedicated runtime role has any unexpected effective privileges.
SET LOCAL ROLE :"rr";
DO $$ BEGIN
 IF current_user<>current_database()||'_recv_read'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname=current_user AND rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls))
 OR EXISTS(SELECT FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member OR r.oid=m.roleid WHERE r.rolname=current_user)
 OR NOT has_database_privilege(current_user,current_database(),'CONNECT')
 OR has_database_privilege(current_user,current_database(),'CREATE,TEMPORARY')
 OR EXISTS(SELECT FROM pg_namespace n WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND has_schema_privilege(current_user,n.oid,'CREATE'))
 OR EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind IN ('r','p','v','m','f') AND (has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') OR has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')))
 OR EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind='S' AND has_sequence_privilege(current_user,c.oid,'USAGE,SELECT,UPDATE'))
 OR NOT has_function_privilege(current_user,'kopra.receivables_read(bigint,bigint,text,integer,integer)','EXECUTE')
 OR EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='kopra' AND p.oid<>'kopra.receivables_read(bigint,bigint,text,integer,integer)'::regprocedure AND has_function_privilege(current_user,p.oid,'EXECUTE'))
 THEN RAISE EXCEPTION 'Receivables runtime ACL rejected'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner
 WHERE p.oid='kopra.receivables_read(bigint,bigint,text,integer,integer)'::regprocedure
 AND p.prosecdef AND p.provolatile='s' AND r.rolname=current_database()||'_recv_owner'
 AND NOT (r.rolcanlogin OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolinherit OR r.rolreplication OR r.rolbypassrls)
 AND NOT EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid)
 AND EXISTS(SELECT FROM unnest(p.proconfig) a WHERE replace(a,' ','')='search_path=pg_catalog,pg_temp')
 AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE'))
 THEN RAISE EXCEPTION 'Receivables gateway owner ACL rejected'; END IF;
END $$;
INSERT INTO kopra.migrations(version,name) VALUES(13,'candidate restricted receivables read gateway');
-- Functional fixtures in the same rollback-only transaction.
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
SET LOCAL search_path=pg_catalog,kopra;
-- Rollback-only functional candidate; runtime login and HTTP acceptance remain pending.
ROLLBACK;
\echo DRAFT ONLY: migration rolled back; not an acceptance PASS
