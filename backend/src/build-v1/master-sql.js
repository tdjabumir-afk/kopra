// Candidate-only functions. The three verified master gateways are delegated as-is;
// the runtime role never receives their grants directly.
export const masterDelegates=Object.freeze({
 create_partner:"kopra.master_create_partner(p_actor,p_key,p_payload->>'kind',p_payload->>'name',nullif(p_payload->>'village','')::bigint,p_payload->>'phone',p_payload->>'bank',(p_payload->>'credit')::bigint)",
 edit_partner:"kopra.master_edit_partner(p_actor,(p_payload->>'id')::bigint,p_key,(p_payload->>'version')::bigint,jsonb_build_object('name',p_payload->>'name','villageId',nullif(p_payload->>'village',''),'creditLimit',p_payload->>'credit'))",
 edit_partner_phone:"kopra.master_edit_partner(p_actor,(p_payload->>'id')::bigint,p_key,(p_payload->>'version')::bigint,jsonb_build_object('phone',nullif(p_payload->>'phone','')))",
 edit_partner_bank:"kopra.master_edit_partner(p_actor,(p_payload->>'id')::bigint,p_key,(p_payload->>'version')::bigint,jsonb_build_object('bankAccount',nullif(p_payload->>'bank','')))",
 set_partner_active:"kopra.master_set_partner_status(p_actor,(p_payload->>'id')::bigint,p_key,(p_payload->>'version')::bigint,(p_payload->>'active')::boolean)"
});
export const masterSql=`
CREATE VIEW kopra.v_v1_partner_profiles AS
 SELECT id,code,name,kind,village_id,credit_limit,active,profile_version,phone IS NOT NULL AS has_phone,bank_account IS NOT NULL AS has_bank_account FROM kopra.partners;
-- Normalized duplicate guards, target must be fresh. No deletion of master history.
CREATE UNIQUE INDEX v1_village_identity ON kopra.villages(lower(btrim(name)),lower(btrim(island)));
CREATE UNIQUE INDEX v1_warehouse_code ON kopra.warehouses(lower(btrim(code)));
CREATE UNIQUE INDEX v1_user_username ON kopra.users(lower(username));
CREATE FUNCTION kopra.v1_create_village(p_actor bigint,p_name text,p_island text) RETURNS bigint LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE result bigint;
BEGIN PERFORM kopra.check_actor(p_actor,ARRAY['ADMIN']);
 IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 160 OR p_island IS NULL OR length(p_island)>160 THEN RAISE EXCEPTION 'Invalid village' USING ERRCODE='22023'; END IF;
 INSERT INTO kopra.villages(name,island) VALUES(btrim(regexp_replace(p_name,'[[:space:]]+',' ','g')),btrim(regexp_replace(p_island,'[[:space:]]+',' ','g'))) RETURNING id INTO result;
 PERFORM kopra.log_event(p_actor,'VILLAGE_CREATE',result::text); RETURN result;
END $$;
CREATE FUNCTION kopra.v1_edit_village(p_actor bigint,p_id bigint,p_name text,p_island text) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN PERFORM kopra.check_actor(p_actor,ARRAY['ADMIN']);
 IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 160 OR p_island IS NULL OR length(p_island)>160 THEN RAISE EXCEPTION 'Invalid village' USING ERRCODE='22023'; END IF;
 UPDATE kopra.villages SET name=btrim(regexp_replace(p_name,'[[:space:]]+',' ','g')),island=btrim(regexp_replace(p_island,'[[:space:]]+',' ','g')) WHERE id=p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Village not found' USING ERRCODE='P0002'; END IF;
 PERFORM kopra.log_event(p_actor,'VILLAGE_EDIT',p_id::text);
END $$;
CREATE FUNCTION kopra.v1_create_warehouse(p_actor bigint,p_code text,p_name text) RETURNS bigint LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE result bigint;
BEGIN PERFORM kopra.check_actor(p_actor,ARRAY['ADMIN']);
 IF p_code IS NULL OR p_code !~ '^[A-Za-z0-9_-]{1,40}$' OR p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 160 THEN RAISE EXCEPTION 'Invalid warehouse' USING ERRCODE='22023'; END IF;
 INSERT INTO kopra.warehouses(code,name) VALUES(upper(p_code),btrim(p_name)) RETURNING id INTO result;
 PERFORM kopra.log_event(p_actor,'WAREHOUSE_CREATE',result::text); RETURN result;
END $$;
CREATE FUNCTION kopra.v1_edit_warehouse(p_actor bigint,p_id bigint,p_name text,p_active boolean) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN PERFORM kopra.check_actor(p_actor,ARRAY['ADMIN']);
 IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 160 OR p_active IS NULL THEN RAISE EXCEPTION 'Invalid warehouse' USING ERRCODE='22023'; END IF;
 IF NOT p_active AND (EXISTS(SELECT FROM kopra.stock_pools WHERE warehouse_id=p_id AND (qty_g<>0 OR value<>0)) OR EXISTS(SELECT FROM kopra.purchases WHERE warehouse_id=p_id AND status='DRAFT') OR EXISTS(SELECT FROM kopra.stock_lots l JOIN kopra.sales s ON s.lot_id=l.id WHERE l.warehouse_id=p_id AND s.status='DRAFT') OR EXISTS(SELECT FROM kopra.stock_lots l JOIN kopra.stock_adjustments a ON a.lot_id=l.id WHERE l.warehouse_id=p_id AND a.status='PENDING')) THEN RAISE EXCEPTION 'Open warehouse obligations' USING ERRCODE='55000'; END IF;
 UPDATE kopra.warehouses SET name=btrim(p_name),active=p_active WHERE id=p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Warehouse not found' USING ERRCODE='P0002'; END IF;
 PERFORM kopra.log_event(p_actor,'WAREHOUSE_EDIT',p_id::text,jsonb_build_object('active',p_active));
END $$;
CREATE FUNCTION kopra.v1_create_employee(p_actor bigint,p_username text,p_name text,p_role text,p_hash text) RETURNS bigint LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE result bigint;
BEGIN PERFORM kopra.check_actor(p_actor,ARRAY[]::text[]);
 IF p_username IS NULL OR p_username !~ '^[a-z0-9_.-]{1,80}$' OR p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 160 OR p_role IS NULL OR p_role NOT IN ('ADMIN','TIMBANG','KASIR','GUDANG','AKUNTAN') OR p_hash IS NULL OR p_hash !~ '^scrypt-v1[$][0-9a-f]{32}[$][0-9a-f]{64}$' THEN RAISE EXCEPTION 'Invalid employee' USING ERRCODE='22023'; END IF;
 INSERT INTO kopra.users(username,name,role_code,password_hash) VALUES(p_username,btrim(p_name),p_role,p_hash) RETURNING id INTO result;
 PERFORM kopra.log_event(p_actor,'EMPLOYEE_CREATE',result::text,jsonb_build_object('role',p_role)); RETURN result;
END $$;
CREATE FUNCTION kopra.v1_reset_employee_password(p_actor bigint,p_id bigint,p_hash text) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN PERFORM kopra.check_actor(p_actor,ARRAY[]::text[]);
 IF p_hash IS NULL OR p_hash !~ '^scrypt-v1[$][0-9a-f]{32}[$][0-9a-f]{64}$' THEN RAISE EXCEPTION 'Invalid password hash' USING ERRCODE='22023'; END IF;
 UPDATE kopra.users SET password_hash=p_hash WHERE id=p_id AND role_code<>'OWNER' AND id<>p_actor;
 IF NOT FOUND THEN RAISE EXCEPTION 'Employee not found or protected' USING ERRCODE='42501'; END IF;
 PERFORM kopra.log_event(p_actor,'EMPLOYEE_PASSWORD_RESET',p_id::text);
END $$;
CREATE FUNCTION kopra.v1_set_employee(p_actor bigint,p_id bigint,p_name text,p_role text,p_active boolean) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN PERFORM kopra.check_actor(p_actor,ARRAY[]::text[]);
 IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 160 OR p_role IS NULL OR p_role NOT IN ('ADMIN','TIMBANG','KASIR','GUDANG','AKUNTAN') OR p_active IS NULL THEN RAISE EXCEPTION 'Invalid employee' USING ERRCODE='22023'; END IF;
 IF (NOT p_active OR p_role<>'KASIR') AND EXISTS(SELECT FROM kopra.shifts WHERE cashier_id=p_id AND status IN ('OPEN','REVIEW')) THEN RAISE EXCEPTION 'Open cashier shift' USING ERRCODE='55000'; END IF;
 UPDATE kopra.users SET name=btrim(p_name),role_code=p_role,active=p_active WHERE id=p_id AND role_code<>'OWNER' AND id<>p_actor;
 IF NOT FOUND THEN RAISE EXCEPTION 'Employee not found or protected' USING ERRCODE='42501'; END IF;
 PERFORM kopra.log_event(p_actor,'EMPLOYEE_EDIT',p_id::text,jsonb_build_object('role',p_role,'active',p_active));
END $$;
`;
export const masterGrants=`
GRANT SELECT(id,username,name,role_code,active,created_at),INSERT(username,name,role_code,password_hash),UPDATE(name,role_code,active,password_hash) ON kopra.users TO kopra_test_v1_build_ops_owner;
GRANT INSERT(name,island),UPDATE(name,island) ON kopra.villages TO kopra_test_v1_build_ops_owner;
GRANT INSERT(code,name),UPDATE(name,active) ON kopra.warehouses TO kopra_test_v1_build_ops_owner;
GRANT USAGE ON SEQUENCE kopra.users_id_seq,kopra.villages_id_seq,kopra.warehouses_id_seq TO kopra_test_v1_build_ops_owner;
GRANT EXECUTE ON FUNCTION kopra.master_create_partner(bigint,uuid,text,text,bigint,text,text,bigint),kopra.master_edit_partner(bigint,bigint,uuid,bigint,jsonb),kopra.master_set_partner_status(bigint,bigint,uuid,bigint,boolean) TO kopra_test_v1_build_ops_owner;
`;
