// Explicit operator-only setup; never runs at startup. No original account changed.
import pg from 'pg';
import {hashPassword} from './auth.js';
const {Pool}=pg;
const password=process.env.KOPRA_OWNER_PASSWORD;
const adminPassword=process.env.KOPRA_ADMIN_PASSWORD;
const pool=new Pool({host:'127.0.0.1',port:5433,database:'kopra_test_20261223',user:'postgres',password:adminPassword,connectionTimeoutMillis:4000,statement_timeout:5000,max:1});
let client;
try{
 if(!adminPassword||!password||password===adminPassword)throw Error('invalid');
 const hash=await hashPassword(password);
 client=await pool.connect();
 await client.query('BEGIN READ WRITE');
 const {rows:[r]}=await client.query("SELECT current_database() AS database,inet_server_port() AS port,current_setting('server_version_num')::int AS version,current_user AS role,(SELECT array_agg(version ORDER BY version) FROM kopra.migrations) AS migrations");
 if(r.database!=='kopra_test_20261223'||r.port!==5433||r.role!=='postgres'||r.version<180000||r.version>=190000||JSON.stringify(r.migrations)!=='[1,2,3,4,5,6]')throw Error('target');
 await client.query('LOCK TABLE kopra.users IN SHARE ROW EXCLUSIVE MODE');
 const {rows:[count]}=await client.query('SELECT count(*)::int AS count FROM kopra.users');
 if(count.count!==0)throw Error('existing-users');
 const {rows:[owner]}=await client.query("INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES('owner','Pemilik KOPRA',$1,'OWNER') RETURNING id",[hash]);
 await client.query("INSERT INTO kopra.audit_logs(actor_id,action,reference) VALUES($1,'BOOTSTRAP_OWNER','SETUP_AUTH_006')",[owner.id]);
 await client.query('COMMIT');
 console.log('PASS: akun aplikasi owner dibuat. Password tidak ditampilkan.');
}catch(error){
 if(client)await client.query('ROLLBACK').catch(()=>{});
 console.error('STOP: '+(error.message==='existing-users'?'Sudah ada akun aplikasi; tidak ada akun diubah.':'Bootstrap owner gagal; periksa target dan password secara lokal.'));
 process.exitCode=1;
}finally{if(client)client.release();await pool.end();}
