import {reportNames} from './reports.js';

const failed = name => Object.assign(new Error('Pengujian HTTP gagal: '+name),{code:'KOPRA_REPORT_VERIFY_FAILED'});

// HTTP self-test uses the same bearer token and restricted role as the server.
// Never print response contents, headers, credentials, or business records.
export async function verifyReports(base,token,log=console.log) {
  const headers={Authorization:'Bearer '+token};
  const request=async (path,options={})=>fetch(base+path,{
    ...options,redirect:'error',signal:AbortSignal.timeout(15000)
  });
  const expectStatus=async(path,status,options)=>{
    const r=await request(path,options);
    await r.body?.cancel();
    if(r.status!==status)throw failed(path+' HTTP '+r.status+' (expected '+status+')');
  };
  await expectStatus('/reports/stock',401);
  await expectStatus('/reports/stock',401,{headers:{Authorization:'Bearer invalid-test-token'}});
  await expectStatus('/reports/stock?limit=0',400,{headers});
  await expectStatus('/reports/stock',405,{headers,method:'POST'});
  log('PASS: HTTP 401, 400, 405 (proteksi API).');
  for(const report of reportNames){
    const r=await request('/reports/'+report+'?limit=1',{headers});
    if(r.status!==200){await r.body?.cancel();throw failed(report+' HTTP '+r.status);}
    const b=await r.json();
    if(b.ok!==true||b.report!==report||!Array.isArray(b.data)||b.data.length>1||
       b.page?.limit!==1||b.page?.offset!==0||typeof b.page?.hasMore!=='boolean')throw failed(report+' respons tidak sesuai');
    log('PASS: '+report);
  }
  log('PASS: HTTP '+reportNames.length+'/'+reportNames.length+' laporan (tanpa menampilkan data bisnis).');
}
