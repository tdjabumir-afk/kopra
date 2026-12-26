// Opt-in only within the guarded synthetic PostgreSQL audit. No real accounts, tokens,
// screenshots of credentials, persistent browser profiles, or production connections.
import assert from 'node:assert/strict';
import {launchCustomerBrowser,searchCustomer,assertMobileLayout,assertCustomerSession} from '../../frontend/customer/browser-tools.mjs';

const modal=p=>p.locator('#modal');
const row=(p,name)=>p.locator('#rows tr').filter({hasText:name});
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const uniqueName=(tag,name)=>tag+' Browser '+name;
export async function verifyCustomerBrowser({base,tag,village,otherVillage,users,stage='3A.4C',verifyStored}){
 const unified=stage==='3A.5C.4A.8';
 if((stage!=='3A.4C'&&!unified)||(unified&&typeof verifyStored!=='function'))throw Error('BROWSER_TARGET');
 if(!/^http:\/\/127\.0\.0\.1:\d+\/api\/v1$/.test(base)||!/^MS-AUDIT-[a-f0-9]{12}$/.test(tag)||!['OWNER','ADMIN','KASIR'].every(r=>users[r]?.username?.startsWith('test_ms_')))throw Error('BROWSER_TARGET');
 const origin=base.replace(/\/api\/v1$/,'');
 let browser,phase='LAUNCH',storedIdentity;
 const checkpoint=async(step)=>{if(unified){phase='POSTGRESQL_'+step.toUpperCase();await verifyStored({...storedIdentity,phase:step});}};
 const problems=[];
 const setup=async(w,h)=>{
  const p=await browser.newPage({viewport:{width:w,height:h}});
  p.setDefaultTimeout(12000);
  p.on('pageerror',()=>problems.push('PAGE_ERROR'));
  // A test page is allowed to communicate only with its own ephemeral candidate.
  await p.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await p.goto(origin+'/',{waitUntil:'networkidle'});
  assert.equal(await p.locator('#demo-login').isVisible(),false);
  return p;
 };
 const login=async(p,r)=>{
  phase='ROLE_'+r+'_INPUT';
  await p.locator('#username').fill(users[r].username);
  await p.locator('#password').fill(users[r].password);
  phase='ROLE_'+r+'_HTTP';
  const [response]=await Promise.all([
   p.waitForResponse(res=>res.url()===origin+'/api/v1/auth/login'&&res.request().method()==='POST'),
   btn(p,'Masuk').click()
  ]);
  if(response.status()!==200){phase+='_'+response.status();throw Error('AUTH_HTTP');}
  phase='ROLE_'+r+'_SESSION';
  if(r==='KASIR')await p.locator('#login-error').filter({hasText:'tidak memiliki izin'}).waitFor();
  else await assertCustomerSession(p,r);
  phase='ROLE_'+r+'_PASSWORD_CLEARED';
  await p.waitForFunction(()=>document.querySelector('#password').value==='');
 };
 const openForm=async(p,name)=>{await row(p,name).getByRole('button',{name:'Edit',exact:true}).click();await p.locator('#modal-name').waitFor();};
 const choose=async(p,id,label)=>{
  const result=await p.locator('#modal-villageId').selectOption({label});
  assert.deepEqual(result,[id]);
 };
 const fillNew=async(p,name)=>{
  await btn(p,'Tambah pelanggan').click();
  await p.locator('#modal-name').fill(name);
  await p.locator('#modal-kind').selectOption('PENGUMPUL');
  await choose(p,village,tag+' Desa A / Aru');
  await p.locator('#modal-creditLimit').fill('9007199254740993');
 };
 const storageEmpty=async p=>assert.deepEqual(await p.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
 try{
  browser=await launchCustomerBrowser();
  phase='ROLE_KASIR_PAGE';
  const denied=await setup(390,844);await login(denied,'KASIR');
  phase='ROLE_KASIR_DENIED';assert.equal(await denied.locator('#workspace').isVisible(),false);await storageEmpty(denied);await denied.close();
  phase='ROLE_OWNER_PAGE';const owner=await setup(1440,900);await login(owner,'OWNER');
  phase='ROLE_ADMIN_PAGE';const admin=await setup(390,844);await login(admin,'ADMIN');
  phase='ROLE_ADMIN_LAYOUT';await assertMobileLayout(admin);
  if(unified){for(const p of [owner,admin]){assert.equal(await p.locator('#mode-label').isVisible(),false);assert.equal(await p.locator('#side-mode').textContent(),'Server kandidat');}}
  console.log('PASS: browser role login OWNER/ADMIN and KASIR denied (mobile role label safely read by DOM value)');
  phase='CREATE_VILLAGE';
  const name=uniqueName(tag,'Initial'),changed=uniqueName(tag,'Edited');
  await fillNew(owner,name);await btn(owner,'Simpan pelanggan').click();await row(owner,name).waitFor();
  if(unified){storedIdentity={id:await row(owner,name).getAttribute('data-partner-id'),code:await row(owner,name).locator('td.code').textContent()};await checkpoint('created');}
  assert.equal(await row(owner,name).getByText(tag+' Desa A',{exact:false}).count()>0,true);
  await row(owner,name).getByRole('button',{name:'Detail',exact:true}).click();
  await modal(owner).getByText('Rp 9.007.199.254.740.993',{exact:true}).waitFor();
  await modal(owner).getByText(tag+' Desa A / Aru',{exact:true}).waitFor();
  if(unified)assert.equal(await modal(owner).getByRole('button',{name:'Lihat piutang (simulasi)',exact:true}).count(),0);
  await btn(modal(owner),'Tutup').click();
  phase='DUPLICATE_CONFLICT';
  await fillNew(owner,name);await btn(owner,'Simpan pelanggan').click();
  await owner.locator('#modal-error').filter({hasText:'Data atau kunci permintaan bertentangan'}).waitFor();
  await assertMobileLayout(owner);await btn(modal(owner),'Batal').click();
  await checkpoint('duplicateRejected');
  phase='TWO_SESSION_STALE';
  await searchCustomer(admin,name);await row(admin,name).waitFor();
  await openForm(owner,name);await openForm(admin,name);
  assert.equal(await admin.locator('#modal-villageId').inputValue(),village);
  await assertMobileLayout(admin);
  await admin.locator('#modal-name').fill(changed);
  await choose(admin,otherVillage,tag+' Desa B / Aru');
  await btn(admin,'Simpan perubahan').click();await row(admin,changed).waitFor();
  assert.equal(await row(admin,changed).getByText(tag+' Desa B',{exact:false}).count()>0,true);
  await checkpoint('edited');
  phase='STALE_SAVE';
  await owner.locator('#modal-name').fill(uniqueName(tag,'Stale'));
  await btn(owner,'Simpan perubahan').click();
  await owner.locator('#modal-error').filter({hasText:'Data telah berubah'}).waitFor();
  await btn(modal(owner),'Batal').click();await searchCustomer(owner,changed);await row(owner,changed).waitFor();
  await checkpoint('staleRejected');
  phase='STATUS_AND_FILTER';
  await row(owner,changed).getByRole('button',{name:'Nonaktifkan',exact:true}).click();
  await btn(modal(owner),'Nonaktifkan').click();await row(owner,changed).locator('.status.off').waitFor();
  assert.equal(await row(owner,changed).getByRole('button',{name:'Edit',exact:true}).isDisabled(),true);
  await checkpoint('inactive');
  if(unified){
   phase='STATUS_FILTER';
   await owner.locator('#active-filter').selectOption('true');
   await owner.locator('#empty').filter({hasText:'Tidak ada pelanggan yang sesuai'}).waitFor();
   assert.equal(await row(owner,changed).count(),0);
   await owner.locator('#active-filter').selectOption('false');await row(owner,changed).locator('.status.off').waitFor();
   await owner.locator('#active-filter').selectOption('');await row(owner,changed).locator('.status.off').waitFor();
  }
  phase='REACTIVATE';
  await row(owner,changed).getByRole('button',{name:'Aktifkan',exact:true}).click();
  await btn(modal(owner),'Aktifkan').click();await row(owner,changed).locator('.status.on').waitFor();
  await checkpoint('reactivated');
  phase='LOGOUT';
  for(const p of [owner,admin]){await storageEmpty(p);await btn(p,'Keluar').click();await p.locator('#login-form').waitFor();assert.equal(await p.locator('#workspace').isVisible(),false);}
  assert.deepEqual(problems,[]);
  if(unified)console.log('PASS: 6/6 PostgreSQL browser persistence checkpoints; no demo or receivables controls in live mode');
  console.log('PASS: '+stage+' live browser OWNER/ADMIN/KASIR, selected village create/edit, exact rupiah, duplicate and stale conflicts, status, responsive and logout');
 }catch{
  throw Object.assign(Error('Browser verification failed'),{auditLabel:'BROWSER_'+phase});
 }finally{if(browser)await browser.close();}
}
