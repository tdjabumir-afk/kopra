import test from 'node:test';
import assert from 'node:assert/strict';
import * as audit from '../src/build-v1/audit-scenario.js';
import {operations} from '../src/build-v1/catalog.js';
import {reads} from '../src/build-v1/read-catalog.js';
function fixture({loginFails=false,more=false}={}) {
 const calls=[];
 const api={
  async request(path,opts={}){calls.push(path);if(path==='health')return {mode:'sandbox-v1-build'};if(path==='workbench')return {user:{role:'OWNER'},operations,reads};if(path==='auth/logout')return {ok:true};throw Error('unexpected request');},
  async login(){calls.push('login');if(loginFails)throw Object.assign(Error('not authorized'),{code:'HTTP_STATUS_401'});return {token:'mock-token'};},
  async read(token,report){assert.equal(token,'mock-token');calls.push(report);const data=report==='suppliers'?[{id:'42',code:'A',name:'PRIVATE CUSTOMER',kind:'PETANI',active:'true'}]:report==='employees'?[{username:'owner',role_code:'OWNER'}]:report==='warehouses'?[{id:'1',code:'GDG-001'}]:report==='dashboard'?[{cash_balance:'0',bank_balance:'0',stock_grams:'0',stock_value:'0',kulakan_outstanding:'0',purchase_payable:'0',sale_receivable:'0'}]:[];return {data,hasMore:report==='suppliers'&&more};},
  async op(){assert.fail('preflight must not call operations');}
 };return {api,calls};
}
test('read-only preflight reports supplier blocker without exposing customer fields or making financial writes',async()=>{
 const {api,calls}=fixture();const result=await audit.inspectAudit('test-password-123',{api});
 assert.equal(result.fresh,false);assert.deepEqual(result.blockers,['NOT_EMPTY_SUPPLIERS']);assert.equal(result.counts.suppliers.returned,1);assert.equal(result.counts.purchases.returned,0);assert.ok(!JSON.stringify(result).includes('PRIVATE CUSTOMER'));assert.ok(!JSON.stringify(result).includes('mock-token'));assert.equal(calls.at(-1),'auth/logout');
});
test('preflight labels Owner authentication failure before reading reports',async()=>{
 const {api,calls}=fixture({loginFails:true});await assert.rejects(audit.inspectAudit('test-password-123',{api}),{code:'OWNER_LOGIN_HTTP_STATUS_401'});assert.deepEqual(calls,['health','login']);
});
test('paginated supplier report remains blocked and count is not claimed as a total',async()=>{
 const {api}=fixture({more:true});const result=await audit.inspectAudit('test-password-123',{api});assert.equal(result.fresh,false);assert.equal(result.counts.suppliers.hasMore,true);assert.ok(result.blockers.includes('NOT_EMPTY_SUPPLIERS'));
});
test('default guard still refuses one existing partner',async()=>{
 const {api}=fixture();await assert.rejects(audit.assertFresh(api,{token:'mock-token'}),{code:'NOT_EMPTY_SUPPLIERS'});
});
test('explicit exact test partner ID permits the otherwise empty fixture',async()=>{
 const {api}=fixture();assert.equal(await audit.assertFresh(api,{token:'mock-token'},{preserveTestPartnerId:'42'}),'1');
});
test('wrong or paginated test partner is refused',async()=>{
 await assert.rejects(audit.assertFresh(fixture().api,{token:'mock-token'},{preserveTestPartnerId:'43'}),{code:'PRESERVED_PARTNER_MISMATCH'});
 await assert.rejects(audit.assertFresh(fixture({more:true}).api,{token:'mock-token'},{preserveTestPartnerId:'42'}),{code:'PRESERVED_PARTNER_MISMATCH'});
});
test('preserving the exact test partner cannot bypass a nonempty transaction gate',async()=>{
 const {api}=fixture();const original=api.read;
 api.read=async(token,report)=>report==='purchases'?{data:[{id:'99'}],hasMore:false}:original(token,report);
 await assert.rejects(audit.assertFresh(api,{token:'mock-token'},{preserveTestPartnerId:'42'}),{code:'NOT_EMPTY_PURCHASES'});
});
