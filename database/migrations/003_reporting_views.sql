BEGIN;
SET LOCAL search_path=kopra,public;
CREATE VIEW v_purchase_receivables AS
SELECT p.id,'KPR-'||lpad(p.id::text,greatest(5,length(p.id::text)),'0') AS receipt_no,p.partner_id,m.name AS partner,m.village_id,v.name AS village,p.warehouse_id,p.grade,
p.net_g,p.shrink_g,p.pay_g,p.price_per_kg,p.total,p.paid,p.offset_amount,p.total-p.paid-p.offset_amount AS outstanding,
CASE WHEN p.total=p.paid+p.offset_amount THEN 'LUNAS' WHEN p.paid+p.offset_amount>0 THEN 'SEBAGIAN' ELSE 'BELUM_BAYAR' END AS payment_status,p.validated_at
FROM purchases p JOIN partners m ON m.id=p.partner_id LEFT JOIN villages v ON v.id=m.village_id WHERE p.status='VALIDATED';
CREATE VIEW v_kulakan_balances AS
SELECT p.id,p.code,p.name,p.village_id,v.name AS village,p.credit_limit,
coalesce(sum(a.amount) FILTER(WHERE a.status='DISBURSED'),0)::bigint AS disbursed,
coalesce(sum(a.amount-a.remaining) FILTER(WHERE a.status='DISBURSED'),0)::bigint AS repaid,
coalesce(sum(a.remaining) FILTER(WHERE a.status='DISBURSED'),0)::bigint AS outstanding,
coalesce(sum(a.amount) FILTER(WHERE a.status IN ('PENDING','APPROVED')),0)::bigint AS pending,
p.credit_limit-coalesce(sum(CASE WHEN a.status='DISBURSED' THEN a.remaining WHEN a.status IN ('PENDING','APPROVED') THEN a.amount ELSE 0 END),0)::bigint AS available_limit
FROM partners p LEFT JOIN villages v ON v.id=p.village_id LEFT JOIN advance_requests a ON a.partner_id=p.id WHERE p.kind='PENGUMPUL'
GROUP BY p.id,v.name;
CREATE VIEW v_kulakan_aging AS
SELECT p.id AS partner_id,p.name,p.village_id,
coalesce(sum(a.remaining) FILTER(WHERE a.due_date>= (now() AT TIME ZONE 'Asia/Jayapura')::date),0)::bigint AS current_amount,
coalesce(sum(a.remaining) FILTER(WHERE (now() AT TIME ZONE 'Asia/Jayapura')::date-a.due_date BETWEEN 1 AND 30),0)::bigint AS overdue_1_30,
coalesce(sum(a.remaining) FILTER(WHERE (now() AT TIME ZONE 'Asia/Jayapura')::date-a.due_date BETWEEN 31 AND 60),0)::bigint AS overdue_31_60,
coalesce(sum(a.remaining) FILTER(WHERE (now() AT TIME ZONE 'Asia/Jayapura')::date-a.due_date BETWEEN 61 AND 90),0)::bigint AS overdue_61_90,
coalesce(sum(a.remaining) FILTER(WHERE (now() AT TIME ZONE 'Asia/Jayapura')::date-a.due_date>90),0)::bigint AS overdue_over_90,
coalesce(sum(a.remaining),0)::bigint AS outstanding
FROM partners p LEFT JOIN advance_requests a ON a.partner_id=p.id AND a.status='DISBURSED' WHERE p.kind='PENGUMPUL' GROUP BY p.id;
CREATE VIEW v_kulakan_card AS
SELECT r.id,r.partner_id,r.advance_id,r.kind,r.reference,r.amount,r.created_at,
sum(r.amount) OVER(PARTITION BY r.partner_id ORDER BY r.id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_balance
FROM receivable_entries r;
CREATE VIEW v_stock AS SELECT p.warehouse_id,w.name AS warehouse,p.grade,p.qty_g,p.value,CASE WHEN p.qty_g>0 THEN round(p.value::numeric*1000/p.qty_g)::bigint ELSE 0 END AS avg_cost_per_kg FROM stock_pools p JOIN warehouses w ON w.id=p.warehouse_id;
CREATE VIEW v_stock_shrink AS SELECT a.id,a.lot_id,a.kind,a.cycle,a.base_g,a.standard_g,a.actual_g,a.base_g-a.actual_g AS actual_loss_g,a.base_g-a.actual_g-a.standard_g AS variance_g,a.status,a.created_at,a.approved_at FROM stock_adjustments a;
CREATE VIEW v_sale_receivables AS SELECT s.id,s.buyer_id,p.name AS buyer,s.qty_g,s.total,s.cost,s.paid,s.total-s.paid AS outstanding,s.due_date,s.delivered_at,s.total-s.cost AS gross_profit,round((s.total-s.cost)::numeric*1000/s.qty_g)::bigint AS margin_per_kg FROM sales s JOIN partners p ON p.id=s.buyer_id WHERE s.status='DELIVERED';
CREATE VIEW v_trial_balance AS SELECT a.code,a.name,a.kind,coalesce(sum(l.debit),0)::bigint AS debit,coalesce(sum(l.credit),0)::bigint AS credit,coalesce(sum(l.debit-l.credit),0)::bigint AS balance FROM accounts a LEFT JOIN journal_lines l ON l.account_code=a.code GROUP BY a.code;
CREATE VIEW v_profit_monthly AS SELECT date_trunc('month',j.posted_at AT TIME ZONE 'Asia/Jayapura')::date AS month,
coalesce(sum(l.credit-l.debit) FILTER(WHERE a.kind='REVENUE'),0)::bigint AS revenue,
coalesce(sum(l.debit-l.credit) FILTER(WHERE a.code='COGS'),0)::bigint AS cogs,
coalesce(sum(l.debit-l.credit) FILTER(WHERE a.kind='EXPENSE' AND a.code<>'COGS'),0)::bigint AS expenses,
sum(CASE WHEN a.kind IN ('REVENUE','EXPENSE') THEN l.credit-l.debit ELSE 0 END)::bigint AS profit
FROM journal_entries j JOIN journal_lines l ON l.entry_id=j.id JOIN accounts a ON a.code=l.account_code GROUP BY 1;
CREATE VIEW v_balance_sheet AS SELECT
coalesce(sum(balance) FILTER(WHERE kind='ASSET'),0)::bigint AS assets,
-coalesce(sum(balance) FILTER(WHERE kind='LIABILITY'),0)::bigint AS liabilities,
-coalesce(sum(balance) FILTER(WHERE kind='EQUITY'),0)::bigint AS capital,
-coalesce(sum(balance) FILTER(WHERE kind IN ('REVENUE','EXPENSE')),0)::bigint AS retained_profit,
sum(balance)::bigint AS difference FROM v_trial_balance;
CREATE VIEW v_cash_flow_monthly AS SELECT date_trunc('month',created_at AT TIME ZONE 'Asia/Jayapura')::date AS month,
CASE WHEN kind='CAPITAL' THEN 'PENDANAAN' WHEN kind IN ('ADVANCE','REPAY') THEN 'KULAKAN' ELSE 'OPERASI' END AS category,
coalesce(sum(amount) FILTER(WHERE amount>0),0)::bigint AS incoming,
-coalesce(sum(amount) FILTER(WHERE amount<0),0)::bigint AS outgoing,sum(amount)::bigint AS net
FROM cash_transactions WHERE kind<>'TRANSFER' GROUP BY 1,2;
-- Reconciliation difference must be zero for every account and stock quantity.
CREATE VIEW v_reconciliation AS
SELECT 'KAS' AS check_name,(SELECT balance FROM cash_accounts WHERE code='CASH')-(SELECT balance FROM v_trial_balance WHERE code='CASH') AS difference
UNION ALL SELECT 'BANK',(SELECT balance FROM cash_accounts WHERE code='BANK')-(SELECT balance FROM v_trial_balance WHERE code='BANK')
UNION ALL SELECT 'PIUTANG_KULAKAN',coalesce((SELECT sum(outstanding) FROM v_kulakan_balances),0)-(SELECT balance FROM v_trial_balance WHERE code='ADVANCE')
UNION ALL SELECT 'UTANG_PEMBELIAN',coalesce((SELECT sum(outstanding) FROM v_purchase_receivables),0)+(SELECT balance FROM v_trial_balance WHERE code='PAYABLE')
UNION ALL SELECT 'PIUTANG_PEMBELI',coalesce((SELECT sum(outstanding) FROM v_sale_receivables),0)-(SELECT balance FROM v_trial_balance WHERE code='TRADE_AR')
UNION ALL SELECT 'NILAI_STOK',coalesce((SELECT sum(value) FROM stock_pools),0)-(SELECT balance FROM v_trial_balance WHERE code='INVENTORY')
UNION ALL SELECT 'BERAT_STOK',coalesce((SELECT sum(qty_g) FROM stock_lots),0)-coalesce((SELECT sum(qty_g) FROM stock_pools),0)
UNION ALL SELECT 'KARTU_PIUTANG',coalesce((SELECT sum(amount) FROM receivable_entries),0)-coalesce((SELECT sum(outstanding) FROM v_kulakan_balances),0)
UNION ALL SELECT 'NERACA',(SELECT difference FROM v_balance_sheet);
INSERT INTO migrations(version,name) VALUES(3,'view laporan dan rekonsiliasi');
COMMIT;
