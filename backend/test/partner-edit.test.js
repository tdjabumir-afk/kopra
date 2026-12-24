import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {editConfig,parseEdit,editPartner,getProfile,checkEditDatabase,buildEditServer,editDatabase} from '../src/partner-edit.js';
const cfg=editConfig({writePassword:'a'.repeat(24),authPassword:'b'.repeat(24)});
const key=randomUUID(),id='9007199254740993',input={expectedVersion:'1',name:'Test Alpha',creditLimit:'9007199254740994',phone:null};
function pool({bad=false,fail,replay=false,missing=false}={}){
 const calls=[];const data={id,code:'PGL-00001',name:'Test Alpha',kind:'PENGUMPUL',villageId:'2',active:true,creditLimit:'9007199254740994',createdAt:'2026-12-25T00:00:00Z',version:'2',hasPhone:false,hasBankAccount:true,phone:'hidden'};
 const c={async query(s,args){calls.push([s,args]);if(s.startsWith('SELECT current_database'))return {rows:[{db:editDatabase,role:cfg.db.user,session_role:cfg.db.user,port:5434,host:'127.0.0.1/32',version:180000,ro:calls.at(-2)[0].includes('READ WRITE')?'off':'on',migrations:[1,2,3,4,5,6,7,8,9,bad?11:10],passed:true}]};if(s.startsWith('SELECT kopra.master_edit_partner')){if(fail)throw Object.assign(Error('hidden SQL state'),{code:fail});return {rows:[{result:{replayed:replay,changed:true,data}}]}}if(s.startsWith('SELECT kopra.master_edit_snapshot')){assert.deepEqual(args,['3',id]);return {rows:[{data:missing?null:data}]}};return {rows:[]}},release(discard){calls.push(['release',discard])}};
 return {calls,async connect(){return c}};
}
test('candidate config hard-coded and distinct strong credentials',()=>{assert.equal(cfg.db.port,5434);assert.equal(cfg.db.database,editDatabase);assert.throws(()=>editConfig({writePassword:'abc',authPassword:'xyz'}));assert.throws(()=>editConfig({writePassword:'a'.repeat(24),authPassword:'a'.repeat(24)}))});
test('strict patch, exact bigint, omitted vs null fields',()=>{const p=parseEdit(input,key);assert.deepEqual(p.patch,{name:'Test Alpha',phone:null,creditLimit:'9007199254740994'});assert.equal(p.version,'1');for(const b of [{...input,actorId:'1'},{...input,code:'PGL-1'},{...input,kind:'PETANI'},{...input,active:false},{...input,creditLimit:15},{...input,creditLimit:'9223372036854775808'},{...input,expectedVersion:'0'},{...input,villageId:'0'},{...input,name:'a\nb'},{...input,name:' '},{...input,phone:123},{expectedVersion:'1'},null])assert.throws(()=>parseEdit(b,key));assert.throws(()=>parseEdit(input,'bad'))});
test('startup exact versions and read-only',async()=>{await checkEditDatabase(pool(),cfg);await assert.rejects(()=>checkEditDatabase(pool({bad:true}),cfg))});
test('snapshot allowlist and missing 404 input',async()=>{const r=await getProfile(pool(),cfg,'3',id);assert.equal(r.version,'2');assert.equal(r.phone,undefined);assert.equal(await getProfile(pool({missing:true}),cfg,'3',id),null)});
test('write transaction binds actor, id, version and patch, returns allowlist',async()=>{const p=pool(),parsed=parseEdit(input,key),r=await editPartner(p,cfg,'3',id,parsed);assert.equal(r.data.id,id);assert.equal(r.data.phone,undefined);assert.deepEqual(p.calls[2][1],['3',id,key,'1',JSON.stringify(parsed.patch)]);assert.equal(p.calls[3][0],'COMMIT');assert.equal(p.calls[4][0],'release')});
test('rollback on gate failure or stale conflict',async()=>{for(const p of [pool({bad:true}),pool({fail:'40001'})]){await assert.rejects(()=>editPartner(p,cfg,'3',id,parseEdit(input,key)));assert.equal(p.calls.at(-2)[0],'ROLLBACK');assert.equal(p.calls.at(-1)[0],'release')}});
async function http(opts,fn){const p=pool(opts),auth={async session(h){if(!h)throw Object.assign(Error(),{status:401});return {id:'3',role:h==='Bearer owner'?'OWNER':h==='Bearer admin'?'ADMIN':'KASIR'}}};const s=buildEditServer(p,cfg,auth);await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));try{await fn(async({method='PATCH',token='owner',body=input,k=key,path='/partners/'+id}={})=>{const h={'Content-Type':'application/json','Idempotency-Key':k};if(token)h.Authorization='Bearer '+token;const r=await fetch('http://127.0.0.1:'+s.address().port+'/api/v1'+path,{method,headers:h,body:method==='PATCH'?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()}})}finally{await new Promise(resolve=>s.close(resolve))}}
test('HTTP role checks, GET snapshot and PATCH only',async()=>http({},async rq=>{assert.equal((await rq()).status,200);assert.equal((await rq({token:'admin'})).status,200);assert.equal((await rq({method:'GET'})).status,200);assert.equal((await rq({token:null})).status,401);assert.equal((await rq({token:'cashier'})).status,403);assert.equal((await rq({method:'DELETE'})).status,405);assert.equal((await rq({path:'/reports'})).status,404);assert.equal((await rq({k:'invalid'})).status,400)}));
test('HTTP conflict, missing, credit/FK and unexpected errors sanitized',async()=>{for(const [opts,status] of [[{replay:true},200],[{fail:'23505'},409],[{fail:'40001'},409],[{fail:'55000'},409],[{fail:'P0002'},404],[{fail:'23514'},400],[{fail:'23503'},400],[{fail:'XX000'},503]])await http(opts,async rq=>{const r=await rq();assert.equal(r.status,status);assert.ok(!JSON.stringify(r.data).includes('hidden SQL state'))})});

import {createAuth,hashPassword} from '../src/auth.js';
test('real auth login with synthetic credentials and subsequent authenticated snapshot',async()=>{
 const username='test_me_01abcdef2345_owner',password='a'.repeat(48),hash=await hashPassword(password);
 const auth=createAuth(async name=>name===username?{id:'3',username,name:'Synthetic',role_code:'OWNER',active:true,password_hash:hash}:undefined);
 const s=buildEditServer(pool(),cfg,auth);await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
 try{
  const base='http://127.0.0.1:'+s.address().port+'/api/v1';
  const login=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});
  assert.equal(login.status,200);
  const data=await login.json();
  const r=await fetch(base+'/partners/'+id,{headers:{Authorization:'Bearer '+data.token}});
  assert.equal(r.status,200);
  assert.equal((await r.json()).data.version,'2');
 }finally{await new Promise(resolve=>s.close(resolve))}
});

test('diagnostic callback exposes only fixed route, status, SQLSTATE',async()=>{
 const seen=[];const auth={async session(){return {id:'3',role:'OWNER'}}};
 const s=buildEditServer(pool({fail:'40001'}),cfg,auth,{onDiagnostic:d=>seen.push(d)});
 await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
 try{
  const r=await fetch('http://127.0.0.1:'+s.address().port+'/api/v1/partners/'+id,{method:'PATCH',headers:{'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify(input)});
  assert.equal(r.status,409);assert.deepEqual(seen,[{endpoint:'PROFILE_PATCH',status:409,code:'40001'}]);
  assert.ok(!JSON.stringify(seen).includes(id));
 }finally{await new Promise(resolve=>s.close(resolve))}
});

test('HTTP GET binds authenticated actor and exact route partner bigint to snapshot SQL',async()=>{
 const p=pool(),auth={async session(){return {id:'3',role:'OWNER'}}};
 const s=buildEditServer(p,cfg,auth);await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
 try{
  const r=await fetch('http://127.0.0.1:'+s.address().port+'/api/v1/partners/'+id,{headers:{Authorization:'Bearer synthetic'}});
  assert.deepEqual(p.calls.find(([sql])=>sql.startsWith('SELECT kopra.master_edit_snapshot'))?.[1],['3',id]);
  assert.equal(r.status,200);
  assert.equal((await r.json()).data.id,id);
 }finally{await new Promise(resolve=>s.close(resolve))}
});
