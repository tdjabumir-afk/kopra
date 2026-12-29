import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const url=new URL('../src/build-v1/backup-restore-staging.js',import.meta.url);
const bin='C:\\Program Files\\PostgreSQL\\18\\bin';

test('backup failures produce only fixed actionable categories without driver details',async()=>{
 const {backupFailureCode}=await import(url);
 for(const [code,expected] of [
  ['28P01','STAGING_POSTGRES_AUTH_REJECTED'],['28000','STAGING_POSTGRES_AUTHORIZATION_REJECTED'],
  ['ECONNREFUSED','STAGING_POSTGRES_UNREACHABLE'],['ETIMEDOUT','STAGING_POSTGRES_UNREACHABLE'],
  ['ERR_MODULE_NOT_FOUND','BACKUP_DEPENDENCY_MISSING'],['42501','STAGING_BACKUP_PERMISSION_REJECTED'],
  ['unknown','BACKUP_RESTORE_FAILED']
 ]) assert.equal(backupFailureCode({code,message:'sensitive error details'}),expected);
 assert.equal(backupFailureCode({auditCode:'WRONG_CLUSTER'}),'WRONG_CLUSTER');
 assert.equal(backupFailureCode({auditCode:'raw sensitive detail'}),'BACKUP_RESTORE_FAILED');
});
test('read-only verification and backup execution require distinct exact approvals',async()=>{
 const {parseBackupMode}=await import(url);
 assert.equal(parseBackupMode([bin],'BACKUP_STAGING_ONLY'),false);
 assert.equal(parseBackupMode([bin,'--verify-only'],'VERIFY_STAGING_BACKUP_ONLY'),true);
 for(const [args,approval] of [
  [[bin,'--verify-only'],'BACKUP_STAGING_ONLY'],[[bin],'VERIFY_STAGING_BACKUP_ONLY'],
  [[bin,'--apply'],'BACKUP_STAGING_ONLY'],[[bin,'--verify-only','extra'],'VERIFY_STAGING_BACKUP_ONLY'],
  [['different'],'BACKUP_STAGING_ONLY']
 ])assert.throws(()=>parseBackupMode(args,approval));
});
test('CLI rejects a mode/approval mismatch before attempting database access',()=>{
 const r=spawnSync(process.execPath,[fileURLToPath(url),bin,'--verify-only'],{
  encoding:'utf8',env:{...process.env,KOPRA_STAGE_BACKUP_CONFIRM:'BACKUP_STAGING_ONLY'}
 });
 assert.notEqual(r.status,0);
 assert.match(r.stderr,/CONFIRMATION_REQUIRED/);
 assert.equal(r.stdout,'');
});
