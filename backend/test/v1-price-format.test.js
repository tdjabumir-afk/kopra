import test from 'node:test';
import assert from 'node:assert/strict';
import * as weight from '../../frontend/workbench/weight.js';

test('price formatting preserves integer rupiah with Indonesian thousands grouping',()=>{
 assert.equal(weight.formatRupiahEdit('10000'),'10.000');
 assert.equal(weight.formatRupiahEdit('10.0000'),'100.000');
 assert.equal(weight.formatRupiahEdit(''),'');
 assert.equal(weight.formatRupiahEdit('9223372036854775807'),'9.223.372.036.854.775.807');
 assert.equal(weight.priceInputToInteger('10.000'),'10000');
 assert.equal(weight.priceInputToInteger('10000'),'10000');
 assert.equal(weight.priceInputToInteger('9.223.372.036.854.775.807'),'9223372036854775807');
});
test('invalid price and ambiguous fractional paste cannot become a transaction amount',()=>{
 for(const v of ['10.50','10,50','1e4','-1','0','01','10..000','9223372036854775808','']) assert.throws(()=>weight.priceInputToInteger(v),/Invalid price/);
});
test('bound price input formats edits, preserves digit-relative caret and rejects decimal paste',()=>{
 class Field extends EventTarget{value='';selectionStart=0;selectionEnd=0;validation='';setCustomValidity(v){this.validation=v;}setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b;}}
 const input=new Field();
 weight.bindRupiahPriceInput(input);
 function edit(value,caret,inputType){input.value=value;input.selectionStart=caret;input.selectionEnd=caret;const event=new Event('input');Object.defineProperty(event,'inputType',{value:inputType});input.dispatchEvent(event);}
 edit('10000',5,'insertText');assert.equal(input.value,'10.000');assert.equal(input.selectionStart,6);assert.equal(input.validation,'');
 edit('120.000',2,'insertText');assert.equal(input.value,'120.000');assert.equal(input.selectionStart,2);
 edit('10.50',5,'insertFromPaste');assert.equal(input.value,'10.50');assert.notEqual(input.validation,'');
 edit('25000',5,'insertFromPaste');assert.equal(input.value,'25.000');assert.equal(input.validation,'');
});
test('weight parsing and calculation remain unchanged',()=>{
 assert.equal(weight.kgToGram('1250,500'),'1250500');
 assert.deepEqual(weight.calculateWeight('100000','0','10000'),{physical:'100000',shrink:'7000',billable:'93000',total:'930000'});
});
