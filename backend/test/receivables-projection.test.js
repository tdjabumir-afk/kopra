import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptReceivables} from '../src/receivables-projection.js';
test('summary preserves exact amounts',()=>{
 const data={creditLimit:'9007199254740993',disbursed:'5',repaid:'1',outstanding:'4',pending:'2',availableLimit:'9007199254740987'};
 assert.deepEqual(adaptReceivables({kind:'summary'},{applicable:true,data}),{applicable:true,data});
 assert.throws(()=>adaptReceivables({kind:'summary'},{applicable:true,data:{...data,creditLimit:9007199254740993}}));
});
test('aging preserves all buckets',()=>{
 const data={currentAmount:'1',overdue1To30:'2',overdue31To60:'3',overdue61To90:'4',overdueOver90:'5',outstanding:'15'};
 assert.deepEqual(adaptReceivables({kind:'aging'},{applicable:true,data}),{applicable:true,data});
});
test('noncollector has no balance',()=>assert.deepEqual(adaptReceivables({kind:'summary'},{applicable:false}),{applicable:false}));
test('card lookahead and exact running balance',()=>{
 const data=['1','2','3'].map(id=>({id,advanceId:'9007199254740993',kind:'DISBURSE',reference:null,createdAt:'2026-12-26T00:00:00Z',amount:'1',runningBalance:id}));
 const req={kind:'card',limit:2,offset:0};
 assert.deepEqual(adaptReceivables(req,{applicable:true,data}),{applicable:true,data:data.slice(0,2),pagination:{limit:2,offset:0,hasMore:true}});
 assert.equal(adaptReceivables(req,{applicable:true,data:[]}).pagination.hasMore,false);
 assert.throws(()=>adaptReceivables(req,{applicable:true,data:[...data,...data]}));
});
