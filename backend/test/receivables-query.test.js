import test from 'node:test';
import assert from 'node:assert/strict';
import {parseReceivablesRequest,authorizeReceivables} from '../src/receivables-query.js';
const parse=(kind,q='',method='GET',id='9007199254740993')=>parseReceivablesRequest('/api/v1/partners/'+id+'/receivables/'+kind,method,new URLSearchParams(q));
test('summary and aging preserve exact ID',()=>{
 for(const kind of ['summary','aging'])assert.deepEqual(parse(kind),{id:'9007199254740993',kind});
});
test('card pagination defaults and boundaries',()=>{
 assert.deepEqual(parse('card'),{id:'9007199254740993',kind:'card',limit:50,offset:0});
 assert.equal(parse('card','limit=100&offset=100000').offset,100000);
});
test('invalid parameters and IDs rejected',()=>{
 for(const q of ['limit=0','limit=101','offset=100001','limit=1&limit=2','x=1','offset=-1','limit=1.5'])assert.throws(()=>parse('card',q),{status:400});
 for(const id of ['0','-1','9223372036854775808','abc'])assert.throws(()=>parse('summary','','GET',id),{status:400});
 assert.throws(()=>parse('aging','limit=1'),{status:400});
});
test('mutation methods rejected',()=>{
 for(const method of ['POST','PATCH','PUT','DELETE'])assert.throws(()=>parse('summary','',method),{status:405});
});
test('only owner and admin allowed',()=>{
 for(const role of ['OWNER','ADMIN'])assert.equal(authorizeReceivables({id:'1',role}),'1');
 for(const role of ['KASIR','AKUNTAN','TIMBANG','GUDANG'])assert.throws(()=>authorizeReceivables({id:'1',role}),{status:403});
 assert.throws(()=>authorizeReceivables(null),{status:401});
});
test('unrelated routes are not claimed',()=>assert.equal(parse('unknown'),null));
