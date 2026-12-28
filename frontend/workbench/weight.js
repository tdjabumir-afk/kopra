// Exact integer grams and rupiah. Postgres round(numeric) rounds positive halves up.
const max=9223372036854775807n;
function integer(v,zero=true){if(typeof v!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(v))throw Error('Invalid weight');const n=BigInt(v);if(n>max||(!zero&&n===0n))throw Error('Invalid weight');return n;}
export function calculateWeight(gross,tare,price=null){const g=integer(gross,false),t=integer(tare);if(t>=g)throw Error('Invalid tare');const physical=g-t,shrink=(physical*7n+50n)/100n,billable=physical-shrink;const total=price===null?null:(billable*integer(price,false)+500n)/1000n;if(total!==null&&(total===0n||total>max))throw Error('Invalid total');return {physical:physical.toString(),shrink:shrink.toString(),billable:billable.toString(),total:total===null?null:total.toString()};}
// UI only: enter kilograms with up to three decimal places, no thousands grouping.
// The API remains exact integer grams.
export function kgToGram(value){if(typeof value!=='string'||!/^(0|[1-9][0-9]{0,15})([.,][0-9]{1,3})?$/.test(value))throw Error('Invalid kilograms');const [whole,fraction='']=value.replace(',','.').split('.');const grams=BigInt(whole)*1000n+BigInt(fraction.padEnd(3,'0'));if(grams>max)throw Error('Invalid kilograms');return grams.toString();}
export const kgFields=Object.freeze({new_purchase:Object.freeze(['gross','tare']),new_sale:Object.freeze(['qty']),move_stock:Object.freeze(['qty']),new_adjustment:Object.freeze(['actual'])});

// Indonesian grouping is presentation only. API price remains an exact positive integer rupiah.
export function formatRupiahEdit(value){
 if(typeof value!=='string'||!/^[0-9.]*$/.test(value))throw Error('Invalid price');
 return value.replaceAll('.','').replace(/\B(?=(\d{3})+(?!\d))/g,'.');
}
export function priceInputToInteger(value,allowZero=false){
 if(typeof value!=='string'||!(/^(?:0|[1-9][0-9]{0,18})$/.test(value)||/^[1-9][0-9]{0,2}(?:\.[0-9]{3})+$/.test(value)))throw Error('Invalid price');
 const digits=value.replaceAll('.','');
 if(digits.length>19||(!allowZero&&BigInt(digits)===0n)||BigInt(digits)>max)throw Error('Invalid price');
 return digits;
}
export function bindRupiahPriceInput(input,{allowZero=false,perKg=true}={}){
 input.inputMode='numeric';
 input.pattern='(?:[0-9]+|[0-9]{1,3}(?:\\.[0-9]{3})+)';
 input.maxLength=25;
 input.placeholder='Contoh 10.000';
 input.title='Rupiah bulat'+(perKg?' per kg':'')+', titik sebagai pemisah ribuan';
 // Chrome may restore a prior form value without a normal typing event.
 input.autocomplete='off';
 input.classList?.add('kopra-rupiah-input');
 input.addEventListener('beforeinput',e=>{
  if(e.inputType==='insertText'&&e.data&&!/^[0-9]+$/.test(e.data))e.preventDefault();
 });
 const synchronize=(directEdit=false)=>{
  try{
   const before=input.value;
   // External replacement (autofill/paste/change/blur) must be valid as-is.
   // Only genuine digit typing/deletion may leave a partial generated separator.
   if(before&&!directEdit)priceInputToInteger(before,allowZero);
   const caret=input.selectionStart??before.length, digitsBefore=before.slice(0,caret).replace(/[^0-9]/g,'').length;
   const formatted=formatRupiahEdit(before);
   if(formatted)priceInputToInteger(formatted,allowZero);
   if(formatted!==before){
    input.value=formatted;
    let position=0,seen=0;
    while(position<formatted.length&&seen<digitsBefore){if(/[0-9]/.test(formatted[position]))seen++;position++;}
    input.setSelectionRange(position,position);
   }
   input.setCustomValidity('');
  }catch{input.setCustomValidity('Masukkan rupiah bulat, contoh 10.000.');}
 };
 input.addEventListener('input',e=>synchronize(e.inputType==='insertText'||String(e.inputType??'').startsWith('delete')));
 for(const event of ['focus','change','blur'])input.addEventListener(event,()=>synchronize());
 // CSS autofill notification handles Chrome-filled values even without input.
 input.addEventListener('animationstart',e=>{if(e.animationName==='kopra-rupiah-autofill')synchronize();});
 synchronize();

}

// Only declared monetary fields; IDs, counts, grams, dates and text are not money.
export function rupiahField(field){
 if(!field||!['positive','nonnegative'].includes(field.type)||!['price','amount','credit','physical'].includes(field.name)||!field.label.includes('Rp'))return null;
 return {allowZero:field.type==='nonnegative',perKg:field.name==='price'};
}
export function normalizeRupiahFields(fields,payload){
 const normalized={...payload};
 for(const field of fields){const options=rupiahField(field);if(options)normalized[field.name]=priceInputToInteger(payload[field.name],options.allowZero);}
 return normalized;
}
