import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const url=new URL('../../scripts/check-kopra-v1-production-installation.mjs',import.meta.url);
const name='kopra_restore_12g_20261229000000_0123456789ab';
const archive=Buffer.from('test-only archive bytes');
const hash=createHash('sha256').update(archive).digest('hex');
const rowDigest='a'.repeat(64);
const evidence=()=>({
 scope:'STAGING_12G_LOGICAL_SAME_CLUSTER_ADMIN_ONLY',
 source:'kopra_stage_v1',target:name,createdAt:'2026-12-29T00:10:00.000Z',
 bytes:archive.length,sha256:hash,manifest:Array.from({length:14},(_,i)=>i+1),
 tables:Object.fromEntries(Array.from({length:35},(_,i)=>['kopra.test_'+i,{count:'0',sha256:rowDigest}])),
 sequenceCount:27,catalog:{schemas:{count:2,sha256:rowDigest}},
 roleMetadata:{count:14,memberships:0,sha256:rowDigest},
 dashboard:{cash_balance:'2100000',bank_balance:'9000000',stock_grams:'673000',stock_value:'6258900',kulakan_outstanding:'300000',purchase_payable:'7614000',sale_receivable:'2348000'},
 fixtureMonth:{month:'2026-12-01',revenue:'3348000',profit:'392900'},
 reconciliation:['BANK','BERAT_STOK','KARTU_PIUTANG','KAS','NERACA','NILAI_STOK','PIUTANG_KULAKAN','PIUTANG_PEMBELI','UTANG_PEMBELIAN'].map(check_name=>({check_name,difference:'0'})),
 unbalanced:'0',journalCount:'15',sourceUnchanged:true,restorePrivate:true,completed:true,productionReady:false
});
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'kopra-install-test-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const dir=join(root,name);await mkdir(dir);
 return {root,dir};
}
async function writePair(dir,e=evidence(),bytes=archive){
 await writeFile(join(dir,'audit-evidence.json'),JSON.stringify(e));
 await writeFile(join(dir,'kopra-v1.dump'),bytes);
}
test('incomplete attempts and missing folder cannot satisfy logical backup evidence',async t=>{
 const {checkLocalBackupEvidence}=await import(url);
 const {root}=await fixture(t);
 assert.deepEqual(await checkLocalBackupEvidence(root),{validLocalRecords:0,incompleteOrInvalidRecords:1});
 assert.deepEqual(await checkLocalBackupEvidence(join(root,'missing')),{validLocalRecords:0,incompleteOrInvalidRecords:0});
});
test('matching local files are counted but do not unlock installation',async t=>{
 const {assessInstallation}=await import(url);
 const {root,dir}=await fixture(t);await writePair(dir);
 const result=await assessInstallation(root);
 assert.equal(result.localBackup.validLocalRecords,1);
 assert.equal(result.sourceReviewMatched,true);
 assert.equal(result.installationAllowed,false);
 assert.equal(result.productionReady,false);
 assert.ok(result.blockers.includes('INDEPENDENT_RECOVERY_REVIEW_REQUIRED'));
 assert.ok(!result.blockers.includes('LOGICAL_BACKUP_EVIDENCE_REQUIRED'));
 assert.doesNotMatch(JSON.stringify(result),new RegExp(name+'|'+hash+'|2100000'));
});
test('tampered archive, invalid manifest and nonzero reconciliation are rejected',async t=>{
 const {checkLocalBackupEvidence}=await import(url);
 const {root,dir}=await fixture(t);
 for(const [e,blob] of [[evidence(),Buffer.from('x'.repeat(archive.length))],[{...evidence(),manifest:[1,2]},archive],[{...evidence(),reconciliation:evidence().reconciliation.map(r=>({...r,difference:'1'}))},archive],[{...evidence(),restorePrivate:false},archive]]){
  await writePair(dir,e,blob);
  assert.deepEqual(await checkLocalBackupEvidence(root),{validLocalRecords:0,incompleteOrInvalidRecords:1});
 }
});
test('symlinked archive is not accepted',async t=>{
 const {checkLocalBackupEvidence}=await import(url);
 const {root,dir}=await fixture(t);
 await writeFile(join(dir,'audit-evidence.json'),JSON.stringify(evidence()));
 await writeFile(join(root,'other'),archive);
 try{await symlink(join(root,'other'),join(dir,'kopra-v1.dump'),'file');}catch(e){if(e.code==='EPERM'){t.skip('symlink permission unavailable');return;}throw e;}
 assert.deepEqual(await checkLocalBackupEvidence(root),{validLocalRecords:0,incompleteOrInvalidRecords:1});
});
test('CLI rejects installation and arbitrary paths',()=>{
 for(const arg of ['--install','--apply','--path=other']){
  const r=spawnSync(process.execPath,[fileURLToPath(url),arg],{encoding:'utf8'});
  assert.notEqual(r.status,0);assert.equal(r.stdout,'');
  assert.match(r.stderr,/INSTALLATION_REVIEW_ONLY_NO_ARGUMENTS/);
 }
});
