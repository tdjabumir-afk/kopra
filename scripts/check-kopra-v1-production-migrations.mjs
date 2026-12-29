import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const sha=text=>createHash('sha256').update(text).digest('hex');
const target=Object.freeze({database:'kopra_prod_v1',dbPort:5436,bind:'127.0.0.1',clusterFolder:'D:/PROJECT/kopra-production-pg18'});
const defaultRead=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const pinnedHelper='07b204935fe694732873a730beaad1129087ee27a6cff6d94da988d7c8cffc3e';
function replaceExact(sql,pattern,value,count){
 if([...sql.matchAll(pattern)].length!==count) throw Error('TARGET_MAPPING_COUNT_MISMATCH');
 return sql.replace(pattern,value);
}

// Offline candidate fingerprints only. Not a migration runner or SQL exporter.
export async function review(read=defaultRead){
 const helper=defaultRead('scripts/replay-kopra-v1-staging.mjs').replace(/\r\n/g,'\n');
 if(sha(helper)!==pinnedHelper) throw Error('REPLAY_HELPER_CHECKSUM_MISMATCH');
 const {buildReplay}=await import('./replay-kopra-v1-staging.mjs');
 const replay=buildReplay(read);
 if(replay.length!==14||replay.some((x,i)=>x.n!==i+1)) throw Error('MANIFEST_ORDER');
 if(/test_3a5b_owner|Functional fixtures|ROLLBACK;/.test(replay[12].sql)) throw Error('FIXTURE_EXCLUSION_FAILED');
 const migrations=replay.map(({n,path,sql})=>{
  let candidate=replaceExact(sql,/kopra_stage_v1/g,target.database,n===14?31:n>=4?1:0);
  candidate=replaceExact(candidate,/d:\/project\/kopra-staging-pg18/g,target.clusterFolder.toLowerCase(),n>=7?1:0);
  candidate=replaceExact(candidate,/\b5437\b/g,String(target.dbPort),n>=7?1:0);
  if(/kopra_stage_v1|kopra_test_|kopra-(?:staging|audit)-pg18|\b(?:5434|5437)\b/i.test(candidate)) throw Error('OLD_TARGET_REMAINING');
  return {version:n,path,candidateSha256:sha(candidate)};
 });
 return {scope:'PRODUCTION_MIGRATION_SOURCE_REVIEW_ONLY',target,migrations,sourceHashesVerified:true,
  fixturesExcluded:true,databaseExecution:false,productionReady:false,completed:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length!==2) throw Error('REVIEW_ONLY_NO_ARGUMENTS');
  const result=await review();
  console.log(JSON.stringify(result,null,2));
 }catch(e){
  console.error('STOP: '+(/^[A-Z_0-9]+$/.test(e.message)?e.message:'PRODUCTION_SOURCE_REVIEW_ERROR'));
  process.exitCode=1;
 }
}
