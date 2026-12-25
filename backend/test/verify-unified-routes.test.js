import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyUnifiedRoutes} from '../src/verify-unified-routes.js';

const sessionByRole=Object.fromEntries(['OWNER','ADMIN','KASIR','TIMBANG','GUDANG','AKUNTAN'].map(role=>[role,'fixture-'+role]));
const base={tag:'MS-AUDIT-012345abcdef',village:'1',anchor:'2',sessionByRole};

test('unified audit supplemental HTTP checks refuse fixtures outside parent cleanup namespace',async()=>{
 let calls=0;
 const request=async()=>{calls++;};
 for(const invalid of [{tag:'Other Partner'},{village:'0'},{anchor:'x'},{sessionByRole:{...sessionByRole,ADMIN:sessionByRole.OWNER}},{sessionByRole:{...sessionByRole,KASIR:undefined}}]){
  await assert.rejects(verifyUnifiedRoutes({...base,...invalid,request}),e=>['UNIFIED_FIXTURE_NAMESPACE','UNIFIED_SESSION_FIXTURES'].includes(e.auditLabel));
 }
 assert.equal(calls,0);
});

test('unified audit first checks every read and mutation route for anonymous and four denied roles',async()=>{
 const calls=[];
 const stop=Error('end of preflight simulation');
 const request=async(path,expected,options)=>{
  if(path==='/auth/me')throw stop;
  calls.push({path,expected,...options});
 };
 await assert.rejects(verifyUnifiedRoutes({...base,request}),e=>e===stop);
 assert.equal(calls.length,35);
 for(const token of [null,sessionByRole.KASIR,sessionByRole.TIMBANG,sessionByRole.GUDANG,sessionByRole.AKUNTAN]){
  const selected=calls.filter(c=>c.token===token);
  assert.equal(selected.length,7);
  assert.ok(selected.every(c=>c.expected===(token===null?401:403)));
  for(const c of selected.filter(c=>c.body?.name))assert.ok(c.body.name.startsWith(base.tag+' '));
  assert.deepEqual(selected.map(c=>c.method+' '+c.path),[
   'GET /partners','POST /partners','GET /partners/2','PATCH /partners/2',
   'GET /partners/2/profile','GET /partners/2/status','PATCH /partners/2/status'
  ]);
 }
});
