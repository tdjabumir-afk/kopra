import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyWorkbook,columns,unpackNative} from '../src/build-v1/desktop-export-audit.js';
import {buildWorkbook} from '../../frontend/workbench/workbook.js';
const a={id:'1',receipt_no:'KPR-00001',partner:'SYNTHETIC Collector',warehouse:'Gudang Utama',grade:'A',gross_g:'1000000',tare_g:'20000',net_g:'980000',shrink_g:'68600',pay_g:'911400',price_per_kg:'10000',total:'9114000',paid:'1000000',offset_amount:'500000',outstanding:'7614000',status:'VALIDATED',validated_at:'2026-12-27 22:59:34.294248+09'};
const b={...a,id:'2',receipt_no:'KPR-00002',partner:'SYNTHETIC PETANI',grade:'B',gross_g:'100000',tare_g:'0',net_g:'100000',shrink_g:'7000',pay_g:'93000',total:'930000',paid:'0',offset_amount:'0',outstanding:'0',status:'VOIDED'};
const book=(rows,cols=columns,title='purchase-receipts')=>buildWorkbook(title,cols,rows);
test('accept native page export two fixture receipts and exact numeric totals',()=>{
 const r=verifyWorkbook(book([b,a]),'page');assert.equal(r.numericCells,20);assert.equal(r.rows,2);assert.equal(r.outstandingSum,'7614000');assert.equal(r.freeze,true);assert.equal(r.filter,true);
 assert.deepEqual(verifyWorkbook(book([a,b]),'page'),r);
});
test('accept original filtered Grade A only; reject wrong row count or wrong receipt',()=>{
 const r=verifyWorkbook(book([a]),'grade-a');assert.equal(r.numericCells,10);assert.equal(r.outstandingSum,'7614000');
 assert.throws(()=>verifyWorkbook(book([a,b]),'grade-a'));assert.throws(()=>verifyWorkbook(book([b]),'grade-a'));assert.throws(()=>verifyWorkbook(book([a]),'page'));
});
test('reject text numbers, incorrect amount, duplicate and wrong report/column order',()=>{
 for(const r of [{...a,total:'09114000'},{...a,paid:'999999'},{...a,status:'VOIDED'},{...a,partner:'OTHER'}])assert.throws(()=>verifyWorkbook(book([r]),'grade-a'));
 assert.throws(()=>verifyWorkbook(book([a,a]),'page'));assert.throws(()=>verifyWorkbook(book([a],columns,'purchases'),'grade-a'));assert.throws(()=>verifyWorkbook(book([a],[...columns].reverse()),'grade-a'));
});
test('reject truncated, CRC damaged, central mismatch and non-native packages',()=>{
 const valid=Buffer.from(book([a]));assert.equal(unpackNative(valid).size,6);
 assert.throws(()=>unpackNative(valid.subarray(0,valid.length-1)));
 const corrupted=Buffer.from(valid);corrupted[100]^=1;assert.throws(()=>unpackNative(corrupted));
 const central=Buffer.from(valid);const offset=central.readUInt32LE(central.length-22+16);central.writeUInt32LE(123,offset+42);assert.throws(()=>unpackNative(central));
 assert.throws(()=>unpackNative(Buffer.from('not xlsx')));
});
