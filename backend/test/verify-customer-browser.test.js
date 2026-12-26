import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyCustomerBrowser} from '../src/verify-customer-browser.js';
test('live browser verifier rejects untrusted origin or non-synthetic namespace before browser launch',async()=>{
 const safe={base:'http://127.0.0.1:12345/api/v1',tag:'MS-AUDIT-abcdef123456',village:'1',otherVillage:'2',users:Object.fromEntries(['OWNER','ADMIN','KASIR'].map(x=>[x,{username:'test_ms_fixture_'+x.toLowerCase()}]))};
 for(const delta of [{base:'https://127.0.0.1:12345/api/v1'},{base:'http://localhost:12345/api/v1'},{base:'http://127.0.0.1:12345/api/v1/extra'},{tag:'Actual customer'},{users:{...safe.users,OWNER:{username:'owner'}}}]){
   await assert.rejects(verifyCustomerBrowser({...safe,...delta}),/BROWSER_TARGET/);
 }
});

import {assertCustomerSession} from '../../frontend/customer/browser-tools.mjs';
test('browser session checks mobile-hidden role by exact DOM value, without requiring label visibility',async()=>{
 const calls=[];
 const page={
  locator(selector){return {waitFor:async options=>calls.push([selector,options.state])};},
  async waitForFunction(fn,role){calls.push(['role DOM',role]);const previous=globalThis.document;try{
   globalThis.document={getElementById:id=>id==='account-role'?{textContent:'ADMIN'}:null};
   assert.equal(fn(role),true);assert.equal(fn('KASIR'),false);
  }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}}
 };
 await assertCustomerSession(page,'ADMIN');
 assert.deepEqual(calls,[['#workspace','visible'],['#login','hidden'],['role DOM','ADMIN']]);
});

test('unified browser audit cannot run without database checkpoint verifier',async()=>{
 const args={base:'http://127.0.0.1:12345/api/v1',tag:'MS-AUDIT-abcdef123456',village:'1',otherVillage:'2',users:Object.fromEntries(['OWNER','ADMIN','KASIR'].map(x=>[x,{username:'test_ms_fixture_'+x.toLowerCase()}])),stage:'3A.5C.4A.8'};
 await assert.rejects(verifyCustomerBrowser(args),/BROWSER_TARGET/);
});
