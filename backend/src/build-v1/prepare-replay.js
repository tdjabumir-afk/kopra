// Prepares a fresh sandbox replay package for the final audit. Never connects to PostgreSQL.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {generateSql} from './generate-sql.js';
const base=new URL('../../../database/',import.meta.url);
const target='kopra_test_v1_build';
const sources=Object.freeze({
 '007_partner_identity.sql':'30901f337e20417f8877c3f5da98b69adfc5f16dd27b255f7307b4a46ccc83da',
 '008_master_read.sql':'9ab328eb7442070f6c09cac1b34031bbc42fb8273306a71f1173e62e80253959',
 '009_master_create.sql':'475469454dde51ed3c3be66d7cdc7737689cf784a512f994c6922d4853b8081f',
 '010_master_edit.sql':'d264e1e2522c87b99022904217d96d7442cde2a6eebc0d8e470a9aca93902c99',
 '011_partner_status.sql':'fcb24af3059edc27e3676ccaf8d0b1c1ceeb4bd73d7e891bb9c60f9c999a4eea',
 '012_village_catalog.sql':'ebc906bf33d36643d4b44509d457de1d5a46a9fbc23da5f2057ab26cc08843ab',
 '013_receivables_read.sql':'09d96fb1a8d0339857470516e45ee74e701a28f1e1e602e9fe7efa998e33c8a2'
});
const hash=value=>createHash('sha256').update(value).digest('hex');
const guard=/^ IF current_database\(\)(?: NOT IN \([^\r\n]+\)|<>'kopra_test_[a-z0-9_]+') OR current_user<>'postgres'$/gm;
export function prepareReplay(){const files={};
 for(const [name,sum] of Object.entries(sources)){const original=readFileSync(new URL('candidates/'+name,base));if(hash(original)!==sum)throw Error('Candidate source checksum mismatch: '+name);
  let changed=original.toString('utf8');if([...changed.matchAll(guard)].length!==1)throw Error('Unexpected candidate guard: '+name);changed=changed.replace(guard,` IF current_database()<>'${target}' OR current_user<>'postgres'`);
  if(name.startsWith('013_')){const marker='-- Functional fixtures in the same rollback-only transaction.';if(changed.split(marker).length!==2||!changed.split(marker)[0].includes("VALUES(13,'candidate restricted receivables read gateway')"))throw Error('Unexpected receivables fixture boundary');changed=changed.split(marker)[0]+'COMMIT;\n';}
  files[name]=changed;
 }
 const draft=readFileSync(new URL('build/014_operation_gateway.sql',base),'utf8');if(draft!==generateSql()||!draft.endsWith('ROLLBACK;\n'))throw Error('Generated 014 differs from draft');files['014_operation_gateway.sql']=draft.replace(/ROLLBACK;\n$/,'COMMIT;\n');
 return files;
}
export function writeReplay(directory){const files=prepareReplay();mkdirSync(directory,{recursive:false});if(readdirSync(directory).length)throw Error('Replay directory must be empty');for(const [name,content] of Object.entries(files))writeFileSync(join(directory,name),content,{flag:'wx'});writeFileSync(join(directory,'manifest.json'),JSON.stringify({target,port:5434,files:Object.fromEntries(Object.entries(files).map(([name,content])=>[name,hash(content)]))},null,2)+'\n',{flag:'wx'});}
if(process.argv[2]==='--prepare-audit-replay'){if(process.argv.length!==4)throw Error('New directory required');writeReplay(process.argv[3]);console.log('Prepared files only; no database connection or modification.');}
