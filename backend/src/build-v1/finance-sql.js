// Sale expenses are posted once through the existing expense/cash/journal function.
// Costs on a draft or delivered sale are actual expenses; cancellation alone never refunds cash.
export const financeSql=`
CREATE TABLE kopra.v1_sale_cost_links(expense_id bigint PRIMARY KEY REFERENCES kopra.expenses(id),sale_id bigint NOT NULL REFERENCES kopra.sales(id),category text NOT NULL CHECK(category IN ('TRANSPORTASI','TENAGA_KERJA','LAINNYA')));
CREATE INDEX v1_sale_cost_sale ON kopra.v1_sale_cost_links(sale_id);
CREATE TRIGGER v1_sale_cost_immutable BEFORE UPDATE OR DELETE ON kopra.v1_sale_cost_links FOR EACH ROW EXECUTE FUNCTION kopra.immutable_record();
CREATE FUNCTION kopra.v1_record_sale_cost(p_actor bigint,p_sale bigint,p_category text,p_notes text,p_amount bigint,p_account text,p_proof text) RETURNS bigint LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE eid bigint;
BEGIN PERFORM kopra.check_actor(p_actor,ARRAY['KASIR','AKUNTAN']);
 IF p_category IS NULL OR p_category NOT IN ('TRANSPORTASI','TENAGA_KERJA','LAINNYA') OR p_amount IS NULL OR p_amount<=0 THEN RAISE EXCEPTION 'Invalid sale cost' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT FROM kopra.sales WHERE id=p_sale AND status IN ('DRAFT','DELIVERED')) THEN RAISE EXCEPTION 'Sale is not draft or delivered' USING ERRCODE='55000'; END IF;
 eid:=kopra.record_expense(p_actor,'PENJUALAN:'||p_category,p_notes,p_amount,p_account,p_proof);
 INSERT INTO kopra.v1_sale_cost_links(expense_id,sale_id,category) VALUES(eid,p_sale,p_category);
 PERFORM kopra.log_event(p_actor,'SALE_COST',p_sale::text,jsonb_build_object('expense_id',eid,'category',p_category)); RETURN eid;
END $$;
CREATE VIEW kopra.v_v1_sale_costs AS SELECT l.expense_id,l.sale_id,s.status AS sale_status,l.category,e.notes,e.amount AS original_amount,e.net_amount AS amount,e.status,e.created_at,e.reversed_at FROM kopra.v1_sale_cost_links l JOIN kopra.v_v1_expenses e ON e.id=l.expense_id JOIN kopra.sales s ON s.id=l.sale_id;
CREATE VIEW kopra.v_v1_sale_profit AS
 SELECT s.id,s.buyer_id,p.name AS buyer,s.qty_g,s.shrink_g,s.pay_g,s.total,s.cost,coalesce(c.transport,0) AS transport,coalesce(c.labour,0) AS labour,coalesce(c.other,0) AS other,s.total-s.cost AS gross_profit,s.total-s.cost-coalesce(c.total,0) AS net_profit
 FROM kopra.sales s JOIN kopra.partners p ON p.id=s.buyer_id LEFT JOIN LATERAL (SELECT sum(amount) FILTER(WHERE category='TRANSPORTASI') AS transport,sum(amount) FILTER(WHERE category='TENAGA_KERJA') AS labour,sum(amount) FILTER(WHERE category='LAINNYA') AS other,sum(amount) AS total FROM kopra.v_v1_sale_costs WHERE sale_id=s.id) c ON true WHERE s.status='DELIVERED';
-- Month close uses WIT (Asia/Jayapura), old periods only. Store immutable as-of
-- account balances and block new journal entries into closed months. Corrections
-- remain append-only in the current open period; no destructive reopening.
CREATE TABLE kopra.v1_period_closures(month_start date PRIMARY KEY CHECK(extract(day FROM month_start)=1),closed_by bigint NOT NULL REFERENCES kopra.users(id),closed_at timestamptz NOT NULL DEFAULT now(),journal_count bigint NOT NULL,debit numeric NOT NULL,credit numeric NOT NULL,CHECK(debit=credit),snapshot jsonb NOT NULL);
CREATE TRIGGER v1_period_immutable BEFORE UPDATE OR DELETE ON kopra.v1_period_closures FOR EACH ROW EXECUTE FUNCTION kopra.immutable_record();
CREATE FUNCTION kopra.v1_guard_closed_journal() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN IF EXISTS(SELECT FROM kopra.v1_period_closures WHERE month_start=date_trunc('month',NEW.posted_at AT TIME ZONE 'Asia/Jayapura')::date) THEN RAISE EXCEPTION 'Accounting period closed' USING ERRCODE='55000'; END IF; RETURN NEW; END $$;
CREATE TRIGGER v1_journal_period_guard BEFORE INSERT ON kopra.journal_entries FOR EACH ROW EXECUTE FUNCTION kopra.v1_guard_closed_journal();
REVOKE ALL ON FUNCTION kopra.v1_guard_closed_journal() FROM PUBLIC;
CREATE FUNCTION kopra.v1_close_period(p_actor bigint,p_month date) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE end_at timestamptz; jc bigint; balance_rows jsonb; d numeric; c numeric;
BEGIN PERFORM kopra.check_actor(p_actor,ARRAY[]::text[]);
 IF p_month IS NULL OR extract(day FROM p_month)<>1 OR p_month>=date_trunc('month',now() AT TIME ZONE 'Asia/Jayapura')::date THEN RAISE EXCEPTION 'Only past complete months may be closed' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT FROM kopra.v1_period_closures WHERE month_start=p_month) THEN RAISE EXCEPTION 'Already closed' USING ERRCODE='55000'; END IF;
 IF (SELECT count(*) FROM kopra.v_reconciliation)<>9 OR EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0) THEN RAISE EXCEPTION 'Reconciliation failed' USING ERRCODE='23514'; END IF;
 end_at:=(p_month+interval '1 month') AT TIME ZONE 'Asia/Jayapura';
 SELECT count(*) INTO jc FROM kopra.journal_entries WHERE posted_at<end_at;
 SELECT coalesce(sum(x.debit),0),coalesce(sum(x.credit),0),jsonb_agg(jsonb_build_object('code',x.code,'name',x.name,'kind',x.kind,'debit',x.debit::text,'credit',x.credit::text,'balance',(x.debit-x.credit)::text) ORDER BY x.code)
 INTO d,c,balance_rows FROM (SELECT a.code,a.name,a.kind,coalesce(sum(l.debit) FILTER(WHERE j.posted_at<end_at),0) AS debit,coalesce(sum(l.credit) FILTER(WHERE j.posted_at<end_at),0) AS credit FROM kopra.accounts a LEFT JOIN kopra.journal_lines l ON l.account_code=a.code LEFT JOIN kopra.journal_entries j ON j.id=l.entry_id GROUP BY a.code,a.name,a.kind) x;
 IF d<>c THEN RAISE EXCEPTION 'Unbalanced period' USING ERRCODE='23514'; END IF;
 INSERT INTO kopra.v1_period_closures(month_start,closed_by,journal_count,debit,credit,snapshot) VALUES(p_month,p_actor,jc,d,c,balance_rows);
 PERFORM kopra.log_event(p_actor,'PERIOD_CLOSE',p_month::text);
END $$;
CREATE VIEW kopra.v_v1_purchase_receipts AS SELECT p.id,'KPR-'||lpad(p.id::text,greatest(5,length(p.id::text)),'0') AS receipt_no,m.name AS partner,w.name AS warehouse,p.grade,p.gross_g,p.tare_g,p.net_g,p.shrink_g,p.pay_g,p.price_per_kg,p.total,p.paid,p.offset_amount,CASE WHEN p.status='VOIDED' THEN 0 ELSE p.total-p.paid-p.offset_amount END AS outstanding,p.status,p.validated_at FROM kopra.purchases p JOIN kopra.partners m ON m.id=p.partner_id JOIN kopra.warehouses w ON w.id=p.warehouse_id WHERE p.status IN ('VALIDATED','VOIDED');
CREATE VIEW kopra.v_v1_sale_invoices AS SELECT s.id,'SLS-'||lpad(s.id::text,greatest(5,length(s.id::text)),'0') AS invoice_no,b.name AS buyer,s.qty_g,s.shrink_g,s.pay_g,s.price_per_kg,s.total,s.paid,s.total-s.paid AS outstanding,h.waybill,s.due_date,s.delivered_at FROM kopra.sales s JOIN kopra.partners b ON b.id=s.buyer_id JOIN kopra.shipments h ON h.sale_id=s.id WHERE s.status='DELIVERED';
CREATE VIEW kopra.v_v1_dashboard AS SELECT
 (SELECT balance FROM kopra.cash_accounts WHERE code='CASH') AS cash_balance,(SELECT balance FROM kopra.cash_accounts WHERE code='BANK') AS bank_balance,
 coalesce((SELECT sum(qty_g) FROM kopra.stock_pools),0) AS stock_grams,coalesce((SELECT sum(value) FROM kopra.stock_pools),0) AS stock_value,
 coalesce((SELECT sum(outstanding) FROM kopra.v_kulakan_balances),0) AS kulakan_outstanding,coalesce((SELECT sum(outstanding) FROM kopra.v_purchase_receivables),0) AS purchase_payable,coalesce((SELECT sum(outstanding) FROM kopra.v_sale_receivables),0) AS sale_receivable,
 coalesce((SELECT revenue FROM kopra.v_profit_monthly WHERE month=date_trunc('month',now() AT TIME ZONE 'Asia/Jayapura')::date),0) AS month_revenue,coalesce((SELECT profit FROM kopra.v_profit_monthly WHERE month=date_trunc('month',now() AT TIME ZONE 'Asia/Jayapura')::date),0) AS month_profit;
CREATE VIEW kopra.v_v1_dashboard_activity AS
 WITH buys AS (SELECT date_trunc('month',created_at AT TIME ZONE 'Asia/Jayapura')::date AS month,sum(value) AS purchase_value,sum(qty_g) AS purchase_grams FROM kopra.stock_moves WHERE kind IN ('RECEIPT','PURCHASE_VOID') GROUP BY 1),
 sales AS (SELECT date_trunc('month',delivered_at AT TIME ZONE 'Asia/Jayapura')::date AS month,sum(total) AS sale_value,sum(qty_g) AS sale_grams FROM kopra.sales WHERE status='DELIVERED' GROUP BY 1)
 SELECT coalesce(b.month,s.month) AS month,coalesce(b.purchase_value,0) AS purchase_value,coalesce(b.purchase_grams,0) AS purchase_grams,coalesce(s.sale_value,0) AS sale_value,coalesce(s.sale_grams,0) AS sale_grams FROM buys b FULL JOIN sales s ON s.month=b.month;
CREATE VIEW kopra.v_v1_ledger AS SELECT l.id,a.code AS account_code,a.name AS account_name,j.reference,j.description,j.posted_at,l.debit,l.credit,sum(l.debit-l.credit) OVER(PARTITION BY l.account_code ORDER BY j.posted_at,l.id ROWS UNBOUNDED PRECEDING) AS running_balance FROM kopra.journal_lines l JOIN kopra.journal_entries j ON j.id=l.entry_id JOIN kopra.accounts a ON a.code=l.account_code;
CREATE VIEW kopra.v_v1_period_balances AS SELECT p.month_start,r.code,r.name,r.kind,r.debit,r.credit,r.balance FROM kopra.v1_period_closures p CROSS JOIN LATERAL jsonb_to_recordset(p.snapshot) AS r(code text,name text,kind text,debit text,credit text,balance text);
`;
export const financeGrants=`
GRANT SELECT,INSERT ON kopra.v1_sale_cost_links,kopra.v1_period_closures TO kopra_test_v1_build_ops_owner;
`;
