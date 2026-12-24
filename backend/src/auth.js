import {randomBytes,scrypt as scryptCb,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {readTransaction} from './db.js';
const scrypt=promisify(scryptCb);
const opts={N:32768,r:8,p:1,maxmem:64*1024*1024};
const roles=new Set(['OWNER','ADMIN','TIMBANG','KASIR','GUDANG','AKUNTAN']);
const finance=new Set(['OWNER','ADMIN','AKUNTAN']);
const digest=value=>createHash('sha256').update(value).digest('hex');
const err=(status,code)=>Object.assign(Error(code),{status,code});
const dummy='scrypt-v1$'+'00'.repeat(16)+'$'+'00'.repeat(32);
export async function hashPassword(password,{allowTestPassword=false}={}){
  const test=allowTestPassword&&typeof password==='string'&&/^[A-Za-z]{3}$/.test(password);
  if(typeof password!=='string'||(!test&&password.length<12)||Buffer.byteLength(password)>256)throw err(400,'INVALID_PASSWORD');
  const salt=randomBytes(16),key=await scrypt(password,salt,32,opts);
  return (test?'scrypt-test-v1$':'scrypt-v1$')+salt.toString('hex')+'$'+key.toString('hex');
}
export async function verifyPassword(password,hash,{allowTestPassword=false}={}){
  if(typeof password!=='string'||Buffer.byteLength(password)>256)return false;
  const valid=typeof hash==='string'&&(/^scrypt-v1\$[0-9a-f]{32}\$[0-9a-f]{64}$/.test(hash)||
    (allowTestPassword&&/^[A-Za-z]{3}$/.test(password)&&/^scrypt-test-v1\$[0-9a-f]{32}\$[0-9a-f]{64}$/.test(hash)));
  const [,salt,key]=(valid?hash:dummy).split('$');
  const found=await scrypt(password,Buffer.from(salt,'hex'),32,opts);
  return timingSafeEqual(found,Buffer.from(key,'hex'))&&valid;
}
export function authConfig(config,env=process.env){
  const password=env.KOPRA_AUTH_DB_PASSWORD;
  if(!password||password===config.db.password||config.db.database.length>58)throw Error('Password role auth KOPRA wajib berbeda dari role API.');
  return {...config,authDb:{...config.db,user:config.db.database+'_auth',password}};
}
export async function checkAuthDatabase(pool,config){
  return readTransaction(pool,async client=>{
    const {rows:[r]}=await client.query("SELECT current_database() AS database,inet_server_port() AS port,current_user AS role,session_user AS session_role,current_setting('transaction_read_only') AS read_only,(SELECT passed FROM kopra.v_auth_security) AS passed");
    if(r?.database!==config.authDb.database||r.port!==config.authDb.port||r.role!==config.authDb.user||r.session_role!==config.authDb.user||r.read_only!=='on'||r.passed!==true)throw Object.assign(Error('Role autentikasi KOPRA tidak sesuai.'),{code:'KOPRA_AUTH_SECURITY_FAILED'});
    return true;
  });
}
export const lookupUser=(pool,username)=>readTransaction(pool,async c=>(await c.query('SELECT id,username,name,role_code,active,password_hash FROM kopra.auth_lookup($1)',[username])).rows[0]);
const publicUser=u=>({id:String(u.id),username:u.username,name:u.name,role:u.role_code,permissions:finance.has(u.role_code)?['reports:read']:[]});
export function createAuth(lookup,{now=Date.now,allowTestPassword=false}={}){
  const sessions=new Map();
  let attempts=[],inflight=0;
  const purge=()=>{const t=now();for(const [k,v] of sessions)if(v.expires<=t||v.idle<=t)sessions.delete(k);};
  const tokenKey=header=>typeof header==='string'&&/^Bearer [0-9a-f]{64}$/.test(header)?digest(header.slice(7)):null;
  return {
    async login(body){
      if(!body||typeof body.username!=='string'||!/^[-a-zA-Z0-9_.]{1,80}$/.test(body.username)||typeof body.password!=='string'||Buffer.byteLength(body.password)>256||Object.keys(body).some(k=>!['username','password'].includes(k)))throw err(400,'INVALID_LOGIN');
      attempts=attempts.filter(t=>t>now()-60000);
      if(attempts.length>=10||inflight>=2)throw err(429,'LOGIN_RATE_LIMIT');
      attempts.push(now());inflight++;
      try{
        const u=await lookup(body.username);
        const correct=await verifyPassword(body.password,u?.password_hash,{allowTestPassword});
        if(!correct||u.active!==true||!roles.has(u.role_code))throw err(401,'INVALID_CREDENTIALS');
        purge();if(sessions.size>=128)throw err(429,'SESSION_LIMIT');
        const token=randomBytes(32).toString('hex'),expires=now()+8*60*60*1000;
        sessions.set(digest(token),{username:u.username,id:String(u.id),fingerprint:digest(u.password_hash),role:u.role_code,expires,idle:now()+30*60*1000});
        return {token,expiresAt:new Date(expires).toISOString(),user:publicUser(u)};
      }finally{inflight--;}
    },
    async session(header){
      purge();const key=tokenKey(header),s=sessions.get(key);
      if(!s)throw err(401,'UNAUTHORIZED');
      const u=await lookup(s.username);
      if(!u||u.active!==true||String(u.id)!==s.id||u.role_code!==s.role||!roles.has(u.role_code)||typeof u.password_hash!=='string'||digest(u.password_hash)!==s.fingerprint){sessions.delete(key);throw err(401,'UNAUTHORIZED');}
      if(sessions.get(key)!==s||s.expires<=now()||s.idle<=now()){sessions.delete(key);throw err(401,'UNAUTHORIZED');}
      s.idle=now()+30*60*1000;return publicUser(u);
    },
    logout(header){const key=tokenKey(header);if(key)sessions.delete(key);},
  };
}
