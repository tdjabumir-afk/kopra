import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {review} from './check-kopra-v1-production-migrations.mjs';

const sha=s=>createHash('sha256').update(s).digest('hex');
const readSource=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
function replaceExact(sql,pattern,value,count){
 if([...sql.matchAll(pattern)].length!==count)throw Error('PRODUCTION_SESSION_MAPPING_COUNT');
 return sql.replace(pattern,value);
}

// Pure compiler for a future, separately approved fresh-cluster rehearsal.
// No database driver, credentials, OS writes, shell or execution entry point.
export async function compileProductionSession(read=readSource){
 const cache=new Map();
 const snapshot=p=>{
  if(!cache.has(p))cache.set(p,read(p));
  return cache.get(p);
 };
 const reviewed=await review(snapshot);
 const {buildReplay,buildSession}=await import('./replay-kopra-v1-staging.mjs');
 const bodies=buildReplay(snapshot).map(({n,path,sql})=>{
  sql=replaceExact(sql,/kopra_stage_v1/g,'kopra_prod_v1',n===14?31:n>=4?1:0);
  sql=replaceExact(sql,/d:\/project\/kopra-staging-pg18/g,'d:/project/kopra-production-pg18',n>=7?1:0);
  sql=replaceExact(sql,/\b5437\b/g,'5436',n>=7?1:0);
  const verified=reviewed.migrations[n-1];
  if(verified?.version!==n||verified.path!==path||verified.candidateSha256!==sha(sql))
   throw Error('PRODUCTION_BODY_FINGERPRINT_MISMATCH');
  return {n,path,sql};
 });
 // The reviewed helper surrounds the bodies with ordered fresh-database guards.
 // Only the fixed wrapper tokens remain to be mapped; body hashes stay unchanged.
 let sql=buildSession(bodies);
 sql=replaceExact(sql,/kopra_stage_v1/g,'kopra_prod_v1',47);
 sql=replaceExact(sql,/d:\/project\/kopra-staging-pg18/g,'d:/project/kopra-production-pg18',16);
 sql=replaceExact(sql,/\b5437\b/g,'5436',16);
 sql=replaceExact(sql,/KOPRA V1 isolated staging; fresh build only/g,'KOPRA V1 isolated production; fresh build only',16);
 sql=replaceExact(sql,/STAGING_/g,'PRODUCTION_',62);
 sql=replaceExact(sql,/883740137/g,'883740138',1);
 if(/kopra_stage_v1|kopra_test_|kopra-(?:staging|audit)-pg18|\b(?:5434|5437|3100)\b|STAGING_/i.test(sql))
  throw Error('PRODUCTION_SESSION_OLD_TARGET');
 let cursor=0;
 for(const body of bodies){
  const index=sql.indexOf(body.sql,cursor);
  if(index<0)throw Error('PRODUCTION_SESSION_BODY_CHANGED');
  cursor=index+body.sql.length;
 }
 return {sql,migrations:reviewed.migrations,target:reviewed.target};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length!==2)throw Error('PREPARATION_ONLY_NO_ARGUMENTS');
  const {sql,migrations,target}=await compileProductionSession();
  console.log(JSON.stringify({
   scope:'PRODUCTION_DATABASE_PREPARATION_ONLY',
   target:{...target,httpPort:3099,appFolder:'D:/PROJECT/KOPRA-V1-PROD'},
   expectedFreshDatabase:{pgMajor:18,encoding:'UTF8',timezone:'Asia/Jayapura',authentication:'scram-sha-256',applicationUsers:0},
   migrationCount:migrations.length,sessionSha256:sha(sql),sourceReviewMatched:true,
   expectedAfterReplay:{tables:35,sequences:27,roles:14,reconciliationChecks:9,applicationUsers:0},
   databaseExecution:false,productionReady:false,completed:true
  },null,2));
 }catch(e){
  console.error('STOP: '+(/^[A-Z_0-9]+$/.test(e.message)?e.message:'PRODUCTION_PREPARATION_ERROR'));
  process.exitCode=1;
 }
}
