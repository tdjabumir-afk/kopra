import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hashPassword,verifyPassword,createAuth,authConfig} from '../src/auth.js';
import {buildServer} from '../src/http.js';
const password='sandbox-test-password';
const hash=await hashPassword(password);
const owner={id:'9007199254740993',username:'owner',name:'Pemilik',role_code:'OWNER',password_hash:hash,active:true};
test('hash scrypt acak, verifikasi benar dan salah, hash lama tidak diterima',async()=>{
 assert.notEqual(await hashPassword(password),hash);
 assert.equal(await verifyPassword(password,hash),true);
 assert.equal(await verifyPassword('wrong',hash),false);
 assert.equal(await verifyPassword(password,'TEST-NOT-LOGIN'),false);
 await assert.rejects(hashPassword('short'));
});
test('session revoked pada logout, perubahan role/password/active dan kedaluwarsa',async()=>{
 let u={...owner},time=1000;const a=createAuth(async()=>u,{now:()=>time});
 const login=()=>a.login({username:'owner',password});
 let r=await login(),header='Bearer '+r.token;
 assert.equal((await a.session(header)).id,owner.id);
 assert.equal(JSON.stringify(r).includes(hash),false);
 a.logout(header);await assert.rejects(a.session(header),{status:401});
 for(const update of [{active:false},{role_code:'KASIR'},{password_hash:'changed'}]){
  u={...owner};r=await login();u={...u,...update};await assert.rejects(a.session('Bearer '+r.token),{status:401});
 }
 u={...owner};r=await login();time+=31*60*1000;await assert.rejects(a.session('Bearer '+r.token),{status:401});
});
test('rate limiter dan generic invalid credentials',async()=>{
 const a=createAuth(async name=>name==='owner'?owner:undefined);
 for(let i=0;i<10;i++)await assert.rejects(a.login({username:'unknown',password:'not-correct'}),{status:401,code:'INVALID_CREDENTIALS'});
 await assert.rejects(a.login({username:'owner',password}),{status:429});
});
test('HTTP login, me, role cashier ditolak laporan, write ditolak, logout',async t=>{
 const auth=createAuth(async username=>username==='owner'?owner:{...owner,username:'kasir',role_code:'KASIR'});
 const server=buildServer({}, {reportToken:'a'.repeat(64)},auth);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const base='http://127.0.0.1:'+server.address().port+'/api/v1';
 const login=async username=>fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});
 const r=await login('kasir');assert.equal(r.status,200);const b=await r.json();assert.equal(b.user.role,'KASIR');assert.equal(JSON.stringify(b).includes(hash),false);
 const headers={Authorization:'Bearer '+b.token};
 assert.equal((await fetch(base+'/auth/me',{headers})).status,200);
 assert.equal((await fetch(base+'/reports/stock',{headers})).status,403);
 assert.equal((await fetch(base+'/purchases',{method:'POST',headers})).status,405);
 assert.equal((await fetch(base+'/auth/logout',{method:'POST',headers})).status,200);
 assert.equal((await fetch(base+'/auth/me',{headers})).status,401);
 const ow=await (await login('owner')).json();assert.deepEqual(ow.user.permissions,['reports:read']);
});
test('role auth harus berbeda dari password DB API',()=>{
 const c={db:{database:'kopra_test_20261223',user:'kopra_test_20261223_api',password:'api'}};
 assert.throws(()=>authConfig(c,{KOPRA_AUTH_DB_PASSWORD:'api'}));
 assert.equal(authConfig(c,{KOPRA_AUTH_DB_PASSWORD:'different'}).authDb.user,'kopra_test_20261223_auth');
});
test('Password 3 huruf hanya untuk mode sandbox eksplisit; hash ditandai dan default menolak',async()=>{
 const pin='abc';
 await assert.rejects(hashPassword(pin));
 await assert.rejects(hashPassword('a12',{allowTestPassword:true}));
 const marked=await hashPassword(pin,{allowTestPassword:true});
 assert.match(marked,/^scrypt-test-v1\$/);
 assert.equal(await verifyPassword(pin,marked),false);
 assert.equal(await verifyPassword(pin,marked,{allowTestPassword:true}),true);
 assert.equal(await verifyPassword('abd',marked,{allowTestPassword:true}),false);
 const user={...owner,password_hash:marked};
 await assert.rejects(createAuth(async()=>user).login({username:'owner',password:pin}),{status:401});
 const auth=createAuth(async()=>user,{allowTestPassword:true});
 assert.equal((await auth.login({username:'owner',password:pin})).user.role,'OWNER');
});
