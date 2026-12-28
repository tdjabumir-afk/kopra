// Staging only: identity checked on the same read-only connection before lookup.
const unavailable=()=>Object.assign(Error('STAGING_AUTH_IDENTITY_FAILED'),{status:503});
export async function assertStagingAuth(c){
 const {rows:[r]}=await c.query(`SELECT current_database() AS db,current_user AS role,session_user AS session_role,inet_server_port() AS port,host(inet_server_addr()) AS host,current_setting('server_version_num')::int AS version,current_setting('transaction_read_only') AS ro,current_setting('TimeZone') AS timezone,current_setting('listen_addresses') AS bind,
 (SELECT passed FROM kopra.v_auth_security) AS passed,
 (SELECT shobj_description(d.oid,'pg_database')='KOPRA V1 isolated staging; fresh build only' AND pg_get_userbyid(d.datdba)='postgres' FROM pg_database d WHERE d.datname=current_database()) AS marker`);
 if(r?.db!=='kopra_stage_v1'||r.role!=='kopra_stage_v1_auth'||r.session_role!==r.role||r.port!==5437||r.host!=='127.0.0.1'||!Number.isInteger(r.version)||r.version<180000||r.version>=190000||r.ro!=='on'||r.timezone!=='Asia/Jayapura'||r.bind!=='127.0.0.1'||r.passed!==true||r.marker!==true)throw unavailable();
}
export async function stagingLookup(c,username){
 await assertStagingAuth(c);
 const {rows:[u]}=await c.query('SELECT id,username,name,role_code,active,password_hash FROM kopra.auth_lookup($1)',[username]);
 if(u?.password_hash?.startsWith('scrypt-test-v1$') && !(username==='owner'&&u.username==='owner'&&u.role_code==='OWNER'&&u.active===true))return undefined;
 return u;
}
