// End-to-end RBAC probe. Only the dedicated Windows audit sandbox is allowed.
import pg from 'pg';
import {randomBytes} from 'node:crypto';
import {hashPassword} from './auth.js';
const database='kopra_test_audit_20261224',host='127.0.0.1',port=5434;
const base='http://127.0.0.1:3091/api/v1';
const roles=['OWNER','ADMIN','AKUNTAN','KASIR','TIMBANG','GUDANG'];
const finance=new Set(['OWNER','ADMIN','AKUNTAN']);
const adminPassword=process.env.KOPRA_AUDIT_ADMIN_PASSWORD;
delete process.env.KOPRA_AUDIT_ADMIN_PASSWORD;
const users=[];
let client,connected=false,passed=false,phase='target';
const expect=(condition,label='AUDIT_ASSERTION_FAILED')=>{if(!condition)throw Object.assign(Error(label),{auditLabel:label});};
async function request(path,{method='GET',token,body}={}){
  const headers={};
  if(token)headers.Authorization='Bearer '+token;
  if(body)headers['Content-Type']='application/json';
  const r=await fetch(base+path,{method,headers,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(10000)});
  return {status:r.status,data:await r.json()};
}
async function write(fn){
  await client.query('BEGIN READ WRITE');
  try{const result=await fn();await client.query('COMMIT');return result;}
  catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
}
async function deactivate(user){
  if(user.disabled)return;
  await write(async()=>{
    const r=await client.query('UPDATE kopra.users SET active=false WHERE id=$1 AND username=$2 AND active=true RETURNING id',[user.id,user.username]);
    expect(r.rowCount===1);
    await client.query("INSERT INTO kopra.audit_logs(actor_id,action,reference) VALUES($1,'AUDIT_ROLE_DISABLE',$2)",[user.id,user.username]);
  });
  user.disabled=true;
}
try{
  phase='administrator input';
  expect(Boolean(adminPassword),'ADMIN_PASSWORD_EMPTY');
  phase='HTTP health port 3091';
  const health=await request('/health');
  const meta=health.data?.database;
  console.log('HTTP target: '+JSON.stringify({http:health.status,stage:health.data?.stage,status:health.data?.status,database:meta?.database,port:meta?.port,readOnly:meta?.readOnly}));
  expect(health.status===200,'HEALTH_HTTP_STATUS');
  expect(health.data.stage==='2B.3A','HEALTH_STAGE');
  expect(health.data.status==='ready','HEALTH_NOT_READY');
  expect(meta?.database===database,'HEALTH_DATABASE');
  expect(meta?.port===port,'HEALTH_DATABASE_PORT');
  expect(meta?.readOnly===true,'HEALTH_READ_ONLY');
  phase='PostgreSQL administrator login port 5434';
  client=new pg.Client({host,port,database,user:'postgres',password:adminPassword,ssl:false,connectionTimeoutMillis:5000,statement_timeout:10000});
  await client.connect();connected=true;
  phase='PostgreSQL target identity';
  const {rows:[r]}=await client.query("SELECT current_database() AS db,inet_server_port() AS port,current_user AS role,current_setting('data_directory') AS dir,(SELECT array_agg(version ORDER BY version)::text FROM kopra.migrations) AS migrations");
  console.log('SQL target: '+JSON.stringify({database:r.db,port:r.port,role:r.role,dir:r.dir,migrations:r.migrations}));
  expect(r.db===database,'SQL_DATABASE');
  expect(r.port===port,'SQL_PORT');
  expect(r.role==='postgres','SQL_ADMIN_ROLE');
  expect(r.dir.replaceAll('\\','/').toLowerCase()==='d:/project/kopra-audit-pg18','SQL_DATA_DIRECTORY');
  expect(r.migrations==='{1,2,3,4,5,6}','SQL_MIGRATIONS');
  console.log('PASS: isolated audit database and HTTP target.');
  phase='create test-only accounts';
  const nonce=randomBytes(6).toString('hex');
  for(const role of roles){
    const password=randomBytes(24).toString('hex'),username='audit_'+nonce+'_'+role.toLowerCase();
    const hash=await hashPassword(password);
    const id=await write(async()=>{
      const {rows:[u]}=await client.query('INSERT INTO kopra.users(username,name,password_hash,role_code) VALUES($1,$2,$3,$4) RETURNING id',[username,'Sandbox RBAC '+role,hash,role]);
      await client.query("INSERT INTO kopra.audit_logs(actor_id,action,reference) VALUES($1,'AUDIT_ROLE_CREATE',$2)",[u.id,username]);
      return u.id;
    });
    users.push({id,username,password,role,disabled:false});
  }
  phase='anonymous access';
  expect((await request('/reports/stock?limit=1')).status===401);
  expect((await request('/auth/login',{method:'POST',body:{username:users[0].username,password:randomBytes(24).toString('hex')}})).status===401);
  console.log('PASS: anonymous report and incorrect login rejected (401).');
  for(const user of users){
    phase='role '+user.role;
    const login=await request('/auth/login',{method:'POST',body:{username:user.username,password:user.password}});
    expect(login.status===200&&login.data.user?.role===user.role&&typeof login.data.token==='string');
    const token=login.data.token;
    try{
      const me=await request('/auth/me',{token});
      expect(me.status===200&&me.data.user?.role===user.role);
      const report=await request('/reports/stock?limit=1',{token});
      expect(report.status===(finance.has(user.role)?200:403));
      if(user.role==='KASIR'){
        await deactivate(user);
        expect((await request('/auth/me',{token})).status===401);
        console.log('PASS: disabled account session revoked (401).');
      }
      const logout=await request('/auth/logout',{method:'POST',token});
      expect(logout.status===200&&(await request('/auth/me',{token})).status===401);
      console.log('PASS: '+user.role+' login, role, report '+report.status+', revoked 401.');
    }finally{await request('/auth/logout',{method:'POST',token}).catch(()=>{});}
  }
  passed=true;
}catch(e){
  console.error('STOP: '+phase+' ['+(e.auditLabel??(/^[0-9A-Z]{5}$/.test(e.code??'')?e.code:'AUDIT_OPERATION_FAILED'))+']; no credentials or business data printed.');
  process.exitCode=1;
}finally{
  if(connected){
    for(const user of users){
      try{await deactivate(user);}
      catch{passed=false;process.exitCode=1;console.error('STOP: could not disable test account '+user.username);}
    }
    await client.end().catch(()=>{passed=false;process.exitCode=1;});
  }
}
if(passed&&users.length===roles.length)console.log('PASS: RBAC 6/6, all test accounts disabled; audit trail retained.');
