// Exact integer grams and rupiah. Postgres round(numeric) rounds positive halves up.
const max=9223372036854775807n;
function integer(v,zero=true){if(typeof v!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(v))throw Error('Invalid weight');const n=BigInt(v);if(n>max||(!zero&&n===0n))throw Error('Invalid weight');return n;}
export function calculateWeight(gross,tare,price=null){const g=integer(gross,false),t=integer(tare);if(t>=g)throw Error('Invalid tare');const physical=g-t,shrink=(physical*7n+50n)/100n,billable=physical-shrink;const total=price===null?null:(billable*integer(price,false)+500n)/1000n;if(total!==null&&(total===0n||total>max))throw Error('Invalid total');return {physical:physical.toString(),shrink:shrink.toString(),billable:billable.toString(),total:total===null?null:total.toString()};}
// UI only: enter kilograms with up to three decimal places, no thousands grouping.
// The API remains exact integer grams.
export function kgToGram(value){if(typeof value!=='string'||!/^(0|[1-9][0-9]{0,15})([.,][0-9]{1,3})?$/.test(value))throw Error('Invalid kilograms');const [whole,fraction='']=value.replace(',','.').split('.');const grams=BigInt(whole)*1000n+BigInt(fraction.padEnd(3,'0'));if(grams>max)throw Error('Invalid kilograms');return grams.toString();}
export const kgFields=Object.freeze({new_purchase:Object.freeze(['gross','tare']),new_sale:Object.freeze(['qty']),move_stock:Object.freeze(['qty']),new_adjustment:Object.freeze(['actual'])});
