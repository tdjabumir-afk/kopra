// Explicit static allowlist for the isolated candidate UI. No filesystem path from a request.
import {readFile} from 'node:fs/promises';
const assets=new Map([['/',['index.html','text/html; charset=utf-8']],['/index.html',['index.html','text/html; charset=utf-8']],['/style.css',['style.css','text/css; charset=utf-8']],['/app.mjs',['app.mjs','text/javascript; charset=utf-8']],['/client.mjs',['client.mjs','text/javascript; charset=utf-8']]]);
export async function serveCustomerAsset(path,method,res){
 const item=assets.get(path);
 if(!item)return false;
 if(method!=='GET'){res.writeHead(405,{'Allow':'GET','Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});res.end('Method not allowed');return true;}
 const [file,type]=item;
 const bytes=await readFile(new URL('../../frontend/customer/'+file,import.meta.url));
 res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});
 res.end(bytes);return true;
}
