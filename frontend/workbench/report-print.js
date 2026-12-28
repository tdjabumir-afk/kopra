// Presentation only: never change report data, units in API, or accounting logic.
const titles={
 dashboard:'Ringkasan usaha', 'dashboard-activity':'Aktivitas bulanan', 'dashboard-monthly':'Laba rugi bulanan',
 suppliers:'Daftar mitra', 'partner-profiles':'Profil mitra', employees:'Daftar karyawan', villages:'Daftar desa', warehouses:'Daftar gudang', prices:'Harga beli harian',
 purchases:'Daftar pembelian', shifts:'Shift kasir', 'cash-balances':'Saldo kas dan bank', 'cash-history':'Riwayat kas dan bank',
 advances:'Pengajuan modal kulakan', settlements:'Potongan piutang kulakan', 'kulakan-balances':'Saldo kulakan', 'kulakan-aging':'Umur piutang kulakan', 'kulakan-card':'Kartu piutang kulakan',
 'purchase-receipts':'Laporan nota pembelian kopra', 'purchase-voids':'Koreksi nota pembelian', 'purchase-payables':'Utang pembelian',
 lots:'Lot persediaan', stock:'Persediaan gudang', 'stock-card':'Kartu stok', adjustments:'Penyesuaian stok',
 sales:'Daftar penjualan', 'sale-costs':'Biaya penjualan', 'sale-profit':'Laba penjualan', 'sale-invoices':'Laporan faktur penjualan kopra', 'sale-receivables':'Piutang pembeli',
 payments:'Pembayaran', expenses:'Pengeluaran', 'expense-reversals':'Koreksi pengeluaran', ledger:'Buku besar', 'chart-of-accounts':'Daftar akun', 'journal-entries':'Jurnal', 'journal-lines':'Rincian jurnal',
 'trial-balance':'Neraca saldo', 'profit-monthly':'Laba rugi bulanan', 'balance-sheet':'Neraca', 'cash-flow-monthly':'Arus kas bulanan',
 'closed-periods':'Periode tutup buku', 'period-balances':'Saldo periode', reconciliation:'Rekonsiliasi'
};
const labels={
 id:'ID',code:'Kode',name:'Nama',kind:'Jenis',village_id:'ID desa',active:'Aktif',profile_version:'Versi profil',has_phone:'Ada telepon',has_bank_account:'Ada rekening',username:'Nama pengguna',role_code:'Peran',island:'Pulau',
 grade:'Grade',starts_at:'Mulai berlaku',partner_id:'ID mitra',warehouse_id:'ID gudang',warehouse:'Gudang',partner:'Mitra',receipt_no:'No. nota',invoice_no:'No. faktur',status:'Status',created_at:'Dibuat',validated_at:'Divalidasi',cashier_id:'ID kasir',opened_at:'Dibuka',closed_at:'Ditutup',account_code:'Kode akun',reference:'Referensi',shift_id:'ID shift',purpose:'Tujuan',due_date:'Jatuh tempo',purchase_id:'ID pembelian',advance_id:'ID kulakan',lot_id:'ID lot',journal_id:'ID jurnal',stock_move_id:'ID mutasi stok',reason:'Alasan',proof:'Bukti',actor_id:'ID petugas',payment_status:'Status bayar',cycle:'Siklus',buyer_id:'ID pembeli',expense_id:'ID biaya',sale_id:'ID penjualan',sale_status:'Status penjualan',category:'Kategori',notes:'Catatan',reversed_at:'Dikoreksi',buyer:'Pembeli',waybill:'Surat jalan',delivered_at:'Dikirim',cash_transaction_id:'ID transaksi kas',account_name:'Nama akun',description:'Keterangan',posted_at:'Tanggal posting',entry_id:'ID entri',month:'Bulan',month_start:'Awal bulan',closed_by:'Ditutup oleh',check_name:'Pemeriksaan',
 cash_balance:'Kas tunai',bank_balance:'Saldo bank',stock_grams:'Stok fisik',stock_value:'Nilai stok',kulakan_outstanding:'Piutang kulakan',purchase_payable:'Utang pembelian',sale_receivable:'Piutang pembeli',month_revenue:'Pendapatan bulan',month_profit:'Laba bulan',purchase_value:'Nilai pembelian',purchase_grams:'Berat pembelian',sale_value:'Nilai penjualan',sale_grams:'Berat penjualan',revenue:'Pendapatan',cogs:'HPP',expenses:'Beban',profit:'Laba',credit_limit:'Limit kredit',price_per_kg:'Harga',gross_g:'Bruto',tare_g:'Tara',net_g:'Netto fisik',shrink_g:'Susut',pay_g:'Berat bayar',total:'Total',paid:'Dibayar',offset_amount:'Potong piutang',opening_balance:'Saldo awal',closing_balance:'Saldo akhir',physical_balance:'Kas fisik',difference:'Selisih',balance:'Saldo',amount:'Nominal',remaining:'Sisa',disbursed:'Dicairkan',repaid:'Dilunasi',outstanding:'Sisa tagihan',pending:'Menunggu',available_limit:'Limit tersedia',current_amount:'Belum jatuh tempo',overdue_1_30:'Terlambat 1–30 hari',overdue_31_60:'Terlambat 31–60 hari',overdue_61_90:'Terlambat 61–90 hari',overdue_over_90:'Terlambat >90 hari',running_balance:'Saldo berjalan',physical_g:'Berat fisik',qty_g:'Berat',value:'Nilai',avg_cost_per_kg:'HPP rata-rata',base_g:'Berat dasar',standard_g:'Berat standar',actual_g:'Berat aktual',actual_loss_g:'Susut aktual',variance_g:'Selisih berat',shrink_pct:'Persen susut',cost:'HPP',original_amount:'Nominal awal',transport:'Transportasi',labour:'Tenaga kerja',other:'Biaya lain',gross_profit:'Laba kotor',net_profit:'Laba bersih',net_amount:'Nominal bersih',debit:'Debit',credit:'Kredit',assets:'Aset',liabilities:'Liabilitas',capital:'Modal',retained_profit:'Laba ditahan',incoming:'Masuk',outgoing:'Keluar',net:'Arus bersih',journal_count:'Jumlah jurnal'
};
const grams=new Set('stock_grams purchase_grams sale_grams gross_g tare_g net_g shrink_g pay_g physical_g qty_g base_g standard_g actual_g actual_loss_g variance_g'.split(' '));
const rupiah=new Set('cash_balance bank_balance stock_value kulakan_outstanding purchase_payable sale_receivable month_revenue month_profit purchase_value sale_value revenue cogs expenses profit credit_limit price_per_kg total paid offset_amount opening_balance closing_balance physical_balance difference balance amount remaining disbursed repaid outstanding pending available_limit current_amount overdue_1_30 overdue_31_60 overdue_61_90 overdue_over_90 running_balance value avg_cost_per_kg cost original_amount transport labour other gross_profit net_profit net_amount debit credit assets liabilities capital retained_profit incoming outgoing net'.split(' '));
const moneyPerKg=new Set(['price_per_kg','avg_cost_per_kg']);
const groupsForReceipts=[
 ['Identitas dan status',['id','receipt_no','partner','warehouse','grade','status','validated_at']],
 ['Rincian timbangan',['gross_g','tare_g','net_g','shrink_g','pay_g']],
 ['Rincian keuangan',['price_per_kg','total','paid','offset_amount','outstanding']]
];
const groupsForSales=[
 ['Identitas faktur',['id','invoice_no','buyer','waybill','due_date','delivered_at']],
 ['Rincian timbangan',['qty_g','shrink_g','pay_g']],
 ['Rincian keuangan',['price_per_kg','total','paid','outstanding']]
];
const decimal=/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/;
function grouped(raw){
 const [whole,fraction]=raw.split('.');
 return whole.replace(/\B(?=(\d{3})+(?!\d))/g,'.')+(fraction!==undefined?','+fraction:'');
}
function kilograms(raw){
 if(!/^-?(?:0|[1-9][0-9]*)$/.test(raw))return null;
 const negative=raw.startsWith('-'),digits=(negative?raw.slice(1):raw).padStart(4,'0');
 const whole=digits.slice(0,-3).replace(/^0+(?=\d)/,'');
 const fraction=digits.slice(-3).replace(/0+$/,'');
 return grouped((negative?'-':'')+whole+(fraction?'.'+fraction:''));
}
function unit(report,key){
 if(grams.has(key))return 'kg';
 if(report==='reconciliation'&&key==='difference')return ''; // mixed source units, no inference
 if(moneyPerKg.has(key))return 'Rp/kg';
 if(rupiah.has(key))return 'Rp';
 if(key==='shrink_pct')return '%';
 return '';
}
export function reportTitle(report){return Object.hasOwn(titles,report)?titles[report]:report.replaceAll('-',' ');}
export function reportColumn(report,key){
 const base=key==='outstanding'&&['purchase-receipts','purchase-payables'].includes(report)?'Sisa utang':key==='pay_g'&&['sales','sale-invoices','sale-profit'].includes(report)?'Berat tagih':Object.hasOwn(labels,key)?labels[key]:key.replaceAll('_',' ');
 const labelUnit=unit(report,key);
 return {key,label:base,unit:labelUnit,identifier:key==='id'||key.endsWith('_id')||key==='receipt_no'||key==='invoice_no',numeric:Boolean(labelUnit)||key==='journal_count'||(report==='reconciliation'&&key==='difference')};
}
export function reportValue(report,key,value){
 if(value==null||value==='')return '—';
 const raw=String(value);
 if(grams.has(key))return kilograms(raw)??raw+' g (sumber)';
 if(reportColumn(report,key).numeric&&decimal.test(raw))return grouped(raw);
 if(['status','sale_status'].includes(key)&&raw==='VOIDED')return 'DIBATALKAN (VOIDED)';
 if(['status','sale_status'].includes(key)&&raw==='VALIDATED')return 'SAH (VALIDATED)';
 return raw;
}
// Split wide datasets into bands rather than compress or drop columns. The same
// row number anchors every band. Numeric values are never broken across lines.
export function planReport(report,columns,rows){
 const specs=columns.map(key=>{
  const c=reportColumn(report,key),values=rows.map(r=>reportValue(report,key,r[key]));
  const longest=Math.max(0,...values.map(v=>v.length));
  return {...c,weight:c.numeric||c.identifier?Math.max(12,longest+3):Math.min(26,Math.max(12,c.label.length+2,longest+2))};
 });
 const byKey=new Map(specs.map(c=>[c.key,c]));
 const explicit=report==='purchase-receipts'?groupsForReceipts:report==='sale-invoices'?groupsForSales:null;
 const initial=explicit&&explicit.flatMap(g=>g[1]).length===columns.length&&explicit.flatMap(g=>g[1]).every(k=>byKey.has(k))
  ?explicit.map(([label,keys])=>({label,columns:keys.map(k=>byKey.get(k))}))
  :[{label:'Rincian laporan',columns:specs}];
 const output=[];
 for(const band of initial){
  let group=[],width=0;
  const flush=()=>{if(group.length){output.push({label:band.label,columns:group});group=[];width=0;}};
  for(const c of band.columns){if(group.length&&(width+c.weight>(band.columns.every(c=>!c.numeric)?145:110)||group.length>=7))flush();group.push(c);width+=c.weight;}flush();
 }
 return output;
}
export function renderPrintReport(doc,{name,columns,rows,filters={},defs={},offset=0,scope='all',now=new Date()}){
 if(!Array.isArray(columns)||!columns.length||!Array.isArray(rows)||rows.length>2000)throw Error('Laporan tidak valid');
 const el=(tag,text,cls)=>{const e=doc.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const fragment=doc.createDocumentFragment();
 const top=el('div',undefined,'report-heading');
 top.append(el('p','KOPRA · SANDBOX / LAPORAN UJI','eyebrow'),el('h1',reportTitle(name)),el('p',(scope==='page'?'Halaman '+(Math.floor(offset/50)+1):'Semua hasil filter')+' · '+rows.length+' baris · '+new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jayapura'}).format(now)+' WIT','report-meta'));
 const criteria=Object.entries(filters).map(([k,v])=>(Object.hasOwn(defs,k)?defs[k].label:k)+': '+v);
 top.append(el('p',criteria.length?criteria.join(' · '):'Filter: semua data','report-criteria'));
 fragment.append(top);
 if(!rows.length)fragment.append(el('p','Tidak ada data untuk filter ini.'));
 if(rows.length){
  const bands=planReport(name,columns,rows);
  bands.forEach((band,i)=>{
   const section=el('section',undefined,'report-band');
   const title=band.label+(bands.length>1?' · '+(i+1)+'/'+bands.length:'');
   const table=el('table'),head=el('thead'),labelRow=el('tr'),heading=el('th',title,'report-band-heading');
   heading.colSpan=band.columns.length+1;labelRow.append(heading);head.append(labelRow);
   const header=el('tr');header.append(el('th','Baris','report-row-number'));
   for(const c of band.columns){const th=el('th',c.label,c.numeric?'report-number-header':'');if(c.unit)th.append(el('span',c.unit,'report-unit'));header.append(th);}
   head.append(header);table.append(head);
   const body=el('tbody');
   rows.forEach((r,j)=>{const tr=el('tr');tr.append(el('td',String(offset+j+1),'report-row-number'));
    for(const c of band.columns)tr.append(el('td',reportValue(name,c.key,r[c.key]),c.numeric?'report-number':c.identifier?'report-code':'report-text'));
    body.append(tr);
   });
   table.append(body);section.append(table);fragment.append(section);
  });
 }
 if(name==='reconciliation')fragment.append(el('small','Selisih menggunakan satuan sumber masing-masing pemeriksaan, tanpa konversi.'));
 if(['purchase-receipts','purchases'].includes(name))fragment.append(el('small','Nota DIBATALKAN bukan tagihan; nominal historis tetap ditampilkan.'));
 fragment.append(el('small','Snapshot laporan uji, bukan dokumen produksi. Nomor baris menghubungkan bagian laporan.'));
 return fragment;
}
