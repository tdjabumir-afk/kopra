// Static allowlist: only approved views, explicit fields, fixed ordering.
const reports = new Map(Object.entries({
  'purchase-payables':['v_purchase_receivables','id,receipt_no,partner_id,partner,village_id,village,warehouse_id,grade,net_g,shrink_g,pay_g,price_per_kg,total,paid,offset_amount,outstanding,payment_status,validated_at','id'],
  'kulakan-balances':['v_kulakan_balances','id,code,name,village_id,village,credit_limit,disbursed,repaid,outstanding,pending,available_limit','id'],
  'kulakan-aging':['v_kulakan_aging','partner_id,name,village_id,current_amount,overdue_1_30,overdue_31_60,overdue_61_90,overdue_over_90,outstanding','partner_id'],
  'kulakan-card':['v_kulakan_card','id,partner_id,advance_id,kind,reference,amount,created_at,running_balance','id'],
  stock:['v_stock','warehouse_id,warehouse,grade,qty_g,value,avg_cost_per_kg','warehouse_id,grade'],
  'stock-shrink':['v_stock_shrink','id,lot_id,kind,cycle,base_g,standard_g,actual_g,actual_loss_g,variance_g,status,created_at,approved_at','id'],
  'sale-receivables':['v_sale_receivables','id,buyer_id,buyer,qty_g,total,cost,paid,outstanding,due_date,delivered_at,gross_profit,margin_per_kg','id'],
  'trial-balance':['v_trial_balance','code,name,kind,debit,credit,balance','code'],
  'profit-monthly':['v_profit_monthly','month,revenue,cogs,expenses,profit','month'],
  'balance-sheet':['v_balance_sheet','assets,liabilities,capital,retained_profit,difference','assets'],
  'cash-flow-monthly':['v_cash_flow_monthly','month,category,incoming,outgoing,net','month,category']
}));
export const reportNames = Object.freeze([...reports.keys()]);
export const hasReport = name => reports.has(name);
export function parsePage(params) {
  for(const key of params.keys()) if(!['limit','offset'].includes(key)||params.getAll(key).length!==1) return null;
  const l=params.get('limit')??'50', o=params.get('offset')??'0';
  if(!/^\d{1,3}$/.test(l)||!/^\d{1,6}$/.test(o)||Number(l)<1||Number(l)>100||Number(o)>100000) return null;
  return {limit:Number(l),offset:Number(o)};
}
export async function readReport(client,name,{limit,offset}) {
  const [view,columns,order]=reports.get(name);
  // int8 and numeric returned as decimal strings by pg, preserving exact rupiah/grams.
  const {rows}=await client.query('SELECT '+columns+' FROM kopra.'+view+' ORDER BY '+order+' LIMIT $1 OFFSET $2',[limit+1,offset]);
  return {data:rows.slice(0,limit),page:{limit,offset,hasMore:rows.length>limit}};
}
