// Live candidate checks called only by the synthetic audit harness.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {buildCreate,buildEdit,loadVillageCatalog} from '../../frontend/customer/client.mjs';
export async function verifyCustomerCatalog({request,tag,village,otherVillage,sessionByRole,base}){
 const origin=base.replace(/\/api\/v1$/,'');
 const index=await fetch(origin+'/',{redirect:'error'});assert.equal(index.status,200);assert.match(await index.text(),/Kopra Terpadu/i);
 assert.match(index.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 for(const path of ['/app.mjs','/client.mjs','/style.css'])assert.equal((await fetch(origin+path)).status,200);
 await request('/villages',401);
 for(const role of ['KASIR','TIMBANG','GUDANG','AKUNTAN'])await request('/villages',403,{token:sessionByRole[role]});
 await request('/villages',405,{method:'POST',token:sessionByRole.OWNER});
 for(const q of ['limit=0','limit=101','offset=-1','q=a&q=b','unexpected=1'])await request('/villages?'+q,400,{token:sessionByRole.OWNER});
 const query='q='+encodeURIComponent(tag)+'&limit=1&offset=0';
 const owner=sessionByRole.OWNER,admin=sessionByRole.ADMIN;
 const first=await request('/villages?'+query,200,{token:owner});
 assert.deepEqual(first.data,[{id:village,name:tag+' Desa A',island:'Aru'}]);assert.equal(first.page.hasMore,true);
 const second=await request('/villages?q='+encodeURIComponent(tag)+'&limit=1&offset=1',200,{token:admin});
 assert.deepEqual(second.data,[{id:otherVillage,name:tag+' Desa B',island:'Aru'}]);assert.equal(second.page.hasMore,false);
 const catalog=await loadVillageCatalog({villages:({limit,offset})=>request('/villages?limit='+limit+'&offset='+offset,200,{token:owner})});
 const selected=catalog.find(v=>v.name===tag+' Desa A'),next=catalog.find(v=>v.name===tag+' Desa B');
 assert.equal(selected.id,village);assert.equal(next.id,otherVillage);
 const payload=buildCreate({kind:'PETANI',name:tag+' UI Catalog',villageId:selected.id,creditLimit:'0',phone:'',bankAccount:''});
 const create=await request('/partners',201,{method:'POST',token:owner,key:randomUUID(),body:payload});
 const id=create.data.id,detail=(await request('/partners/'+id,200,{token:owner})).data;
 assert.equal(detail.villageId,village);assert.equal(detail.village,selected.name);
 const profile=(await request('/partners/'+id+'/profile',200,{token:admin})).data;
 const patch=buildEdit(profile,{...payload,villageId:next.id,phoneMode:'keep',bankAccountMode:'keep'});
 await request('/partners/'+id,200,{method:'PATCH',token:admin,key:randomUUID(),body:patch});
 const changed=(await request('/partners/'+id,200,{token:owner})).data;
 assert.equal(changed.villageId,otherVillage);assert.equal(changed.village,next.name);
 assert.equal((await fetch(origin+'/preview/info')).status,404);
 console.log('PASS: PostgreSQL village catalog HTTP, role gates, same-origin UI assets and selected name/ID create/edit round trip');
}
