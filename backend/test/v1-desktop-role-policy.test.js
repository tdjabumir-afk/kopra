import test from 'node:test';
import assert from 'node:assert/strict';
import {operations,enums} from '../src/build-v1/catalog.js';
import {reads} from '../src/build-v1/read-catalog.js';

// Frozen review baseline, not generated from the runtime catalog.
// Changes here require operator review of the business access policy.
const words=s=>s.trim().split(/\s+/);
const allActions=words('create_partner edit_partner edit_partner_phone edit_partner_bank set_partner_active v1_create_village v1_edit_village v1_create_warehouse v1_edit_warehouse v1_create_employee v1_reset_employee_password v1_set_employee set_price new_purchase validate_purchase reject_purchase v1_void_purchase open_shift close_shift review_shift capital_deposit transfer_cash new_advance approve_advance disburse_advance request_settlement approve_settlement repay_advance pay_purchase new_adjustment approve_adjustment move_stock new_sale cancel_sale deliver_sale v1_record_sale_cost receive_sale reverse_payment v1_close_period record_expense v1_reverse_expense');
const allReads=words('dashboard dashboard-activity dashboard-monthly suppliers partner-profiles employees villages warehouses prices purchases shifts cash-balances cash-history advances settlements kulakan-balances kulakan-aging kulakan-card purchase-receipts purchase-voids purchase-payables lots stock stock-card adjustments sales sale-costs sale-profit sale-invoices sale-receivables payments expenses expense-reversals ledger chart-of-accounts journal-entries journal-lines trial-balance profit-monthly balance-sheet cash-flow-monthly closed-periods period-balances reconciliation');
const roles={
 OWNER:[allActions,allReads,words('dashboard master purchase receivable cash warehouse sale accounting')],
 ADMIN:[words('create_partner edit_partner edit_partner_phone edit_partner_bank set_partner_active v1_create_village v1_edit_village v1_create_warehouse v1_edit_warehouse set_price new_purchase validate_purchase reject_purchase review_shift new_advance request_settlement approve_adjustment new_sale cancel_sale'),allReads.filter(x=>x!=='employees'),words('dashboard master purchase receivable cash warehouse sale accounting')],
 TIMBANG:[words('new_purchase'),words('suppliers villages warehouses prices purchases purchase-receipts'),words('master purchase')],
 KASIR:[words('open_shift close_shift transfer_cash new_advance disburse_advance request_settlement repay_advance pay_purchase v1_record_sale_cost receive_sale record_expense'),words('suppliers villages warehouses prices purchases shifts cash-balances advances settlements purchase-receipts sales sale-invoices payments'),words('master purchase receivable cash sale accounting')],
 GUDANG:[words('new_adjustment move_stock new_sale deliver_sale'),words('suppliers villages warehouses prices lots stock stock-card adjustments sales sale-invoices'),words('master warehouse sale')],
 AKUNTAN:[words('v1_record_sale_cost record_expense'),allReads.filter(x=>!['employees','partner-profiles'].includes(x)),words('dashboard master purchase receivable cash warehouse sale accounting')]
};
const sorted=xs=>[...xs].sort();
for(const [role,[expectedActions,expectedReads,expectedModules]] of Object.entries(roles)){
 test('desktop role baseline: '+role,()=>{
  const allowedActions=Object.entries(operations).filter(([,v])=>v.roles.includes(role));
  const allowedReads=Object.entries(reads).filter(([,v])=>v.roles.includes(role));
  assert.deepEqual(sorted(allowedActions.map(([k])=>k)),sorted(expectedActions),'transaction catalog');
  assert.deepEqual(sorted(allowedReads.map(([k])=>k)),sorted(expectedReads),'report catalog');
  assert.deepEqual(sorted(new Set([...allowedActions,...allowedReads].map(([,v])=>v.module))),sorted(expectedModules),'visible module projection');
 });
}
test('employee roles cannot create another OWNER; sensitive employee and approval operations owner-only',()=>{
 assert.deepEqual(sorted(enums.employeeRole),sorted(words('ADMIN TIMBANG KASIR GUDANG AKUNTAN')));
 for(const name of words('v1_create_employee v1_reset_employee_password v1_set_employee v1_void_purchase capital_deposit approve_advance approve_settlement reverse_payment v1_close_period v1_reverse_expense'))assert.deepEqual(operations[name].roles,['OWNER'],name);
 assert.deepEqual(reads.employees.roles,['OWNER']);
 assert.equal(allActions.length,41);assert.equal(allReads.length,44);
});
test('review baseline contains only six known roles and no duplicate role grants',()=>{
 for(const def of [...Object.values(operations),...Object.values(reads)]){
  assert.ok(def.roles.every(role=>Object.hasOwn(roles,role)));
  assert.equal(new Set(def.roles).size,def.roles.length);
 }
});
