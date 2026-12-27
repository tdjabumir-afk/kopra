// Candidate V1 operations. Static allowlist. Never expose SQL or actor IDs from clients.
const O='OWNER', A='ADMIN', T='TIMBANG', K='KASIR', G='GUDANG', F='AKUNTAN';
const f=(name,type,label)=>({name,type,label});
const id=(name,label)=>f(name,'id',label), rup=(name,label)=>f(name,'positive',label), gram=(name,label)=>f(name,'positive',label), nonneg=(name,label)=>f(name,'nonnegative',label), txt=(name,label)=>f(name,'text',label), opt=(name,label)=>f(name,'optionalText',label), acc=f('account','account','Kas / bank'), proof=txt('proof','Referensi / bukti'), optProof=opt('proof','Referensi / bukti'), approve=f('approve','boolean','Setujui'), date=f('due','date','Jatuh tempo'), grade=f('grade','grade','Grade');
const make=(module,label,roles,fields,returns='id')=>({module,label,roles:[O,...roles],fields,returns});
const delegated=(label,fields)=>make('master',label,[A],fields,'delegated');
const optionalVillage=f('village','optionalId','ID desa (opsional)'), credit=nonneg('credit','Limit kredit (Rp, 0 untuk petani/pembeli)'), version=id('version','Versi profil'), partner=id('id','ID pelanggan / pembeli');
export const operations=Object.freeze({
 create_partner:delegated('Tambah pelanggan / pembeli',[f('kind','partnerKind','Jenis mitra'),txt('name','Nama'),optionalVillage,opt('phone','Telepon'),opt('bank','Rekening bank'),credit]),
 edit_partner:delegated('Edit nama, desa, dan limit',[partner,version,txt('name','Nama'),optionalVillage,credit]),
 edit_partner_phone:delegated('Ganti / kosongkan telepon',[partner,version,opt('phone','Telepon baru (kosongkan untuk hapus)')]),
 edit_partner_bank:delegated('Ganti / kosongkan rekening',[partner,version,opt('bank','Rekening baru (kosongkan untuk hapus)')]),
 set_partner_active:delegated('Aktifkan / nonaktifkan mitra',[partner,version,f('active','boolean','Aktif')]),
 v1_create_village:make('master','Tambah desa',[A],[txt('name','Nama desa'),opt('island','Pulau')]),
 v1_edit_village:make('master','Edit nama desa',[A],[id('id','ID desa'),txt('name','Nama desa'),opt('island','Pulau')],'void'),
 v1_create_warehouse:make('master','Tambah gudang',[A],[txt('code','Kode gudang'),txt('name','Nama')]),
 v1_edit_warehouse:make('master','Edit nama / status gudang',[A],[id('id','ID gudang'),txt('name','Nama'),f('active','boolean','Aktif')],'void'),
 v1_create_employee:make('master','Tambah karyawan',[],[f('username','username','Username'),txt('name','Nama'),f('employeeRole','employeeRole','Role'),f('password','password','Password (minimal 12 karakter)')]),
 v1_reset_employee_password:make('master','Reset password karyawan',[],[id('id','ID karyawan'),f('password','password','Password baru (minimal 12 karakter)')],'void'),
 v1_set_employee:make('master','Edit role / status karyawan',[],[id('id','ID karyawan'),txt('name','Nama'),f('employeeRole','employeeRole','Role'),f('active','boolean','Aktif')],'void'),
 set_price:make('master','Atur harga harian',[A],[grade,rup('price','Harga Rp/kg')]),
 new_purchase:make('purchase','Buat nota timbang',[A,T],[id('partner','ID pemasok'),id('warehouse','ID gudang'),grade,gram('gross','Bruto (gram)'),nonneg('tare','Tara (gram)'),f('sacks','count','Jumlah karung'),opt('notes','Catatan')]),
 validate_purchase:make('purchase','Validasi nota',[A],[id('id','ID nota')]),
 reject_purchase:make('purchase','Tolak nota draft',[A],[id('id','ID nota')],'void'),
 v1_void_purchase:make('purchase','Koreksi nota sah (belum dibayar, stok utuh)',[],[id('id','ID nota'),txt('reason','Alasan koreksi'),proof]),
 open_shift:make('cash','Buka shift',[K],[]),
 close_shift:make('cash','Tutup shift',[K],[id('id','ID shift'),nonneg('physical','Kas fisik (Rp)')],'void'),
 review_shift:make('cash','Review selisih shift',[A],[id('id','ID shift')],'void'),
 capital_deposit:make('cash','Setor modal',[],[acc,rup('amount','Nominal (Rp)'),optProof]),
 transfer_cash:make('cash','Mutasi kas / bank',[K],[f('from','account','Rekening sumber'),rup('amount','Nominal (Rp)'),proof]),
 new_advance:make('receivable','Ajukan modal kulakan',[A,K],[id('partner','ID pengumpul'),rup('amount','Nominal (Rp)'),txt('purpose','Tujuan'),date]),
 approve_advance:make('receivable','Putuskan pengajuan modal',[],[id('id','ID pengajuan'),approve],'void'),
 disburse_advance:make('receivable','Cairkan modal',[K],[id('id','ID pengajuan'),acc,proof]),
 request_settlement:make('receivable','Ajukan potong piutang',[A,K],[id('purchase','ID nota'),rup('amount','Nominal (Rp)')]),
 approve_settlement:make('receivable','Putuskan potong piutang',[],[id('id','ID pengajuan'),approve],'void'),
 repay_advance:make('receivable','Pelunasan kulakan',[K],[id('partner','ID pengumpul'),rup('amount','Nominal (Rp)'),acc,optProof]),
 pay_purchase:make('purchase','Bayar nota pembelian',[K],[id('purchase','ID nota'),rup('amount','Nominal (Rp)'),acc,optProof]),
 new_adjustment:make('warehouse','Ajukan susut / opname',[G],[id('lot','ID lot'),f('kind','adjustment','Jenis'),txt('cycle','Siklus'),nonneg('actual','Berat aktual (gram)'),txt('reason','Alasan'),proof]),
 approve_adjustment:make('warehouse','Putuskan penyesuaian',[A],[id('id','ID penyesuaian'),approve],'void'),
 move_stock:make('warehouse','Pindah stok',[G],[id('lot','ID lot'),id('warehouse','ID gudang tujuan'),gram('qty','Berat (gram)'),proof]),
 new_sale:make('sale','Buat penjualan draft',[A,G],[id('buyer','ID pembeli'),id('lot','ID lot'),gram('qty','Berat fisik (gram)'),rup('price','Harga Rp/kg'),date,opt('notes','Catatan')]),
 cancel_sale:make('sale','Batalkan penjualan draft',[A],[id('id','ID penjualan')],'void'),
 deliver_sale:make('sale','Kirim penjualan',[G],[id('id','ID penjualan'),txt('waybill','Surat jalan'),proof]),
 v1_record_sale_cost:make('sale','Catat biaya penjualan',[K,F],[id('sale','ID penjualan'),f('category','saleCost','Jenis biaya'),txt('notes','Keterangan'),rup('amount','Nominal (Rp)'),acc,optProof]),
 receive_sale:make('sale','Terima pembayaran penjualan',[K],[id('sale','ID penjualan'),rup('amount','Nominal (Rp)'),acc,optProof]),
 reverse_payment:make('cash','Koreksi pembayaran',[],[id('id','ID pembayaran'),txt('reason','Alasan'),proof]),
 v1_close_period:make('accounting','Tutup buku bulan lalu',[],[f('month','date','Tanggal awal bulan (YYYY-MM-01)')],'void'),
 record_expense:make('accounting','Catat pengeluaran',[K,F],[txt('category','Kategori'),txt('notes','Keterangan'),rup('amount','Nominal (Rp)'),acc,optProof]),
 v1_reverse_expense:make('accounting','Koreksi pengeluaran / dana kembali',[],[id('id','ID pengeluaran'),txt('reason','Alasan koreksi'),proof])
});
// Freeze nested descriptors so a caller cannot alter authorization/validation.
for(const op of Object.values(operations)){for(const field of op.fields)Object.freeze(field);Object.freeze(op.fields);Object.freeze(op.roles);Object.freeze(op);}
export const enums=Object.freeze({account:Object.freeze(['CASH','BANK']),grade:Object.freeze(['A','B','C']),adjustment:Object.freeze(['SHRINK','OPNAME']),partnerKind:Object.freeze(['PETANI','PENGUMPUL','PEMBELI']),employeeRole:Object.freeze(['ADMIN','TIMBANG','KASIR','GUDANG','AKUNTAN']),saleCost:Object.freeze(['TRANSPORTASI','TENAGA_KERJA','LAINNYA'])});
export const sqlTypes=Object.freeze({id:'bigint',positive:'bigint',nonnegative:'bigint',count:'integer',text:'text',optionalText:'text',account:'text',grade:'character(1)',adjustment:'text',boolean:'boolean',date:'date',optionalId:'bigint',partnerKind:'text',employeeRole:'text',username:'text',password:'text',saleCost:'text'});
const invalid=()=>Object.assign(Error('INVALID_OPERATION'),{status:400});
const denied=()=>Object.assign(Error('FORBIDDEN'),{status:403});
const max=9223372036854775807n;
const numeric=(v,allowZero)=>typeof v==='string'&&/^(0|[1-9][0-9]{0,18})$/.test(v)&&BigInt(v)<=max&&(allowZero||v!=='0');
export const validId=v=>numeric(v,false);
export function validateActor(actor,op){if(!actor||!validId(actor.id))throw Object.assign(Error('UNAUTHORIZED'),{status:401});if(!op.roles.includes(actor.role))throw denied();return actor.id;}
export function parseOperation(action,payload,key,actor){
 if(!Object.hasOwn(operations,action))throw invalid();const op=operations[action];const actorId=validateActor(actor,op);
 if(typeof key!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key))throw invalid();
 if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).length!==op.fields.length||Object.keys(payload).some(k=>!op.fields.some(f=>f.name===k)))throw invalid();
 const normalized={};
 for(const {name,type} of op.fields){const v=payload[name];let ok=false;
  if(type==='id'||type==='positive'||type==='nonnegative')ok=numeric(v,type==='nonnegative');
  else if(type==='optionalId')ok=v===''||numeric(v,false);
  else if(type==='username')ok=typeof v==='string'&&/^[a-z0-9_.-]{1,80}$/.test(v);
  else if(type==='password')ok=typeof v==='string'&&v.length>=12&&Buffer.byteLength(v)<=256;
  else if(type==='count')ok=numeric(v,true)&&BigInt(v)<=2147483647n;
  else if(type==='boolean')ok=typeof v==='boolean';
  else if(type==='date')ok=typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v.slice(0,4)!=='0000'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
  else if(Object.hasOwn(enums,type))ok=enums[type].includes(v);
  else ok=typeof v==='string'&&Buffer.byteLength(v)<=1000&&!/[\u0000-\u001f\u007f]/.test(v)&&(type==='optionalText'||v.trim().length>0);
  if(!ok)throw invalid(); normalized[name]=v;
 }
 if(action==='v1_close_period'&&!normalized.month.endsWith('-01'))throw invalid();
 if(action==='create_partner'&&normalized.kind!=='PENGUMPUL'&&normalized.credit!=='0')throw invalid();
 if(action==='new_purchase'&&BigInt(normalized.tare)>=BigInt(normalized.gross))throw invalid();
 if(normalized.account==='BANK'&&Object.hasOwn(normalized,'proof')&&!normalized.proof.trim())throw invalid();
 return {actorId,action,key:key.toLowerCase(),payload:normalized};
}
