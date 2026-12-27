// Prepared for final audit only. Synthetic write fixture against fresh V1 sandbox HTTP.
// Never executes on import; no configurable hostname, DB target, production or deletion.
import {randomBytes,randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {operations} from './catalog.js';
import {reads} from './read-catalog.js';
const origin='http://127.0.0.1:3098/api/v1/';
const proof='SYNTHETIC AUDIT ONLY';
const stop=code=>Object.assign(Error(code),{code});
const require=(ok,code)=>{if(!ok)throw stop(code)};
const same=(actual,expected,code)=>require(String(actual)===String(expected),code);
const money=v=>String(v);
const freshReports=['suppliers','villages','prices','lots','adjustments','closed-periods','purchases','advances','settlements','sales','payments','expenses','shifts','journal-entries','stock-card','purchase-voids','expense-reversals'];
export function expectedAudit(){
 // Independent hand-derived exact integer model. Original purchase 980 kg x 93% x Rp10,000.
 const purchase=9114000n,physical=980000n,sale=3348000n,cost=2790000n,loss=65100n;
 return {purchase:money(purchase),purchasePhysical:money(physical),purchasePay:'911400',sale:money(sale),salePay:'279000',saleCost:money(cost),stockGrams:'673000',stockValue:money(purchase-cost-loss),advance:'300000',payable:money(purchase-1000000n-500000n),receivable:money(sale-1000000n),cash:'2100000',bank:'9000000',saleNet:money(sale-cost-100000n),profit:money(sale-cost-100000n-loss)};
}
export function previousWitMonth(now=new Date()){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Jayapura',year:'numeric',month:'numeric'}).formatToParts(now);const year=Number(parts.find(p=>p.type==='year').value),month=Number(parts.find(p=>p.type==='month').value);return new Date(Date.UTC(year,month-2,1)).toISOString().slice(0,10);}
export function makeAuditClient(transport=fetch){
 async function request(path,{token=null,body,method=body!==undefined?'POST':'GET',key,expect=[200]}={}){
  const res=await transport(origin+path,{method,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  require(expect.includes(res.status),'HTTP_STATUS_'+res.status);let result;try{result=await res.json();}catch{throw stop('NON_JSON_RESPONSE');}
  require(result.ok===(res.status<400),'RESPONSE_CONTRACT');return {status:res.status,...result};
 }
 return {request,login:async(username,password)=>{const r=await request('auth/login',{body:{username,password}});require(/^[0-9a-f]{64}$/.test(r.token),'TOKEN_CONTRACT');return r;},read:(token,report,filters={})=>request('workbench/'+report+'?'+new URLSearchParams({limit:'100',...filters}),{token}),op:(token,action,payload={},key=randomUUID(),expect=[201])=>{require(Object.hasOwn(operations,action),'INVALID_AUDIT_ACTION');return request('operations/'+action,{token,body:payload,key,expect})}};
}
export async function assertFresh(api,owner,{preserveTestPartnerId=null}={}){
 require(preserveTestPartnerId===null||/^[1-9][0-9]{0,18}$/.test(preserveTestPartnerId),'INVALID_PRESERVED_PARTNER_ID');
 const health=await api.request('health');same(health.mode,'sandbox-v1-build','WRONG_HTTP_MODE');
 const catalog=await api.request('workbench',{token:owner.token});same(catalog.user.role,'OWNER','OWNER_REQUIRED');
 require(Object.keys(catalog.operations).length===Object.keys(operations).length&&Object.keys(operations).every(n=>Object.hasOwn(catalog.operations,n))&&Object.keys(catalog.reads).length===Object.keys(reads).length&&Object.keys(reads).every(n=>Object.hasOwn(catalog.reads,n)),'WRONG_CANDIDATE_VERSION');
 for(const report of freshReports){const r=await api.read(owner.token,report);if(report==='suppliers'&&preserveTestPartnerId!==null){require(r.data.length===1&&!r.hasMore&&r.data[0].id===preserveTestPartnerId,'PRESERVED_PARTNER_MISMATCH');}else require(r.data.length===0&&!r.hasMore,'NOT_EMPTY_'+report.toUpperCase().replaceAll('-','_'));}
 const em=await api.read(owner.token,'employees');require(em.data.length===1&&em.data[0].username==='owner'&&em.data[0].role_code==='OWNER'&&!em.hasMore,'NOT_FRESH_EMPLOYEES');
 const wh=await api.read(owner.token,'warehouses');require(wh.data.length===1&&wh.data[0].code==='GDG-001','NOT_FRESH_WAREHOUSE');
 const d=await api.read(owner.token,'dashboard');for(const k of ['cash_balance','bank_balance','stock_grams','stock_value','kulakan_outstanding','purchase_payable','sale_receivable'])same(d.data[0][k],'0','NONZERO_STARTING_BALANCE');
 return wh.data[0].id;
}
// Authentication and GET-only report inspection; never calls an operation.
export async function inspectAudit(ownerPassword,{api=makeAuditClient()}={}){
 require(typeof ownerPassword==='string'&&ownerPassword.length>=12,'OWNER_PASSWORD_REQUIRED');
 const health=await api.request('health');same(health.mode,'sandbox-v1-build','WRONG_HTTP_MODE');
 let owner;try{owner=await api.login('owner',ownerPassword);}catch(e){throw stop('OWNER_LOGIN_'+(/^[A-Z0-9_]{1,55}$/.test(e?.code??'')?e.code:'FAILED'));}
 try{
  const catalog=await api.request('workbench',{token:owner.token});same(catalog.user.role,'OWNER','OWNER_REQUIRED');
  require(Object.keys(catalog.operations).length===Object.keys(operations).length&&Object.keys(operations).every(n=>Object.hasOwn(catalog.operations,n))&&Object.keys(catalog.reads).length===Object.keys(reads).length&&Object.keys(reads).every(n=>Object.hasOwn(catalog.reads,n)),'WRONG_CANDIDATE_VERSION');
  const counts={},blockers=[];let singlePartnerId=null;
  for(const report of freshReports){const r=await api.read(owner.token,report);counts[report]={returned:r.data.length,hasMore:!!r.hasMore};if(r.data.length||r.hasMore)blockers.push('NOT_EMPTY_'+report.toUpperCase().replaceAll('-','_'));if(report==='suppliers'&&r.data.length===1&&!r.hasMore&&/^[1-9][0-9]{0,18}$/.test(r.data[0].id))singlePartnerId=r.data[0].id;}
  const em=await api.read(owner.token,'employees');if(em.data.length!==1||em.data[0].username!=='owner'||em.data[0].role_code!=='OWNER'||em.hasMore)blockers.push('NOT_FRESH_EMPLOYEES');
  const wh=await api.read(owner.token,'warehouses');if(wh.data.length!==1||wh.data[0].code!=='GDG-001'||wh.hasMore)blockers.push('NOT_FRESH_WAREHOUSE');
  const d=await api.read(owner.token,'dashboard');for(const k of ['cash_balance','bank_balance','stock_grams','stock_value','kulakan_outstanding','purchase_payable','sale_receivable'])if(String(d.data[0]?.[k])!=='0')blockers.push('NONZERO_'+k.toUpperCase());
  return {scope:'READ_ONLY_REPORTS_AND_AUTH',fresh:blockers.length===0,blockers,counts,singlePartnerId,ownerLogin:true};
 }finally{try{await api.request('auth/logout',{token:owner.token,method:'POST'});}catch{/* no business operations */}}
}
async function snapshotPreserved(api,token,id){
 const result=await api.read(token,'partner-profiles',{id});
 require(result.data.length===1&&!result.hasMore&&result.data[0].id===id,'PRESERVED_PARTNER_MISMATCH');
 return JSON.stringify(result.data[0]);
}
export async function runSynthetic(ownerPassword,{api=makeAuditClient(),progress=()=>{},preserveTestPartnerId=null}={}){
 require(typeof ownerPassword==='string'&&ownerPassword.length>=12,'OWNER_PASSWORD_REQUIRED');
 const expected=expectedAudit(),stage=label=>progress(label),auths=[];
 const initialHealth=await api.request('health');same(initialHealth.mode,'sandbox-v1-build','WRONG_HTTP_MODE');
 await api.request('workbench',{expect:[401]});
 const owner=await api.login('owner',ownerPassword),O=owner.token;auths.push(O);
 try{
 const base=await assertFresh(api,owner,{preserveTestPartnerId});const preserved=preserveTestPartnerId===null?null:await snapshotPreserved(api,O,preserveTestPartnerId);stage('01 FRESH_TARGET_AND_AUTH');
 await api.request('auth/login',{body:{username:'owner',password:randomBytes(24).toString('base64url')},expect:[401]});
 const suffix=randomBytes(5).toString('hex'),users={};
 async function op(token,action,payload={},key,expect){return api.op(token,action,payload,key,expect);}
 async function id(token,action,payload={}){const r=await op(token,action,payload);require(/^[1-9][0-9]*$/.test(r.data?.id??''),'OP_ID_REQUIRED');return r.data.id;}
 async function row(token,report,filters){const r=await api.read(token,report,filters);require(r.data.length===1&&!r.hasMore,'EXPECTED_SINGLE_ROW');return r.data[0];}
 for(const role of ['ADMIN','TIMBANG','KASIR','GUDANG','AKUNTAN']){
  const username='audit_'+role.toLowerCase()+'_'+suffix,password=randomBytes(24).toString('base64url');
  const uid=await id(O,'v1_create_employee',{username,name:'SYNTHETIC '+role,employeeRole:role,password});const login=await api.login(username,password);same(login.user.role,role,'ROLE_LOGIN_MISMATCH');users[role]={id:uid,token:login.token,name:'SYNTHETIC '+role};auths.push(login.token);
 }
 const A=users.ADMIN.token,T=users.TIMBANG.token,K=users.KASIR.token,G=users.GUDANG.token,F=users.AKUNTAN.token;
 await api.request('workbench/journal-lines',{token:T,expect:[403]});await api.request('workbench/partner-profiles',{token:K,expect:[403]});await op(A,'capital_deposit',{account:'BANK',amount:'1',proof},undefined,[403]);stage('02 ROLE_ACCESS');
 const village=await id(A,'v1_create_village',{name:'SYNTHETIC Desa '+suffix,island:'SYNTHETIC'}),warehouse=await id(A,'v1_create_warehouse',{name:'SYNTHETIC Gudang '+suffix,code:'AUD-'+suffix});
 const partner=async(kind,credit)=>id(A,'create_partner',{kind,name:'SYNTHETIC '+kind+' '+suffix,village,phone:'',bank:'',credit});
 const collector=await partner('PENGUMPUL','5000000'),farmer=await partner('PETANI','0'),buyer=await partner('PEMBELI','0');
 require(new Set([collector,farmer,buyer]).size===3&&![collector,farmer,buyer].includes(preserveTestPartnerId),'SYNTHETIC_PARTNER_COLLISION');
 const profile=await row(A,'partner-profiles',{id:collector});
 await op(A,'edit_partner',{id:collector,version:profile.profile_version,name:'SYNTHETIC Collector '+suffix,village,credit:'5000000'});
 await op(A,'edit_partner',{id:collector,version:profile.profile_version,name:'STALE',village,credit:'5000000'},undefined,[409]);
 await id(A,'set_price',{grade:'A',price:'10000'});await id(A,'set_price',{grade:'B',price:'10000'});stage('03 MASTER_DATA');
 await id(O,'capital_deposit',{account:'BANK',amount:'10000000',proof});await id(O,'capital_deposit',{account:'CASH',amount:'2000000',proof});const shift=await id(K,'open_shift');
 const advance=await id(K,'new_advance',{partner:collector,amount:'1000000',purpose:proof,due:'2099-12-31'});await op(O,'approve_advance',{id:advance,approve:true});await id(K,'disburse_advance',{id:advance,account:'BANK',proof});stage('04 CAPITAL_ADVANCE');
 const purchasePayload={partner:collector,warehouse:base,grade:'A',gross:'1000000',tare:'20000',sacks:'10',notes:proof},purchaseKey=randomUUID();
 const creation=await op(T,'new_purchase',purchasePayload,purchaseKey),purchase=creation.data.id;
 const replay=await op(T,'new_purchase',purchasePayload,purchaseKey,[200]);require(replay.replayed===true&&replay.data.id===purchase,'REPLAY_FAILED');
 await op(T,'new_purchase',{...purchasePayload,notes:'SYNTHETIC different'},purchaseKey,[409]);
 await op(T,'validate_purchase',{id:purchase},undefined,[403]);
 const racing=await Promise.all([op(A,'validate_purchase',{id:purchase},randomUUID(),[201,409]),op(A,'validate_purchase',{id:purchase},randomUUID(),[201,409])]);
 require(racing.filter(r=>r.status===201).length===1&&racing.filter(r=>r.status===409).length===1,'VALIDATION_RACE');
 const lot=racing.find(r=>r.status===201).data.id;
 const receipt=await row(O,'purchase-receipts',{id:purchase});same(receipt.net_g,expected.purchasePhysical,'PURCHASE_PHYSICAL');same(receipt.pay_g,expected.purchasePay,'PURCHASE_SHRINK');same(receipt.total,expected.purchase,'PURCHASE_TOTAL');
 const settlement=await id(K,'request_settlement',{purchase,amount:'500000'});await op(O,'approve_settlement',{id:settlement,approve:true});
 await id(K,'pay_purchase',{purchase,amount:'1000000',account:'BANK',proof});await id(K,'repay_advance',{partner:collector,amount:'200000',account:'BANK',proof});
 await op(O,'v1_void_purchase',{id:purchase,reason:proof,proof},undefined,[409]);stage('05_PURCHASE_RECEIVABLE_REPLAY_RACE');
 const sale=await id(G,'new_sale',{buyer,lot,qty:'300000',price:'12000',due:'2099-12-31',notes:proof});
 await id(F,'v1_record_sale_cost',{sale,category:'TRANSPORTASI',notes:proof,amount:'100000',account:'BANK',proof});
 await id(G,'deliver_sale',{id:sale,waybill:'SYNTHETIC-'+suffix,proof});
 const labour=await id(F,'v1_record_sale_cost',{sale,category:'TENAGA_KERJA',notes:proof,amount:'50000',account:'BANK',proof});
 await id(O,'v1_reverse_expense',{id:labour,reason:proof,proof});await op(O,'v1_reverse_expense',{id:labour,reason:proof,proof},undefined,[409]);
 const invoice=await row(O,'sale-invoices',{id:sale});same(invoice.pay_g,expected.salePay,'SALE_SHRINK');same(invoice.total,expected.sale,'SALE_TOTAL');
 const receiptPayment=await id(K,'receive_sale',{sale,amount:'1000000',account:'BANK',proof});await id(O,'reverse_payment',{id:receiptPayment,reason:proof,proof});await op(O,'reverse_payment',{id:receiptPayment,reason:proof,proof},undefined,[409]);await id(K,'receive_sale',{sale,amount:'1000000',account:'BANK',proof});stage('06_SALE_COST_RECEIPT_REVERSALS');
 const moved=await id(G,'move_stock',{lot,warehouse,qty:'100000',proof});
 const adjustment=await id(G,'new_adjustment',{lot:moved,kind:'SHRINK',cycle:'SYNTHETIC-'+suffix,actual:'93000',reason:proof,proof});
 await op(A,'approve_adjustment',{id:adjustment,approve:true});
 const temporaryPurchase=await id(T,'new_purchase',{partner:farmer,warehouse:base,grade:'B',gross:'100000',tare:'0',sacks:'1',notes:proof});
 await id(A,'validate_purchase',{id:temporaryPurchase});
 await id(O,'v1_void_purchase',{id:temporaryPurchase,reason:proof,proof});await op(O,'v1_void_purchase',{id:temporaryPurchase,reason:proof,proof},undefined,[409]);
 const voidDoc=await row(O,'purchase-receipts',{id:temporaryPurchase});same(voidDoc.status,'VOIDED','VOID_STATUS');same(voidDoc.outstanding,'0','VOID_PAYABLE');stage('07_STOCK_SHRINK_VOID');
 await id(K,'transfer_cash',{from:'BANK',amount:'100000',proof});
 await op(K,'close_shift',{id:shift,physical:'2099999'});same((await row(O,'shifts',{id:shift})).status,'REVIEW','SHIFT_REVIEW');await op(A,'review_shift',{id:shift});same((await row(O,'shifts',{id:shift})).status,'CLOSED','SHIFT_CLOSED');
 const month=previousWitMonth();await op(O,'v1_close_period',{month});await op(O,'v1_close_period',{month},undefined,[409]);stage('08_CASH_AND_PERIOD_CLOSE');
 const dashboard=await row(O,'dashboard',{}),profit=await row(O,'sale-profit',{id:sale}),aging=await row(O,'kulakan-aging',{partnerId:collector}),payable=await row(O,'purchase-payables',{id:purchase}),receivable=await row(O,'sale-receivables',{id:sale});
 for(const [key,value] of Object.entries({cash_balance:expected.cash,bank_balance:expected.bank,stock_grams:expected.stockGrams,stock_value:expected.stockValue,kulakan_outstanding:expected.advance,purchase_payable:expected.payable,sale_receivable:expected.receivable,month_profit:expected.profit}))same(dashboard[key],value,'DASHBOARD_'+key.toUpperCase());
 same(profit.cost,expected.saleCost,'HPP');same(profit.net_profit,expected.saleNet,'SALE_NET');same(aging.outstanding,expected.advance,'ADVANCE_BALANCE');same(payable.outstanding,expected.payable,'PAYABLE_BALANCE');same(receivable.outstanding,expected.receivable,'RECEIVABLE_BALANCE');
 const rec=await api.read(O,'reconciliation');require(rec.data.length===9&&rec.data.every(r=>/^0(?:\.0+)?$/.test(r.difference)),'RECONCILIATION_FAILED');
 const trial=await api.read(F,'trial-balance');require(!trial.hasMore&&trial.data.reduce((sum,r)=>sum+BigInt(r.debit)-BigInt(r.credit),0n)===0n,'TRIAL_BALANCE_FAILED');
 const exportResult=await api.request('export/kulakan-card?'+new URLSearchParams({partnerId:collector}),{token:O});require(exportResult.count===exportResult.data.length&&exportResult.count>=3&&exportResult.data.every(r=>r.partner_id===collector),'FILTERED_EXPORT_FAILED');
 const ledger=await api.read(F,'ledger',{account:'BANK'});require(ledger.data.length>0&&ledger.data.every(r=>r.account_code==='BANK'),'LEDGER_FILTER_FAILED');
 stage('09_REPORTS_AND_RECONCILIATION');
 for(const u of Object.values(users)){await op(O,'v1_set_employee',{id:u.id,name:u.name,employeeRole:Object.keys(users).find(k=>users[k]===u),active:false});await api.request('workbench',{token:u.token,expect:[401]});}
 if(preserveTestPartnerId!==null){same(await snapshotPreserved(api,O,preserveTestPartnerId),preserved,'PRESERVED_PARTNER_CHANGED');stage('10_PRESERVED_TEST_PARTNER_UNCHANGED');}
 stage('10_SESSION_REVOCATION');
 return {scope:'SYNTHETIC_HTTP_FLOW_ONLY; manual database, browser, backup/restore and ARUshop copy regression still required',expected,reconciliation:9,completed:true,fixturePolicy:'Retained synthetic financial and audit records; synthetic employee accounts disabled.'};
 }finally{for(const token of auths){try{await api.request('auth/logout',{token,method:'POST'});}catch{/* expiry or offline: never retry writes */}}}
}
async function main(){if(process.argv.length===3&&process.argv[2]==='--inspect-readonly'){console.log(JSON.stringify(await inspectAudit(process.env.KOPRA_V1_OWNER_PASSWORD),null,2));return;}require(process.argv.length===3&&process.argv[2]==='--run-synthetic'&&process.env.KOPRA_V1_AUDIT==='I_UNDERSTAND_SYNTHETIC_WRITE_ONLY','AUDIT_OPT_IN_REQUIRED');const result=await runSynthetic(process.env.KOPRA_V1_OWNER_PASSWORD,{progress:s=>console.log('PASS '+s),preserveTestPartnerId:process.env.KOPRA_V1_PRESERVE_TEST_PARTNER_ID||null});console.log(JSON.stringify(result,null,2));}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error('STOP: '+(/^[A-Z0-9_]{1,80}$/.test(e?.code??'')?e.code:'SYNTHETIC_AUDIT_FAILED')+'. Do not rerun against existing fixtures; inspect isolated sandbox.');process.exitCode=1;});
