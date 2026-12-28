import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {matchesPgLock} from '../../scripts/check-kopra-v1-staging-lock.mjs';
import {assertStagingAuth,stagingLookup} from '../src/build-v1/auth-staging.js';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const identity={db:'kopra_stage_v1',role:'kopra_stage_v1_auth',session_role:'kopra_stage_v1_auth',port:5437,host:'127.0.0.1',version:180004,ro:'on',timezone:'Asia/Jayapura',bind:'127.0.0.1',passed:true,marker:true};
const owner={username:'owner',role_code:'OWNER',active:true,password_hash:'scrypt-test-v1$example'};
const mock=(row,user)=>{let calls=0;return {get calls(){return calls},async query(sql,params){calls++;if(calls===1){assert.match(sql,/v_auth_security/);return {rows:[row]}}assert.match(sql,/kopra.auth_lookup\(\$1\)/);assert.equal(params.length,1);return {rows:[user]}}}};
test('staging auth fails closed before credential lookup for every mismatched identity field',async()=>{
 for(const key of Object.keys(identity)){const c=mock({...identity,[key]:null},owner);await assert.rejects(stagingLookup(c,'owner'),{status:503});assert.equal(c.calls,1)}
 await assertStagingAuth(mock(identity));
});
test('test hash allowed only for the exact active staging Owner',async()=>{
 assert.deepEqual(await stagingLookup(mock(identity,owner),'owner'),owner);
 for(const u of [{...owner,active:false},{...owner,role_code:'ADMIN'},{...owner,username:'other'}])assert.equal(await stagingLookup(mock(identity,u),'owner'),undefined);
 assert.equal(await stagingLookup(mock(identity,owner),'OWNER'),undefined);
 const employee={...owner,username:'staff',role_code:'GUDANG',password_hash:'scrypt-v1$example'};
 assert.deepEqual(await stagingLookup(mock(identity,employee),'staff'),employee);
});
test('staging HTTP uses separate fixed targets and same-transaction identity guard',()=>{
 const h=read('../src/build-v1/http-staging.js'),g=read('../src/build-v1/gateway-staging.js'),s=read('../src/build-v1/start-staging.js');
 assert.match(h,/req\.headers\.host!==['"]127\.0\.0\.1:3100/);
 assert.match(h,/readTransaction\(authPool,c=>stagingLookup\(c,username\)\)/);
 assert.match(h,/gateway-staging\.js/);assert.match(g,/fresh build only/);assert.match(g,/Asia\/Jayapura/);
 assert.match(g,/no_table_access/);assert.match(g,/no_other_functions/);assert.match(g,/rows\.length!==14/);
 assert.match(s,/server\.listen\(3100,'127\.0\.0\.1'/);assert.match(s,/port:5437,ssl:false,database:'kopra_stage_v1'/);
 assert.match(s,/START_STAGING_HTTP_ONLY/);assert.doesNotMatch(h+g+s,/kopra_test_v1_build|kopra_prod_v1|5434|5436|3098|3099/);
});
test('Windows startup requires a dedicated clone and approved local credential input',()=>{
 const s=read('../../scripts/start-kopra-v1-staging.ps1');
 assert.ok(s.includes('D:\\PROJECT\\KOPRA-V1-STAGING'));assert.ok(s.includes('D:\\PROJECT\\kopra-staging-pg18'));
 assert.match(s,/STAGING_POSTMASTER_MISMATCH/);assert.match(s,/STAGING_ACL_CHANGED/);
 assert.match(s,/START_STAGING_HTTP_ONLY/);assert.match(s,/-AsSecureString/);assert.match(s,/PG_LOCK_MISMATCH/);
 assert.match(s,/STAGING_LISTENER_CHANGED/);assert.match(s,/Remove-Item \("Env:"\+\$name\)/);
 assert.doesNotMatch(s,/Stop-Process|Set-Acl|DROP DATABASE|& \$ctl (?:stop|restart)/);
});
test('npm v3 lockfile empty root key is supported and mismatch fails closed',()=>{
 const lock=read('../package-lock.json');
 assert.ok(Object.hasOwn(JSON.parse(lock).packages,''));
 const expected=JSON.parse(lock).packages['node_modules/pg'].version;
 assert.equal(matchesPgLock(lock,JSON.stringify({name:'pg',version:expected})),true);
 for(const installed of ['{}','bad',JSON.stringify({name:'pg',version:'0.0.0'}),JSON.stringify({name:'other',version:expected})]) assert.equal(matchesPgLock(lock,installed),false);
 assert.equal(matchesPgLock('{}',JSON.stringify({name:'pg',version:expected})),false);
});
test('PowerShell v5-compatible lock validation and diagnostic-only gate precede secrets',()=>{
 const s=read('../../scripts/start-kopra-v1-staging.ps1');
 assert.doesNotMatch(s,/ConvertFrom-Json/);
 assert.match(s,/check-kopra-v1-staging-lock\.mjs/);
 assert.match(s,/\[switch\]\$PreflightOnly/);
 assert.ok(s.indexOf("throw 'EXISTING_RUNTIME_ENVIRONMENT'")<s.indexOf('& $node $checker'));
 assert.ok(s.indexOf('PASS STAGING_PREFLIGHT_ONLY')<s.indexOf("Read-Host 'Type START_STAGING_HTTP_ONLY"));
 assert.match(s,/ScriptLineNumber/);
});
test('npm dev delegates to the dedicated staging wrapper without changing backend defaults',()=>{
 const root=JSON.parse(read('../../package.json')),pkg=JSON.parse(read('../package.json'));
 assert.equal(root.private,true);
 assert.equal(root.scripts.dev,'powershell.exe -NoLogo -NoProfile -File scripts/start-kopra-v1-staging.ps1 -EnsureDatabase');
 assert.equal(pkg.scripts.start,'node src/index.js');
 assert.doesNotMatch(root.scripts.dev,/Bypass|Stop-Process|pg_ctl/);
});
test('existing cluster resume requires exact config, no pid, free ports, status=3, confirmation, repeat checks',()=>{
 const s=read('../../scripts/start-kopra-v1-staging.ps1');
 assert.match(s,/\[switch\]\$EnsureDatabase/);
 for(const v of ['STAGING_PID_FILE_PRESENT_REVIEW_REQUIRED','STAGING_NOT_CONFIRMED_STOPPED','STAGING_PORT_OCCUPIED','UNEXPECTED_HBA_RULES','UNEXPECTED_AUTO_CONFIG','STAGING_BIND_CONFIG_MISMATCH','UNEXPECTED_CLUSTER_REPARSE_POINT','START_EXISTING_STAGING_DB_ONLY','STAGING_DATABASE_STOPPED_USE_NPM_RUN_DEV'])assert.ok(s.includes(v),v);
 const f=s.slice(s.indexOf('function Resume-StagingDatabase'),s.indexOf('\ntry {\n    if ($env:OS'));
 assert.equal((f.match(/Assert-ResumeReady/g)||[]).length,2);
 assert.match(f,/-p 5437 -h 127\.0\.0\.1/);
 assert.ok(s.indexOf("Write-Host 'PASS STAGING_PG_LOCK'")<s.lastIndexOf('Resume-StagingDatabase'));
 assert.ok(s.lastIndexOf('Resume-StagingDatabase')<s.lastIndexOf('$pidBefore=Confirm-Listener'));
 assert.match(s,/if \(!\$EnsureDatabase -or \$PreflightOnly\)/);
 assert.doesNotMatch(s,/initdb\.exe|pg_ctl\.exe.*stop|Remove-Item.*postmaster|DROP DATABASE/);
});
test('launcher contains one outer try block and preserves the exact first-start config guards',()=>{
 const s=read('../../scripts/start-kopra-v1-staging.ps1'),original=read('../../scripts/start-kopra-v1-staging-cluster.ps1');
 const config=original.slice(original.indexOf('function Assert-InitialConfig {'),original.indexOf('function Confirm-Listener {')).replace('Assert-InitialConfig','Assert-ExistingConfig');
 assert.ok(s.includes(config));
 assert.equal((s.match(/^try \{/gm)||[]).length,1);
 assert.equal((s.match(/^function Resume-StagingDatabase \{/gm)||[]).length,1);
});
