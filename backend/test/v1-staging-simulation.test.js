import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {expectedAudit,makeStagingClient,assertFresh,runStagingSimulation,previousWitMonth} from '../src/build-v1/simulation-staging.js';
import {operations} from '../src/build-v1/catalog.js';
import {reads} from '../src/build-v1/read-catalog.js';

const mockFresh=({existing=false,mode='staging-v1-build'}={})=>{
 const calls=[];
 const api={request:async(path,options)=>{calls.push(path);if(path==='health')return {mode};if(path==='workbench'&&options?.expect?.[0]===401)return {status:401};return {user:{role:'OWNER'},operations,reads};},
 login:async()=>({token:'test',user:{role:'OWNER'}}),
 read:async(_,report)=>({hasMore:false,data:report==='employees'?[{username:'owner',role_code:'OWNER'}]:report==='warehouses'?[{code:'GDG-001',id:'1'}]:report==='dashboard'?[Object.fromEntries(['cash_balance','bank_balance','stock_grams','stock_value','kulakan_outstanding','purchase_payable','sale_receivable'].map(k=>[k,'0']))]:report==='reconciliation'?Array.from({length:9},()=>({difference:'0'})):existing&&report==='purchases'?[{id:'2'}]:[]}),
 op:async()=>{throw Error('unexpected business write')}};
 return {api,calls};
};
test('fixed staging HTTP URL; redirect rejected; wrong target stops before login',async()=>{
 const calls=[];const api=makeStagingClient(async(url,options)=>{calls.push([url,options]);return {status:200,json:async()=>({ok:true,mode:'sandbox-v1-build'})}});
 await assert.rejects(runStagingSimulation('abc',{api}),{code:'WRONG_HTTP_MODE'});
 assert.equal(calls.length,1);assert.equal(calls[0][0],'http://127.0.0.1:3100/api/v1/health');assert.equal(calls[0][1].redirect,'error');
});
test('fresh-only guard and permanent attempt marker gate precede all operations',async()=>{
 let gate=0;const existing=mockFresh({existing:true});
 await assert.rejects(runStagingSimulation('abc',{api:existing.api,beforeWrites:()=>{gate++}}),{code:'NOT_EMPTY_PURCHASES'});assert.equal(gate,0);
 const fresh=mockFresh();assert.equal(await assertFresh(fresh.api,{token:'test'}),'1');
 await assert.rejects(runStagingSimulation('abc',{api:fresh.api,beforeWrites:()=>{gate++;throw Error('marker exists')}}),/marker exists/);assert.equal(gate,1);
});
test('oracle balances inventory valuation, receivables, opening capital, profit and WIT close',()=>{
 const e=expectedAudit();assert.equal(e.stockGrams,'673000');assert.equal(e.profit,'392900');assert.equal(e.purchase,'9114000');
 assert.equal(BigInt(e.purchasePay)*10000n/1000n,BigInt(e.purchase));assert.equal(BigInt(e.salePay)*12000n/1000n,BigInt(e.sale));
 const assets=['cash','bank','stockValue','advance','receivable'].reduce((s,k)=>s+BigInt(e[k]),0n);
 assert.equal(assets,BigInt(e.payable)+12000000n+BigInt(e.profit));assert.equal(previousWitMonth(new Date('2026-12-31T15:00:00Z')),'2026-12-01');
});
test('Windows wrapper is scoped and prompts locally; launcher retains one-shot marker',()=>{
 const wrapper=readFileSync(new URL('../../scripts/run-kopra-v1-staging-simulation.ps1',import.meta.url),'utf8');
 const cli=readFileSync(new URL('../../scripts/run-kopra-v1-staging-simulation.mjs',import.meta.url),'utf8');
 assert.match(wrapper,/SIMULATE_STAGING_ONLY/);assert.match(wrapper,/AsSecureString/);assert.match(wrapper,/STAGING_POSTMASTER_MISMATCH/);assert.match(wrapper,/STAGING_PROCESS_MISMATCH/);
 assert.match(cli,/openSync\(lock,'wx'\)/);assert.doesNotMatch(cli,/unlink|rmSync/);
 assert.doesNotMatch(wrapper,/pg_ctl|Stop-Process|Remove-Item|5434|3098|5436|3099/);
});

function assertPgOptionsIsolation(source){
 const wrapper=source.replace(/\r\n/g,'\n');
 const strip=wrapper.indexOf("[Environment]::SetEnvironmentVariable('PGOPTIONS',$null,'Process')");
 const gate=wrapper.indexOf("throw 'EXISTING_RUNTIME_ENVIRONMENT'");
 const invoke=wrapper.indexOf("run-kopra-v1-staging-simulation.mjs");
 assert.ok(strip>0&&strip<gate&&gate<invoke);
 assert.ok(wrapper.includes("GetEnvironmentVariable('PGOPTIONS','Process')"));
 assert.ok(wrapper.includes("finally {\n    if ($isolatePgOptions) { [Environment]::SetEnvironmentVariable('PGOPTIONS',$savedPgOptions,'Process') }"));
 assert.ok(wrapper.includes("^(PG|NODE_OPTIONS$|NODE_PATH$|KOPRA_)"));
 assert.equal((wrapper.match(/SetEnvironmentVariable\(/g)||[]).length,2);
 assert.doesNotMatch(wrapper,/SetEnvironmentVariable\([^\n]*(?:'User'|'Machine')/);
}
test('only PGOPTIONS is temporarily isolated; environment gates remain on LF and Windows CRLF',()=>{
 const source=readFileSync(new URL('../../scripts/run-kopra-v1-staging-simulation.ps1',import.meta.url),'utf8').replace(/\r\n/g,'\n');
 assertPgOptionsIsolation(source);
 assertPgOptionsIsolation(source.replace(/\n/g,'\r\n'));
 assert.throws(()=>assertPgOptionsIsolation(source.replace("if ($isolatePgOptions) { [Environment]::SetEnvironmentVariable('PGOPTIONS',$savedPgOptions,'Process') }","if ($isolatePgOptions) {}")));
});
