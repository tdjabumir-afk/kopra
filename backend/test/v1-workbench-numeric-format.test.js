import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {operations} from '../src/build-v1/catalog.js';
import {reads} from '../src/build-v1/read-catalog.js';
import {rupiahField,normalizeRupiahFields,bindRupiahPriceInput,priceInputToInteger,calculateWeight,kgToGram,kgFields} from '../../frontend/workbench/weight.js';
import {reportColumn,reportValue} from '../../frontend/workbench/report-print.js';

test('all 41 operation descriptors distinguish rupiah inputs, gram inputs, counts and identifiers',()=>{
 let count=0;
 for(const [name,op] of Object.entries(operations)){
  for(const field of op.fields){
   const expected=['positive','nonnegative'].includes(field.type)&&field.label.includes('Rp');
   const options=rupiahField(field);
   assert.equal(Boolean(options),expected,name+':'+field.name);
   if(options){count++;assert.equal(options.allowZero,field.type==='nonnegative');assert.equal(options.perKg,field.name==='price');}
   if(kgFields[name]?.includes(field.name))assert.equal(options,null);
  }
 }
 assert.equal(Object.keys(operations).length,41);assert.ok(count>10);
});
test('every monetary operation normalization preserves exact integers and other fields',()=>{
 for(const op of Object.values(operations)){
  const raw=Object.fromEntries(op.fields.map(f=>[f.name,rupiahField(f)?'9.223.372.036.854.775.807':'007']));
  const parsed=normalizeRupiahFields(op.fields,raw);
  for(const f of op.fields)assert.equal(parsed[f.name],rupiahField(f)?'9223372036854775807':'007');
 }
 const fields=operations.create_partner.fields;
 assert.equal(normalizeRupiahFields(fields,{credit:'0',name:'007'}).credit,'0');
 assert.throws(()=>normalizeRupiahFields(operations.new_sale.fields,{price:'0'}));
 for(const bad of ['10,50','12.34','01','1e3','9.223.372.036.854.775.808'])assert.throws(()=>priceInputToInteger(bad,true));
 assert.equal(priceInputToInteger('0',true),'0');
});
test('zero permitted for credit and closing physical cash, not transaction payment',()=>{
 class Field extends EventTarget{value='';selectionStart=0;validation='';setSelectionRange(a){this.selectionStart=a;}setCustomValidity(v){this.validation=v;}}
 for(const [allowZero,value,expectedValid] of [[true,'0',true],[false,'0',false],[true,'1000000',true],[true,'10.50',false]]){
  const f=new Field();bindRupiahPriceInput(f,{allowZero,perKg:false});f.value=value;f.selectionStart=value.length;
  const e=new Event('input');Object.defineProperty(e,'inputType',{value:'insertFromPaste'});f.dispatchEvent(e);
  assert.equal(!f.validation,expectedValid);
  if(value==='1000000')assert.equal(f.value,'1.000.000');
 }
});
test('all 44 reports maintain unit-aware exact numeric formatting, identifiers untouched',()=>{
 assert.equal(Object.keys(reads).length,44);
 const grams=new Set('stock_grams purchase_grams sale_grams gross_g tare_g net_g shrink_g pay_g physical_g qty_g base_g standard_g actual_g actual_loss_g variance_g'.split(' '));
 for(const [report,def] of Object.entries(reads)){
  for(const key of def.columns){
   const spec=reportColumn(report,key);
   if(grams.has(key)){assert.equal(spec.unit,'kg');assert.equal(reportValue(report,key,'1250500'),'1.250,5');assert.equal(reportValue(report,key,'-1001'),'-1,001');}
   else if(spec.numeric){assert.equal(reportValue(report,key,'9223372036854775807'),'9.223.372.036.854.775.807');}
   else if(spec.identifier)assert.equal(reportValue(report,key,'00007'),'00007');
  }
 }
 assert.equal(reportColumn('reconciliation','difference').unit,'');
 assert.equal(reportColumn('purchase-receipts','price_per_kg').unit,'Rp/kg');
 assert.equal(reportValue('sales','shrink_pct','7.00'),'7,00');
 assert.equal(reportValue('sales','total',null),'—');
});
test('sale preview uses canonical price, weight math exact and export source remains raw',()=>{
 assert.equal(calculateWeight(kgToGram('1250,500'),'0',priceInputToInteger('10.000')).total,'11629650');
 const app=readFileSync(new URL('../../frontend/workbench/app.js',import.meta.url),'utf8');
 assert.match(app,/n==='new_sale'\?priceInputToInteger\(v.price\):null/);
 assert.match(app,/p=normalizeRupiahFields\(op.fields,p\)/);
 assert.match(app,/reportColumn\(n,c\).numeric\?reportValue\(n,c,row\[c\]\)/);
 assert.match(app,/buildWorkbook\(name,cols,rows\)/);
 assert.ok(app.includes('rows.map(r=>cols.map(c=>r[c]))].map(r=>r.map(quote)'));
});
