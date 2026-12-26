import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOperationalScope} from '../src/operational-scope.js';
const settings={tag:'MS-AUDIT-123456abcdef',actorId:'9',villageIds:['10','11']};
test('operational policy accepts only exact session actor, names and villages',()=>{
 const s=createOperationalScope(settings);
 assert.equal(s.name('Mitra Baru'),settings.tag+' Mitra Baru');
 assert.equal(s.name(settings.tag+' Mitra Baru'),settings.tag+' Mitra Baru');
 assert.throws(()=>s.name('MS-AUDIT-aaaabbbbcccc Old'),{status:403});
 assert.throws(()=>s.name('x'.repeat(160)),{status:400});
 assert.throws(()=>s.name(settings.tag+' '),{status:400});
 assert.throws(()=>s.actor({id:'8',role:'OWNER'}),{status:403});
 assert.throws(()=>s.actor({id:'9',role:'ADMIN'}),{status:403});
 s.actor({id:'9',role:'OWNER'});
 assert.throws(()=>s.target({name:'MS-AUDIT-aaaabbbbcccc Old'}),{status:403});
 assert.throws(()=>s.target(null),{status:403});
 s.target({name:settings.tag+' New'});
 assert.throws(()=>s.village('12'),{status:403});
 s.village('10');s.village(null);
});
test('scope configuration rejects malformed session and snapshots village list',()=>{
 for(const x of [{...settings,tag:'MS-AUDIT-'},{...settings,actorId:'0'},{...settings,villageIds:['10','10']},{...settings,villageIds:['10','0']}])assert.throws(()=>createOperationalScope(x));
 const local={...settings,villageIds:['10','11']};const s=createOperationalScope(local);local.villageIds.push('12');assert.throws(()=>s.village('12'));
});
