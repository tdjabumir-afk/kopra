// Optional browser acceptance: Playwright installed and a Chromium browser available.
// No database is opened; all browser actions use the explicitly marked demo server.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {launchCustomerBrowser,assertMobileLayout,assertCustomerSession} from './browser-tools.mjs';
import {createPreviewServer} from './preview.mjs';

async function browserFixture(t,width,height){
 const server=createPreviewServer();server.listen(0,'127.0.0.1');await once(server,'listening');
 let browser;
 t.after(async()=>{if(browser)await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
 browser=await launchCustomerBrowser();
 const page=await browser.newPage({viewport:{width,height}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.getByRole('button',{name:'Buka demo pelanggan'}).click();
 await page.getByText('MODE DEMO · DATA CONTOH').waitFor();
 await assertCustomerSession(page,'ADMIN');
 await page.locator('#rows tr').first().waitFor();
 return {page,errors};
}
async function search(page,value){
 await page.locator('#search').fill(value);
 await page.getByRole('button',{name:'Cari',exact:true}).click();
}
test('desktop browser: pagination, search, create, detail, edit, status, obligation rejection, logout',async t=>{
 const {page,errors}=await browserFixture(t,1440,900);
 assert.equal(await page.locator('#rows tr').count(),10);
 await page.getByRole('button',{name:'Berikutnya'}).click();
 await page.getByText('Menampilkan 11–12').waitFor();
 await page.getByRole('button',{name:'Sebelumnya'}).click();
 await page.getByText('Menampilkan 1–10').waitFor();
 await search(page,'Pengumpul Contoh Kompani');
 await page.locator('#rows tr').filter({hasText:'Pengumpul Contoh Kompani'}).waitFor();
 assert.equal(await page.locator('#rows tr').count(),1);
 await page.locator('#rows').getByRole('button',{name:'Detail',exact:true}).click();
 await page.locator('#modal').getByText('Rp 9.007.199.254.740.993').waitFor();
 await page.getByRole('button',{name:'Tutup',exact:true}).click();
 await page.locator('#rows').getByRole('button',{name:'Nonaktifkan',exact:true}).click();
 await page.locator('#modal').getByRole('button',{name:'Nonaktifkan',exact:true}).click();
 await page.getByText('Pelanggan tidak dapat dinonaktifkan karena masih memiliki kewajiban', {exact:false}).waitFor();
 await page.locator('#modal').getByRole('button',{name:'Batal'}).click();
 await page.getByRole('button',{name:'Tambah pelanggan'}).click();
 await page.locator('#modal-name').fill('Mitra Uji Browser');
 await page.locator('#modal-kind').selectOption('PENGUMPUL');
 assert.deepEqual(await page.locator('#modal-villageId').selectOption({label:'Marlasi / Aru'}),['1']);
 await page.locator('#modal-creditLimit').fill('9007199254740993');
 if(process.env.KOPRA_SCREENSHOT_DIR)await page.screenshot({path:process.env.KOPRA_SCREENSHOT_DIR+'/customer-form.png'});
 await page.getByRole('button',{name:'Simpan pelanggan'}).click();
 await page.locator('#rows tr').filter({hasText:'Mitra Uji Browser'}).waitFor();
 assert.equal(await page.locator('#rows tr').count(),1);
 await page.locator('#rows').getByRole('button',{name:'Edit',exact:true}).click();
 assert.equal(await page.locator('#modal-villageId').inputValue(),'1');
 assert.deepEqual(await page.locator('#modal-villageId').selectOption({label:'Kompani / Aru'}),['2']);
 await page.locator('#modal-name').fill('Mitra Uji Diedit');
 await page.getByRole('button',{name:'Simpan perubahan'}).click();
 await page.locator('#rows tr').filter({hasText:'Mitra Uji Diedit'}).getByText('Kompani',{exact:false}).waitFor();
 await page.locator('#rows').getByRole('button',{name:'Nonaktifkan',exact:true}).click();
 await page.locator('#modal').getByRole('button',{name:'Nonaktifkan',exact:true}).click();
 await page.locator('#rows .status.off').waitFor();
 assert.equal(await page.locator('#rows').getByRole('button',{name:'Edit',exact:true}).isDisabled(),true);
 await page.locator('#rows').getByRole('button',{name:'Aktifkan',exact:true}).click();
 await page.locator('#modal').getByRole('button',{name:'Aktifkan',exact:true}).click();
 await page.locator('#rows .status.on').waitFor();
 await search(page,'');
 await page.locator('#rows tr').filter({hasText:'Pengumpul Contoh Kompani'}).waitFor();
 if(process.env.KOPRA_SCREENSHOT_DIR)await page.screenshot({path:process.env.KOPRA_SCREENSHOT_DIR+'/customer-desktop.png'});
 assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
 await page.getByRole('button',{name:'Keluar',exact:true}).click();
 await page.getByRole('button',{name:'Buka demo pelanggan'}).waitFor();
 assert.deepEqual(errors,[]);
});
test('mobile browser: responsive list and dialog without horizontal page overflow',async t=>{
 const {page,errors}=await browserFixture(t,390,844);
 assert.equal(await page.locator('#account-role').isVisible(),false);
 assert.equal(await page.locator('#account-role').textContent(),'ADMIN');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 if(process.env.KOPRA_SCREENSHOT_DIR)await page.screenshot({path:process.env.KOPRA_SCREENSHOT_DIR+'/customer-mobile.png',fullPage:true});
 await page.getByRole('button',{name:'Tambah pelanggan'}).click();
 await page.locator('#modal-name').waitFor();
 await assertMobileLayout(page);
 await page.locator('#modal-name').fill('Mitra Contoh Marlasi');
 await page.locator('#modal-kind').selectOption('PETANI');
 await page.locator('#modal-villageId').selectOption({label:'Marlasi / Aru'});
 await page.getByRole('button',{name:'Simpan pelanggan'}).click();
 await page.locator('#modal-error').filter({hasText:'Data atau kunci permintaan bertentangan'}).waitFor();
 await assertMobileLayout(page);
 if(process.env.KOPRA_SCREENSHOT_DIR)await page.screenshot({path:process.env.KOPRA_SCREENSHOT_DIR+'/customer-mobile-error.png'});
 await page.locator('#modal').getByRole('button',{name:'Batal'}).click();
 assert.deepEqual(errors,[]);
});
