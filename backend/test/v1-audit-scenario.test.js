import test from 'node:test';
import assert from 'node:assert/strict';
import {expectedAudit,previousWitMonth,makeAuditClient,assertFresh,runSynthetic} from '../src/build-v1/audit-scenario.js';
import {operations} from '../src/build-v1/catalog.js';
import {reads} from '../src/build-v1/read-catalog.js';
test('synthetic audit oracle is independently balanced and WIT month boundary is correct',()=>{
 const e=expectedAudit();assert.equal(BigInt(e.purchasePay)*10000n/1000n,BigInt(e.purchase));assert.equal(BigInt(e.salePay)*12000n/1000n,BigInt(e.sale));
 assert.equal(BigInt(e.stockValue),BigInt(e.purchase)-BigInt(e.saleCost)-65100n);
 const assets=['cash','bank','stockValue','advance','receivable'].reduce((sum,k)=>sum+BigInt(e[k]),0n);
 assert.equal(assets,BigInt(e.payable)+12000000n+BigInt(e.profit));assert.equal(e.profit,'392900');
 assert.equal(previousWitMonth(new Date('2026-12-31T15:00:00Z')),'2026-12-01');assert.equal(previousWitMonth(new Date('2026-12-31T14:59:59Z')),'2026-11-01');
});
test('audit HTTP client uses fixed loopback, rejects redirects, exact status and parameterized body',async()=>{
 const calls=[];const api=makeAuditClient(async(url,opts)=>{calls.push({url,opts});return {status:201,json:async()=>({ok:true,data:{id:'1'},replayed:false})};});
 const input={partner:'1',amount:'5',purpose:'SYNTHETIC',due:'2099-12-31'};
 await api.op('test-token','new_advance',input,'test-key');assert.equal(calls[0].url,'http://127.0.0.1:3098/api/v1/operations/new_advance');assert.equal(calls[0].opts.redirect,'error');assert.deepEqual(JSON.parse(calls[0].opts.body),input);assert.equal(calls[0].opts.headers['Idempotency-Key'],'test-key');
 assert.throws(()=>api.op('test','unknown',{}),{code:'INVALID_AUDIT_ACTION'});await assert.rejects(api.request('health'),{code:'HTTP_STATUS_201'});
});
test('synthetic audit rejects incorrect target and any previous fixtures before writing',async()=>{
 let calls=0;const api={request:async path=>{calls++;return {mode:'production'}},login:async()=>{throw Error('Unexpected login')}};
 await assert.rejects(runSynthetic('synthetic-password',{api}),{code:'WRONG_HTTP_MODE'});assert.equal(calls,1);
 const freshApi={request:async path=>path==='health'?{mode:'sandbox-v1-build'}:{user:{role:'OWNER'},operations,reads},read:async(_,report)=>({data:report==='purchases'?[{id:'1'}]:[],hasMore:false})};
 await assert.rejects(assertFresh(freshApi,{token:'mock'}),{code:'NOT_EMPTY_PURCHASES'});
});
