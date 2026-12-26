// 3A.5C.4A.6: isolated backend connection preflight. No HTTP server or write routes.
const database='kopra_test_3a5b_20261226';
const suffixes=Object.freeze({read:'master_read',create:'master_create',edit:'master_edit',status:'master_status',auth:'auth'});

export function buildCandidateConfigs(passwords){
 const keys=Object.keys(suffixes);
 if(!passwords||typeof passwords!=='object'||Array.isArray(passwords)||
    Object.keys(passwords).length!==keys.length||
    keys.some(k=>!Object.hasOwn(passwords,k)||typeof passwords[k]!=='string'||!passwords[k].length))throw Error('Invalid runtime credentials');
 return Object.fromEntries(keys.map(k=>[k,{db:{
  host:'127.0.0.1',port:5434,database,user:database+'_'+suffixes[k],password:passwords[k]
 }}]));
}

async function verifyPool(pool,key,config){
 const c=await pool.connect();let begun=false,discard=false;
 try{
  await c.query('BEGIN READ ONLY');begun=true;
  // Only these five static identifiers can be interpolated.
  const sql="SELECT current_database() AS db,current_user AS role,session_user AS session_role,inet_server_port() AS port,inet_server_addr()::text AS host,current_setting('server_version_num')::int AS version,current_setting('transaction_read_only') AS ro,passed"+(key==='auth'?'':',migrations')+" FROM kopra.v_"+suffixes[key]+"_security";
  const {rows}=await c.query(sql);
  const r=rows[0];
  if(rows.length!==1||r.db!==database||r.role!==config.db.user||r.session_role!==config.db.user||
     r.port!==5434||!['127.0.0.1','127.0.0.1/32'].includes(r.host)||
     !Number.isInteger(r.version)||r.version<180000||r.version>=190000||r.ro!=='on'||r.passed!==true||
     (key!=='auth'&&(!Array.isArray(r.migrations)||r.migrations.length!==12||r.migrations.some((v,i)=>v!==i+1))))throw Error('Candidate gate failed');
 }finally{
  try{
   if(begun)await c.query('ROLLBACK');
   else discard=true;
  }catch(e){discard=true;throw e;}
  finally{c.release(discard);}
 }
}

// Reuse the already verified full auth identity gate at unified server startup/health.
export async function checkUnifiedAuthPool(pool,config){
 const d=config?.db;
 if(d?.host!=='127.0.0.1'||d.port!==5434||d.database!==database||d.user!==database+'_auth')throw Error('Candidate gate failed');
 await verifyPool(pool,'auth',config);
}
export async function verifyCandidateRuntime({passwords,openPool}){
 const configs=buildCandidateConfigs(passwords);
 const verified=[];
 for(const [key,config] of Object.entries(configs)){
  try{
   const pool=openPool(config);
   try{await verifyPool(pool,key,config);}
   finally{await pool.end();}
   verified.push(key);
  }catch{throw Error('Runtime preflight failed: '+key);}
 }
 return verified;
}
