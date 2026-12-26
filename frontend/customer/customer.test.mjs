import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {buildCreate,buildEdit,buildStatus,createApi,retryKeys,formatRupiah,validId,validMoney,loadVillageCatalog} from './client.mjs';
import {createPreviewServer} from './preview.mjs';
import {parseCreate} from '../../backend/src/unified-create.js';
import {parseEdit} from '../../backend/src/unified-edit.js';
import {parseStatus} from '../../backend/src/partner-status.js';
const version='9007199254740993',id='9007199254740995';
const original={id,version,kind:'PENGUMPUL',name:'Mitra Contoh',villageId:'2',creditLimit:version,hasPhone:true,hasBankAccount:true,active:true};
const fields={kind:'PENGUMPUL',name:' Mitra Contoh ',villageId:'2',creditLimit:version,phone:'',bankAccount:''};

test('exact bigint IDs and rupiah never lose precision',()=>{
 assert.equal(validId(id),true);assert.equal(validId('9223372036854775808'),false);
 assert.equal(validMoney(version),true);assert.equal(validMoney('1.000'),false);
 assert.equal(formatRupiah(version),'Rp 9.007.199.254.740.993');
});
test('create uses verified API validator and optional village/contact fields',()=>{
 const payload=buildCreate(fields),parsed=parseCreate(payload,randomUUID());
 assert.equal(parsed.creditLimit,version);assert.equal(parsed.name,'Mitra Contoh');assert.equal(parsed.phone,null);
 assert.equal(buildCreate({...fields,kind:'PETANI'}).creditLimit,'0');
 assert.throws(()=>buildCreate({...fields,creditLimit:'1.000'}));
 assert.throws(()=>buildCreate({...fields,villageId:'0'}));
});
test('edit omits unchanged contacts, explicit clear is null, kind never changes',()=>{
 const payload=buildEdit(original,{...fields,name:'Mitra Baru',phoneMode:'keep',bankAccountMode:'clear'});
 assert.deepEqual(payload,{expectedVersion:version,name:'Mitra Baru',bankAccount:null});
 assert.deepEqual(parseEdit(payload,randomUUID()).patch,{name:'Mitra Baru',bankAccount:null});
 assert.throws(()=>buildEdit(original,{...fields,phoneMode:'replace',phone:''}));
 assert.throws(()=>buildEdit(original,fields),/Tidak ada perubahan/);
});
test('status uses latest exact version and boolean',()=>{
 const payload=buildStatus(original);assert.deepEqual(payload,{expectedVersion:version,active:false});
 assert.equal(parseStatus(payload,randomUUID()).version,version);
});
test('retry key retained for exact operation and payload until reset',()=>{
 let i=0;const keys=retryKeys(()=>String(++i));
 const a=keys.forPayload('POST','/api/v1/partners',{name:'A'});
 assert.equal(keys.forPayload('POST','/api/v1/partners',{name:'A'}),a);
 assert.notEqual(keys.forPayload('POST','/api/v1/partners',{name:'B'}),a);
 assert.notEqual(keys.forPayload('PATCH','/api/v1/partners/1',{name:'A'}),a);
 keys.clear();assert.notEqual(keys.forPayload('POST','/api/v1/partners',{name:'A'}),a);
});
async function preview(t){
 const server=createPreviewServer();server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
 const base='http://127.0.0.1:'+server.address().port,seen=[];
 const api=createApi((path,options)=>{seen.push({path,options});return fetch(base+path,options);});
 return {api,base,seen};
}
test('preview is isolated, no auth then demo session and logout revoke',async t=>{
 const {api,seen}=await preview(t);
 assert.equal(await api.previewInfo(),true);
 await assert.rejects(api.list(),{status:401});
 assert.equal(seen.at(-1).options.headers.Authorization,undefined);
 assert.equal((await api.demoLogin()).role,'ADMIN');
 assert.equal((await api.list({limit:10,offset:0})).page.hasMore,true);
 assert.match(seen.at(-1).options.headers.Authorization,/^Bearer [0-9a-f]{64}$/);
 await api.logout();await assert.rejects(api.list(),{status:401});
 assert.equal(seen.at(-1).options.headers.Authorization,undefined);
});
test('preview client lifecycle create/read/replay/conflict/edit/status and protected obligation',async t=>{
 const {api}=await preview(t);await api.demoLogin();
 const catalog=await loadVillageCatalog(api);
 const selected=catalog.find(v=>v.name==='Marlasi');assert.equal(selected.id,'1');
 const payload=buildCreate({...fields,name:'Mitra Test Browser',villageId:selected.id}),key=randomUUID();
 const first=await api.create(payload,key);
 assert.equal(first.replayed,false);assert.equal((await api.create(payload,key)).data.id,first.data.id);
 await assert.rejects(api.create({...payload,name:'Nama lain'},key),{code:'REQUEST_CONFLICT'});
 const p=(await api.profile(first.data.id)).data;
 assert.equal(p.creditLimit,version);assert.ok(!('phone' in p));
 const changed=buildEdit(p,{...fields,name:'Mitra Test Diubah',villageId:'1'});
 const edit=await api.edit(p.id,changed,randomUUID());
 assert.equal(edit.data.name,'Mitra Test Diubah');
 await assert.rejects(api.edit(p.id,changed,randomUUID()),{code:'STALE_VERSION'});
 const detail=(await api.detail(p.id)).data;assert.equal(detail.name,'Mitra Test Diubah');
 const snapshot=(await api.status(p.id)).data;
 const off=await api.setStatus(p.id,buildStatus(snapshot),randomUUID());assert.equal(off.data.active,false);
 const s=(await api.status(p.id)).data;
 assert.equal((await api.setStatus(p.id,buildStatus(s),randomUUID())).data.active,true);
 const blocked=(await api.status('2')).data;
 await assert.rejects(api.setStatus('2',buildStatus(blocked),randomUUID()),{code:'OPEN_OBLIGATIONS'});
 assert.equal((await api.status('2')).data.active,true);
 assert.equal((await api.list({q:'Mitra Test Diubah',active:'true'})).data[0].id,p.id);
});
test('real login client sends same-origin auth request and rejects/logs out unauthorized role',async()=>{
 const calls=[];
 const api=createApi(async(path,options)=>{
  calls.push({path,options});
  if(path==='/api/v1/auth/login')return Response.json({ok:true,token:'fixture-session',user:{role:'KASIR'}});
  if(path==='/api/v1/auth/logout')return Response.json({ok:true});
  return Response.json({ok:false,error:{code:'UNAUTHORIZED'}},{status:401});
 });
 await assert.rejects(api.login('fixture','not-a-real-password'),{code:'FORBIDDEN'});
 assert.equal(calls[0].path,'/api/v1/auth/login');assert.equal(calls[0].options.headers.Authorization,undefined);
 assert.equal(calls[1].path,'/api/v1/auth/logout');assert.equal(calls[1].options.headers.Authorization,'Bearer fixture-session');
 await assert.rejects(api.list(),{status:401});assert.equal(calls.at(-1).options.headers.Authorization,undefined);
});

test('village catalog requires session, exposes names and exact IDs only, supports search',async t=>{
 const {api}=await preview(t);
 await assert.rejects(api.villages(),{status:401});
 await api.demoLogin();
 const catalog=await loadVillageCatalog(api);
 assert.deepEqual(catalog.map(v=>v.name),['Batu Goyang','Kompani','Marlasi']);
 assert.deepEqual((await api.villages({q:'kompani'})).data,[{id:'2',name:'Kompani',island:'Aru'}]);
 await api.logout();await assert.rejects(api.villages(),{status:401});
});
test('village pagination preserves exact IDs, rejects broken or duplicate pages',async()=>{
 const first=Array.from({length:100},(_,i)=>({id:String(9007199254740993n+BigInt(i)),name:'Desa '+i,island:'Aru'}));
 const last={id:'9223372036854775807',name:'Akhir',island:'Aru'};
 const api={villages:async({offset,limit})=>({data:offset?[last]:first,page:{limit,offset,hasMore:!offset}})};
 const catalog=await loadVillageCatalog(api);
 assert.equal(catalog.length,101);assert.equal(catalog[0].id,last.id);
 await assert.rejects(loadVillageCatalog({villages:async({offset,limit})=>({data:offset?[first[0]]:first,page:{limit,offset,hasMore:!offset}})}),{code:'INVALID_RESPONSE'});
 await assert.rejects(loadVillageCatalog({villages:async()=>({data:[],page:{limit:100,offset:0,hasMore:true}})}),{code:'INVALID_RESPONSE'});
});

test('manual review mode is explicit, never inferred from demo or unavailable health',async t=>{
 const {api}=await preview(t);
 assert.equal(await api.reviewInfo(),false);
 for(const [mode,expected] of [['unified-customer-review',true],['unified-customer-candidate',false]]){
  const client=createApi(async(path,options)=>{
   assert.equal(path,'/api/v1/health');assert.equal(options.headers.Authorization,undefined);
   return new Response(JSON.stringify({ok:true,mode}),{status:200,headers:{'content-type':'application/json'}});
  });
  assert.equal(await client.reviewInfo(),expected);
 }
 assert.equal(await createApi(async()=>{throw Error('offline');}).reviewInfo(),false);
});

test('operational scope detected only for valid explicit sandbox health mode',async()=>{
 for(const [mode,scopeTag,expected] of [
  ['unified-customer-operational','MS-AUDIT-123456abcdef','MS-AUDIT-123456abcdef'],
  ['unified-customer-operational','invalid',null],
  ['unified-customer-candidate','MS-AUDIT-123456abcdef',null]
 ]){
  const api=createApi(async()=>new Response(JSON.stringify({ok:true,mode,scopeTag}),{status:200,headers:{'content-type':'application/json'}}));
  assert.equal(await api.operationalInfo(),expected);
 }
});
