import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac,pbkdf2Sync} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {buildProvisionReplay,checkAdminIdentity,validateSecrets,validateRotationSecrets,scramVerifier,psqlEnvironment,roles,target} from '../src/build-v1/provision.js';

test('fresh replay includes all fourteen checksum pinned sources and exact guard before each migration',()=>{
 const files=buildProvisionReplay();assert.equal(Object.keys(files).length,14);
 for(const [i,[name,sql]] of Object.entries(Object.entries(files))){
  assert.equal(Number(name.slice(0,3)),Number(i)+1);
  assert.match(sql,/current_database\(\)<>'kopra_test_v1_build'/);
  assert.match(sql,/d:\/project\/kopra-audit-pg18/);
  assert.match(sql,/KOPRA V1 isolated candidate; fresh build only/);
  assert.match(sql,/session_user<>'postgres'/);
  assert.match(sql,/DO \$\$ BEGIN/);
  assert.ok(!/DROP DATABASE|TRUNCATE TABLE|ALTER SYSTEM/i.test(sql));
  if(+i)assert.ok(sql.includes('ARRAY['+Array.from({length:+i},(_,j)=>j+1).join(',')+']'));else assert.match(sql,/to_regnamespace\('kopra'\) IS NOT NULL/);
 }
 assert.equal(new Set(roles).size,14);assert.ok(roles.every(r=>r.startsWith(target+'_')&&r.length<=63));
});
test('administrator rejects unrelated database, role, cluster, port, version, marker and ownership',()=>{
 const valid={db:target,role:'postgres',session_role:'postgres',port:5434,host:'127.0.0.1',version:180001,cluster:'d:/project/kopra-audit-pg18',superuser:true,marker:'KOPRA V1 isolated candidate; fresh build only',owner:'postgres'};
 assert.doesNotThrow(()=>checkAdminIdentity(valid,target));
 for(const [key,value] of Object.entries({db:'arushop',role:'other',session_role:'other',port:5432,host:'::1',version:170000,cluster:'d:/project/arushop',superuser:false,marker:null,owner:'other'}))assert.throws(()=>checkAdminIdentity({...valid,[key]:value},target));
});
const secrets={KOPRA_V1_ADMIN_PASSWORD:'synthetic-admin',KOPRA_V1_OWNER_PASSWORD:'synthetic-owner',KOPRA_V1_AUTH_PASSWORD:'synthetic-auth-role',KOPRA_V1_OPS_PASSWORD:'synthetic-ops-role'};
test('separate credentials enforced, strong runtime, no environment target override',()=>{
 assert.equal(validateSecrets(secrets).auth,secrets.KOPRA_V1_AUTH_PASSWORD);
 for(const bad of [{KOPRA_V1_ADMIN_PASSWORD:''},{KOPRA_V1_OWNER_PASSWORD:'abc'},{KOPRA_V1_AUTH_PASSWORD:'short'},{KOPRA_V1_OPS_PASSWORD:secrets.KOPRA_V1_AUTH_PASSWORD},{KOPRA_V1_AUTH_PASSWORD:'not allowed space'},{KOPRA_V1_OPS_PASSWORD:'日本語'.repeat(8)}])assert.throws(()=>validateSecrets({...secrets,...bad}));
 const env=psqlEnvironment({...secrets,PGHOST:'other',PGPORT:'5432',PGOPTIONS:'-c search_path=wrong',PGDATABASE:'arushop',PGSERVICE:'elsewhere',KOPRA_ADMIN_PASSWORD:'old',PATH:'synthetic'},'admin');
 assert.deepEqual(env,{PATH:'synthetic',PGPASSWORD:'admin',PGCONNECT_TIMEOUT:'5',PGSSLMODE:'disable',PGCLIENTENCODING:'UTF8'});
});
test('SCRAM verifier stores only salted derivations and matches independent server calculation',()=>{
 const password='synthetic-test-password',salt=Buffer.from('00'.repeat(16),'hex'),verifier=scramVerifier(password,salt);
 assert.equal(verifier,'SCRAM-SHA-256$4096:AAAAAAAAAAAAAAAAAAAAAA==$'+createHash('sha256').update(createHmac('sha256',pbkdf2Sync(password,salt,4096,32,'sha256')).update('Client Key').digest()).digest('base64')+':'+createHmac('sha256',pbkdf2Sync(password,salt,4096,32,'sha256')).update('Server Key').digest('base64'));
 assert.ok(!verifier.includes(password));assert.notEqual(scramVerifier(password),scramVerifier(password));assert.throws(()=>scramVerifier('abc'));
});
test('CLI is fail closed before any database connection without opt-in or proper secrets',()=>{
 const script=new URL('../src/build-v1/provision.js',import.meta.url);
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('KOPRA_V1_')));
 const result=spawnSync(process.execPath,[fileURLToPath(script),'--provision-fresh'],{env,encoding:'utf8'});
 assert.equal(result.status,1);assert.match(result.stderr,/OPT_IN_REQUIRED/);
 const bad=spawnSync(process.execPath,[fileURLToPath(script),'--provision-fresh'],{env:{...env,KOPRA_V1_SANDBOX:'I_UNDERSTAND_CANDIDATE_ONLY'},encoding:'utf8'});
 assert.equal(bad.status,1);assert.match(bad.stderr,/ADMIN_PASSWORD_REQUIRED/);
});

test('runtime recovery accepts existing short admin but never short or shared runtime passwords',()=>{
 const env={...secrets,KOPRA_V1_ADMIN_PASSWORD:'abc',KOPRA_V1_OWNER_PASSWORD:undefined};
 assert.deepEqual(validateRotationSecrets(env),{admin:'abc',auth:secrets.KOPRA_V1_AUTH_PASSWORD,ops:secrets.KOPRA_V1_OPS_PASSWORD});
 for(const bad of [{KOPRA_V1_ADMIN_PASSWORD:''},{KOPRA_V1_AUTH_PASSWORD:'abc'},{KOPRA_V1_OPS_PASSWORD:'abc'},{KOPRA_V1_OPS_PASSWORD:secrets.KOPRA_V1_AUTH_PASSWORD},{KOPRA_V1_ADMIN_PASSWORD:secrets.KOPRA_V1_AUTH_PASSWORD}])assert.throws(()=>validateRotationSecrets({...env,...bad}));
 const script=new URL('../src/build-v1/provision.js',import.meta.url);
 const result=spawnSync(process.execPath,[fileURLToPath(script),'--rotate-runtime-credentials'],{env:{...process.env,...env,KOPRA_V1_SANDBOX:'I_UNDERSTAND_CANDIDATE_ONLY',KOPRA_V1_AUTH_PASSWORD:'abc'},encoding:'utf8'});
 assert.equal(result.status,1);assert.match(result.stderr,/RUNTIME_PASSWORD_REQUIRED/);
});

test('Owner recovery refuses short password and missing opt-in before any database connection',()=>{
 const script=new URL('../src/build-v1/provision.js',import.meta.url);
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('KOPRA_V1_')));
 for(const [settings,code] of [
  [{...env,...secrets},'OPT_IN_REQUIRED'],
  [{...env,...secrets,KOPRA_V1_SANDBOX:'I_UNDERSTAND_CANDIDATE_ONLY',KOPRA_V1_OWNER_PASSWORD:'abc'},'OWNER_PASSWORD_REQUIRED']
 ]){
  const r=spawnSync(process.execPath,[fileURLToPath(script),'--reset-owner'],{env:settings,encoding:'utf8'});
  assert.equal(r.status,1);assert.match(r.stderr,new RegExp(code));
 }
});
