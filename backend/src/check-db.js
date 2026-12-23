import {readConfig,loadLocalEnv} from './config.js';
import {createPool,checkDatabase,safeDbError} from './db.js';
let pool;
try{
  loadLocalEnv();
  const config=readConfig();
  pool=createPool(config);
  console.log(JSON.stringify({ok:true,...await checkDatabase(pool,config)},null,2));
}catch(error){
  const safe=error?.code?safeDbError(error):{code:'CONFIG_ERROR',message:error.message};
  console.error(JSON.stringify({ok:false,error:safe},null,2));
  process.exitCode=1;
}finally{if(pool)await pool.end();}
