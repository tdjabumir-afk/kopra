\set ON_ERROR_STOP on
-- Candidate only: do not move into database/migrations until backend compatibility is approved.
BEGIN READ WRITE;
SET LOCAL search_path=pg_catalog,kopra;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $$
BEGIN
 IF current_database() NOT IN ('kopra_test_3a2_20261225','kopra_test_3a32_20261225','kopra_test_3a33_20261225','kopra_test_3a34_20261225','kopra_test_3a35_20261225') OR current_user<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5434 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR lower(replace(current_setting('data_directory'),chr(92),'/'))<>'d:/project/kopra-audit-pg18'
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 OR (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ARRAY[1,2,3,4,5,6]
 THEN RAISE EXCEPTION 'STOP: candidate target or migrations mismatch'; END IF;
 IF EXISTS(SELECT FROM kopra.partners WHERE code='' OR code~'[[:space:]]')
 OR EXISTS(SELECT lower(code) FROM kopra.partners GROUP BY 1 HAVING count(*)>1)
 THEN RAISE EXCEPTION 'STOP: legacy partner code anomalies; no automatic rewrite'; END IF;
END $$;

ALTER TABLE kopra.partners ADD CONSTRAINT partners_code_nonblank CHECK(code<>'' AND code!~'[[:space:]]');
CREATE UNIQUE INDEX partners_code_casefold_uq ON kopra.partners(lower(code));
CREATE SEQUENCE kopra.partner_petani_seq AS bigint NO CYCLE;
CREATE SEQUENCE kopra.partner_pengumpul_seq AS bigint NO CYCLE;
CREATE SEQUENCE kopra.partner_pembeli_seq AS bigint NO CYCLE;

-- Legacy code spellings are preserved. Identity, kind and history cannot be rewritten.
CREATE FUNCTION kopra.guard_partner_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_OP IN ('DELETE','TRUNCATE') THEN
  RAISE EXCEPTION 'Partner history must be retained; use inactive status' USING ERRCODE='55000';
 END IF;
 IF NEW.id IS DISTINCT FROM OLD.id OR NEW.code IS DISTINCT FROM OLD.code
 OR NEW.kind IS DISTINCT FROM OLD.kind OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
  RAISE EXCEPTION 'Partner identity is immutable' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER partner_identity_guard BEFORE UPDATE OR DELETE ON kopra.partners
FOR EACH ROW EXECUTE FUNCTION kopra.guard_partner_identity();
CREATE TRIGGER partner_no_truncate BEFORE TRUNCATE ON kopra.partners
FOR EACH STATEMENT EXECUTE FUNCTION kopra.guard_partner_identity();

CREATE FUNCTION kopra.validate_partner_identity(p_kind text,p_name text,p_phone text,p_bank text,p_credit bigint)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF p_kind IS NULL OR p_kind NOT IN ('PETANI','PENGUMPUL','PEMBELI')
 OR p_name IS NULL OR p_name !~ '[^[:space:]]' OR length(p_name)>160 OR p_name~'[[:cntrl:]]'
 OR (p_phone IS NOT NULL AND (length(p_phone)>40 OR p_phone~'[[:cntrl:]]'))
 OR (p_bank IS NOT NULL AND (length(p_bank)>100 OR p_bank~'[[:cntrl:]]'))
 OR p_credit IS NULL OR p_credit<0 OR (p_kind<>'PENGUMPUL' AND p_credit<>0)
 THEN RAISE EXCEPTION 'Partner identity or credit limit invalid' USING ERRCODE='23514'; END IF;
END $$;

-- Deliberately SECURITY INVOKER. No direct EXECUTE grant to API, AUTH or PUBLIC.
-- A later authenticated write gateway must supply actor from the verified session.
CREATE FUNCTION kopra.create_partner(p_actor bigint,p_kind text,p_name text,
 p_village bigint DEFAULT NULL,p_phone text DEFAULT NULL,p_bank text DEFAULT NULL,p_credit bigint DEFAULT 0)
RETURNS bigint LANGUAGE plpgsql SET search_path=pg_catalog,kopra,pg_temp AS $$
DECLARE v_prefix text; v_seq regclass; v_n bigint; v_code text; v_id bigint;
BEGIN
 PERFORM kopra.check_actor(p_actor,ARRAY['ADMIN']);
 PERFORM kopra.validate_partner_identity(p_kind,p_name,p_phone,p_bank,p_credit);
 CASE p_kind
 WHEN 'PETANI' THEN v_prefix:='PTN-';v_seq:='kopra.partner_petani_seq'::regclass;
 WHEN 'PENGUMPUL' THEN v_prefix:='PGL-';v_seq:='kopra.partner_pengumpul_seq'::regclass;
 WHEN 'PEMBELI' THEN v_prefix:='PBL-';v_seq:='kopra.partner_pembeli_seq'::regclass;
 END CASE;
 LOOP
  v_n:=nextval(v_seq);
  v_code:=v_prefix||lpad(v_n::text,greatest(5,length(v_n::text)),'0');
  INSERT INTO kopra.partners(code,name,kind,village_id,phone,bank_account,credit_limit)
  VALUES(v_code,btrim(p_name),p_kind,p_village,nullif(btrim(p_phone),''),nullif(btrim(p_bank),''),p_credit)
  ON CONFLICT ((lower(code))) DO NOTHING RETURNING id INTO v_id;
  EXIT WHEN v_id IS NOT NULL;
 END LOOP;
 PERFORM kopra.log_event(p_actor,'PARTNER_CREATE',v_code,jsonb_build_object('partner_id',v_id,'kind',p_kind));
 RETURN v_id;
END $$;

CREATE FUNCTION kopra.update_partner(p_actor bigint,p_id bigint,p_name text,p_village bigint,
 p_phone text,p_bank text,p_credit bigint,p_active boolean)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,kopra,pg_temp AS $$
DECLARE v_old kopra.partners%ROWTYPE; v_due numeric; v_pending numeric;
BEGIN
 PERFORM kopra.check_actor(p_actor,ARRAY['ADMIN']);
 SELECT * INTO v_old FROM kopra.partners WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Partner not found' USING ERRCODE='22023'; END IF;
 PERFORM kopra.validate_partner_identity(v_old.kind,p_name,p_phone,p_bank,p_credit);
 IF p_active IS NULL THEN RAISE EXCEPTION 'Active status required' USING ERRCODE='23514'; END IF;
 SELECT coalesce(sum(remaining) FILTER(WHERE status='DISBURSED'),0),
        coalesce(sum(amount) FILTER(WHERE status IN ('PENDING','APPROVED')),0)
 INTO v_due,v_pending FROM kopra.advance_requests WHERE partner_id=p_id;
 IF p_credit<v_due+v_pending OR (NOT p_active AND v_pending>0) THEN
  RAISE EXCEPTION 'Credit limit or inactive status conflicts with obligations' USING ERRCODE='23514';
 END IF;
 UPDATE kopra.partners SET name=btrim(p_name),village_id=p_village,
 phone=nullif(btrim(p_phone),''),bank_account=nullif(btrim(p_bank),''),
 credit_limit=p_credit,active=p_active WHERE id=p_id;
 PERFORM kopra.log_event(p_actor,'PARTNER_UPDATE',v_old.code,
 jsonb_build_object('partner_id',p_id,'old_active',v_old.active,'new_active',p_active,
 'old_credit_limit',v_old.credit_limit,'new_credit_limit',p_credit,
 'name_changed',v_old.name IS DISTINCT FROM btrim(p_name),
 'village_changed',v_old.village_id IS DISTINCT FROM p_village,
 'phone_changed',v_old.phone IS DISTINCT FROM nullif(btrim(p_phone),''),
 'bank_changed',v_old.bank_account IS DISTINCT FROM nullif(btrim(p_bank),'')));
END $$;

REVOKE ALL ON FUNCTION kopra.guard_partner_identity() FROM PUBLIC;
REVOKE ALL ON FUNCTION kopra.validate_partner_identity(text,text,text,text,bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION kopra.create_partner(bigint,text,text,bigint,text,text,bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION kopra.update_partner(bigint,bigint,text,bigint,text,text,bigint,boolean) FROM PUBLIC;
REVOKE ALL ON SEQUENCE kopra.partner_petani_seq,kopra.partner_pengumpul_seq,kopra.partner_pembeli_seq FROM PUBLIC;
-- Re-run established security gates before committing version 7.
SELECT format('SET LOCAL ROLE %I',current_database()||'_api') \gexec
DO $$ BEGIN
 IF (SELECT count(*) FROM kopra.v_backend_security)<>11 OR EXISTS(SELECT FROM kopra.v_backend_security WHERE passed IS DISTINCT FROM true)
 OR (SELECT count(*) FROM kopra.v_reconciliation)<>9 OR EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0)
 THEN RAISE EXCEPTION 'STOP: report security or reconciliation regression'; END IF;
END $$;
RESET ROLE;
SELECT format('SET LOCAL ROLE %I',current_database()||'_auth') \gexec
DO $$ BEGIN
 IF (SELECT passed FROM kopra.v_auth_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'STOP: auth security regression'; END IF;
END $$;
RESET ROLE;
INSERT INTO kopra.migrations(version,name) VALUES(7,'candidate partner identity validation');
COMMIT;
\echo PASS: candidate migration 007 on separate KOPRA sandbox
