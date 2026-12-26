// Same-origin UI client; bearer token lives in this closure only, never in storage.
export const KINDS={PETANI:'Petani',PENGUMPUL:'Pengumpul',PEMBELI:'Pembeli'};
const MAX=9223372036854775807n, controls=/[\x00-\x1f\x7f-\x9f]/u;
export class ApiError extends Error {
 constructor(status,code){super(code);this.status=status;this.code=code;}
}
const messages={
 INVALID_REQUEST:'Data tidak valid. Periksa kembali isian formulir.',
 UNAUTHORIZED:'Sesi tidak tersedia atau sudah berakhir. Silakan masuk kembali.',
 FORBIDDEN:'Akun ini tidak memiliki izin untuk mengelola pelanggan.',
 NOT_FOUND:'Pelanggan tidak ditemukan. Segarkan daftar.',
 REQUEST_CONFLICT:'Data atau kunci permintaan bertentangan. Periksa apakah pelanggan sudah tersimpan.',
 STALE_VERSION:'Data telah berubah. Tutup formulir dan buka kembali data terbaru sebelum mengubahnya.',
 OPEN_OBLIGATIONS:'Pelanggan tidak dapat dinonaktifkan karena masih memiliki kewajiban atau transaksi belum selesai.',
 INACTIVE_PARTNER:'Pelanggan nonaktif tidak dapat diedit. Aktifkan terlebih dahulu.',
 RATE_LIMIT:'Terlalu banyak percobaan. Tunggu sebentar sebelum mencoba lagi.',
 UNIFIED_UNAVAILABLE:'Server kandidat belum tersedia. Coba lagi setelah koneksi pulih.',
 NETWORK_ERROR:'Koneksi terputus atau hasil penyimpanan belum diketahui. Jangan membuat permintaan baru; coba ulang dari formulir yang sama.',
 BODY_TOO_LARGE:'Isian terlalu panjang.',
 INVALID_RESPONSE:'Respons server tidak sesuai kontrak. Coba segarkan halaman.',
 VILLAGE_CATALOG_UNAVAILABLE:'Daftar desa belum tersedia. Tutup formulir dan coba kembali.'
};
export function errorMessage(e){return e instanceof ApiError?(messages[e.code]??'Permintaan gagal. Silakan coba kembali.'):(e instanceof ValidationError?e.message:'Terjadi kesalahan. Silakan coba kembali.');}
export class ValidationError extends Error {}
const fail=m=>{throw new ValidationError(m);};
export function validId(v){return typeof v==='string'&&/^[1-9][0-9]{0,18}$/.test(v)&&BigInt(v)<=MAX;}
export function validMoney(v){return typeof v==='string'&&/^(0|[1-9][0-9]{0,18})$/.test(v)&&BigInt(v)<=MAX;}
export function formatRupiah(v){return validMoney(v)?'Rp '+new Intl.NumberFormat('id-ID').format(BigInt(v)):'—';}
function nonempty(v,label,limit){
 const s=typeof v==='string'?v.trim():'';
 if(!s||Array.from(s).length>limit||controls.test(s))fail(label+' tidak valid.');
 return s;
}
function nullable(v,label,limit){
 const s=typeof v==='string'?v.trim():'';
 return s?nonempty(s,label,limit):null;
}
function village(v){
 const s=typeof v==='string'?v.trim():'';
 if(!s)return null;
 if(!validId(s))fail('ID desa harus berupa bilangan bulat positif.');
 return s;
}
function credit(v,kind){
 if(kind!=='PENGUMPUL')return '0';
 const s=typeof v==='string'?v.trim():'';
 if(!validMoney(s))fail('Limit kulakan harus berupa rupiah bulat tanpa titik atau koma.');
 return s;
}
export function buildCreate(fields){
 if(!Object.hasOwn(KINDS,fields.kind))fail('Pilih jenis pelanggan.');
 return {kind:fields.kind,name:nonempty(fields.name,'Nama pelanggan',160),villageId:village(fields.villageId),phone:nullable(fields.phone,'Telepon',40),bankAccount:nullable(fields.bankAccount,'Rekening',100),creditLimit:credit(fields.creditLimit,fields.kind)};
}
export function buildEdit(profile,fields){
 if(!validId(profile?.version)||!Object.hasOwn(KINDS,profile.kind))fail('Versi profil tidak valid. Buka kembali pelanggan.');
 const patch={expectedVersion:profile.version},name=nonempty(fields.name,'Nama pelanggan',160),v=village(fields.villageId);
 if(name!==profile.name)patch.name=name;
 if(v!==profile.villageId)patch.villageId=v;
 if(profile.kind==='PENGUMPUL'){
  const c=credit(fields.creditLimit,profile.kind);
  if(c!==profile.creditLimit)patch.creditLimit=c;
 }
 for(const [key,label,limit] of [['phone','Telepon',40],['bankAccount','Rekening',100]]){
  const mode=fields[key+'Mode']??'keep';
  if(mode==='replace')patch[key]=nonempty(fields[key],label,limit);
  else if(mode==='clear')patch[key]=null;
  else if(mode!=='keep')fail('Pilihan '+label+' tidak valid.');
 }
 if(Object.keys(patch).length===1)fail('Tidak ada perubahan untuk disimpan.');
 return patch;
}
export function buildStatus(snapshot){
 if(!validId(snapshot?.version)||typeof snapshot.active!=='boolean')fail('Status pelanggan tidak valid. Buka kembali data.');
 return {expectedVersion:snapshot.version,active:!snapshot.active};
}
export function retryKeys(generate=()=>crypto.randomUUID()){
 const keys=new Map();
 return {forPayload(method,path,body){
  const signature=JSON.stringify([method,path,body]);
  if(!keys.has(signature))keys.set(signature,generate());
  return keys.get(signature);
 },clear(){keys.clear();}};
}
export function createApi(fetcher=globalThis.fetch.bind(globalThis)){
 let token=null;
 const checkId=id=>{if(!validId(id))fail('ID pelanggan tidak valid.');return id;};
 async function request(path,{method='GET',body,key,auth=true,signal}={}){
  const headers={Accept:'application/json'};
  if(body!==undefined)headers['Content-Type']='application/json';
  if(auth&&token)headers.Authorization='Bearer '+token;
  if(key)headers['Idempotency-Key']=key;
  let r;
  const timeout=AbortSignal.timeout(15000),requestSignal=signal?AbortSignal.any([signal,timeout]):timeout;
  try{r=await fetcher(path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:requestSignal,cache:'no-store',credentials:'same-origin',redirect:'error'});}
  catch(e){if(e?.name==='AbortError')throw e;throw new ApiError(0,'NETWORK_ERROR');}
  let data;
  try{data=await r.json();}catch{throw new ApiError(r.status,'INVALID_RESPONSE');}
  if(r.status===401&&auth)token=null;
  if(!r.ok||data.ok!==true)throw new ApiError(r.status,data.error?.code??(r.status===503?'UNIFIED_UNAVAILABLE':'INVALID_RESPONSE'));
  return data;
 }
 const storeSession=async data=>{
  if(typeof data.token!=='string'||!data.token||!data.user)throw new ApiError(0,'INVALID_RESPONSE');
  token=data.token;
  if(!['OWNER','ADMIN'].includes(data.user.role)){
   try{await request('/api/v1/auth/logout',{method:'POST'});}catch{}finally{token=null;}
   throw new ApiError(403,'FORBIDDEN');
  }
  return data.user;
 };
 return {
  async operationalInfo(){try{const h=await request('/api/v1/health',{auth:false});return h.mode==='unified-customer-operational'&&/^MS-AUDIT-[a-f0-9]{12}$/.test(h.scopeTag)?h.scopeTag:null;}catch{return null;}},
  async reviewInfo(){try{return (await request('/api/v1/health',{auth:false})).mode==='unified-customer-review';}catch{return false;}},
  async previewInfo(){try{return (await request('/preview/info',{auth:false})).demo===true;}catch{return false;}},
  async demoLogin(){return storeSession(await request('/preview/session',{method:'POST',auth:false}));},
  async login(username,password){return storeSession(await request('/api/v1/auth/login',{method:'POST',body:{username,password},auth:false}));},
  async logout(){try{if(token)await request('/api/v1/auth/logout',{method:'POST'});}finally{token=null;}},
  clear(){token=null;},
  me:()=>request('/api/v1/auth/me'),
  list(filters={},signal){
   const params=new URLSearchParams();
   for(const key of ['q','kind','active','villageId','limit','offset']){
    const val=filters[key];if(val!==undefined&&val!==null&&val!=='')params.set(key,String(val));
   }
   return request('/api/v1/partners?'+params.toString(),{signal});
  },
  villages({q='',limit=100,offset=0}={}){
   const params=new URLSearchParams({limit:String(limit),offset:String(offset)});if(q)params.set('q',q);
   return request('/api/v1/villages?'+params.toString());
  },
  detail:id=>request('/api/v1/partners/'+checkId(id)),
  profile:id=>request('/api/v1/partners/'+checkId(id)+'/profile'),
  status:id=>request('/api/v1/partners/'+checkId(id)+'/status'),
  create:(body,key)=>request('/api/v1/partners',{method:'POST',body,key}),
  edit:(id,body,key)=>request('/api/v1/partners/'+checkId(id),{method:'PATCH',body,key}),
  setStatus:(id,body,key)=>request('/api/v1/partners/'+checkId(id)+'/status',{method:'PATCH',body,key})
 };
}

// Fetch the complete bounded catalog, not only villages represented in the current partner page.
export async function loadVillageCatalog(api){
 const result=[],seen=new Set(),limit=100;
 for(let offset=0;offset<10000;offset+=limit){
  let r;
  try{r=await api.villages({limit,offset});}catch(e){if(e instanceof ApiError&&e.status===401)throw e;throw new ApiError(e?.status??0,'VILLAGE_CATALOG_UNAVAILABLE');}
  if(!Array.isArray(r.data)||r.page?.limit!==limit||r.page?.offset!==offset||typeof r.page?.hasMore!=='boolean'||r.data.length>limit||(r.page.hasMore&&r.data.length!==limit))throw new ApiError(0,'INVALID_RESPONSE');
  for(const v of r.data){
   if(!validId(v?.id)||typeof v.name!=='string'||!v.name.trim()||typeof v.island!=='string'||seen.has(v.id))throw new ApiError(0,'INVALID_RESPONSE');
   seen.add(v.id);result.push({id:v.id,name:v.name,island:v.island});
  }
  if(!r.page.hasMore)return result.sort((a,b)=>a.name.localeCompare(b.name,'id')||a.island.localeCompare(b.island,'id')||(BigInt(a.id)<BigInt(b.id)?-1:1));
 }
 throw new ApiError(0,'VILLAGE_CATALOG_UNAVAILABLE');
}
