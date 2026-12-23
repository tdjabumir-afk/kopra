BEGIN;
SET LOCAL search_path=kopra,public;
-- One transaction-level lock serializes financial mutations in the first deployment.
-- Database owner/application service only; actor identity must come from server-side authenticated session.
CREATE FUNCTION check_actor(p_actor bigint, p_roles text[]) RETURNS text LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE v_role text;
BEGIN
 PERFORM pg_advisory_xact_lock(19071223,1);
 SELECT role_code INTO v_role FROM users WHERE id=p_actor AND active;
 IF v_role IS NULL OR (v_role<>'OWNER' AND NOT v_role=ANY(p_roles)) THEN RAISE EXCEPTION 'Hak akses ditolak' USING ERRCODE='42501'; END IF;
 RETURN v_role;
END $$;
CREATE FUNCTION log_event(p_actor bigint,p_action text,p_ref text,p_detail jsonb DEFAULT '{}'::jsonb) RETURNS void LANGUAGE sql SET search_path=kopra,pg_temp AS $$
 INSERT INTO audit_logs(actor_id,action,reference,detail) VALUES(p_actor,p_action,p_ref,p_detail);
$$;
CREATE FUNCTION post_pair(p_actor bigint,p_ref text,p_desc text,p_debit text,p_credit text,p_amount bigint) RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE v_id bigint;
BEGIN
 IF p_amount IS NULL OR p_amount<0 OR p_debit=p_credit THEN RAISE EXCEPTION 'Jurnal tidak valid'; END IF;
 IF p_amount=0 THEN RETURN NULL; END IF;
 INSERT INTO journal_entries(reference,description,actor_id) VALUES(p_ref,p_desc,p_actor) RETURNING id INTO v_id;
 INSERT INTO journal_lines(entry_id,account_code,debit,credit) VALUES(v_id,p_debit,p_amount,0),(v_id,p_credit,0,p_amount);
 RETURN v_id;
END $$;
CREATE FUNCTION cash_event(p_actor bigint,p_account text,p_amount bigint,p_kind text,p_ref text,p_proof text DEFAULT '') RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE v_account cash_accounts%ROWTYPE; v_shift shifts%ROWTYPE; v_id bigint; v_role text;
BEGIN
 SELECT * INTO v_account FROM cash_accounts WHERE code=p_account FOR UPDATE;
 IF NOT FOUND OR p_amount=0 OR p_amount IS NULL THEN RAISE EXCEPTION 'Kas/bank atau nominal tidak valid'; END IF;
 IF v_account.balance+p_amount<0 THEN RAISE EXCEPTION 'Saldo kas/bank tidak cukup' USING ERRCODE='23514'; END IF;
 IF p_account='BANK' AND length(btrim(coalesce(p_proof,'')))=0 THEN RAISE EXCEPTION 'Referensi bank wajib'; END IF;
 IF p_account='CASH' THEN
  SELECT * INTO v_shift FROM shifts WHERE status='OPEN' FOR UPDATE;
  IF v_shift.id IS NULL AND p_kind<>'CAPITAL' THEN RAISE EXCEPTION 'Buka shift kas dahulu'; END IF;
  SELECT role_code INTO v_role FROM users WHERE id=p_actor;
  IF v_shift.id IS NOT NULL AND v_role='KASIR' AND v_shift.cashier_id<>p_actor THEN RAISE EXCEPTION 'Shift bukan milik kasir' USING ERRCODE='42501'; END IF;
 END IF;
 UPDATE cash_accounts SET balance=balance+p_amount WHERE code=p_account;
 INSERT INTO cash_transactions(account_code,amount,kind,reference,proof,shift_id,actor_id) VALUES(p_account,p_amount,p_kind,p_ref,coalesce(p_proof,''),v_shift.id,p_actor) RETURNING id INTO v_id;
 RETURN v_id;
END $$;
CREATE FUNCTION current_receivable(p_partner bigint) RETURNS bigint LANGUAGE sql STABLE SET search_path=kopra,pg_temp AS $$
 SELECT coalesce(sum(remaining),0)::bigint FROM advance_requests WHERE partner_id=p_partner AND status='DISBURSED';
$$;
CREATE FUNCTION allocate_receivable(p_actor bigint,p_partner bigint,p_amount bigint,p_kind text,p_ref text) RETURNS void LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE r advance_requests%ROWTYPE; v_remaining bigint:=p_amount; v_part bigint;
BEGIN
 IF p_amount<=0 OR p_amount>current_receivable(p_partner) THEN RAISE EXCEPTION 'Nominal melebihi piutang'; END IF;
 FOR r IN SELECT * FROM advance_requests WHERE partner_id=p_partner AND status='DISBURSED' AND remaining>0 ORDER BY due_date,id FOR UPDATE LOOP
  v_part:=least(v_remaining,r.remaining);
  UPDATE advance_requests SET remaining=remaining-v_part WHERE id=r.id;
  INSERT INTO receivable_entries(partner_id,advance_id,amount,kind,reference,actor_id) VALUES(p_partner,r.id,-v_part,p_kind,p_ref,p_actor);
  v_remaining:=v_remaining-v_part;
  EXIT WHEN v_remaining=0;
 END LOOP;
 IF v_remaining<>0 THEN RAISE EXCEPTION 'Alokasi piutang tidak lengkap'; END IF;
END $$;
CREATE FUNCTION add_stock(p_actor bigint,p_purchase bigint,p_warehouse bigint,p_grade char(1),p_qty bigint,p_value bigint,p_kind text,p_ref text,p_notes text DEFAULT '') RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE v_lot bigint;
BEGIN
 IF p_qty<=0 OR p_value<0 THEN RAISE EXCEPTION 'Stok masuk tidak valid'; END IF;
 INSERT INTO stock_pools(warehouse_id,grade,qty_g,value) VALUES(p_warehouse,p_grade,p_qty,p_value)
 ON CONFLICT(warehouse_id,grade) DO UPDATE SET qty_g=stock_pools.qty_g+excluded.qty_g,value=stock_pools.value+excluded.value;
 INSERT INTO stock_lots(purchase_id,warehouse_id,grade,qty_g) VALUES(p_purchase,p_warehouse,p_grade,p_qty) RETURNING id INTO v_lot;
 INSERT INTO stock_moves(lot_id,kind,qty_g,value,reference,notes,actor_id) VALUES(v_lot,p_kind,p_qty,p_value,p_ref,p_notes,p_actor);
 RETURN v_lot;
END $$;
CREATE FUNCTION take_stock(p_actor bigint,p_lot bigint,p_qty bigint,p_kind text,p_ref text,p_notes text DEFAULT '') RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE l stock_lots%ROWTYPE; p stock_pools%ROWTYPE; v_cost bigint; v_reserved bigint;
BEGIN
 SELECT * INTO l FROM stock_lots WHERE id=p_lot FOR UPDATE;
 IF NOT FOUND OR p_qty<=0 OR p_qty>l.qty_g THEN RAISE EXCEPTION 'Stok tidak cukup'; END IF;
 SELECT coalesce(sum(qty_g),0)::bigint INTO v_reserved FROM sales WHERE lot_id=p_lot AND status='DRAFT';
 IF p_kind<>'SALE' AND l.qty_g-p_qty<v_reserved THEN RAISE EXCEPTION 'Stok sudah direservasi'; END IF;
 SELECT * INTO STRICT p FROM stock_pools WHERE warehouse_id=l.warehouse_id AND grade=l.grade FOR UPDATE;
 v_cost:=CASE WHEN p_qty=p.qty_g THEN p.value ELSE round(p_qty::numeric*p.value/p.qty_g)::bigint END;
 UPDATE stock_lots SET qty_g=qty_g-p_qty WHERE id=p_lot;
 UPDATE stock_pools SET qty_g=qty_g-p_qty,value=value-v_cost WHERE warehouse_id=l.warehouse_id AND grade=l.grade;
 INSERT INTO stock_moves(lot_id,kind,qty_g,value,reference,notes,actor_id) VALUES(p_lot,p_kind,-p_qty,-v_cost,p_ref,p_notes,p_actor);
 RETURN v_cost;
END $$;
CREATE FUNCTION set_price(p_actor bigint,p_grade char(1),p_price bigint) RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE v_id bigint;
BEGIN
 PERFORM check_actor(p_actor,ARRAY['ADMIN']); INSERT INTO purchase_prices(grade,price_per_kg,set_by,starts_at) VALUES(p_grade,p_price,p_actor,clock_timestamp()) RETURNING id INTO v_id;
 PERFORM log_event(p_actor,'PRICE',v_id::text); RETURN v_id;
END $$;
CREATE FUNCTION new_purchase(p_actor bigint,p_partner bigint,p_warehouse bigint,p_grade char(1),p_gross bigint,p_tare bigint,p_sacks integer DEFAULT 0,p_notes text DEFAULT '') RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE v_id bigint; v_price bigint;
BEGIN
 PERFORM check_actor(p_actor,ARRAY['ADMIN','TIMBANG']);
 IF NOT EXISTS(SELECT 1 FROM partners WHERE id=p_partner AND active AND kind IN ('PETANI','PENGUMPUL')) THEN RAISE EXCEPTION 'Pemasok tidak valid'; END IF;
 IF NOT EXISTS(SELECT 1 FROM warehouses WHERE id=p_warehouse AND active) THEN RAISE EXCEPTION 'Gudang tidak valid'; END IF;
 SELECT price_per_kg INTO v_price FROM purchase_prices WHERE grade=p_grade AND starts_at<=clock_timestamp() ORDER BY starts_at DESC LIMIT 1;
 IF v_price IS NULL THEN RAISE EXCEPTION 'Atur harga grade dahulu'; END IF;
 INSERT INTO purchases(partner_id,warehouse_id,grade,gross_g,tare_g,price_per_kg,sacks,notes,created_by) VALUES(p_partner,p_warehouse,p_grade,p_gross,p_tare,v_price,p_sacks,p_notes,p_actor) RETURNING id INTO v_id;
 PERFORM log_event(p_actor,'PURCHASE_DRAFT','KPR-'||v_id); RETURN v_id;
END $$;
CREATE FUNCTION validate_purchase(p_actor bigint,p_id bigint) RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE p purchases%ROWTYPE; v_lot bigint;
BEGIN
 PERFORM check_actor(p_actor,ARRAY['ADMIN']); SELECT * INTO p FROM purchases WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR p.status<>'DRAFT' THEN RAISE EXCEPTION 'Nota bukan draft atau sudah diproses' USING ERRCODE='55000'; END IF;
 UPDATE purchases SET status='VALIDATED',validated_by=p_actor,validated_at=now() WHERE id=p_id;
 v_lot:=add_stock(p_actor,p.id,p.warehouse_id,p.grade,p.net_g,p.total,'RECEIPT','KPR-'||p.id);
 PERFORM post_pair(p_actor,'KPR-'||p.id,'Penerimaan kopra','INVENTORY','PAYABLE',p.total);
 PERFORM log_event(p_actor,'VALIDATE_PURCHASE','KPR-'||p.id); RETURN v_lot;
END $$;
CREATE FUNCTION reject_purchase(p_actor bigint,p_id bigint) RETURNS void LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
BEGIN
 PERFORM check_actor(p_actor,ARRAY['ADMIN']); UPDATE purchases SET status='REJECTED' WHERE id=p_id AND status='DRAFT';
 IF NOT FOUND THEN RAISE EXCEPTION 'Nota bukan draft'; END IF; PERFORM log_event(p_actor,'REJECT_PURCHASE','KPR-'||p_id);
END $$;
CREATE FUNCTION open_shift(p_actor bigint) RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE v_id bigint; v_balance bigint;
BEGIN
 PERFORM check_actor(p_actor,ARRAY['KASIR']); SELECT balance INTO v_balance FROM cash_accounts WHERE code='CASH' FOR UPDATE;
 INSERT INTO shifts(cashier_id,opening_balance) VALUES(p_actor,v_balance) RETURNING id INTO v_id;
 PERFORM log_event(p_actor,'OPEN_SHIFT',v_id::text); RETURN v_id;
END $$;
CREATE FUNCTION close_shift(p_actor bigint,p_id bigint,p_physical bigint) RETURNS void LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE s shifts%ROWTYPE; v_balance bigint; v_role text;
BEGIN
 v_role:=check_actor(p_actor,ARRAY['KASIR']); SELECT * INTO s FROM shifts WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR s.status<>'OPEN' OR p_physical<0 OR p_physical IS NULL THEN RAISE EXCEPTION 'Shift atau fisik tidak valid'; END IF;
 IF v_role<>'OWNER' AND s.cashier_id<>p_actor THEN RAISE EXCEPTION 'Shift bukan milik kasir'; END IF;
 SELECT balance INTO v_balance FROM cash_accounts WHERE code='CASH';
 UPDATE shifts SET closing_balance=v_balance,physical_balance=p_physical,status=CASE WHEN v_balance=p_physical THEN 'CLOSED' ELSE 'REVIEW' END,closed_at=now() WHERE id=p_id;
 PERFORM log_event(p_actor,'CLOSE_SHIFT',p_id::text);
END $$;
CREATE FUNCTION review_shift(p_actor bigint,p_id bigint) RETURNS void LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
BEGIN PERFORM check_actor(p_actor,ARRAY['ADMIN']); UPDATE shifts SET status='CLOSED',reviewed_by=p_actor WHERE id=p_id AND status='REVIEW'; IF NOT FOUND THEN RAISE EXCEPTION 'Shift tidak menunggu review'; END IF; PERFORM log_event(p_actor,'REVIEW_SHIFT',p_id::text); END $$;
CREATE FUNCTION capital_deposit(p_actor bigint,p_account text,p_amount bigint,p_proof text DEFAULT '') RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE v_id bigint; v_ref text:='CAP-'||gen_random_uuid();
BEGIN PERFORM check_actor(p_actor,ARRAY[]::text[]); IF p_amount<=0 THEN RAISE EXCEPTION 'Nominal tidak valid'; END IF;
 v_id:=cash_event(p_actor,p_account,p_amount,'CAPITAL',v_ref,p_proof);
 PERFORM post_pair(p_actor,v_ref,'Setoran pemilik',p_account,'EQUITY',p_amount); PERFORM log_event(p_actor,'CAPITAL',v_ref); RETURN v_id;
END $$;
CREATE FUNCTION transfer_cash(p_actor bigint,p_from text,p_amount bigint,p_proof text) RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE v_to text; v_ref text:='TRF-'||gen_random_uuid(); v_id bigint;
BEGIN PERFORM check_actor(p_actor,ARRAY['KASIR']); IF p_amount<=0 OR p_from NOT IN ('CASH','BANK') OR length(btrim(coalesce(p_proof,'')))=0 THEN RAISE EXCEPTION 'Mutasi tidak valid'; END IF;
 v_to:=CASE WHEN p_from='CASH' THEN 'BANK' ELSE 'CASH' END;
 PERFORM cash_event(p_actor,p_from,-p_amount,'TRANSFER',v_ref,p_proof);
 v_id:=cash_event(p_actor,v_to,p_amount,'TRANSFER',v_ref,p_proof);
 PERFORM post_pair(p_actor,v_ref,'Mutasi kas/bank',v_to,p_from,p_amount); PERFORM log_event(p_actor,'TRANSFER',v_ref); RETURN v_id;
END $$;
CREATE FUNCTION new_advance(p_actor bigint,p_partner bigint,p_amount bigint,p_purpose text,p_due date) RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE p partners%ROWTYPE; v_pending bigint; v_id bigint;
BEGIN PERFORM check_actor(p_actor,ARRAY['ADMIN','KASIR']); SELECT * INTO p FROM partners WHERE id=p_partner FOR UPDATE;
 IF NOT FOUND OR p.kind<>'PENGUMPUL' OR NOT p.active OR p_amount<=0 THEN RAISE EXCEPTION 'Pengumpul/modal tidak valid'; END IF;
 SELECT coalesce(sum(amount),0)::bigint INTO v_pending FROM advance_requests WHERE partner_id=p_partner AND status IN ('PENDING','APPROVED');
 IF current_receivable(p_partner)+v_pending+p_amount>p.credit_limit THEN RAISE EXCEPTION 'Melebihi limit kredit'; END IF;
 INSERT INTO advance_requests(partner_id,amount,purpose,due_date,created_by) VALUES(p_partner,p_amount,p_purpose,p_due,p_actor) RETURNING id INTO v_id;
 PERFORM log_event(p_actor,'ADVANCE_REQUEST','MOD-'||v_id); RETURN v_id;
END $$;
CREATE FUNCTION approve_advance(p_actor bigint,p_id bigint,p_approve boolean DEFAULT true) RETURNS void LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE a advance_requests%ROWTYPE; p partners%ROWTYPE; v_approved bigint;
BEGIN PERFORM check_actor(p_actor,ARRAY[]::text[]); SELECT * INTO a FROM advance_requests WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR a.status<>'PENDING' THEN RAISE EXCEPTION 'Modal sudah diproses'; END IF;
 SELECT * INTO STRICT p FROM partners WHERE id=a.partner_id FOR UPDATE;
 SELECT coalesce(sum(amount),0)::bigint INTO v_approved FROM advance_requests WHERE partner_id=a.partner_id AND status='APPROVED';
 IF p_approve AND (NOT p.active OR current_receivable(a.partner_id)+v_approved+a.amount>p.credit_limit) THEN RAISE EXCEPTION 'Limit kredit terlampaui'; END IF;
 UPDATE advance_requests SET status=CASE WHEN p_approve THEN 'APPROVED' ELSE 'REJECTED' END,approved_by=p_actor,approved_at=now() WHERE id=p_id;
 PERFORM log_event(p_actor,'ADVANCE_DECISION','MOD-'||p_id,jsonb_build_object('approved',p_approve));
END $$;
CREATE FUNCTION disburse_advance(p_actor bigint,p_id bigint,p_account text,p_proof text) RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE a advance_requests%ROWTYPE; p partners%ROWTYPE; v_cash bigint; v_id bigint;
BEGIN PERFORM check_actor(p_actor,ARRAY['KASIR']); SELECT * INTO a FROM advance_requests WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR a.status<>'APPROVED' THEN RAISE EXCEPTION 'Modal belum disetujui atau sudah dicairkan'; END IF;
 SELECT * INTO STRICT p FROM partners WHERE id=a.partner_id FOR UPDATE;
 IF NOT p.active OR current_receivable(a.partner_id)+a.amount>p.credit_limit OR length(btrim(coalesce(p_proof,'')))=0 THEN RAISE EXCEPTION 'Limit/bukti pencairan tidak valid'; END IF;
 v_cash:=cash_event(p_actor,p_account,-a.amount,'ADVANCE','MOD-'||p_id,p_proof);
 UPDATE advance_requests SET status='DISBURSED',remaining=amount,disbursed_at=now() WHERE id=p_id;
 INSERT INTO disbursements(advance_id,cash_transaction_id,proof) VALUES(p_id,v_cash,p_proof) RETURNING id INTO v_id;
 INSERT INTO receivable_entries(partner_id,advance_id,amount,kind,reference,actor_id) VALUES(a.partner_id,a.id,a.amount,'MODAL','MOD-'||p_id,p_actor);
 PERFORM post_pair(p_actor,'MOD-'||p_id,'Pencairan modal kulakan','ADVANCE',p_account,a.amount);
 PERFORM log_event(p_actor,'DISBURSE','MOD-'||p_id); RETURN v_id;
END $$;
CREATE FUNCTION request_settlement(p_actor bigint,p_purchase bigint,p_amount bigint) RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE p purchases%ROWTYPE; v_id bigint;
BEGIN PERFORM check_actor(p_actor,ARRAY['ADMIN','KASIR']); SELECT * INTO p FROM purchases WHERE id=p_purchase FOR UPDATE;
 IF NOT FOUND OR p.status<>'VALIDATED' OR p_amount<=0 OR p_amount>p.total-p.paid-p.offset_amount OR p_amount>current_receivable(p.partner_id) THEN RAISE EXCEPTION 'Potongan melebihi piutang/tagihan atau nota tidak sah'; END IF;
 INSERT INTO settlements(purchase_id,amount,created_by) VALUES(p_purchase,p_amount,p_actor) RETURNING id INTO v_id;
 PERFORM log_event(p_actor,'REQUEST_SETTLEMENT','OFF-'||v_id); RETURN v_id;
END $$;
CREATE FUNCTION approve_settlement(p_actor bigint,p_id bigint,p_approve boolean DEFAULT true) RETURNS void LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE o settlements%ROWTYPE; p purchases%ROWTYPE;
BEGIN PERFORM check_actor(p_actor,ARRAY[]::text[]); SELECT * INTO o FROM settlements WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR o.status<>'PENDING' THEN RAISE EXCEPTION 'Setoran sudah diproses'; END IF;
 IF p_approve THEN
  SELECT * INTO STRICT p FROM purchases WHERE id=o.purchase_id FOR UPDATE;
  IF p.status<>'VALIDATED' OR o.amount>p.total-p.paid-p.offset_amount THEN RAISE EXCEPTION 'Sisa tagihan tidak cukup'; END IF;
  PERFORM allocate_receivable(p_actor,p.partner_id,o.amount,'SETORAN','KPR-'||p.id);
  UPDATE purchases SET offset_amount=offset_amount+o.amount WHERE id=p.id;
  PERFORM post_pair(p_actor,'OFF-'||p_id,'Pelunasan kulakan dengan kopra','PAYABLE','ADVANCE',o.amount);
 END IF;
 UPDATE settlements SET status=CASE WHEN p_approve THEN 'APPROVED' ELSE 'REJECTED' END,approved_by=p_actor,approved_at=now() WHERE id=p_id;
 PERFORM log_event(p_actor,'SETTLEMENT_DECISION','OFF-'||p_id,jsonb_build_object('approved',p_approve));
END $$;
CREATE FUNCTION repay_advance(p_actor bigint,p_partner bigint,p_amount bigint,p_account text,p_proof text DEFAULT '') RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE v_id bigint; v_ref text:='REP-'||gen_random_uuid();
BEGIN PERFORM check_actor(p_actor,ARRAY['KASIR']);
 PERFORM allocate_receivable(p_actor,p_partner,p_amount,'PELUNASAN',v_ref);
 v_id:=cash_event(p_actor,p_account,p_amount,'REPAY',v_ref,p_proof);
 PERFORM post_pair(p_actor,v_ref,'Pelunasan modal',p_account,'ADVANCE',p_amount); PERFORM log_event(p_actor,'REPAY',v_ref); RETURN v_id;
END $$;
CREATE FUNCTION pay_purchase(p_actor bigint,p_purchase bigint,p_amount bigint,p_account text,p_proof text DEFAULT '') RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE p purchases%ROWTYPE; v_cash bigint; v_id bigint; v_ref text:='PAY-'||gen_random_uuid();
BEGIN PERFORM check_actor(p_actor,ARRAY['KASIR']); SELECT * INTO p FROM purchases WHERE id=p_purchase FOR UPDATE;
 IF NOT FOUND OR p.status<>'VALIDATED' OR p_amount<=0 OR p_amount>p.total-p.paid-p.offset_amount THEN RAISE EXCEPTION 'Pembayaran tidak valid atau melebihi tagihan'; END IF;
 IF EXISTS(SELECT 1 FROM settlements WHERE purchase_id=p_purchase AND status='PENDING') THEN RAISE EXCEPTION 'Selesaikan persetujuan potongan dahulu'; END IF;
 v_cash:=cash_event(p_actor,p_account,-p_amount,'PURCHASE',v_ref,p_proof);
 UPDATE purchases SET paid=paid+p_amount WHERE id=p_purchase;
 INSERT INTO payments(purchase_id,amount,cash_transaction_id,actor_id) VALUES(p_purchase,p_amount,v_cash,p_actor) RETURNING id INTO v_id;
 PERFORM post_pair(p_actor,'PAY-'||v_id,'Bayar pembelian','PAYABLE',p_account,p_amount); PERFORM log_event(p_actor,'PAY_PURCHASE','PAY-'||v_id); RETURN v_id;
END $$;
CREATE FUNCTION new_adjustment(p_actor bigint,p_lot bigint,p_kind text,p_cycle text,p_actual bigint,p_reason text,p_proof text) RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE l stock_lots%ROWTYPE; v_id bigint;
BEGIN PERFORM check_actor(p_actor,ARRAY['GUDANG']); SELECT * INTO l FROM stock_lots WHERE id=p_lot FOR UPDATE;
 IF NOT FOUND OR p_actual<0 OR (p_kind='SHRINK' AND p_actual>l.qty_g) OR (p_kind='OPNAME' AND p_actual=l.qty_g) THEN RAISE EXCEPTION 'Berat aktual tidak valid'; END IF;
 INSERT INTO stock_adjustments(lot_id,kind,cycle,base_g,actual_g,reason,proof,created_by) VALUES(p_lot,p_kind,p_cycle,l.qty_g,p_actual,p_reason,p_proof,p_actor) RETURNING id INTO v_id;
 PERFORM log_event(p_actor,'REQUEST_ADJUST','ADJ-'||v_id); RETURN v_id;
END $$;
CREATE FUNCTION approve_adjustment(p_actor bigint,p_id bigint,p_approve boolean DEFAULT true) RETURNS void LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE a stock_adjustments%ROWTYPE; l stock_lots%ROWTYPE; p stock_pools%ROWTYPE; v_diff bigint; v_cost bigint;
BEGIN PERFORM check_actor(p_actor,ARRAY['ADMIN']); SELECT * INTO a FROM stock_adjustments WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR a.status<>'PENDING' THEN RAISE EXCEPTION 'Penyesuaian sudah diproses'; END IF;
 IF p_approve THEN
  SELECT * INTO STRICT l FROM stock_lots WHERE id=a.lot_id FOR UPDATE;
  IF l.qty_g<>a.base_g THEN RAISE EXCEPTION 'Stok berubah, timbang ulang'; END IF;
  v_diff:=a.base_g-a.actual_g;
  IF v_diff>0 THEN
   v_cost:=take_stock(p_actor,l.id,v_diff,a.kind,'ADJ-'||p_id,a.reason);
   PERFORM post_pair(p_actor,'ADJ-'||p_id,'Susut/selisih stok','SHRINK_EXP','INVENTORY',v_cost);
  ELSIF v_diff<0 THEN
   SELECT * INTO STRICT p FROM stock_pools WHERE warehouse_id=l.warehouse_id AND grade=l.grade FOR UPDATE;
   IF p.qty_g=0 THEN RAISE EXCEPTION 'Tidak ada dasar nilai persediaan; perlu penilaian khusus'; END IF;
   v_cost:=round((-v_diff)::numeric*p.value/p.qty_g)::bigint;
   UPDATE stock_lots SET qty_g=qty_g-v_diff WHERE id=l.id;
   UPDATE stock_pools SET qty_g=qty_g-v_diff,value=value+v_cost WHERE warehouse_id=l.warehouse_id AND grade=l.grade;
   INSERT INTO stock_moves(lot_id,kind,qty_g,value,reference,notes,actor_id) VALUES(l.id,'OPNAME',-v_diff,v_cost,'ADJ-'||p_id,a.reason,p_actor);
   PERFORM post_pair(p_actor,'ADJ-'||p_id,'Selisih lebih stok','INVENTORY','STOCK_GAIN',v_cost);
  END IF;
 END IF;
 UPDATE stock_adjustments SET status=CASE WHEN p_approve THEN 'APPROVED' ELSE 'REJECTED' END,approved_by=p_actor,approved_at=now() WHERE id=p_id;
 PERFORM log_event(p_actor,'ADJUST_DECISION','ADJ-'||p_id,jsonb_build_object('approved',p_approve));
END $$;
CREATE FUNCTION move_stock(p_actor bigint,p_lot bigint,p_warehouse bigint,p_qty bigint,p_proof text) RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE l stock_lots%ROWTYPE; v_cost bigint; v_lot bigint; v_ref text:='MOVE-'||gen_random_uuid();
BEGIN PERFORM check_actor(p_actor,ARRAY['GUDANG']); SELECT * INTO l FROM stock_lots WHERE id=p_lot FOR UPDATE;
 IF NOT FOUND OR l.warehouse_id=p_warehouse OR length(btrim(coalesce(p_proof,'')))=0 OR NOT EXISTS(SELECT 1 FROM warehouses WHERE id=p_warehouse AND active) THEN RAISE EXCEPTION 'Mutasi tidak valid'; END IF;
 v_cost:=take_stock(p_actor,p_lot,p_qty,'TRANSFER_OUT',v_ref,p_proof);
 v_lot:=add_stock(p_actor,l.purchase_id,p_warehouse,l.grade,p_qty,v_cost,'TRANSFER_IN',v_ref,p_proof);
 PERFORM log_event(p_actor,'MOVE_STOCK',v_ref); RETURN v_lot;
END $$;
CREATE FUNCTION new_sale(p_actor bigint,p_buyer bigint,p_lot bigint,p_qty bigint,p_price bigint,p_due date,p_notes text DEFAULT '') RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE l stock_lots%ROWTYPE; v_reserved bigint; v_id bigint;
BEGIN PERFORM check_actor(p_actor,ARRAY['ADMIN','GUDANG']); SELECT * INTO l FROM stock_lots WHERE id=p_lot FOR UPDATE;
 IF NOT FOUND OR p_qty<=0 OR NOT EXISTS(SELECT 1 FROM partners WHERE id=p_buyer AND kind='PEMBELI' AND active) THEN RAISE EXCEPTION 'Pembeli/lot tidak valid'; END IF;
 SELECT coalesce(sum(qty_g),0)::bigint INTO v_reserved FROM sales WHERE lot_id=p_lot AND status='DRAFT';
 IF p_qty+v_reserved>l.qty_g THEN RAISE EXCEPTION 'Stok tersedia tidak cukup'; END IF;
 INSERT INTO sales(buyer_id,lot_id,qty_g,price_per_kg,due_date,notes,created_by) VALUES(p_buyer,p_lot,p_qty,p_price,p_due,p_notes,p_actor) RETURNING id INTO v_id;
 PERFORM log_event(p_actor,'NEW_SALE','SLS-'||v_id); RETURN v_id;
END $$;
CREATE FUNCTION cancel_sale(p_actor bigint,p_id bigint) RETURNS void LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
BEGIN PERFORM check_actor(p_actor,ARRAY['ADMIN']); UPDATE sales SET status='CANCELLED' WHERE id=p_id AND status='DRAFT'; IF NOT FOUND THEN RAISE EXCEPTION 'Penjualan bukan draft'; END IF; PERFORM log_event(p_actor,'CANCEL_SALE','SLS-'||p_id); END $$;
CREATE FUNCTION deliver_sale(p_actor bigint,p_id bigint,p_waybill text,p_proof text) RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE s sales%ROWTYPE; v_cost bigint; v_id bigint;
BEGIN PERFORM check_actor(p_actor,ARRAY['GUDANG']); SELECT * INTO s FROM sales WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR s.status<>'DRAFT' THEN RAISE EXCEPTION 'Penjualan sudah diproses'; END IF;
 v_cost:=take_stock(p_actor,s.lot_id,s.qty_g,'SALE','SLS-'||p_id,p_waybill);
 INSERT INTO shipments(sale_id,waybill,proof,actor_id) VALUES(p_id,p_waybill,p_proof,p_actor) RETURNING id INTO v_id;
 UPDATE sales SET status='DELIVERED',cost=v_cost,delivered_at=now() WHERE id=p_id;
 PERFORM post_pair(p_actor,'SLS-'||p_id,'Penjualan kopra','TRADE_AR','REVENUE',s.total);
 PERFORM post_pair(p_actor,'HPP-'||p_id,'Harga pokok penjualan','COGS','INVENTORY',v_cost); PERFORM log_event(p_actor,'DELIVER_SALE','SLS-'||p_id); RETURN v_id;
END $$;
CREATE FUNCTION receive_sale(p_actor bigint,p_sale bigint,p_amount bigint,p_account text,p_proof text DEFAULT '') RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE s sales%ROWTYPE; v_cash bigint; v_id bigint; v_ref text:='REC-'||gen_random_uuid();
BEGIN PERFORM check_actor(p_actor,ARRAY['KASIR']); SELECT * INTO s FROM sales WHERE id=p_sale FOR UPDATE;
 IF NOT FOUND OR s.status<>'DELIVERED' OR p_amount<=0 OR p_amount>s.total-s.paid THEN RAISE EXCEPTION 'Penerimaan melebihi tagihan atau belum dikirim'; END IF;
 v_cash:=cash_event(p_actor,p_account,p_amount,'SALE',v_ref,p_proof);
 INSERT INTO payments(sale_id,amount,cash_transaction_id,actor_id) VALUES(p_sale,p_amount,v_cash,p_actor) RETURNING id INTO v_id;
 UPDATE sales SET paid=paid+p_amount WHERE id=p_sale;
 PERFORM post_pair(p_actor,'PAY-'||v_id,'Terima pembayaran penjualan',p_account,'TRADE_AR',p_amount); PERFORM log_event(p_actor,'RECEIVE_SALE','PAY-'||v_id); RETURN v_id;
END $$;
CREATE FUNCTION reverse_payment(p_actor bigint,p_id bigint,p_reason text,p_proof text) RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE p payments%ROWTYPE; c cash_transactions%ROWTYPE; v_id bigint; v_cash bigint; v_ref text:='REV-PAY-'||p_id;
BEGIN PERFORM check_actor(p_actor,ARRAY[]::text[]); SELECT * INTO p FROM payments WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM payment_reversals WHERE payment_id=p_id) THEN RAISE EXCEPTION 'Pembayaran tidak ditemukan atau sudah dikoreksi'; END IF;
 SELECT * INTO STRICT c FROM cash_transactions WHERE id=p.cash_transaction_id;
 v_cash:=cash_event(p_actor,c.account_code,-c.amount,'REVERSAL',v_ref,p_proof);
 IF p.purchase_id IS NOT NULL THEN
  UPDATE purchases SET paid=paid-p.amount WHERE id=p.purchase_id;
  PERFORM post_pair(p_actor,v_ref,'Koreksi pembayaran pembelian',c.account_code,'PAYABLE',p.amount);
 ELSE
  UPDATE sales SET paid=paid-p.amount WHERE id=p.sale_id;
  PERFORM post_pair(p_actor,v_ref,'Koreksi penerimaan penjualan','TRADE_AR',c.account_code,p.amount);
 END IF;
 INSERT INTO payment_reversals(payment_id,cash_transaction_id,reason,proof,actor_id) VALUES(p_id,v_cash,p_reason,p_proof,p_actor) RETURNING id INTO v_id;
 PERFORM log_event(p_actor,'REVERSE_PAYMENT',v_ref); RETURN v_id;
END $$;
CREATE FUNCTION record_expense(p_actor bigint,p_category text,p_notes text,p_amount bigint,p_account text,p_proof text DEFAULT '') RETURNS bigint LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE v_ref text:='EXP-'||gen_random_uuid(); v_cash bigint; v_id bigint;
BEGIN PERFORM check_actor(p_actor,ARRAY['KASIR','AKUNTAN']); IF p_amount<=0 OR length(btrim(coalesce(p_notes,'')))=0 THEN RAISE EXCEPTION 'Biaya tidak valid'; END IF;
 v_cash:=cash_event(p_actor,p_account,-p_amount,'EXPENSE',v_ref,p_proof);
 INSERT INTO expenses(category,notes,amount,cash_transaction_id,actor_id) VALUES(p_category,p_notes,p_amount,v_cash,p_actor) RETURNING id INTO v_id;
 PERFORM post_pair(p_actor,v_ref,p_category||': '||p_notes,'OPEX',p_account,p_amount); PERFORM log_event(p_actor,'EXPENSE',v_ref); RETURN v_id;
END $$;
-- Idempotency: backend must call lookup and record in the same transaction as action.
-- This helper acquires the same transaction lock; mismatched retries are rejected.
CREATE FUNCTION lookup_request(p_actor bigint,p_key uuid,p_action text,p_payload_hash text) RETURNS jsonb LANGUAGE plpgsql SET search_path=kopra,pg_temp AS $$
DECLARE r idempotency_keys%ROWTYPE;
BEGIN PERFORM pg_advisory_xact_lock(19071223,1);
 SELECT * INTO r FROM idempotency_keys WHERE actor_id=p_actor AND request_id=p_key;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF r.action<>p_action OR r.payload_hash<>p_payload_hash THEN RAISE EXCEPTION 'ID permintaan sudah digunakan untuk transaksi berbeda'; END IF;
 RETURN r.result;
END $$;
CREATE FUNCTION record_request(p_actor bigint,p_key uuid,p_action text,p_payload_hash text,p_result jsonb) RETURNS void LANGUAGE sql SET search_path=kopra,pg_temp AS $$
 INSERT INTO idempotency_keys(actor_id,request_id,action,payload_hash,result) VALUES(p_actor,p_key,p_action,p_payload_hash,p_result);
$$;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA kopra FROM PUBLIC;
REVOKE ALL ON SCHEMA kopra FROM PUBLIC;
INSERT INTO migrations(version,name) VALUES(2,'fungsi transaksi inti dan buku besar');
COMMIT;
