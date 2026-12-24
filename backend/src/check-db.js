import {readConfig,loadLocalEnv} from './config.js';
import {createPool,checkDatabase,safeDbError} from './db.js';
import {authConfig,checkAuthDatabase} from './auth.js';
let pool,authPool;
try{
  loadLocalEnv();
  const config=authConfig(readConfig());
  pool=createPool(config);
  authPool=createPool({...config,db:config.authDb});
  await checkAuthDatabase(authPool,config);
  console.log(JSON.stringify({ok:true,...await checkDatabase(pool,config)},null,2));
}catch(error){
  const safe=error?.code?safeDbError(error):{code:'CONFIG_ERROR',message:error.message};
  console.error(JSON.stringify({ok:false,error:safe},null,2));
  process.exitCode=1;
}finally{if(pool)await pool.end();if(authPool)await authPool.end();}
