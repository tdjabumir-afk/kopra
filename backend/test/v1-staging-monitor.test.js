import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectFinance} from '../src/build-v1/monitor-staging.js';
import {expectedAudit} from '../src/build-v1/simulation-staging.js';
const names=['BANK','BERAT_STOK','KARTU_PIUTANG','KAS','NERACA','NILAI_STOK','PIUTANG_KULAKAN','PIUTANG_PEMBELI','UTANG_PEMBELIAN'];
const e=expectedAudit();
const mock=({mode='staging-v1-build',difference='0',credit='5',cash=e.cash}={})=>{
 const calls=[];
 return {calls,api:{
  request:async(path,opt)=>{calls.push([path,opt?.method??'GET']);return {mode}},
  login:async()=>{calls.push(['login','POST']);return {user:{role:'OWNER'},token:'test'}},
  read:async(_,name)=>{calls.push([name,'GET']);const data={
   reconciliation:names.map(check_name=>({check_name,difference})),
   'trial-balance':[{debit:'5',credit}],
   dashboard:[{cash_balance:cash,bank_balance:e.bank,stock_grams:e.stockGrams,stock_value:e.stockValue,kulakan_outstanding:e.advance,purchase_payable:e.payable,sale_receivable:e.receivable}],
   'dashboard-monthly':[{revenue:e.sale,profit:e.profit}]
  };return {data:data[name],hasMore:false};}
 }};
};
test('monitor fixed staging identity, read reports only and logout',async()=>{
 const {api,calls}=mock();const r=await inspectFinance('abc',api);assert.equal(r.reconciliation,9);assert.equal(r.productionReady,false);
 assert.deepEqual(calls.filter(c=>c[1]==='POST').map(c=>c[0]),['login','auth/logout']);
 const bad=mock({mode:'sandbox-v1-build'});await assert.rejects(inspectFinance('abc',bad.api),{code:'WRONG_HTTP_MODE'});assert.equal(bad.calls.length,1);
});
test('monitor stops on reconciliation, balance or fixture drift, logs out',async()=>{
 for(const [options,code] of [[{difference:'1'},'RECONCILIATION_FAILED'],[{credit:'4'},'TRIAL_BALANCE_UNBALANCED'],[{cash:'1'},'STAGING_FIXTURE_CHANGED']]){
  const m=mock(options);await assert.rejects(inspectFinance('abc',m.api),{code});assert.equal(m.calls.at(-1)[0],'auth/logout');
 }
});
test('12H preflight checks only proposed production targets and never starts or connects',async()=>{
 const {readFileSync}=await import('node:fs');
 const p=readFileSync(new URL('../../scripts/check-kopra-v1-production-target.ps1',import.meta.url),'utf8');
 assert.match(p,/dbPort=5436; httpPort=3099/);assert.match(p,/GetActiveTcpListeners/);assert.match(p,/productionReady=\$false/);
 assert.doesNotMatch(p,/dbPort=5437|httpPort=3100|Invoke-RestMethod|pg_ctl.*start|New-Item|Stop-Process|Remove-Item|CREATE DATABASE/);
});
