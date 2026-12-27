import {reads} from './read-catalog.js';
import {validId} from './catalog.js';
const invalid=()=>Object.assign(Error('INVALID_FILTER'),{status:400});
const search=(...columns)=>({type:'search',label:'Cari',columns});
const id=(column,label)=>({type:'id',label,column});
const choice=(column,label,...values)=>({type:'choice',label,column,values});
const dates=(column,kind='timestamp')=>({from:{type:'date',label:'Dari tanggal',column,kind},to:{type:'date',label:'Sampai tanggal',column,kind}});
const partnerKind=choice('kind','Jenis mitra','PETANI','PENGUMPUL','PEMBELI'), active=choice('active','Status','true','false'), grade=choice('grade','Grade','A','B','C');
const purchaseStatus=choice('status','Status','DRAFT','VALIDATED','REJECTED','VOIDED'),saleStatus=choice('status','Status','DRAFT','DELIVERED','CANCELLED');
const partnerId=id('partner_id','ID mitra'),buyerId=id('buyer_id','ID pembeli'),warehouseId=id('warehouse_id','ID gudang');
const ownId=id('id','ID');
export const filtersByRead=Object.freeze({
 'dashboard-activity':dates('month','date'),'dashboard-monthly':dates('month','date'),
 suppliers:{q:search('id','code','name'),id:ownId,kind:partnerKind,active},
 'partner-profiles':{q:search('id','code','name'),id:ownId,kind:partnerKind,active},
 employees:{q:search('id','username','name'),id:ownId,active,role:choice('role_code','Role','OWNER','ADMIN','TIMBANG','KASIR','GUDANG','AKUNTAN')},
 villages:{q:search('id','name','island'),id:ownId},warehouses:{q:search('id','code','name'),id:ownId,active},prices:{grade,...dates('starts_at')},
 purchases:{q:search('id'),id:ownId,partnerId,warehouseId,grade,status:purchaseStatus,...dates('created_at')},
 shifts:{q:search('id'),id:ownId,status:choice('status','Status','OPEN','REVIEW','CLOSED'),...dates('opened_at')},
 'cash-history':{q:search('reference','kind'),account:choice('account_code','Rekening','CASH','BANK'),...dates('created_at')},
 advances:{q:search('id','purpose'),id:ownId,partnerId,status:choice('status','Status','PENDING','APPROVED','REJECTED','DISBURSED'),...dates('created_at')},
 settlements:{q:search('id','purchase_id'),id:ownId,purchaseId:id('purchase_id','ID nota'),status:choice('status','Status','PENDING','APPROVED','REJECTED'),...dates('created_at')},
 'kulakan-balances':{q:search('id','code','name'),partnerId:id('id','ID pengumpul')},'kulakan-aging':{q:search('partner_id','name'),partnerId},'kulakan-card':{q:search('reference','kind'),partnerId,advanceId:id('advance_id','ID modal'),...dates('created_at')},
 'purchase-receipts':{q:search('receipt_no','partner','warehouse'),id:ownId,grade,status:choice('status','Status','VALIDATED','VOIDED'),...dates('validated_at')},
 'purchase-voids':{q:search('purchase_id','reason'),purchaseId:id('purchase_id','ID nota'),...dates('created_at')},
 'purchase-payables':{q:search('receipt_no','partner'),id:ownId,partnerId,status:choice('payment_status','Status','LUNAS','SEBAGIAN','BELUM_BAYAR'),...dates('validated_at')},
 lots:{q:search('id','purchase_id'),id:ownId,warehouseId,grade,...dates('created_at')},stock:{q:search('warehouse'),warehouseId,grade},
 'stock-card':{q:search('reference','kind'),lotId:id('lot_id','ID lot'),...dates('created_at')},adjustments:{q:search('id','cycle'),id:ownId,lotId:id('lot_id','ID lot'),status:choice('status','Status','PENDING','APPROVED','REJECTED')},
 sales:{q:search('id'),id:ownId,buyerId,lotId:id('lot_id','ID lot'),status:saleStatus,...dates('due_date','date')},
 'sale-costs':{q:search('category','notes'),saleId:id('sale_id','ID penjualan'),status:choice('status','Status','POSTED','REVERSED'),...dates('created_at')},'sale-profit':{q:search('id','buyer'),id:ownId,buyerId},'sale-invoices':{q:search('invoice_no','buyer','waybill'),id:ownId,...dates('delivered_at')},
 'sale-receivables':{q:search('id','buyer'),id:ownId,buyerId,...dates('due_date','date')},payments:{q:search('id'),id:ownId,purchaseId:id('purchase_id','ID nota'),saleId:id('sale_id','ID penjualan'),status:choice('status','Status','POSTED','REVERSED'),...dates('created_at')},expenses:{q:search('id','category','notes'),id:ownId,status:choice('status','Status','POSTED','REVERSED'),...dates('created_at')},'expense-reversals':{q:search('expense_id','reason'),...dates('created_at')},ledger:{q:search('reference','description','account_name'),account:choice('account_code','Akun','CASH','BANK','ADVANCE','TRADE_AR','INVENTORY','PAYABLE','EQUITY','REVENUE','COGS','OPEX','SHRINK_EXP','STOCK_GAIN'),...dates('posted_at')},
 'chart-of-accounts':{q:search('code','name'),kind:choice('kind','Jenis akun','ASSET','LIABILITY','EQUITY','REVENUE','EXPENSE')},'journal-entries':{q:search('id','reference','description'),id:ownId,...dates('posted_at')},'journal-lines':{entryId:id('entry_id','ID jurnal'),q:search('account_code')},'trial-balance':{q:search('code','name')},'profit-monthly':dates('month','date'),'cash-flow-monthly':{q:search('category'),...dates('month','date')},'closed-periods':dates('month_start','date'),'period-balances':{q:search('code','name'),...dates('month_start','date')}
});
for(const [name,fs] of Object.entries(filtersByRead)){if(!Object.hasOwn(reads,name))throw Error('Unknown filtered read');for(const f of Object.values(fs)){for(const col of f.columns??[f.column])if(!reads[name].columns.includes(col))throw Error('Unknown filter column '+name+'.'+col);if(f.columns)Object.freeze(f.columns);if(f.values)Object.freeze(f.values);Object.freeze(f);}Object.freeze(fs);}
export const getFilters=name=>Object.hasOwn(filtersByRead,name)?filtersByRead[name]:{};
export function parseFilters(name,input={}){if(!Object.hasOwn(reads,name)||!input||typeof input!=='object'||Array.isArray(input))throw invalid();const defs=getFilters(name),out={};for(const [k,v] of Object.entries(input)){if(!Object.hasOwn(defs,k)||typeof v!=='string'||!v.length)throw invalid();const f=defs[k];let valid=false;if(f.type==='id')valid=validId(v);else if(f.type==='choice')valid=f.values.includes(v);else if(f.type==='search')valid=Buffer.byteLength(v)<=120&&!/[\u0000-\u001f\u007f]/.test(v)&&v.trim().length>0;else if(f.type==='date')valid=/^\d{4}-\d{2}-\d{2}$/.test(v)&&v.slice(0,4)!=='0000'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;if(!valid)throw invalid();out[k]=v;}
 if(out.from&&out.to&&out.from>out.to)throw invalid();return out;}
export function publicFilters(name){return Object.fromEntries(Object.entries(getFilters(name)).map(([k,f])=>[k,{label:f.label,type:f.type,...(f.values?{values:f.values}:{})}]));}
