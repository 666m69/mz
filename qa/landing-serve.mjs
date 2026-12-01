// Local QA server: landing worker -> bundled site worker -> SQLite. Nothing external.
// Usage: npm test && node qa/landing-serve.mjs [port] [dbFile]
import http from 'node:http';
import landing from '../landing/worker.mjs';
import site from '../build/worker.mjs';
import {localEnv} from './d1-sqlite.mjs';
const port=Number(process.argv[2]||8795);
const {env}=localEnv(process.argv[3]||':memory:');
const gateway={GATEWAY:{fetch:req=>site.fetch(req,env,{waitUntil(){}})}};
http.createServer(async(q,s)=>{try{
 const chunks=[];for await(const c of q)chunks.push(c);
 const headers=new Headers(q.headers);headers.set('cf-connecting-ip','203.0.113.7');
 const res=await landing.fetch(new Request(`http://127.0.0.1:${port}${q.url}`,{method:q.method,headers,body:chunks.length?Buffer.concat(chunks):undefined}),gateway);
 s.writeHead(res.status,Object.fromEntries(res.headers));s.end(Buffer.from(await res.arrayBuffer()));
}catch(e){console.error(e);s.writeHead(500);s.end('qa server error')}}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port));
