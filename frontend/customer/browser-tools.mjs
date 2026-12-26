// Test-only browser helpers; never served as part of the customer application.
import {createRequire} from 'node:module';
export async function launchCustomerBrowser(){
 const {chromium}=createRequire(import.meta.url)('playwright');
 return chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
}
export async function searchCustomer(page,value){
 await page.locator('#search').fill(value);
 await page.getByRole('button',{name:'Cari',exact:true}).click();
}
export async function assertMobileLayout(page){
 const ok=await page.evaluate(()=>{
  const dialog=document.querySelector('dialog'),footer=dialog?.querySelector('.modal-footer');
  if(document.documentElement.scrollWidth>innerWidth)return false;
  if(!dialog?.open)return true;
  const d=dialog.getBoundingClientRect(),f=footer.getBoundingClientRect();
  return d.left>=-1&&d.right<=innerWidth+1&&d.top>=-1&&d.bottom<=innerHeight+1&&f.top>=d.top&&f.bottom<=d.bottom+1;
 });
 if(!ok)throw Error('BROWSER_LAYOUT_OVERFLOW');
}

// Account text is intentionally hidden on mobile. Verify the actual authenticated
// workspace and exact role value, not the visibility of the responsive account label.
export async function assertCustomerSession(page,role){
 await page.locator('#workspace').waitFor({state:'visible'});
 await page.locator('#login').waitFor({state:'hidden'});
 await page.waitForFunction(expected=>document.getElementById('account-role')?.textContent===expected,role);
}
