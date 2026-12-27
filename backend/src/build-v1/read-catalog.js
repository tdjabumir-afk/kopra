// Read model projections: all fields as text to preserve bigint precision in JSON.
const finance=['OWNER','ADMIN','AKUNTAN'], all=['OWNER','ADMIN','TIMBANG','KASIR','GUDANG','AKUNTAN'];
const entry=(module,table,columns,order,roles)=>({module,table,columns:columns.split(','),order,roles});
export const reads=Object.freeze({
 suppliers:entry('master','partners','id,code,name,kind,village_id,active','id',all),
 villages:entry('master','villages','id,name,island','id',all),
 warehouses:entry('master','warehouses','id,code,name,active','id',all),
 prices:entry('master','purchase_prices','id,grade,price_per_kg,starts_at','starts_at DESC,id DESC',all),
 purchases:entry('purchase','purchases','id,partner_id,warehouse_id,grade,gross_g,tare_g,net_g,shrink_g,pay_g,price_per_kg,total,paid,offset_amount,status,created_at','id DESC',['OWNER','ADMIN','TIMBANG','KASIR','AKUNTAN']),
 shifts:entry('cash','shifts','id,cashier_id,opening_balance,closing_balance,physical_balance,difference,status,opened_at,closed_at','id DESC',['OWNER','ADMIN','KASIR','AKUNTAN']),
 'cash-balances':entry('cash','cash_accounts','code,name,balance','code',['OWNER','ADMIN','KASIR','AKUNTAN']),
 'cash-history':entry('cash','cash_transactions','id,account_code,amount,kind,reference,shift_id,created_at','id DESC',finance),
 advances:entry('receivable','advance_requests','id,partner_id,amount,remaining,purpose,due_date,status,created_at','id DESC',['OWNER','ADMIN','KASIR','AKUNTAN']),
 settlements:entry('receivable','settlements','id,purchase_id,amount,status,created_at','id DESC',['OWNER','ADMIN','KASIR','AKUNTAN']),
 'kulakan-balances':entry('receivable','v_kulakan_balances','id,code,name,credit_limit,disbursed,repaid,outstanding,pending,available_limit','id',finance),
 'kulakan-aging':entry('receivable','v_kulakan_aging','partner_id,name,current_amount,overdue_1_30,overdue_31_60,overdue_61_90,overdue_over_90,outstanding','partner_id',finance),
 'kulakan-card':entry('receivable','v_kulakan_card','id,partner_id,advance_id,kind,reference,amount,created_at,running_balance','id DESC',finance),
 'purchase-payables':entry('purchase','v_purchase_receivables','id,receipt_no,partner_id,partner,net_g,shrink_g,pay_g,total,paid,offset_amount,outstanding,payment_status','id DESC',finance),
 lots:entry('warehouse','stock_lots','id,purchase_id,warehouse_id,grade,qty_g,created_at','id DESC',['OWNER','ADMIN','GUDANG','AKUNTAN']),
 stock:entry('warehouse','v_stock','warehouse_id,warehouse,grade,qty_g,value,avg_cost_per_kg','warehouse_id,grade',['OWNER','ADMIN','GUDANG','AKUNTAN']),
 'stock-card':entry('warehouse','stock_moves','id,lot_id,kind,qty_g,value,reference,created_at','id DESC',['OWNER','ADMIN','GUDANG','AKUNTAN']),
 adjustments:entry('warehouse','v_stock_shrink','id,lot_id,kind,cycle,base_g,standard_g,actual_g,actual_loss_g,variance_g,status','id DESC',['OWNER','ADMIN','GUDANG','AKUNTAN']),
 sales:entry('sale','sales','id,buyer_id,lot_id,qty_g,shrink_pct,shrink_g,pay_g,price_per_kg,total,cost,paid,status,due_date','id DESC',['OWNER','ADMIN','GUDANG','KASIR','AKUNTAN']),
 'sale-receivables':entry('sale','v_sale_receivables','id,buyer_id,buyer,qty_g,total,cost,paid,outstanding,due_date,gross_profit','id DESC',finance),
 payments:entry('cash','payments','id,purchase_id,sale_id,amount,created_at','id DESC',['OWNER','ADMIN','KASIR','AKUNTAN']),
 expenses:entry('accounting','expenses','id,category,notes,amount,created_at','id DESC',finance),
 'chart-of-accounts':entry('accounting','accounts','code,name,kind','code',finance),
 'journal-entries':entry('accounting','journal_entries','id,reference,description,actor_id,posted_at','id DESC',finance),
 'journal-lines':entry('accounting','journal_lines','id,entry_id,account_code,debit,credit','id DESC',finance),
 'trial-balance':entry('accounting','v_trial_balance','code,name,kind,debit,credit,balance','code',finance),
 'profit-monthly':entry('accounting','v_profit_monthly','month,revenue,cogs,expenses,profit','month DESC',finance),
 'balance-sheet':entry('accounting','v_balance_sheet','assets,liabilities,capital,retained_profit,difference','assets',finance),
 'cash-flow-monthly':entry('accounting','v_cash_flow_monthly','month,category,incoming,outgoing,net','month DESC,category',finance),
 reconciliation:entry('accounting','v_reconciliation','check_name,difference','check_name',finance)
});
for(const r of Object.values(reads)){Object.freeze(r.columns);Object.freeze(r.roles);Object.freeze(r);}
