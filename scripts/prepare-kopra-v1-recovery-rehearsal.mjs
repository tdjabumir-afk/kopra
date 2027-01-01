import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {buildReplay,buildSession} from './replay-kopra-v1-staging.mjs';

const target=Object.freeze({
 database:'kopra_rehearsal_v1', dbPort:5438, httpPort:3101, bind:'127.0.0.1',
 appFolder:'D:/PROJECT/KOPRA-V1-REHEARSAL', clusterFolder:'D:/PROJECT/kopra-rehearsal-pg18'
});
const sha=s=>createHash('sha256').update(s).digest('hex');
function mapExact(s,pattern,value,count){
 if([...s.matchAll(pattern)].length!==count)throw Error('REHEARSAL_MAPPING_COUNT');
 return s.replace(pattern,value);
}

// Source-only compilation for a new synthetic test target, not a restore of old data.
export function compileRehearsal(read){
 const bodies=buildReplay(read).map(({n,path,sql})=>{
  sql=mapExact(sql,/kopra_stage_v1/g,target.database,n===14?31:n>=4?1:0);
  sql=mapExact(sql,/d:\/project\/kopra-staging-pg18/g,target.clusterFolder.toLowerCase(),n>=7?1:0);
  sql=mapExact(sql,/\b5437\b/g,String(target.dbPort),n>=7?1:0);
  return {n,path,sql};
 });
 let sql=buildSession(bodies);
 sql=mapExact(sql,/kopra_stage_v1/g,target.database,47);
 sql=mapExact(sql,/d:\/project\/kopra-staging-pg18/g,target.clusterFolder.toLowerCase(),16);
 sql=mapExact(sql,/\b5437\b/g,String(target.dbPort),16);
 sql=mapExact(sql,/KOPRA V1 isolated staging; fresh build only/g,'KOPRA V1 isolated rehearsal; fresh build only',16);
 sql=mapExact(sql,/STAGING_/g,'REHEARSAL_',62);
 sql=mapExact(sql,/883740137/g,'883740139',1);
 if(/kopra_stage_v1|kopra_prod_v1|kopra_test_|kopra-(?:staging|audit|production)-pg18|\b(?:5434|5436|5437|3099|3100)\b|STAGING_/i.test(sql))throw Error('REHEARSAL_OTHER_TARGET');
 let cursor=0;
 for(const body of bodies){
  const i=sql.indexOf(body.sql,cursor);
  if(i<0)throw Error('REHEARSAL_BODY_CHANGED');
  cursor=i+body.sql.length;
 }
 return {target,sql,migrations:bodies.map(({n,path,sql})=>({version:n,path,sha256:sha(sql)}))};
}
export function rehearsalSummary(read){
 const {target,sql,migrations}=compileRehearsal(read);
 return {scope:'NEW_SYNTHETIC_REHEARSAL_SOURCE_ONLY',target,
  migrationCount:migrations.length,sourceHashesVerified:true,sessionSha256:sha(sql),
  expectedAfterReplay:{tables:35,sequences:27,roles:14,reconciliationChecks:9,applicationUsers:0},
  priorStagingRecovered:false,databaseExecution:false,backupCompleted:false,
  productionReady:false,completed:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length!==2)throw Error('REHEARSAL_SOURCE_ONLY_NO_ARGUMENTS');
  console.log(JSON.stringify(rehearsalSummary(),null,2));
 }catch(e){
  console.error('STOP: '+(/^[A-Z_0-9]+$/.test(e.message)?e.message:'REHEARSAL_PREPARATION_FAILED'));
  process.exitCode=1;
 }
}
