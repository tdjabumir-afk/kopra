import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reads} from '../src/build-v1/read-catalog.js';
import {reportTitle,reportColumn,reportValue,planReport,renderPrintReport} from '../../frontend/workbench/report-print.js';

const receipt={id:'1',receipt_no:'KPR-00001',partner:'SYNTHETIC Collector 1156f184a0',warehouse:'Gudang Utama',grade:'A',gross_g:'1000000',tare_g:'20000',net_g:'980000',shrink_g:'68600',pay_g:'911400',price_per_kg:'10000',total:'9114000',paid:'1000000',offset_amount:'500000',outstanding:'7614000',status:'VALIDATED',validated_at:'2026-12-27 22:59:34.294248+09'};
const cols=reads['purchase-receipts'].columns;
test('Grade A PDF shows exact amounts and kilograms without changing source',()=>{
 const original=JSON.stringify(receipt);
 for(const [key,expected] of Object.entries({gross_g:'1.000',tare_g:'20',net_g:'980',shrink_g:'68,6',pay_g:'911,4',price_per_kg:'10.000',total:'9.114.000',paid:'1.000.000',offset_amount:'500.000',outstanding:'7.614.000'}))assert.equal(reportValue('purchase-receipts',key,receipt[key]),expected);
 assert.equal(reportColumn('purchase-receipts','price_per_kg').unit,'Rp/kg');
 assert.equal(reportColumn('purchase-receipts','outstanding').label,'Sisa utang');
 assert.equal(reportColumn('purchase-receipts','gross_g').unit,'kg');
 assert.equal(JSON.stringify(receipt),original);
});
test('precision-safe signed formatting, identifiers, missing fields and mixed reconciliation units',()=>{
 assert.equal(reportValue('stock','qty_g','-9223372036854775808'),'-9.223.372.036.854.775,808');
 assert.equal(reportValue('sales','total','9223372036854775807'),'9.223.372.036.854.775.807');
 assert.equal(reportValue('stock','qty_g','1'),'0,001');
 assert.equal(reportValue('stock','qty_g','0'),'0');
 assert.equal(reportValue('sales','total','-0.125'),'-0,125');
 assert.equal(reportValue('sales','total',null),'—');
 assert.equal(reportValue('purchases','id','000123'),'000123');
 assert.equal(reportValue('purchases','status','VOIDED'),'DIBATALKAN (VOIDED)');
 assert.equal(reportValue('purchases','status','VALIDATED'),'SAH (VALIDATED)');
 assert.equal(reportColumn('reconciliation','difference').unit,'');
 assert.equal(reportValue('reconciliation','difference','1000'),'1.000');
 assert.equal(reportValue('stock','qty_g','1.5'),'1.5 g (sumber)');
});
test('every catalog report maps to Indonesian headings, no columns dropped for wide datasets',()=>{
 for(const [name,{columns}] of Object.entries(reads)){
  assert.notEqual(reportTitle(name),name.replaceAll('-',' '),name);
  const sample=Object.fromEntries(columns.map(k=>[k,'9223372036854775807']));
  const bands=planReport(name,columns,[sample]);
  assert.deepEqual(bands.flatMap(b=>b.columns.map(c=>c.key)).sort(),[...columns].sort(),name);
  for(const b of bands)assert.ok(b.columns.length<=7,name);
  for(const k of columns)assert.notEqual(reportColumn(name,k).label,k.includes('_')?k.replaceAll('_',' '):'__never__',name+' '+k);
 }
 const bands=planReport('purchase-receipts',cols,[receipt]);
 assert.deepEqual(bands.map(b=>b.label),['Identitas dan status','Rincian timbangan','Rincian keuangan']);
});
class FakeElement{
 constructor(tag){this.tag=tag;this.children=[];this.textContent='';this.className='';}
 append(...nodes){this.children.push(...nodes);}
}
const doc={createElement:t=>new FakeElement(t),createDocumentFragment:()=>new FakeElement('fragment')};
const walk=n=>[n,...n.children.flatMap(walk)];
test('filtered PDF preview renders all data as text, one row per band, linked by row number',()=>{
 const fragment=renderPrintReport(doc,{name:'purchase-receipts',columns:cols,rows:[receipt],filters:{grade:'A'},defs:{grade:{label:'Grade'}},now:new Date('2026-12-28T01:00:00Z')});
 const nodes=walk(fragment),texts=nodes.map(n=>n.textContent);
 for(const v of ['KPR-00001','Grade: A','7.614.000','SAH (VALIDATED)','kg','Rp','Rp/kg'])assert.ok(texts.includes(v),v);
 assert.ok(texts.some(t=>t.includes('1 baris')&&t.includes('WIT')));
 assert.equal(nodes.filter(n=>n.tag==='tbody').length,3);
 assert.equal(nodes.filter(n=>n.tag==='td'&&n.className==='report-row-number'&&n.textContent==='1').length,3);
 assert.equal(nodes.filter(n=>n.tag==='td'&&n.className!=='report-row-number').length,17);
});
test('page snapshot preserves independent filter, offset, literal hostile text, and empty status',()=>{
 const note='<img src=x onerror=alert(1)>';const fragment=renderPrintReport(doc,{name:'expenses',columns:['id','notes','amount'],rows:[{id:'00001',notes:note,amount:'10000'}],offset:50,scope:'page',filters:{search:'<tag>'}});
 const nodes=walk(fragment);
 assert.ok(nodes.some(n=>n.tag==='td'&&n.textContent===note));
 assert.ok(nodes.some(n=>n.className==='report-row-number'&&n.textContent==='51'));
 assert.ok(nodes.some(n=>n.textContent.includes('Halaman 2')));
 assert.ok(nodes.some(n=>n.textContent.includes('<tag>')));
 assert.equal(walk(renderPrintReport(doc,{name:'expenses',columns:['id'],rows:[]})).filter(n=>n.tag==='table').length,0);
 assert.throws(()=>renderPrintReport(doc,{name:'expenses',columns:['id'],rows:Array(2001).fill({id:'1'})}),/tidak valid/);
});
test('report stylesheet uses browser-selected page without named-page transition and both print handlers share preview',()=>{
 const root=new URL('../../',import.meta.url),css=readFileSync(new URL('frontend/workbench/style.css',root),'utf8'),app=readFileSync(new URL('frontend/workbench/app.js',root),'utf8'),http=readFileSync(new URL('backend/src/build-v1/http.js',root),'utf8');
 assert.doesNotMatch(css,/@page\s+kopra-report|(?:^|[;{])\s*page\s*:/m);
 assert.match(css,/body\.report-mode\{background:white\}/);
 assert.match(css,/Choose A4 landscape in the report print dialog/);
 assert.match(css,/\.report-mode main > :not\(#receipt\)\{display:none!important\}/);
 assert.match(css,/\.report-mode \.report-band \.report-number,.*white-space:nowrap/);
 assert.match(app,/showReport\(name,rows,\{\.\.\.reportFilters\},offset,'page'\)/);
 assert.match(app,/showReport\(name,d.data,filters,0,'all'\)/);
 assert.match(app,/classList.remove\('receipt-mode','report-mode'\)/);
 assert.match(http,/\['\/report-print.js',\['report-print.js','text\/javascript'\]\]/);
});
test('all-filter preview retains every row up to the export limit, with identical band row numbers',()=>{
 const data=Array.from({length:2000},(_,i)=>({...receipt,id:String(i+1),receipt_no:'KPR-'+String(i+1).padStart(5,'0')}));
 const nodes=walk(renderPrintReport(doc,{name:'purchase-receipts',columns:cols,rows:data}));
 const bodies=nodes.filter(n=>n.tag==='tbody');
 assert.equal(bodies.length,3);
 for(const body of bodies){assert.equal(body.children.length,2000);assert.equal(body.children[1999].children[0].textContent,'2000');}
});
