import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyCustomerBrowser} from '../src/verify-customer-browser.js';
test('live browser verifier rejects untrusted origin or non-synthetic namespace before browser launch',async()=>{
 const safe={base:'http://127.0.0.1:12345/api/v1',tag:'MS-AUDIT-abcdef123456',village:'1',otherVillage:'2',users:Object.fromEntries(['OWNER','ADMIN','KASIR'].map(x=>[x,{username:'test_ms_fixture_'+x.toLowerCase()}]))};
 for(const delta of [{base:'https://127.0.0.1:12345/api/v1'},{base:'http://localhost:12345/api/v1'},{base:'http://127.0.0.1:12345/api/v1/extra'},{tag:'Actual customer'},{users:{...safe.users,OWNER:{username:'owner'}}}]){
   await assert.rejects(verifyCustomerBrowser({...safe,...delta}),/BROWSER_TARGET/);
 }
});
