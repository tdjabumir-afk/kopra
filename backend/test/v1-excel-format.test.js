import test from 'node:test';
import assert from 'node:assert/strict';
import {buildWorkbook,countTextMeasures,crc32} from '../../frontend/workbench/workbook.js';
import {reads} from '../src/build-v1/read-catalog.js';

// ZIP entries are stored uncompressed; independently check CRC and package names.
function entries(bytes){
 const b=Buffer.from(bytes),files={};let p=0;
 while(b.readUInt32LE(p)===0x04034b50){
  const size=b.readUInt32LE(p+18),len=b.readUInt16LE(p+26),extra=b.readUInt16LE(p+28);
  assert.equal(b.readUInt16LE(p+8),0);
  const start=p+30+len+extra,name=b.toString('utf8',p+30,p+30+len),data=b.subarray(start,start+size);
  assert.equal(crc32(data),b.readUInt32LE(p+14));files[name]=data.toString('utf8');p=start+size;
 }
 assert.equal(b.readUInt32LE(p),0x02014b50);return files;
}
const fixture={id:'1',receipt_no:'KPR-00001',partner:'SYNTHETIC Collector',warehouse:'Gudang Utama',grade:'A',gross_g:'1000000',tare_g:'20000',net_g:'980000',shrink_g:'68600',pay_g:'911400',price_per_kg:'10000',total:'9114000',paid:'1000000',offset_amount:'500000',outstanding:'7614000',status:'VALIDATED',validated_at:'2026-12-27 22:59:34.294248+09'};
test('purchase receipt export preserves grams, rupiah and identifiers with numeric number formats',()=>{
 const cols=reads['purchase-receipts'].columns,rows=[fixture],files=entries(buildWorkbook('purchase-receipts',cols,rows)),sheet=files['xl/worksheets/sheet1.xml'];
 for(const [cell,value] of Object.entries({F2:'1000000',G2:'20000',H2:'980000',I2:'68600',J2:'911400',K2:'10000',L2:'9114000',M2:'1000000',N2:'500000',O2:'7614000'}))assert.ok(sheet.includes(`<c r="${cell}" s="2" t="n"><v>${value}</v></c>`));
 assert.match(sheet,/<c r="A2" s="4" t="inlineStr">.*?>1<\/t>/);assert.match(sheet,/KPR-00001/);
 assert.equal(countTextMeasures(cols,rows),0);
 assert.match(sheet,/<pane ySplit="1" topLeftCell="A2"/);assert.match(sheet,/<autoFilter ref="A1:Q2"\/>/);assert.equal((sheet.match(/<col /g)||[]).length,17);
 assert.match(files['xl/styles.xml'],/numFmtId="3"/);assert.match(files['[Content_Types].xml'],/\/xl\/styles.xml/);assert.match(files['xl/_rels/workbook.xml.rels'],/Target="styles.xml"/);
});
test('precision limit, negative values, zero, decimals, blanks and formula injection',()=>{
 const cols=['id','code','notes','total','debit','credit','avg_cost_per_kg','amount','price_per_kg','difference'];
 const rows=[{id:'9223372036854775807',code:'00042',notes:'=1+1<&',total:'999999999999999',debit:'1000000000000000',credit:'-10',avg_cost_per_kg:'12.345',amount:'0',price_per_kg:null,difference:'-9223372036854775808'}];
 const sheet=entries(buildWorkbook('test',cols,rows))['xl/worksheets/sheet1.xml'];
 assert.match(sheet,/<c r="D2" s="2" t="n"><v>999999999999999<\/v>/);
 assert.match(sheet,/<c r="E2" s="4" t="inlineStr"><is><t xml:space="preserve">1000000000000000<\/t>/);
 assert.match(sheet,/<c r="F2" s="2" t="n"><v>-10<\/v>/);
 assert.match(sheet,/<c r="G2" s="3" t="n"><v>12.345<\/v>/);
 assert.match(sheet,/<c r="H2" s="2" t="n"><v>0<\/v>/);
 assert.match(sheet,/<c r="I2" s="4" t="inlineStr"><is><t xml:space="preserve"><\/t>/);
 for(const v of ['9223372036854775807','00042','=1+1&lt;&amp;','-9223372036854775808'])assert.ok(sheet.includes(v));
 assert.doesNotMatch(sheet,/<f(?:\s|>)/);assert.equal(countTextMeasures(cols,rows),2);
});
test('unknown fields and malformed or ambiguous measures stay text',()=>{
 const cols=['unknown','total'];const rows=['01','1e2','1,000','1.123456789012345','+1',' 12','-','@SUM(A1)'].map(total=>({unknown:'123',total}));
 const sheet=entries(buildWorkbook('test',cols,rows))['xl/worksheets/sheet1.xml'];
 assert.doesNotMatch(sheet,/t="n"/);assert.equal(countTextMeasures(cols,rows),rows.length);
});
test('every read catalog measure is numeric and other fields remain text',()=>{
 const nonMeasures=new Set('id code name kind village_id active profile_version has_phone has_bank_account username role_code created_at island grade starts_at partner_id warehouse_id status cashier_id opened_at closed_at account_code reference shift_id purpose due_date purchase_id advance_id receipt_no partner warehouse validated_at lot_id journal_id stock_move_id reason proof actor_id payment_status cycle buyer_id expense_id sale_id sale_status category notes reversed_at buyer invoice_no waybill delivered_at cash_transaction_id account_name description posted_at entry_id month month_start closed_by check_name'.split(' '));
 for(const [report,{columns}] of Object.entries(reads)){
  const sheet=entries(buildWorkbook(report,columns,[Object.fromEntries(columns.map(k=>[k,'123']))]))['xl/worksheets/sheet1.xml'];
  const count=(sheet.match(/t="n"/g)||[]).length;
  assert.equal(count,columns.filter(k=>!nonMeasures.has(k)).length,report);
 }
});
test('page vs all filtered rows, bounds, empty export and no implicit truncation',()=>{
 const cols=['id','total'];const rows=Array.from({length:2000},(_,i)=>({id:String(i+1),total:String(i)}));
 for(const size of [0,50,51,2000]){
  const sheet=entries(buildWorkbook('test',cols,rows.slice(0,size)))['xl/worksheets/sheet1.xml'];
  assert.ok(sheet.includes(`<autoFilter ref="A1:B${size+1}"/>`));assert.equal((sheet.match(/<row /g)||[]).length,size+1);
 }
 assert.throws(()=>buildWorkbook('test',cols,[...rows,rows[0]]),/Invalid workbook/);
});
