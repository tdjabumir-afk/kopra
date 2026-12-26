import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parseUnifiedAuditInput} from '../src/unified-customer-audit-config.js';
const credentials={admin:'local-admin',read:'local-read',create:'local-create',edit:'local-edit',status:'local-status',auth:'local-auth'};
test('unified audit only supplies exact sandbox configs and separate local administrator credential',()=>{
 const r=parseUnifiedAuditInput(JSON.stringify(credentials));
 assert.equal(r.adminSecret,credentials.admin);
 assert.deepEqual(Object.keys(r.configs),['read','create','edit','status','auth']);
 for(const [key,suffix] of Object.entries({read:'master_read',create:'master_create',edit:'master_edit',status:'master_status',auth:'auth'})){
  assert.equal(r.configs[key].candidate,'3A.5C.4A.7');
  assert.deepEqual(r.configs[key].db,{host:'127.0.0.1',port:5434,database:'kopra_test_3a5b_20261226',user:'kopra_test_3a5b_20261226_'+suffix,password:credentials[key]});
 }
});
test('unified audit rejects malformed, missing or injected configuration without echoing secrets',()=>{
 for(const raw of ['not json','null',JSON.stringify({...credentials,admin:''}),JSON.stringify({...credentials,auth:0}),JSON.stringify({...credentials,host:'external'}),JSON.stringify({...credentials,admin:undefined})]){
  assert.throws(()=>parseUnifiedAuditInput(raw),e=>e.message==='INVALID_RUNTIME_INPUT');
 }
});
test('unified audit CLI stops before opening database on invalid input and does not echo secret',()=>{
 const cli=fileURLToPath(new URL('../src/verify-master-security.js',import.meta.url));
 const r=spawnSync(process.execPath,[cli,'--unified-candidate'],{input:'{"admin":"SECRET-DONT-ECHO"}',encoding:'utf8',timeout:5000});
 assert.equal(r.status,1);
 assert.match(r.stderr,/3A\.5C\.4A\.7 input \[INVALID_RUNTIME_INPUT\]/);
 assert.ok(!r.stderr.includes('SECRET-DONT-ECHO'));
});

test('unified browser CLI rejects invalid input before browser or database',()=>{
 const cli=fileURLToPath(new URL('../src/verify-master-security.js',import.meta.url));
 const r=spawnSync(process.execPath,[cli,'--unified-candidate-browser'],{input:'{"admin":"SECRET-DONT-ECHO"}',encoding:'utf8',timeout:5000});
 assert.equal(r.status,1);
 assert.match(r.stderr,/3A\.5C\.4A\.8 input \[INVALID_RUNTIME_INPUT\]/);
 assert.ok(!r.stderr.includes('SECRET-DONT-ECHO'));
});
