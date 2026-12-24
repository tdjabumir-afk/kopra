import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAuth,hashPassword} from '../src/auth.js';
const password='sandbox-session-boundary-test';
const hash=await hashPassword(password);
const owner={id:'1',username:'owner',name:'Test owner',role_code:'OWNER',password_hash:hash,active:true};
const credentials={username:'owner',password};
const header=r=>'Bearer '+r.token;

test('idle limit is exactly 30 minutes and valid activity refreshes it',async()=>{
 let now=0;
 const auth=createAuth(async()=>owner,{now:()=>now});
 const login=await auth.login(credentials);
 now=30*60*1000-1;
 await auth.session(header(login));
 now+=30*60*1000-1;
 await auth.session(header(login));
 now+=30*60*1000;
 await assert.rejects(auth.session(header(login)),{status:401});
});
test('absolute limit is exactly 8 hours even with frequent activity',async()=>{
 let now=0;
 const auth=createAuth(async()=>owner,{now:()=>now});
 const login=await auth.login(credentials);
 for(let minute=20;minute<480;minute+=20){
   now=minute*60000;await auth.session(header(login));
 }
 now=8*60*60*1000-1;
 await auth.session(header(login));
 now++;
 await assert.rejects(auth.session(header(login)),{status:401});
});
test('rate limit is 10 attempts per minute and resets at the boundary',async()=>{
 let now=1000;
 const auth=createAuth(async()=>owner,{now:()=>now});
 for(let i=0;i<10;i++)await assert.rejects(auth.login({username:'owner',password:'wrong'}),{status:401});
 now+=59999;
 await assert.rejects(auth.login(credentials),{status:429,code:'LOGIN_RATE_LIMIT'});
 now++;
 assert.equal((await auth.login(credentials)).user.role,'OWNER');
});
test('only two concurrent logins are accepted',async()=>{
 let release;
 const gate=new Promise(r=>{release=r;});
 const auth=createAuth(async()=>{await gate;return owner;});
 const a=auth.login(credentials),b=auth.login(credentials);
 try{await assert.rejects(auth.login(credentials),{status:429,code:'LOGIN_RATE_LIMIT'});}
 finally{release();await Promise.all([a,b]);}
});
test('128 simultaneous sessions maximum, logout frees capacity',async()=>{
 let now=0;
 const auth=createAuth(async()=>owner,{now:()=>now});
 const sessions=[];
 for(let i=0;i<128;i++){
   // Advance synthetic time to stay below login rate limit without hitting 30-minute idle expiration.
   if(i%8===0)now+=61000;
   sessions.push(await auth.login(credentials));
 }
 now+=61000;
 await assert.rejects(auth.login(credentials),{status:429,code:'SESSION_LIMIT'});
 auth.logout(header(sessions[0]));
 await assert.rejects(auth.session(header(sessions[0])),{status:401});
 const replacement=await auth.login(credentials);
 assert.equal((await auth.session(header(replacement))).role,'OWNER');
 await auth.session(header(sessions[1]));
});
test('restart invalidates existing session token',async()=>{
 const first=createAuth(async()=>owner);
 const token=await first.login(credentials);
 const restarted=createAuth(async()=>owner);
 await assert.rejects(restarted.session(header(token)),{status:401});
});
