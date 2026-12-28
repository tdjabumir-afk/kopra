import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindRupiahPriceInput,normalizeRupiahFields,rupiahField} from '../../frontend/workbench/weight.js';
import {operations} from '../src/build-v1/catalog.js';
class Field extends EventTarget{
 value='';selectionStart=0;validation='';classes=[];
 classList={add:name=>this.classes.push(name)};
 setCustomValidity(v){this.validation=v;}
 setSelectionRange(a){this.selectionStart=a;}
 change(value,event,option={}){
  this.value=value;this.selectionStart=value.length;
  const e=new Event(event);for(const [k,v] of Object.entries(option))Object.defineProperty(e,k,{value:v});
  this.dispatchEvent(e);
 }
}
test('modal kulakan exact display on browser autofill events without typing',()=>{
 const spec=operations.new_advance.fields.find(f=>f.name==='amount');
 for(const [event,option] of [['input',{}],['focus',{}],['change',{}],['blur',{}],['animationstart',{animationName:'kopra-rupiah-autofill'}]]){
  const input=new Field();bindRupiahPriceInput(input,rupiahField(spec));
  input.change('3500000',event,option);
  assert.equal(input.value,'3.500.000',event);assert.equal(input.validation,'');
  assert.equal(normalizeRupiahFields([spec],{amount:input.value}).amount,'3500000');
  assert.equal(input.autocomplete,'off');assert.ok(input.classes.includes('kopra-rupiah-input'));
 }
});
test('unknown event / autofill never silently converts invalid or ambiguous amount',()=>{
 for(const value of ['3.50','3,50','01','1e5','0','9.223.372.036.854.775.808']){
  for(const event of ['input','change','blur','animationstart']){
   const f=new Field();bindRupiahPriceInput(f);
   f.change(value,event,{animationName:'kopra-rupiah-autofill'});
   assert.equal(f.value,value);assert.notEqual(f.validation,'');
  }
 }
});
test('typing and deletion remain usable, prefilled zero allowed only for nonnegative input',()=>{
 const f=new Field();bindRupiahPriceInput(f);
 f.change('3500000','input',{inputType:'insertText'});assert.equal(f.value,'3.500.000');
 f.change('3.50.000','input',{inputType:'deleteContentBackward'});assert.equal(f.value,'350.000');
 const zero=new Field();zero.value='0';bindRupiahPriceInput(zero,{allowZero:true});assert.equal(zero.validation,'');
});
test('autofill CSS is limited to monetary-class input, matching animation event name',()=>{
 const css=readFileSync(new URL('../../frontend/workbench/style.css',import.meta.url),'utf8');
 assert.match(css,/input\.kopra-rupiah-input:-webkit-autofill\{animation-name:kopra-rupiah-autofill/);
});
