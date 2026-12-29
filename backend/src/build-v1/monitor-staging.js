// Read-only rehearsal for Stage 12I. No production endpoint, operations or automatic repair.
import {makeStagingClient,expectedAudit} from './simulation-staging.js';
const need=(ok,code)=>{if(!ok)throw Object.assign(Error(code),{code})};
const integer=v=>typeof v==='string'&&/^-?\d+$/.test(v);
const checks=['BANK','BERAT_STOK','KARTU_PIUTANG','KAS','NERACA','NILAI_STOK','PIUTANG_KULAKAN','PIUTANG_PEMBELI','UTANG_PEMBELIAN'].sort();
export async function inspectFinance(password,api=makeStagingClient()){
 const health=await api.request('health');need(health.mode==='staging-v1-build','WRONG_HTTP_MODE');
 const owner=await api.login('owner',password);
 const token=owner.token;
 try{
  need(owner.user?.role==='OWNER','OWNER_REQUIRED');
  const r=await api.read(token,'reconciliation');
  need(r.hasMore===false&&r.data.length===9&&JSON.stringify(r.data.map(x=>x.check_name).sort())===JSON.stringify(checks)&&r.data.every(x=>/^0(?:\.0+)?$/.test(x.difference)),'RECONCILIATION_FAILED');
  const trial=await api.read(token,'trial-balance');
  need(trial.hasMore===false&&trial.data.length>0&&trial.data.every(x=>integer(x.debit)&&integer(x.credit)),'TRIAL_BALANCE_INVALID');
  need(trial.data.reduce((sum,x)=>sum+BigInt(x.debit)-BigInt(x.credit),0n)===0n,'TRIAL_BALANCE_UNBALANCED');
  const dash=await api.read(token,'dashboard'),e=expectedAudit();
  const expected={cash_balance:e.cash,bank_balance:e.bank,stock_grams:e.stockGrams,stock_value:e.stockValue,kulakan_outstanding:e.advance,purchase_payable:e.payable,sale_receivable:e.receivable};
  need(dash.hasMore===false&&dash.data.length===1&&Object.entries(expected).every(([k,v])=>dash.data[0][k]===v),'STAGING_FIXTURE_CHANGED');
  const month=await api.read(token,'dashboard-monthly',{from:'2026-12-01',to:'2026-12-31'});
  need(month.hasMore===false&&month.data.length===1&&month.data[0].revenue===e.sale&&month.data[0].profit===e.profit,'FIXTURE_MONTH_CHANGED');
  return {scope:'STAGING_12I_READ_ONLY_FINANCE',health:true,reconciliation:9,trialBalance:true,dashboardFixture:true,fixtureMonth:'2026-12',completed:true,productionReady:false};
 }finally{
  await api.request('auth/logout',{token,method:'POST'});
 }
}
