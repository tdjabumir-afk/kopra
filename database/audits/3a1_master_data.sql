\set ON_ERROR_STOP on
\pset pager off
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog, kopra;
SET LOCAL statement_timeout = '20s';
SET LOCAL lock_timeout = '3s';

-- 3A.1: metadata and aggregate checks only. No customer rows or credentials printed.
DO $audit$
DECLARE
  bad integer;
  n bigint;
  bad_data bigint := 0;
  api_role text := 'kopra_test_audit_20261224_api';
  auth_role text := 'kopra_test_audit_20261224_auth';
  role_name text;
  tbl oid;
BEGIN
  IF current_database() <> 'kopra_test_audit_20261224'
     OR current_user <> 'postgres'
     OR inet_server_port() IS DISTINCT FROM 5434
     OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
     OR lower(replace(current_setting('data_directory'), chr(92), '/')) <> 'd:/project/kopra-audit-pg18'
     OR current_setting('server_version_num')::integer NOT BETWEEN 180000 AND 189999
     OR current_setting('transaction_read_only') <> 'on'
  THEN RAISE EXCEPTION '3A.1 STOP: unexpected audit target or transaction mode'; END IF;
  IF (SELECT array_agg(version ORDER BY version) FROM kopra.migrations)
      IS DISTINCT FROM ARRAY[1,2,3,4,5,6]
  THEN RAISE EXCEPTION '3A.1 STOP: expected migrations 1-6'; END IF;
  RAISE NOTICE 'PASS 1/7: dedicated PostgreSQL 18 audit target, port 5434, migrations 1-6, READ ONLY';

  -- Check column types/nullability against migration 001.
  SELECT count(*) INTO bad
  FROM (VALUES
    ('partners','id','bigint','NO'), ('partners','code','text','NO'),
    ('partners','name','text','NO'), ('partners','kind','text','NO'),
    ('partners','village_id','bigint','YES'), ('partners','phone','text','YES'),
    ('partners','bank_account','text','YES'), ('partners','credit_limit','bigint','NO'),
    ('partners','active','boolean','NO'), ('partners','created_at','timestamp with time zone','NO'),
    ('villages','id','bigint','NO'), ('villages','name','text','NO'), ('villages','island','text','NO')
  ) AS e(table_name,column_name,data_type,is_nullable)
  LEFT JOIN information_schema.columns c
    ON c.table_schema='kopra' AND c.table_name=e.table_name AND c.column_name=e.column_name
  WHERE c.data_type IS DISTINCT FROM e.data_type OR c.is_nullable IS DISTINCT FROM e.is_nullable;
  IF bad <> 0 THEN RAISE EXCEPTION '3A.1 STOP: % missing or mismatched columns',bad; END IF;
  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema='kopra' AND table_name IN ('partners','villages') AND column_name='id'
        AND is_identity='YES' AND identity_generation='ALWAYS') <> 2
     OR NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema='kopra'
       AND table_name='partners' AND column_name='active' AND column_default='true')
     OR NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema='kopra'
       AND table_name='partners' AND column_name='credit_limit' AND column_default IN ('0','0::bigint'))
  THEN RAISE EXCEPTION '3A.1 STOP: identity or default mismatch'; END IF;
  RAISE NOTICE 'PASS 2/7: partner and village columns, identities and defaults';

  -- Inspect validated PK/UNIQUE constraints, not just index names.
  SELECT count(*) INTO bad FROM (VALUES
    ('partners','p','PRIMARY KEY (id)'), ('partners','u','UNIQUE (code)'),
    ('villages','p','PRIMARY KEY (id)'), ('villages','u','UNIQUE (name, island)')
  ) e(tbl,kind,definition)
  WHERE NOT EXISTS (SELECT FROM pg_constraint c
    WHERE c.conrelid=to_regclass('kopra.'||e.tbl) AND c.contype::text=e.kind
      AND c.convalidated AND NOT c.condeferrable AND pg_get_constraintdef(c.oid)=e.definition);
  IF bad <> 0 THEN RAISE EXCEPTION '3A.1 STOP: % PK/UNIQUE constraints missing',bad; END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint c WHERE c.conrelid='kopra.partners'::regclass AND c.contype='c'
      AND c.convalidated AND pg_get_constraintdef(c.oid) ILIKE '%length(btrim(name)) > 0%')
     OR NOT EXISTS (SELECT FROM pg_constraint c WHERE c.conrelid='kopra.villages'::regclass
      AND c.contype='c' AND c.convalidated AND pg_get_constraintdef(c.oid) ILIKE '%length(btrim(name)) > 0%')
     OR NOT EXISTS (SELECT FROM pg_constraint c WHERE c.conrelid='kopra.partners'::regclass
      AND c.contype='c' AND c.convalidated AND pg_get_constraintdef(c.oid) ILIKE '%kind = ANY%PETANI%PENGUMPUL%PEMBELI%')
     OR NOT EXISTS (SELECT FROM pg_constraint c WHERE c.conrelid='kopra.partners'::regclass
      AND c.contype='c' AND c.convalidated AND pg_get_constraintdef(c.oid) ILIKE '%credit_limit >= 0%PENGUMPUL%credit_limit = 0%')
  THEN RAISE EXCEPTION '3A.1 STOP: expected CHECK constraints missing'; END IF;
  RAISE NOTICE 'PASS 3/7: primary/unique keys, name, partner kind and credit-limit constraints';

  -- All master-data references must point to the intended identity, not cascade-delete.
  SELECT count(*) INTO bad FROM (VALUES
    ('partners','village_id','villages'),
    ('purchases','partner_id','partners'),
    ('advance_requests','partner_id','partners'),
    ('receivable_entries','partner_id','partners'),
    ('sales','buyer_id','partners')
  ) e(src,col,dst)
  WHERE NOT EXISTS (SELECT FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attname=e.col AND NOT a.attisdropped
    JOIN pg_attribute d ON d.attrelid=c.confrelid AND d.attname='id' AND NOT d.attisdropped
    WHERE c.contype='f' AND c.convalidated
      AND c.conrelid=to_regclass('kopra.'||e.src) AND c.confrelid=to_regclass('kopra.'||e.dst)
      AND c.conkey=ARRAY[a.attnum] AND c.confkey=ARRAY[d.attnum] AND c.confdeltype IN ('a','r'));
  IF bad <> 0 THEN RAISE EXCEPTION '3A.1 STOP: % expected foreign keys missing or unsafe',bad; END IF;
  IF to_regclass('kopra.v_kulakan_balances') IS NULL OR to_regclass('kopra.v_purchase_receivables') IS NULL
     OR to_regclass('kopra.v_sale_receivables') IS NULL OR to_regprocedure('kopra.current_receivable(bigint)') IS NULL
  THEN RAISE EXCEPTION '3A.1 STOP: finance integration objects missing'; END IF;
  RAISE NOTICE 'PASS 4/7: 5 foreign keys, no cascading deletion, finance integration objects';

  -- No new privilege is granted in this audit.
  FOREACH role_name IN ARRAY ARRAY[api_role,auth_role] LOOP
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname=role_name) THEN
      RAISE EXCEPTION '3A.1 STOP: expected restricted connection role missing';
    END IF;
    FOREACH tbl IN ARRAY ARRAY['kopra.partners'::regclass::oid,'kopra.villages'::regclass::oid] LOOP
      IF has_table_privilege(role_name,tbl,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
         OR has_any_column_privilege(role_name,tbl,'SELECT,INSERT,UPDATE,REFERENCES')
      THEN RAISE EXCEPTION '3A.1 STOP: unexpected direct master-data privilege'; END IF;
    END LOOP;
  END LOOP;
  RAISE NOTICE 'PASS 5/7: API and AUTH cannot directly access master tables';

  -- Enumerate only aggregate anomaly counts. Never print any partner identity.
  SELECT count(*) INTO n FROM kopra.partners WHERE btrim(code)='' OR code<>btrim(code);
  RAISE NOTICE 'DATA: blank or untrimmed partner codes = %',n; bad_data:=bad_data+n;
  SELECT count(*) INTO n FROM (SELECT lower(btrim(code)) FROM kopra.partners GROUP BY 1 HAVING count(*)>1) d;
  RAISE NOTICE 'DATA: normalized duplicate code groups = %',n; bad_data:=bad_data+n;
  SELECT count(*) INTO n FROM kopra.purchases p JOIN kopra.partners m ON m.id=p.partner_id WHERE m.kind NOT IN ('PETANI','PENGUMPUL');
  RAISE NOTICE 'DATA: purchases linked to wrong kind = %',n; bad_data:=bad_data+n;
  SELECT count(*) INTO n FROM kopra.advance_requests a JOIN kopra.partners m ON m.id=a.partner_id WHERE m.kind<>'PENGUMPUL';
  RAISE NOTICE 'DATA: advances linked to wrong kind = %',n; bad_data:=bad_data+n;
  SELECT count(*) INTO n FROM kopra.receivable_entries r JOIN kopra.advance_requests a ON a.id=r.advance_id
    JOIN kopra.partners m ON m.id=r.partner_id WHERE r.partner_id<>a.partner_id OR m.kind<>'PENGUMPUL';
  RAISE NOTICE 'DATA: inconsistent receivable partner references = %',n; bad_data:=bad_data+n;
  SELECT count(*) INTO n FROM kopra.sales s JOIN kopra.partners m ON m.id=s.buyer_id WHERE m.kind<>'PEMBELI';
  RAISE NOTICE 'DATA: sales linked to wrong kind = %',n; bad_data:=bad_data+n;
  IF bad_data <> 0 THEN RAISE EXCEPTION '3A.1 STOP: master-data anomaly found; no data changed'; END IF;
  RAISE NOTICE 'PASS 6/7: aggregate master-data anomalies zero';

  SELECT count(*) INTO n FROM kopra.v_reconciliation;
  IF n<>9 OR EXISTS (SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0)
  THEN RAISE EXCEPTION '3A.1 STOP: reconciliation mismatch'; END IF;
  RAISE NOTICE 'PASS 7/7: reconciliation 9/9, no balance discrepancy';
END
$audit$;
ROLLBACK;
\echo PASS: KOPRA 3A.1 MASTER DATA AUDIT 7/7 (READ ONLY)
