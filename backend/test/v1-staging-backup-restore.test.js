import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {SOURCE,restoreName,assertIdentity,assertManifest,assertFinancial,compareSnapshots,dumpArgs,restoreArgs,pgEnvironment} from '../src/build-v1/backup-restore-staging.js';

const target=restoreName(new Date('2026-12-28T02:00:00Z'),'0123456789ab');
const id={db:SOURCE,role:'postgres',session_role:'postgres',superuser:true,owner:'postgres',port:5437,host:'127.0.0.1',version:180001,cluster:'d:/project/kopra-staging-pg18',marker:'KOPRA V1 isolated staging; fresh build only'};
test('identity fail closed for wrong database, port, host, cluster, major, role and marker',()=>{
 assert.doesNotThrow(()=>assertIdentity(id,SOURCE));
 for(const [k,v] of Object.entries({db:'arushop',role:'app',session_role:'app',superuser:false,owner:'app',port:5432,host:'192.0.2.1',version:170000,cluster:'d:/project/arushop',marker:null}))assert.throws(()=>assertIdentity({...id,[k]:v},SOURCE),/WRONG_/);
 assert.throws(()=>assertIdentity({...id,db:'arushop'},'arushop'),/INVALID_TARGET/);
 assert.throws(()=>assertIdentity({...id,db:target},target),/WRONG_RESTORE_MARKER/);
 assert.doesNotThrow(()=>assertIdentity({...id,db:target,marker:'KOPRA 12G isolated staging restore; admin review only'},target));
});
test('fresh name strict and dump/restore fixed targets, no create/clean or credentials arguments',()=>{
 assert.match(target,/^kopra_restore_12g_20261228020000_0123456789ab$/);
 assert.throws(()=>restoreName(new Date(),'invalid'),/INVALID_RESTORE_NAME/);
 const file=resolve('local private','kopra.dump');
 const d=dumpArgs(file,'00000003-0000001B-1'),r=restoreArgs(file,target);
 assert.ok(d.includes('--dbname='+SOURCE));assert.ok(d.includes('--format=custom'));assert.ok(d.includes('--snapshot=00000003-0000001B-1'));
 assert.ok(r.includes('--dbname='+target));assert.ok(r.includes('--single-transaction'));assert.ok(r.includes('--exit-on-error'));
 for(const args of [d,r]){assert.ok(args.includes('--host=127.0.0.1'));assert.ok(args.includes('--port=5437'));assert.ok(args.includes('--no-password'));assert.ok(!args.includes('--create')&&!args.includes('--clean'));}
 for(const bad of [SOURCE,'postgres','arushop','kopra_restore_12g_foo','kopra_restore_12g_20261228020000_0123456789ab;DROP'])assert.throws(()=>restoreArgs(file,bad),/INVALID_RESTORE_TARGET/);
 assert.throws(()=>dumpArgs('relative','00000003-0000001B-1'),/INVALID_DUMP_INPUT/);
});
test('child environment cannot inherit conflicting PG settings or other passwords',()=>{
 const env=pgEnvironment({PGHOST:'other',PGPORT:'5432',PGSERVICE:'prod',PGOPTIONS:'evil',PGPASSWORD:'wrong',KOPRA_V1_ADMIN_PASSWORD:'private',KOPRA_V1_AUTH_PASSWORD:'private2',PATH:'safe'},'local',true);
 assert.deepEqual(env,{PATH:'safe',PGPASSWORD:'local',PGCONNECT_TIMEOUT:'5',PGSSLMODE:'disable',PGCLIENTENCODING:'UTF8',PGOPTIONS:'-c default_transaction_read_only=on'});
 assert.equal(pgEnvironment({},'local').PGOPTIONS,undefined);
});
const names=['BANK','BERAT_STOK','KARTU_PIUTANG','KAS','NERACA','NILAI_STOK','PIUTANG_KULAKAN','PIUTANG_PEMBELI','UTANG_PEMBELIAN'];
const fixture={manifest:Array.from({length:14},(_,i)=>i+1),tables:{'kopra.partners':{count:'4',sha256:'hash'}},sequences:{'kopra.partners_id_seq':{last_value:'4',is_called:true}},catalog:{schemas:{count:2,sha256:'hash'}},roles:{count:14,sha256:'hash'},dashboard:{cash_balance:'2100000',bank_balance:'9000000',stock_grams:'673000',stock_value:'6258900',kulakan_outstanding:'300000',purchase_payable:'7614000',sale_receivable:'2348000'},fixtureMonth:{revenue:'3348000',profit:'392900'},reconciliation:names.map(check_name=>({check_name,difference:'0'})),unbalanced:'0',journalCount:'15'};
test('exact manifest and fixture oracle, reject missing or duplicate checks and unbalanced journal',()=>{
 assert.doesNotThrow(()=>assertManifest(fixture.manifest));assert.doesNotThrow(()=>assertFinancial(fixture));
 assert.throws(()=>assertManifest(fixture.manifest.slice(1)),/MANIFEST_MISMATCH/);
 assert.throws(()=>assertFinancial({...fixture,dashboard:{...fixture.dashboard,cash_balance:'2100001'}}),/FIXTURE_BALANCES_DIFFER/);
 assert.throws(()=>assertFinancial({...fixture,fixtureMonth:{...fixture.fixtureMonth,profit:'0'}}),/FIXTURE_MONTH_DIFFER/);
 for(const reconciliation of [fixture.reconciliation.slice(1),[...fixture.reconciliation.slice(1),fixture.reconciliation[1]],[...fixture.reconciliation.slice(1),{check_name:names[0],difference:'1'}]])assert.throws(()=>assertFinancial({...fixture,reconciliation}),/RECONCILIATION_FAILED/);
 assert.throws(()=>assertFinancial({...fixture,unbalanced:'1'}),/JOURNAL_FAILED/);
 assert.throws(()=>assertFinancial({...fixture,journalCount:'0'}),/JOURNAL_FAILED/);
});
test('comparison detects same-count changed data, sequence state, permissions and accounting drift',()=>{
 assert.equal(compareSnapshots(fixture,structuredClone(fixture)),true);
 for(const [k,v] of Object.entries({manifest:[],tables:{'kopra.partners':{count:'4',sha256:'changed'}},sequences:{'kopra.partners_id_seq':{last_value:'5',is_called:true}},catalog:{schemas:{count:2,sha256:'different'}},roles:{count:14,sha256:'different'},dashboard:{},fixtureMonth:{},reconciliation:[],unbalanced:'1',journalCount:'16'}))assert.throws(()=>compareSnapshots(fixture,{...fixture,[k]:v}),/MISMATCH_/);
});
test('source-only repeatable read, guarded private target, no destructive command or role mutation in runner',()=>{
 const src=readFileSync(new URL('../src/build-v1/backup-restore-staging.js',import.meta.url),'utf8');
 assert.match(src,/BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY/);
 assert.match(src,/pg_export_snapshot\(\)/);
 assert.match(src,/CREATE DATABASE .*ALLOW_CONNECTIONS false/);
 assert.match(src,/REVOKE ALL ON DATABASE .* FROM PUBLIC/);
 assert.match(src,/has_database_privilege\(oid,\$1::text,'CONNECT'\)/);
 assert.match(src,/pg_try_advisory_lock/);
 assert.match(src,/encode\(sha256\(convert_to\(to_jsonb\(t\)::text,'UTF8'\)\),'hex'\)/);
 assert.match(src,/flag:'wx'/);
 assert.doesNotMatch(src,/\b(?:DROP DATABASE|ALTER ROLE|DROP ROLE|TRUNCATE TABLE)\b/i);
});
test('staging-only wrapper requires stopped HTTP, verified port/PID and private output ACL',()=>{
 const p=readFileSync(new URL('../../scripts/audit-kopra-v1-staging-backup-restore.ps1',import.meta.url),'utf8');
 const s=readFileSync(new URL('../src/build-v1/backup-restore-staging.js',import.meta.url),'utf8');
 assert.match(p,/\$http.Count -ne 0/);assert.match(p,/STAGING_POSTMASTER_MISMATCH/);assert.match(p,/BACKUP_ROOT_ACL_REVIEW_REQUIRED/);
 assert.match(p,/BACKUP_STAGING_ONLY/);assert.match(p,/AsSecureString/);assert.match(p,/SIMULATION_EVIDENCE_REQUIRED/);
 assert.match(s,/UNEXPECTED_DATABASE_CATALOG_REVIEW_REQUIRED/);assert.match(s,/STAGING_12G_LOGICAL_SAME_CLUSTER_ADMIN_ONLY/);
 assert.doesNotMatch(p,/pg_ctl|Stop-Process|Remove-Item|5434|3098|5436|3099/);
});
