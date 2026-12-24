// Explicit operator-only setup; never runs at startup. No original account changed.
import pg from 'pg';
import {hashPassword} from './auth.js';
const {Pool}=pg;
const password=process.env.KOPRA_OWNER_PASSWORD;
const adminPassword=process.env.KOPRA_ADMIN_PASSWORD;
const pool=new Pool({host:'127.0.0.1',port:5433,database:'kopra_test_20261223',user:'postgres',password:adminPassword,connectionTimeoutMillis:4000,statement_timeout:5000,max:1});
let client,phase='validasi input';
const test=process.argv.includes('--test-password-3');
try{
 if(!adminPassword||!password||password===adminPassword)throw Error('invalid');
 if(test&&!/^[A-Za-z]{3}$/.test(password))throw Error('test-password-format');
 const hash=await hashPassword(password,{allowTestPassword:test});
 phase='koneksi PostgreSQL';
 client=await pool.connect();
 phase='transaksi dan pemeriksaan target';
 await client.query('BEGIN READ WRITE');
 const {rows:[r]}=await client.query("SELECT current_database() AS database,inet_server_port() AS port,current_setting('server_version_num')::int AS version,current_user AS role,(SELECT array_agg(version ORDER BY version)::text FROM kopra.migrations) AS migrations");
 if(r.database!=='kopra_test_20261223'||r.port!==5433||r.role!=='postgres'||r.version<180000||r.version>=190000||r.migrations!=='{1,2,3,4,5,6}')throw Error('target');
 phase='pemeriksaan akun lama';
 await client.query('LOCK TABLE kopra.users IN SHARE ROW EXCLUSIVE MODE');
 const {rows:[count]}=await client.query('SELECT count(*)::int AS count FROM kopra.users');
 if(count.count!==0)throw Error('existing-users');
 phase='pembuatan akun';
 const {rows:[owner]}=await client.query("INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES('owner','Pemilik KOPRA',$1,'OWNER') RETURNING id",[hash]);
 phase='pencatatan audit';
 await client.query("INSERT INTO kopra.audit_logs(actor_id,action,reference) VALUES($1,'BOOTSTRAP_OWNER','SETUP_AUTH_006')",[owner.id]);
 phase='commit';
 await client.query('COMMIT');
 console.log('PASS: akun aplikasi owner dibuat. Password tidak ditampilkan.');
 if(test)console.log('PERINGATAN: password tiga huruf khusus sandbox read-only, bukan produksi.');
}catch(error){
 if(client)await client.query('ROLLBACK').catch(()=>{});
 const messages={'existing-users':'Sudah ada akun aplikasi; tidak ada akun diubah.','test-password-format':'Password uji harus tepat tiga huruf ASCII A-Z/a-z.','invalid':'Password aplikasi dan postgres wajib diisi dan tidak boleh sama.','target':'Target database/role/versi/migrasi tidak sesuai.'};
 const code=/^[0-9A-Z]{5}$/.test(error.code??'')?error.code:(error.code==='INVALID_PASSWORD'?'INVALID_PASSWORD':'BOOTSTRAP_FAILED');
 console.error('STOP: '+phase+' ['+code+'] '+(messages[error.message]??(code==='28P01'?'Password postgres port 5433 tidak cocok.':code==='INVALID_PASSWORD'?'Password aplikasi tidak memenuhi aturan.':'Bootstrap gagal, tidak ada detail rahasia ditampilkan.')));
 process.exitCode=1;
}finally{if(client)client.release();await pool.end();}
