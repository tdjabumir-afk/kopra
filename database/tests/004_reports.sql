\set ON_ERROR_STOP on
BEGIN READ ONLY;
SELECT format('SET LOCAL ROLE %I',current_database()||'_api') \gexec
DO $$ BEGIN
 PERFORM id,receipt_no,partner_id,partner,village_id,village,warehouse_id,grade,net_g,shrink_g,pay_g,price_per_kg,total,paid,offset_amount,outstanding,payment_status,validated_at FROM kopra.v_purchase_receivables ORDER BY id LIMIT 1;
 PERFORM id,code,name,village_id,village,credit_limit,disbursed,repaid,outstanding,pending,available_limit FROM kopra.v_kulakan_balances ORDER BY id LIMIT 1;
 PERFORM partner_id,name,village_id,current_amount,overdue_1_30,overdue_31_60,overdue_61_90,overdue_over_90,outstanding FROM kopra.v_kulakan_aging ORDER BY partner_id LIMIT 1;
 PERFORM id,partner_id,advance_id,kind,reference,amount,created_at,running_balance FROM kopra.v_kulakan_card ORDER BY id LIMIT 1;
 PERFORM warehouse_id,warehouse,grade,qty_g,value,avg_cost_per_kg FROM kopra.v_stock ORDER BY warehouse_id,grade LIMIT 1;
 PERFORM id,lot_id,kind,cycle,base_g,standard_g,actual_g,actual_loss_g,variance_g,status,created_at,approved_at FROM kopra.v_stock_shrink ORDER BY id LIMIT 1;
 PERFORM id,buyer_id,buyer,qty_g,total,cost,paid,outstanding,due_date,delivered_at,gross_profit,margin_per_kg FROM kopra.v_sale_receivables ORDER BY id LIMIT 1;
 PERFORM code,name,kind,debit,credit,balance FROM kopra.v_trial_balance ORDER BY code LIMIT 1;
 PERFORM month,revenue,cogs,expenses,profit FROM kopra.v_profit_monthly ORDER BY month LIMIT 1;
 PERFORM assets,liabilities,capital,retained_profit,difference FROM kopra.v_balance_sheet ORDER BY assets LIMIT 1;
 PERFORM month,category,incoming,outgoing,net FROM kopra.v_cash_flow_monthly ORDER BY month,category LIMIT 1;
 RAISE NOTICE 'PASS: 11 view laporan dapat dibaca tanpa akses tabel bisnis langsung';
END $$;
ROLLBACK;
