import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

export const target='kopra_stage_v1';
const sources=Object.freeze([
 ['database/migrations/001_schema.sql','b711f7f99b0f4367c7f621eb4d1abac39655734828d95ae1c489767c1dcaafbf'],
 ['database/migrations/002_transaction_functions.sql','0ca3498390572af85ca230471ba40c10d8f77c67462dd0b4ccf73e9b02e57341'],
 ['database/migrations/003_reporting_views.sql','b1bf0fd10f13b69e51b323911e62cb5ef80a2c3987f30523723ae6abe68daa5f'],
 ['database/migrations/004_backend_security.sql','0f55d3073ec0fea564cc3ef64dafaef9975e6f9a4926635e25eb201f6cb889a1'],
 ['database/migrations/005_read_only_reports.sql','f3722c57eb96a6255cf4637e4741749b8ee45fe93130cbe1bab6be59627ff89f'],
 ['database/migrations/006_auth_foundation.sql','b80eb7eb8f483129fd9f23fd2ff34c3767960e1a252cc663d00762b3cd1eff2f'],
 ['database/candidates/007_partner_identity.sql','30901f337e20417f8877c3f5da98b69adfc5f16dd27b255f7307b4a46ccc83da'],
 ['database/candidates/008_master_read.sql','9ab328eb7442070f6c09cac1b34031bbc42fb8273306a71f1173e62e80253959'],
 ['database/candidates/009_master_create.sql','475469454dde51ed3c3be66d7cdc7737689cf784a512f994c6922d4853b8081f'],
 ['database/candidates/010_master_edit.sql','d264e1e2522c87b99022904217d96d7442cde2a6eebc0d8e470a9aca93902c99'],
 ['database/candidates/011_partner_status.sql','fcb24af3059edc27e3676ccaf8d0b1c1ceeb4bd73d7e891bb9c60f9c999a4eea'],
 ['database/candidates/012_village_catalog.sql','ebc906bf33d36643d4b44509d457de1d5a46a9fbc23da5f2057ab26cc08843ab'],
 ['database/candidates/013_receivables_read.sql','09d96fb1a8d0339857470516e45ee74e701a28f1e1e602e9fe7efa998e33c8a2'],
 ['database/build/014_operation_gateway.sql','76c67019cd2252016077a09bbbe9cc53329db09141776cc49625f3de73fae98b'],
]);
const roles=['api','auth','master_read','master_read_owner','master_create','master_create_owner','master_edit','master_edit_owner','master_status','master_status_owner','recv_read','recv_owner','ops','ops_owner'].map(s=>target+'_'+s);
const ensure=(ok,code)=>{if(!ok)throw Error(code)};
const checkedReplace=(s,pattern,value,count=1)=>{
  ensure([...s.matchAll(pattern)].length===count,'UNEXPECTED_TRANSFORM_COUNT');
  return s.replace(pattern,value);
};
export function buildReplay(read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')){
  return sources.map(([path,hash],i)=>{
    let s=read(path).replace(/\r\n/g,'\n');
    ensure(createHash('sha256').update(s).digest('hex')===hash,'SOURCE_CHECKSUM_'+(i+1));
    const n=i+1;
    if(n>=4&&n<=6) s=checkedReplace(s,/current_database\(\) !~ '\^kopra_test_\(\?!concurrency_\)\[a-z0-9_\]\+\$'/g,"current_database()<>'kopra_stage_v1'");
    if(n>=7&&n<=13) {
      s=checkedReplace(s,/current_database\(\)(?: NOT IN \([^\n]+?\)|<>'kopra_test_[a-z0-9_]+')/g,"current_database()<>'kopra_stage_v1'");
    }
    if(n>=7) {
      s=checkedReplace(s,/inet_server_port\(\) IS DISTINCT FROM 5434/g,'inet_server_port() IS DISTINCT FROM 5437');
      s=checkedReplace(s,/d:\/project\/kopra-audit-pg18/g,'d:/project/kopra-staging-pg18');
    }
    if(n===13) {
      const marker='-- Functional fixtures in the same rollback-only transaction.';
      ensure(s.split(marker).length===2,'FIXTURE_MARKER');
      s=s.split(marker)[0]+'COMMIT;\n';
    }
    if(n===14) {
      s=checkedReplace(s,/kopra_test_v1_build/g,target,31);
      s=checkedReplace(s,/ROLLBACK;\s*$/g,'COMMIT;\n');
    }
    ensure(!/kopra_test_|kopra-audit-pg18|\b5434\b/.test(s),'ORIGINAL_TARGET_REMAINING');
    return {n,path,sql:s};
  });
}
const identity=`IF current_database()<>'kopra_stage_v1' OR current_user<>'postgres' OR session_user<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5437 OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
 OR current_setting('listen_addresses') <> '127.0.0.1'
 OR current_setting('server_version_num')::int NOT BETWEEN 180000 AND 189999
 OR lower(replace(current_setting('data_directory'),chr(92),'/')) <> 'd:/project/kopra-staging-pg18'
 OR current_setting('TimeZone') <> 'Asia/Jayapura' OR current_setting('server_encoding') <> 'UTF8'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname=current_user AND rolsuper)
 OR NOT EXISTS(SELECT FROM pg_database d WHERE d.datname=current_database() AND pg_get_userbyid(d.datdba)='postgres'
 AND shobj_description(d.oid,'pg_database')='KOPRA V1 isolated staging; fresh build only'
 AND NOT EXISTS(SELECT FROM aclexplode(COALESCE(d.datacl,acldefault('d',d.datdba))) a WHERE a.grantee=0))
 OR (SELECT array_agg(datname::text ORDER BY datname) FROM pg_database) IS DISTINCT FROM ARRAY['kopra_stage_v1','postgres','template0','template1']
 OR EXISTS(SELECT FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND backend_type='client backend')
 THEN RAISE EXCEPTION 'STAGING_IDENTITY_OR_IDLE_CHECK_FAILED'; END IF;`;
const manifest=n=>'ARRAY['+Array.from({length:n},(_,i)=>i+1).join(',')+']';
export function buildSession(replay=buildReplay()){
  const initial=`\\set ON_ERROR_STOP on
SET search_path=pg_catalog,pg_temp;
SET lock_timeout='5s';
SET statement_timeout='60s';
DO $$ BEGIN
 ${identity}
 IF NOT pg_try_advisory_lock(883740137) THEN RAISE EXCEPTION 'STAGING_REPLAY_BUSY'; END IF;
 IF EXISTS(SELECT FROM pg_roles WHERE rolname<>'postgres' AND rolname !~ '^pg_')
 OR EXISTS(SELECT FROM pg_namespace WHERE nspname NOT IN ('pg_catalog','information_schema','public','pg_toast') AND nspname !~ '^pg_temp_|^pg_toast_temp_')
 OR EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public')
 OR EXISTS(SELECT FROM pg_extension WHERE extname<>'plpgsql')
 OR EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public')
 THEN RAISE EXCEPTION 'STAGING_NOT_EMPTY'; END IF;
END $$;
`;
  const stages=replay.map(({n,sql})=>`SET search_path=pg_catalog,pg_temp;
DO $$ BEGIN
 ${identity}
 ${n===1?"IF to_regnamespace('kopra') IS NOT NULL THEN RAISE EXCEPTION 'STAGING_SCHEMA_EXISTS'; END IF;":`IF (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ${manifest(n-1)} THEN RAISE EXCEPTION 'STAGING_MANIFEST_ORDER'; END IF;`}
END $$;
${sql}
SET search_path=pg_catalog,pg_temp;
DO $$ BEGIN
 IF (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ${manifest(n)} THEN RAISE EXCEPTION 'STAGING_MANIFEST_AFTER_MIGRATION'; END IF;
END $$;
\\echo STAGING_MIGRATION_PASS_${String(n).padStart(2,'0')}
`).join('\n');
  const final=`BEGIN READ ONLY;
DO $$ BEGIN
 ${identity}
 IF (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ${manifest(14)}
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind='r')<>35
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='kopra' AND c.relkind='S')<>27
 OR (SELECT array_agg(rolname::text ORDER BY rolname) FROM pg_authid WHERE rolname<>'postgres' AND rolname !~ '^pg_') IS DISTINCT FROM ARRAY[${roles.slice().sort().map(x=>"'"+x+"'").join(',')}]
 OR EXISTS(SELECT FROM pg_authid r WHERE r.rolname LIKE 'kopra_stage_v1_%' AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls OR rolpassword IS NOT NULL OR EXISTS(SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid)))
 OR EXISTS(SELECT FROM kopra.users) OR EXISTS(SELECT FROM kopra.partners) OR EXISTS(SELECT FROM kopra.journal_entries) OR EXISTS(SELECT FROM kopra.purchases) OR EXISTS(SELECT FROM kopra.sales)
 OR (SELECT count(*) FROM kopra.v_reconciliation)<>9 OR EXISTS(SELECT FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0)
 THEN RAISE EXCEPTION 'STAGING_FINAL_REVIEW_FAILED'; END IF;
END $$;
SELECT json_build_object('scope','STAGING_REPLAY_ONLY','database',current_database(),'dbPort',inet_server_port(),'manifest',${manifest(14)},'tableCount',35,'sequenceCount',27,'roleCount',14,'reconciliation',9,'applicationUsers',0,'runtimePasswordsConfigured',false,'productionReady',false,'completed',true);
ROLLBACK;
`;
  return initial+stages+final;
}
function main(){
 const replay=buildReplay(),sql=buildSession(replay);
 if(process.argv.length===3&&process.argv[2]==='--check'){
   console.log(JSON.stringify({scope:'STAGING_REPLAY_SOURCE_ONLY',migrations:replay.map(x=>x.n),sourceHashesVerified:true,fixturesExcluded:true,productionReady:false,completed:true},null,2));return;
 }
 ensure(process.argv.length===3&&process.argv[2]==='--apply'&&process.platform==='win32'&&process.env.KOPRA_STAGE_REPLAY_APPROVAL==='REPLAY_STAGING_ONLY','USE_APPROVED_WINDOWS_WRAPPER');
 const password=process.env.KOPRA_STAGE_ADMIN_PASSWORD;
 ensure(password,'STAGING_PASSWORD_REQUIRED');
 const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^PG/i.test(k)&&!/^KOPRA_.*PASSWORD$/i.test(k))),PGPASSWORD:password,PGCLIENTENCODING:'UTF8'};
 const psql='C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe';
 const result=spawnSync(psql,['-X','-qAt','--no-password','-v','ON_ERROR_STOP=1','-d','host=127.0.0.1 port=5437 dbname=kopra_stage_v1 user=postgres sslmode=disable gssencmode=disable connect_timeout=5','-f','-'],{input:sql,encoding:'utf8',env,shell:false,windowsHide:true,timeout:600000,maxBuffer:4*1024*1024});
 const lines=(result.stdout??'').split(/\r?\n/);
 const passes=lines.filter(s=>/^STAGING_MIGRATION_PASS_\d\d$/.test(s));
 for(const line of passes) console.log(line);
 ensure(result.status===0&&passes.length===14&&passes.every((p,i)=>p==='STAGING_MIGRATION_PASS_'+String(i+1).padStart(2,'0')),'STAGING_REPLAY_STOP_INSPECT_NO_RETRY');
 const raw=lines.filter(s=>s.startsWith('{"scope"')||s.startsWith('{"scope" :'));
 ensure(raw.length===1,'STAGING_RESULT_MISSING');
 const outcome=JSON.parse(raw[0]);ensure(outcome.scope==='STAGING_REPLAY_ONLY'&&outcome.completed===true,'STAGING_RESULT_INVALID');
 console.log(JSON.stringify(outcome,null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{main()}catch(e){console.error('STOP: '+(/^[A-Z_0-9]+$/.test(e.message)?e.message:'STAGING_REPLAY_ERROR'));process.exitCode=1}
}
