import {KINDS,createApi,errorMessage,formatRupiah,buildCreate,buildEdit,buildStatus,retryKeys,validId,loadVillageCatalog} from './client.mjs';

const $=id=>document.getElementById(id);
const api=createApi();
const state={user:null,demo:false,review:false,scopeTag:null,offset:0,limit:10,hasMore:false,filters:{},rows:[],listEpoch:0,listController:null,modalEpoch:0,busy:false};
let toastTimer;
const canMutate=p=>!state.review&&(!state.scopeTag||p?.name?.startsWith(state.scopeTag+' '));
const el=(tag,text='',cls='')=>{const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;return node;};
const button=(text,cls,action)=>{const node=el('button',text,'btn '+cls);node.type='button';node.onclick=action;return node;};
function setError(id,e){const box=$(id);box.textContent=e?typeof e==='string'?e:errorMessage(e):'';box.hidden=!e;}
function toast(text){const node=$('toast');node.textContent=text;node.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.hidden=true,4500);}
function showLogin(message=''){
 state.user=null;api.clear();state.rows=[];++state.listEpoch;state.listController?.abort();++state.modalEpoch;state.busy=false;
 if($('modal').open)$('modal').close();
 $('rows').replaceChildren();$('workspace').hidden=true;$('login').hidden=false;$('password').value='';
 setError('login-error',message);
}
function handleError(e,target){
 if(e?.status===401&&state.user){showLogin(errorMessage(e));return;}
 if(e?.name!=='AbortError')setError(target,e);
}
async function enter(user){
 state.user=user;$('account-name').textContent=user.name||user.username||'Akun KOPRA';$('account-role').textContent=user.role;
 $('account-initials').textContent=String(user.name||user.role).slice(0,2).toUpperCase();
 $('login').hidden=true;$('workspace').hidden=false;$('mode-label').hidden=!(state.demo||state.review||state.scopeTag);
 if(state.review)$('mode-label').textContent='SANDBOX · HANYA BACA';
 if(state.scopeTag)$('mode-label').textContent='SANDBOX · DATA UJI SAJA';
 $('add').disabled=state.review;
 $('side-mode').textContent=state.demo?'Pratinjau data contoh':state.review?'Pemeriksaan sandbox · hanya baca':state.scopeTag?'Operasional sandbox · data uji':'Server kandidat';
 $('filters').reset();state.filters={};state.offset=0;await loadList();
}
async function login(demo){
 const submit=demo?$('demo-login'):$('login-form').querySelector('button');
 submit.disabled=true;setError('login-error',null);
 try{const user=demo?await api.demoLogin():await api.login($('username').value.trim(),$('password').value);await enter(user);}
 catch(e){if(e?.status===401)setError('login-error','Nama pengguna atau kata sandi tidak sesuai.');else handleError(e,'login-error');}
 finally{submit.disabled=false;$('password').value='';}
}
$('login-form').onsubmit=e=>{e.preventDefault();login(false);};
$('demo-login').onclick=()=>login(true);
$('logout').onclick=async()=>{
 if(state.busy)return;
 $('logout').disabled=true;
 try{await api.logout();}catch{}finally{$('logout').disabled=false;showLogin();}
};

function statusBadge(active){return el('span',active?'Aktif':'Nonaktif','status '+(active?'on':'off'));}
function cell(label,content,cls=''){
 const td=el('td','',cls);td.dataset.label=label;
 if(content instanceof Node)td.append(content);else td.textContent=String(content??'—');
 return td;
}
function renderRows(){
 const body=$('rows');body.replaceChildren();
 for(const p of state.rows){
  const row=el('tr');row.dataset.partnerId=p.id;
  const loc=el('div',p.village||'Belum ditentukan');loc.className='location';if(p.island)loc.append(el('small',p.island));
  const actions=el('div','','actions');
  actions.append(button('Detail','secondary small',()=>openDetail(p.id)),button('Edit','secondary small',()=>openForm(p.id)),button(p.active?'Nonaktifkan':'Aktifkan',(p.active?'danger':'secondary')+' small',()=>openStatus(p.id)));
  actions.querySelectorAll('button')[1].disabled=!canMutate(p)||!p.active;
  actions.querySelectorAll('button')[2].disabled=!canMutate(p);
  row.append(cell('Kode',p.code,'code'),cell('Nama',p.name,'name'),cell('Jenis',KINDS[p.kind]??p.kind),cell('Desa / pulau',loc),cell('Status',statusBadge(p.active)),cell('Aksi',actions));
  body.append(row);
 }
 $('empty').hidden=state.rows.length>0;
 $('empty').textContent=state.review?'Tidak ada pelanggan yang sesuai. Ubah pencarian.':'Tidak ada pelanggan yang sesuai. Ubah pencarian atau tambahkan pelanggan.';
 $('page-label').textContent=state.rows.length?'Menampilkan '+(state.offset+1)+'–'+(state.offset+state.rows.length):'Tidak ada data';
 $('list-summary').textContent=state.rows.length+' pelanggan pada halaman ini';
 $('prev').disabled=state.offset===0;$('next').disabled=!state.hasMore||state.offset+state.limit>100000;
}
async function loadList(){
 if(!state.user)return;
 const epoch=++state.listEpoch;state.listController?.abort();
 const controller=new AbortController();state.listController=controller;
 $('list-summary').textContent='Memuat data pelanggan…';$('prev').disabled=$('next').disabled=true;$('refresh').disabled=true;setError('list-error',null);
 $('rows').replaceChildren();$('empty').hidden=false;$('empty').textContent='Memuat…';$('page-label').textContent='—';
 try{
  const r=await api.list({...state.filters,limit:state.limit,offset:state.offset},controller.signal);
  if(epoch!==state.listEpoch||!state.user)return;
  if(!Array.isArray(r.data)||!r.page||!r.data.every(p=>validId(p.id)&&typeof p.name==='string'&&typeof p.active==='boolean'))throw Error('Invalid list');
  if(!r.data.length&&state.offset>0){state.offset=Math.max(0,state.offset-state.limit);return loadList();}
  state.rows=r.data;state.hasMore=r.page.hasMore===true;renderRows();
 }catch(e){if(epoch!==state.listEpoch||e?.name==='AbortError')return;state.rows=[];state.hasMore=false;$('empty').textContent='Daftar belum dapat dimuat.';$('list-summary').textContent='Gagal memuat daftar';handleError(e,'list-error');}
 finally{if(epoch===state.listEpoch)$('refresh').disabled=false;}
}
$('filters').onsubmit=e=>{
 e.preventDefault();
 state.filters={q:$('search').value.trim(),kind:$('kind-filter').value,active:$('active-filter').value};
 state.offset=0;loadList();
};
for(const id of ['kind-filter','active-filter'])$(id).onchange=()=>$('filters').requestSubmit();
$('search').onsearch=()=>$('filters').requestSubmit();
$('prev').onclick=()=>{state.offset=Math.max(0,state.offset-state.limit);loadList();};
$('next').onclick=()=>{if(state.hasMore){state.offset+=state.limit;loadList();}};
$('refresh').onclick=loadList;
$('add').onclick=()=>openForm(null);

function closeModal(){
 if(state.busy)return;
 ++state.modalEpoch;if($('modal').open)$('modal').close();
}
$('close-modal').onclick=closeModal;
$('modal').addEventListener('cancel',e=>{e.preventDefault();closeModal();});
function setBusy(value){
 state.busy=value;
 $('close-modal').disabled=value;
 for(const b of $('modal-actions').querySelectorAll('button'))b.disabled=value;
}
function startModal(title){
 if(state.busy)return null;
 const epoch=++state.modalEpoch;$('modal-title').textContent=title;$('modal-body').replaceChildren(el('p','Memuat data…','help'));
 $('modal-actions').replaceChildren(button('Tutup','secondary',closeModal));setError('modal-error',null);
 if(!$('modal').open)$('modal').showModal();return epoch;
}
function current(epoch){return epoch===state.modalEpoch&&$('modal').open&&!!state.user;}
function field(label,name,{value='',type='text',required=false,maxLength,help,options,readOnly=false,inputMode}={}){
 const wrap=el('label','','field');wrap.append(el('span',label));let node;
 if(options){node=el('select');for(const [v,t] of options){const option=el('option',t);option.value=v;node.append(option);}}
 else{node=el('input');node.type=type;if(maxLength)node.maxLength=maxLength;if(inputMode)node.inputMode=inputMode;node.readOnly=readOnly;}
 node.name=name;node.value=value??'';node.required=required;node.id='modal-'+name;
 wrap.append(node);if(help)wrap.append(el('small',help));return {wrap,node};
}
function contactFields(form,key,label,hasValue,editing,limit){
 if(!editing){const f=field(label,key,{maxLength:limit});form.append(f.wrap);return;}
 const mode=field(label,key+'Mode',{options:[['keep',hasValue?'Pertahankan (tersimpan)':'Tetap kosong'],['replace','Ganti / isi baru'],['clear','Hapus']]});
 const value=field(label+' baru',key,{maxLength:limit});
 value.wrap.hidden=true;
 mode.node.onchange=()=>{value.wrap.hidden=mode.node.value!=='replace';value.node.required=mode.node.value==='replace';if(!value.node.required)value.node.value='';};
 form.append(mode.wrap,value.wrap);
}
function drawForm(profile,epoch,catalog){
 const editing=!!profile,form=el('form','','formgrid');form.id='partner-form';
 const name=field('Nama pelanggan *','name',{value:profile?.name||'',required:true,maxLength:160});name.wrap.classList.add('full');
 const kind=field('Jenis pelanggan *','kind',{value:profile?.kind||'PETANI',options:Object.entries(KINDS),required:true});
 if(editing)kind.node.disabled=true;
 const villageOptions=[['','Belum ditentukan'],...catalog.map(v=>[v.id,v.name+(v.island?' / '+v.island:'')])];
 const village=field('Desa / pulau (opsional)','villageId',{value:profile?.villageId??'',options:villageOptions,help:catalog.length?'Pilih nama desa dari katalog. ID disimpan otomatis.':'Katalog masih kosong. Pelanggan dapat disimpan tanpa desa.'});
 const limit=field('Limit kulakan (Rp)','creditLimit',{value:profile?.creditLimit||'0',inputMode:'numeric',maxLength:19,help:'Rupiah bulat, tanpa titik atau koma.'});
 limit.wrap.classList.add('full');limit.wrap.hidden=kind.node.value!=='PENGUMPUL';
 kind.node.onchange=()=>{limit.wrap.hidden=kind.node.value!=='PENGUMPUL';if(limit.wrap.hidden)limit.node.value='0';};
 form.append(name.wrap,kind.wrap,village.wrap,limit.wrap);
 const section=el('div','','form-section');section.append(el('h3','Kontak & rekening'),el('p',editing?'Nilai yang sudah tersimpan tidak ditampilkan. Pilih pertahankan, ganti, atau hapus.':'Opsional. Data tidak ditampilkan pada daftar pelanggan.','help'));form.append(section);
 contactFields(form,'phone','Nomor telepon',profile?.hasPhone,editing,40);
 contactFields(form,'bankAccount','Nomor rekening bank',profile?.hasBankAccount,editing,100);
 const retry=retryKeys();
 form.onsubmit=async event=>{
  event.preventDefault();if(state.busy||!current(epoch))return;
  setError('modal-error',null);
  try{
   const values=Object.fromEntries(new FormData(form)),payload=editing?buildEdit(profile,values):buildCreate(values);
   const path=editing?'/api/v1/partners/'+profile.id:'/api/v1/partners',method=editing?'PATCH':'POST';
   const key=retry.forPayload(method,path,payload);
   setBusy(true);
   const result=editing?await api.edit(profile.id,payload,key):await api.create(payload,key);
   retry.clear();setBusy(false);
   if(!current(epoch))return;
   closeModal();toast(editing?'Perubahan pelanggan tersimpan.':'Pelanggan berhasil ditambahkan.');
   if(!editing||state.filters.q){state.offset=0;$('filters').reset();$('search').value=result.data.code;state.filters={q:result.data.code};}
   await loadList();
  }catch(e){if(current(epoch))handleError(e,'modal-error');}
  finally{setBusy(false);}
 };
 const save=el('button',editing?'Simpan perubahan':'Simpan pelanggan','btn primary');save.type='submit';save.setAttribute('form','partner-form');
 $('modal-body').replaceChildren(form);$('modal-actions').replaceChildren(button('Batal','secondary',closeModal),save);
}
async function openForm(id){
 if(state.review)return;
 const epoch=startModal(id?'Edit pelanggan':'Tambah pelanggan');if(epoch===null)return;
 try{
  const [profileResult,catalog]=await Promise.all([id?api.profile(id):Promise.resolve(null),loadVillageCatalog(api)]);
  const profile=profileResult?.data??null;
  if(!current(epoch))return;
  if(profile&&!canMutate(profile)){setError('modal-error','Data di luar sesi sandbox tidak dapat diubah.');return;}
  if(profile&&!profile.active){setError('modal-error','Pelanggan nonaktif. Aktifkan kembali sebelum mengedit.');return;}
  if(profile?.villageId&&!catalog.some(v=>v.id===profile.villageId)){setError('modal-error','Desa pelanggan tidak ditemukan dalam katalog. Segarkan data sebelum mengedit.');return;}
  drawForm(profile,epoch,catalog);
 }catch(e){if(current(epoch))handleError(e,'modal-error');}
}
function detailItem(list,label,value){const div=el('div');div.append(el('dt',label),el('dd',String(value??'—')));list.append(div);}
async function openDetail(id){
 const epoch=startModal('Detail pelanggan');if(epoch===null)return;
 try{
  const [detail,profile]=await Promise.all([api.detail(id),api.profile(id)]);
  if(!current(epoch))return;
  const d=detail.data,p=profile.data,list=el('dl','','detail-grid');
  detailItem(list,'Kode pelanggan',d.code);detailItem(list,'Nama pelanggan',d.name);detailItem(list,'Jenis pelanggan',KINDS[d.kind]??d.kind);detailItem(list,'Status',d.active?'Aktif':'Nonaktif');
  detailItem(list,'Desa / pulau',[d.village,d.island].filter(Boolean).join(' / ')||'Belum ditentukan');
  detailItem(list,'Limit kulakan',formatRupiah(p.creditLimit));detailItem(list,'Telepon',p.hasPhone?'Tersimpan':'Belum diisi');detailItem(list,'Rekening bank',p.hasBankAccount?'Tersimpan':'Belum diisi');
  $('modal-body').replaceChildren(list);
  const edit=button('Edit pelanggan','primary',()=>openForm(id));edit.disabled=!canMutate(p)||!p.active;
  $('modal-actions').replaceChildren(button('Tutup','secondary',closeModal),edit);
  if(d.kind==='PENGUMPUL'&&state.demo){
   $('modal-actions').append(button('Lihat piutang (simulasi)','secondary',()=>openReceivablesPreview(id)));
  }
 }catch(e){if(current(epoch))handleError(e,'modal-error');}
}
function openReceivablesPreview(id){
 if(!state.demo||!validId(id))return;
 const epoch=startModal('Piutang pelanggan — simulasi');if(epoch===null)return;
 const notice=el('p','Preview menggunakan pengumpul contoh, bukan saldo pelanggan yang dipilih. API aktual belum aktif.','notice');
 const link=el('a','Buka preview piutang','btn secondary');link.href='./receivables-preview.html';link.target='_blank';link.rel='noopener noreferrer';
 $('modal-body').replaceChildren(notice,link);
 $('modal-actions').replaceChildren(button('Kembali ke detail','secondary',()=>openDetail(id)),button('Tutup','secondary',closeModal));
}
async function openStatus(id){
 if(state.review)return;
 const epoch=startModal('Ubah status pelanggan');if(epoch===null)return;
 try{
  const snapshot=(await api.status(id)).data;if(!current(epoch))return;
  if(!canMutate(snapshot)){setError('modal-error','Data di luar sesi sandbox tidak dapat diubah.');return;}
  const payload=buildStatus(snapshot),activation=payload.active;
  $('modal-title').textContent=activation?'Aktifkan pelanggan':'Nonaktifkan pelanggan';
  const message=el('p','','confirm-text');message.append(document.createTextNode(activation?'Aktifkan kembali ':'Nonaktifkan '),el('strong',snapshot.name),document.createTextNode(' ('+snapshot.code+')?'));
  const note=el('p',activation?'Pelanggan kembali dapat digunakan pada transaksi sesuai izin sistem.':'Server akan menolak penonaktifan jika masih ada kewajiban atau transaksi belum selesai.','notice');
  $('modal-body').replaceChildren(message,note);
  const retry=retryKeys();
  const submit=button(activation?'Aktifkan':'Nonaktifkan',activation?'primary':'danger',async()=>{
   if(state.busy||!current(epoch))return;setError('modal-error',null);setBusy(true);
   try{await api.setStatus(id,payload,retry.forPayload('PATCH','/api/v1/partners/'+id+'/status',payload));retry.clear();setBusy(false);closeModal();toast(activation?'Pelanggan diaktifkan.':'Pelanggan dinonaktifkan.');await loadList();}
   catch(e){if(current(epoch))handleError(e,'modal-error');}
   finally{setBusy(false);}
  });
  $('modal-actions').replaceChildren(button('Batal','secondary',closeModal),submit);
 }catch(e){if(current(epoch))handleError(e,'modal-error');}
}

state.demo=await api.previewInfo();
state.review=!state.demo&&await api.reviewInfo();
state.scopeTag=!state.demo&&!state.review?await api.operationalInfo():null;
$('demo-login').hidden=!state.demo;$('login-form').hidden=state.demo;
if(state.demo){$('login').querySelector('.login-card>p').textContent='Pratinjau UI saja. Semua perubahan menggunakan data contoh dalam memori, bukan PostgreSQL.';}

if(state.review){$('login').querySelector('.login-card>p').textContent='Pemeriksaan sandbox PostgreSQL · hanya baca. Gunakan akun sementara dari terminal.';}

if(state.scopeTag){$('login').querySelector('.login-card>p').textContent='Operasional sandbox PostgreSQL. Gunakan akun sementara dan data simulasi saja.';}
