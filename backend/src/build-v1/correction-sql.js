// Candidate 014 only. Original rows and posting references are retained.
// Conservative exact-cost void: never backdate, estimate HPP, or silently undo other transactions.
export const correctionSql=`
ALTER TABLE kopra.purchases DROP CONSTRAINT purchases_status_check,
 ADD CONSTRAINT purchases_status_check CHECK(status IN ('DRAFT','VALIDATED','REJECTED','VOIDED'));
ALTER TABLE kopra.stock_moves DROP CONSTRAINT stock_moves_kind_check,
 ADD CONSTRAINT stock_moves_kind_check CHECK(kind IN ('RECEIPT','TRANSFER_IN','TRANSFER_OUT','SALE','SHRINK','OPNAME','PURCHASE_VOID'));
CREATE TABLE kopra.v1_purchase_voids(purchase_id bigint PRIMARY KEY REFERENCES kopra.purchases(id),lot_id bigint NOT NULL UNIQUE REFERENCES kopra.stock_lots(id),journal_id bigint NOT NULL UNIQUE REFERENCES kopra.journal_entries(id),stock_move_id bigint NOT NULL UNIQUE REFERENCES kopra.stock_moves(id),amount bigint NOT NULL CHECK(amount>0),physical_g bigint NOT NULL CHECK(physical_g>0),reason text NOT NULL CHECK(length(btrim(reason))>0),proof text NOT NULL CHECK(length(btrim(proof))>0),actor_id bigint NOT NULL REFERENCES kopra.users(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TRIGGER v1_purchase_void_immutable BEFORE UPDATE OR DELETE ON kopra.v1_purchase_voids FOR EACH ROW EXECUTE FUNCTION kopra.immutable_record();
CREATE FUNCTION kopra.v1_void_purchase(p_actor bigint,p_id bigint,p_reason text,p_proof text) RETURNS bigint LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE b kopra.purchases%ROWTYPE; l kopra.stock_lots%ROWTYPE; pool kopra.stock_pools%ROWTYPE; original kopra.stock_moves%ROWTYPE; jid bigint; mid bigint; ref text:='VOID-KPR-'||p_id;
BEGIN
 PERFORM kopra.check_actor(p_actor,ARRAY[]::text[]);
 IF p_reason IS NULL OR p_proof IS NULL OR length(btrim(p_reason))=0 OR length(btrim(p_proof))=0 THEN RAISE EXCEPTION 'Reason and evidence required' USING ERRCODE='22023'; END IF;
 SELECT * INTO b FROM kopra.purchases WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR b.status<>'VALIDATED' OR b.paid<>0 OR b.offset_amount<>0 OR EXISTS(SELECT FROM kopra.payments WHERE purchase_id=p_id)
 OR EXISTS(SELECT FROM kopra.settlements WHERE purchase_id=p_id AND status IN ('PENDING','APPROVED'))
 THEN RAISE EXCEPTION 'Only untouched unpaid purchase may be voided' USING ERRCODE='55000'; END IF;
 IF (SELECT count(*) FROM kopra.stock_lots WHERE purchase_id=p_id)<>1 THEN RAISE EXCEPTION 'Purchase stock was split or missing' USING ERRCODE='55000'; END IF;
 SELECT * INTO STRICT l FROM kopra.stock_lots WHERE purchase_id=p_id FOR UPDATE;
 IF l.qty_g<>b.net_g OR l.warehouse_id<>b.warehouse_id OR l.grade<>b.grade
 OR EXISTS(SELECT FROM kopra.sales WHERE lot_id=l.id AND status IN ('DRAFT','DELIVERED'))
 OR EXISTS(SELECT FROM kopra.stock_adjustments WHERE lot_id=l.id AND status IN ('PENDING','APPROVED'))
 OR (SELECT count(*) FROM kopra.stock_moves WHERE lot_id=l.id)<>1
 THEN RAISE EXCEPTION 'Lot no longer untouched or reserved' USING ERRCODE='55000'; END IF;
 SELECT * INTO STRICT original FROM kopra.stock_moves WHERE lot_id=l.id;
 IF original.kind<>'RECEIPT' OR original.qty_g<>b.net_g OR original.value<>b.total OR original.reference<>'KPR-'||b.id THEN RAISE EXCEPTION 'Original stock receipt mismatch' USING ERRCODE='55000'; END IF;
 -- Weighted-average costing is safe to unwind exactly only while subsequent
 -- movements in the same pool consist solely of new purchase receipts.
 IF EXISTS(SELECT FROM kopra.stock_moves m JOIN kopra.stock_lots x ON x.id=m.lot_id WHERE x.warehouse_id=l.warehouse_id AND x.grade=l.grade AND m.id>original.id AND m.kind<>'RECEIPT')
 THEN RAISE EXCEPTION 'Pool activity prevents exact cost void' USING ERRCODE='55000'; END IF;
 SELECT * INTO STRICT pool FROM kopra.stock_pools WHERE warehouse_id=l.warehouse_id AND grade=l.grade FOR UPDATE;
 IF pool.qty_g<b.net_g OR pool.value<b.total OR (pool.qty_g=b.net_g AND pool.value<>b.total) THEN RAISE EXCEPTION 'Pool insufficient for exact reversal' USING ERRCODE='55000'; END IF;
 IF NOT EXISTS(SELECT FROM kopra.journal_entries j JOIN kopra.journal_lines d ON d.entry_id=j.id JOIN kopra.journal_lines c ON c.entry_id=j.id WHERE j.reference='KPR-'||b.id AND d.account_code='INVENTORY' AND d.debit=b.total AND c.account_code='PAYABLE' AND c.credit=b.total AND (SELECT count(*) FROM kopra.journal_lines t WHERE t.entry_id=j.id)=2)
 THEN RAISE EXCEPTION 'Original purchase journal mismatch' USING ERRCODE='55000'; END IF;
 UPDATE kopra.stock_lots SET qty_g=0 WHERE id=l.id;
 UPDATE kopra.stock_pools SET qty_g=qty_g-b.net_g,value=value-b.total WHERE warehouse_id=l.warehouse_id AND grade=l.grade;
 INSERT INTO kopra.stock_moves(lot_id,kind,qty_g,value,reference,notes,actor_id) VALUES(l.id,'PURCHASE_VOID',-b.net_g,-b.total,ref,p_reason,p_actor) RETURNING id INTO mid;
 jid:=kopra.post_pair(p_actor,ref,'Koreksi nota pembelian','PAYABLE','INVENTORY',b.total);
 UPDATE kopra.purchases SET status='VOIDED' WHERE id=b.id;
 INSERT INTO kopra.v1_purchase_voids(purchase_id,lot_id,journal_id,stock_move_id,amount,physical_g,reason,proof,actor_id) VALUES(b.id,l.id,jid,mid,b.total,b.net_g,p_reason,p_proof,p_actor);
 PERFORM kopra.log_event(p_actor,'VOID_PURCHASE',ref,jsonb_build_object('purchase_id',b.id,'journal_id',jid,'stock_move_id',mid));
 RETURN b.id;
END $$;
CREATE TABLE kopra.v1_expense_reversals(expense_id bigint PRIMARY KEY REFERENCES kopra.expenses(id),cash_transaction_id bigint NOT NULL UNIQUE REFERENCES kopra.cash_transactions(id),journal_id bigint NOT NULL UNIQUE REFERENCES kopra.journal_entries(id),reason text NOT NULL CHECK(length(btrim(reason))>0),proof text NOT NULL CHECK(length(btrim(proof))>0),actor_id bigint NOT NULL REFERENCES kopra.users(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TRIGGER v1_expense_reverse_immutable BEFORE UPDATE OR DELETE ON kopra.v1_expense_reversals FOR EACH ROW EXECUTE FUNCTION kopra.immutable_record();
CREATE FUNCTION kopra.v1_reverse_expense(p_actor bigint,p_id bigint,p_reason text,p_proof text) RETURNS bigint LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE e kopra.expenses%ROWTYPE; c kopra.cash_transactions%ROWTYPE; cid bigint; jid bigint; ref text:='REV-EXP-'||p_id;
BEGIN PERFORM kopra.check_actor(p_actor,ARRAY[]::text[]);
 IF p_reason IS NULL OR p_proof IS NULL OR length(btrim(p_reason))=0 OR length(btrim(p_proof))=0 THEN RAISE EXCEPTION 'Reason and evidence required' USING ERRCODE='22023'; END IF;
 SELECT * INTO e FROM kopra.expenses WHERE id=p_id;
 IF NOT FOUND OR EXISTS(SELECT FROM kopra.v1_expense_reversals WHERE expense_id=p_id) THEN RAISE EXCEPTION 'Expense not found or already reversed' USING ERRCODE='55000'; END IF;
 SELECT * INTO STRICT c FROM kopra.cash_transactions WHERE id=e.cash_transaction_id;
 IF c.kind<>'EXPENSE' OR c.amount<>-e.amount OR NOT EXISTS(SELECT FROM kopra.journal_entries j JOIN kopra.journal_lines d ON d.entry_id=j.id JOIN kopra.journal_lines cr ON cr.entry_id=j.id WHERE j.reference=c.reference AND d.account_code='OPEX' AND d.debit=e.amount AND cr.account_code=c.account_code AND cr.credit=e.amount AND (SELECT count(*) FROM kopra.journal_lines t WHERE t.entry_id=j.id)=2)
 THEN RAISE EXCEPTION 'Original expense mismatch' USING ERRCODE='55000'; END IF;
 -- This operation is for actual returned funds or correction of a mistaken payment,
 -- not reversal of a legitimate cost without recovered cash.
 cid:=kopra.cash_event(p_actor,c.account_code,e.amount,'REVERSAL',ref,p_proof);
 jid:=kopra.post_pair(p_actor,ref,'Koreksi pengeluaran',c.account_code,'OPEX',e.amount);
 INSERT INTO kopra.v1_expense_reversals(expense_id,cash_transaction_id,journal_id,reason,proof,actor_id) VALUES(e.id,cid,jid,p_reason,p_proof,p_actor);
 PERFORM kopra.log_event(p_actor,'REVERSE_EXPENSE',ref,jsonb_build_object('expense_id',e.id,'journal_id',jid));
 RETURN e.id;
END $$;
CREATE VIEW kopra.v_v1_expenses AS SELECT e.id,e.category,e.notes,e.amount,CASE WHEN r.expense_id IS NULL THEN e.amount ELSE 0 END AS net_amount,CASE WHEN r.expense_id IS NULL THEN 'POSTED' ELSE 'REVERSED' END AS status,e.created_at,r.created_at AS reversed_at FROM kopra.expenses e LEFT JOIN kopra.v1_expense_reversals r ON r.expense_id=e.id;
CREATE VIEW kopra.v_v1_payments AS SELECT p.id,p.purchase_id,p.sale_id,p.amount,CASE WHEN r.id IS NULL THEN 'POSTED' ELSE 'REVERSED' END AS status,p.created_at,r.created_at AS reversed_at FROM kopra.payments p LEFT JOIN kopra.payment_reversals r ON r.payment_id=p.id;
`;
export const correctionGrants=`
GRANT SELECT,INSERT ON kopra.v1_purchase_voids,kopra.v1_expense_reversals TO kopra_test_v1_build_ops_owner;
`;
