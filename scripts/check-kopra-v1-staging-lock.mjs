// Local file validation only; no database, credentials, or network.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export function matchesPgLock(lockText,installedText){
 try{
  const lock=JSON.parse(lockText),installed=JSON.parse(installedText);
  const expected=lock.packages?.['node_modules/pg']?.version;
  return lock.lockfileVersion===3&&typeof expected==='string'&&/^\d+\.\d+\.\d+$/.test(expected)&&
    lock.packages?.['']?.dependencies?.pg===expected&&installed.name==='pg'&&installed.version===expected;
 }catch{return false;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(!matchesPgLock(readFileSync(new URL('../backend/package-lock.json',import.meta.url),'utf8'),readFileSync(new URL('../backend/node_modules/pg/package.json',import.meta.url),'utf8')))process.exitCode=1;
  else console.log('PASS STAGING_PG_LOCK');
 }catch{process.exitCode=1;}
}
