import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyCheckout,verifyTests,testFiles} from '../../scripts/check-kopra-v1-release-source.mjs';
const valid={origin:'https://github.com/tdjabumir-afk/kopra.git',branch:'build/kopra-v1',head:'a'.repeat(40),originHead:'a'.repeat(40),trackedDirty:'',nodeVersion:'v24.24.0'};
test('source preflight rejects non-KOPRA repo, branch, dirty checkout, stale ref, Node version',()=>{
 assert.equal(verifyCheckout(valid),valid.head);
 for(const [k,v] of Object.entries({origin:'https://github.com/tdjabumir-afk/ARUshop2',branch:'main',head:'b'.repeat(40),trackedDirty:' M backend/src/app.js',nodeVersion:'v22.0.0'}))assert.throws(()=>verifyCheckout({...valid,[k]:v}));
});
test('test summary fail closed on missing counts, failure, skip or incomplete baseline',()=>{
 const ok='# tests 63\n# pass 63\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0';
 assert.equal(verifyTests(ok,0).pass,63);
 for(const raw of [ok.replace('# pass 63','# pass 62'),ok.replace('# skipped 0','# skipped 1'),ok.replace('# fail 0','# fail 1'),ok.replace('# todo 0',''),ok.replaceAll('63','58')])assert.throws(()=>verifyTests(raw,0));
 assert.throws(()=>verifyTests(ok,1));
});
test('fixed test paths and proposed targets are isolated; discovery has no provisioning commands',()=>{
 assert.equal(new Set(testFiles).size,testFiles.length);
 assert.ok(testFiles.every(f=>/^backend\/test\/v1-[a-z-]+\.test\.js$/.test(f)));
 const p=readFileSync(new URL('../../scripts/check-kopra-v1-deployment-readiness.ps1',import.meta.url),'utf8');
 assert.match(p,/dbPort=5436; httpPort=3099/);assert.match(p,/dbPort=5437; httpPort=3100/);
 assert.match(p,/GetActiveTcpListeners/);assert.match(p,/productionReady=\$false/);
 assert.doesNotMatch(p,/\b(?:Stop-Process|Start-Service|Stop-Service|New-Item|Remove-Item|Set-Content|Invoke-RestMethod|Invoke-WebRequest)\b/i);
});
