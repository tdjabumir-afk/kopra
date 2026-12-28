import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scryptSync,createHmac,pbkdf2Sync,createHash} from 'node:crypto';
import {validateSecrets,ownerHash,scram,bootstrapSql,verificationSql} from '../../scripts/bootstrap-kopra-v1-staging.mjs';
const input={admin:'local-admin',owner:'Owner-unique-sample!',auth:'Auth-example-unique!',ops:'Ops-example-unique!'};
const salt=Buffer.alloc(16,7);
test('distinct credentials and minimum lengths enforced',()=>{
 assert.doesNotThrow(()=>validateSecrets(input));
 assert.throws(()=>validateSecrets({...input,owner:'abc'}),/MIN_12/);
 assert.throws(()=>validateSecrets({...input,ops:'short'}),/MIN_16/);
 assert.throws(()=>validateSecrets({...input,ops:input.auth}),/MUST_DIFFER/);
});
test('Owner hash matches existing auth scrypt settings',()=>{
 const hash=ownerHash(input.owner,salt);
 assert.equal(hash,'scrypt-v1$'+salt.toString('hex')+'$'+scryptSync(input.owner,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024}).toString('hex'));
});
test('SCRAM verifier conforms to PostgreSQL format',()=>{
 const secret=scram(input.auth,salt);
 const key=pbkdf2Sync(input.auth,salt,4096,32,'sha256');
 const stored=createHash('sha256').update(createHmac('sha256',key).update('Client Key').digest()).digest('base64');
 const server=createHmac('sha256',key).update('Server Key').digest('base64');
 assert.equal(secret,'SCRAM-SHA-256$4096:'+salt.toString('base64')+'$'+stored+':'+server);
});
test('fixed initial-only staging SQL with atomic commit and guarded roles',()=>{
 const h=ownerHash(input.owner,salt),sql=bootstrapSql(h,scram(input.auth,salt),scram(input.ops,salt));
 assert.match(sql,/inet_server_port\(\) IS DISTINCT FROM 5437/);
 assert.match(sql,/rolpassword IS NOT NULL/);
 assert.match(sql,/STAGING_NOT_FRESH/);
 assert.ok(sql.indexOf('STAGING_NOT_FRESH')<sql.indexOf('ALTER ROLE'));
 assert.ok(sql.indexOf('INSERT INTO kopra.audit_logs')<sql.indexOf('COMMIT;'));
 assert.deepEqual([...sql.matchAll(/ALTER ROLE (\w+)/g)].map(x=>x[1]),['kopra_stage_v1_auth','kopra_stage_v1_ops']);
 for(const secret of Object.values(input)) assert.ok(!sql.includes(secret));
 assert.doesNotMatch(sql,/kopra_test_|\b5434\b|DROP DATABASE|TRUNCATE/);
 assert.throws(()=>bootstrapSql("bad'",scram(input.auth,salt),scram(input.ops,salt)),/INVALID_OWNER_HASH/);
});
test('postcommit runtime verification is read-only, returns boolean not hashes',()=>{
 const sql=verificationSql(ownerHash(input.owner,salt));
 assert.match(sql.auth,/BEGIN READ ONLY; SELECT \(/);
 assert.match(sql.auth,/kopra.auth_lookup\('owner'\)/);
 assert.match(sql.ops,/kopra.v1_execute/);
 assert.match(sql.ops,/ROLLBACK;/);
});
test('Windows wrapper checks staging PID, repo and explicit approval before local password prompts',()=>{
 const s=readFileSync(new URL('../../scripts/bootstrap-kopra-v1-staging.ps1',import.meta.url),'utf8');
 for(const gate of ['STAGING_ACL_CHANGED','STAGING_POSTMASTER_MISMATCH','TRACKED_CHECKOUT_NOT_CLEAN','BOOTSTRAP_STAGING_ONLY','ZeroFreeBSTR','PASS STAGING_LISTENER_STABLE','PASSWORD_CONFIRMATION_MISMATCH'])assert.ok(s.includes(gate));
 assert.ok(s.indexOf('BOOTSTRAP_STAGING_ONLY')<s.indexOf('Read-LocalSecret'));
 assert.doesNotMatch(s,/\b(?:5432|5433|5434|5436|3098|3099)\b/);
});

test('local prompt retries only the invalid new password before any database operation',()=>{
 const s=readFileSync(new URL('../../scripts/bootstrap-kopra-v1-staging.ps1',import.meta.url),'utf8');
 assert.match(s,/\$attempt -le 5/);
 assert.match(s,/\$Used -ccontains \$value/);
 assert.match(s,/PASSWORD_CONFIRMATION_MISMATCH \(\$Label\)/);
 assert.match(s,/Repeat "\+\$Label\+" password/);
 assert.ok(s.indexOf('LOCAL_INPUT_ATTEMPTS_EXHAUSTED')<s.indexOf('& $node $adapter'));
 assert.ok(s.includes("Read-LocalSecret 'Runtime Ops' 16 @($env:KOPRA_STAGE_ADMIN_PASSWORD,$env:KOPRA_STAGE_OWNER_PASSWORD,$env:KOPRA_STAGE_AUTH_PASSWORD)"));
 assert.equal([...s.matchAll(/& \$node \$adapter/g)].length,1);
});

test('short Owner hash is explicitly tagged test-only and never default',()=>{
 const test={...input,owner:'Xyz'};
 assert.throws(()=>validateSecrets(test),/MIN_12/);
 assert.doesNotThrow(()=>validateSecrets(test,{allowTestOwner:true}));
 assert.throws(()=>validateSecrets({...test,owner:'123'},{allowTestOwner:true}),/EXACTLY_3_LETTERS/);
 assert.throws(()=>ownerHash(test.owner,salt),/INVALID_OWNER_PASSWORD/);
 const hash=ownerHash(test.owner,salt,{allowTestOwner:true});
 assert.match(hash,/^scrypt-test-v1\$/);
 assert.match(bootstrapSql(hash,scram(input.auth,salt),scram(input.ops,salt)),/scrypt-test-v1\$/);
 assert.match(verificationSql(hash).auth,/scrypt-test-v1\$/);
 assert.throws(()=>validateSecrets({...test,auth:'Abc'},{allowTestOwner:true}),/MIN_16/);
 const wrapper=readFileSync(new URL('../../scripts/bootstrap-kopra-v1-staging.ps1',import.meta.url),'utf8');
 assert.match(wrapper,/\[switch\]\$TestOwner3Letters/);
 assert.match(wrapper,/STAGING_TEST_OWNER_ONLY/);
});
