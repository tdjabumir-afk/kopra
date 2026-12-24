// Operator-only launcher for the isolated audit cluster. Never targets ARUshop.
import {randomBytes,pbkdf2Sync,createHmac,createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const database='kopra_test_audit_20261224';
const host='127.0.0.1', port=5434, httpPort=3091;
const apiRole=database+'_api', authRole=database+'_auth';
const expectedDir='d:/project/kopra-audit-pg18';
function scram(password){
  const salt=randomBytes(16), iterations=4096;
  const salted=pbkdf2Sync(password,salt,iterations,32,'sha256');
  const client=createHmac('sha256',salted).update('Client Key').digest();
  const stored=createHash('sha256').update(client).digest('base64');
  const server=createHmac('sha256',salted).update('Server Key').digest('base64');
  salted.fill(0); client.fill(0);
  return 'SCRAM-SHA-256$'+iterations+':'+salt.toString('base64')+'$'+stored+':'+server;
}
if(process.argv.includes('--self-test')){
  const a=scram('audit-self-test'), b=scram('audit-self-test');
  if(a===b||!/^SCRAM-SHA-256\$4096:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/.test(a))process.exitCode=1;
  else console.log('PASS: SCRAM verifier format and unique salt (offline).');
}else{
  const adminPassword=process.env.KOPRA_AUDIT_ADMIN_PASSWORD;
  delete process.env.KOPRA_AUDIT_ADMIN_PASSWORD;
  let admin, phase='operator input';
  try{
    if(!adminPassword)throw Error('missing admin password');
    const {default:pg}=await import('pg');
    const config={host,port,database,ssl:false,connectionTimeoutMillis:5000,statement_timeout:10000};
    phase='administrator connection';
    admin=new pg.Client({...config,user:'postgres',password:adminPassword});
    await admin.connect();
    phase='isolated target check';
    const {rows:[target]}=await admin.query("SELECT current_database() AS db, inet_server_port() AS port, current_user AS usr, current_setting('data_directory') AS dir, current_setting('server_version_num')::int AS version");
    if(target.db!==database||target.port!==port||target.usr!=='postgres'||target.dir.replaceAll('\\','/').toLowerCase()!==expectedDir||target.version<180000||target.version>=190000)throw Error('target mismatch');
    const {rows:roles}=await admin.query('SELECT rolname,rolcanlogin,rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE rolname=ANY($1::text[])',[ [apiRole,authRole] ]);
    if(roles.length!==2||roles.some(r=>!r.rolcanlogin||r.rolsuper||r.rolcreaterole||r.rolcreatedb||r.rolreplication||r.rolbypassrls))throw Error('unexpected roles');
    console.log('PASS: isolated audit target and restricted roles.');
    const credentials=[[apiRole,randomBytes(32).toString('hex')],[authRole,randomBytes(32).toString('hex')]];
    phase='rotate audit credentials';
    await admin.query('BEGIN READ WRITE');
    try{
      for(const [role,password] of credentials){
        // Both names are fixed above; the verifier is generated from base64-only fields.
        await admin.query('ALTER ROLE "'+role+'" PASSWORD \''+scram(password)+'\'');
      }
      await admin.query('COMMIT');
    }catch(e){await admin.query('ROLLBACK').catch(()=>{});throw e;}
    await admin.end();admin=null;
    for(const [role,password] of credentials){
      phase='verify '+role;
      const c=new pg.Client({...config,user:role,password});
      try{await c.connect();await c.query('SELECT 1');console.log('PASS: '+role+' connection.');}
      finally{await c.end().catch(()=>{});}
    }
    phase='backend startup';
    const env={...process.env,KOPRA_HTTP_HOST:host,KOPRA_HTTP_PORT:String(httpPort),KOPRA_DB_HOST:host,KOPRA_DB_PORT:String(port),KOPRA_DB_NAME:database,KOPRA_DB_USER:apiRole,KOPRA_DB_PASSWORD:credentials[0][1],KOPRA_AUTH_DB_PASSWORD:credentials[1][1]};
    const result=spawnSync(process.execPath,[fileURLToPath(new URL('./index.js',import.meta.url)),'--auto-report-token'],{env,stdio:'inherit'});
    if(result.error||result.status!==0)process.exitCode=result.status??1;
  }catch(e){
    console.error('STOP: '+phase+' ['+(/^[A-Z0-9]{5}$/.test(e.code??'')?e.code:'AUDIT_START_FAILED')+']. No credentials printed.');
    process.exitCode=1;
  }finally{if(admin)await admin.end().catch(()=>{});}
}
