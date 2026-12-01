import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {render} from '../landing/build.mjs';
import landing from '../landing/worker.mjs';
import origin from '../site/_worker.js';
import {localEnv} from '../qa/d1-sqlite.mjs';

const base='https://mzcodehub.com';
const page=async()=>{const res=await landing.fetch(new Request(base+'/'));return {res,html:await res.text()}};

test('committed landing worker matches a fresh build',()=>{
 assert.equal(fs.readFileSync(new URL('../landing/worker.mjs',import.meta.url),'utf8'),render());
});
test('landing page keeps login, location, original emblem and no floating assistant',async()=>{
 const {res,html}=await page();
 assert.equal(res.status,200);
 assert.match(html,/<a class="mz-login" href="\/ghazlh">تسجيل الدخول<\/a>/);
 assert.match(html,/المدينة المنورة، السعودية/);
 const logo=fs.readFileSync(new URL('../site/assets/images/mz-mark-gold.svg',import.meta.url)).toString('base64');
 assert.ok(html.includes('data:image/svg+xml;base64,'+logo));
 assert.doesNotMatch(html,/mz-assistant-root|mz-floating|mz-mark\.svg|<script[^>]+src=/);
 assert.match(html,/id="quick-contact"/);
});
test('CSP hash matches the only inline script',async()=>{
 const {res,html}=await page();
 const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
 assert.equal(scripts.length,1);
 const hash=crypto.createHash('sha256').update(scripts[0][1]).digest('base64');
 assert.ok(res.headers.get('content-security-policy').includes(`'sha256-${hash}'`));
});
test('HEAD has no body; unknown public paths keep showing the landing page',async()=>{
 const head=await landing.fetch(new Request(base+'/',{method:'HEAD'}));
 assert.equal(await head.text(),'');
 const other=await landing.fetch(new Request(base+'/tools/'));
 assert.match(await other.text(),/mz-login/);
});
test('api, assets, legal pages and writes go to the existing site',async()=>{
 const seen=[];
 const env={GATEWAY:{fetch:async req=>{seen.push(req.method+' '+new URL(req.url).pathname);return new Response('UPSTREAM')}}};
 const cases=[['GET','/api/contact-token'],['POST','/api/contact'],['GET','/privacy'],['GET','/terms'],['GET','/assets/css/studio.css'],['GET','/_mz/share.js'],['GET','/community/mark.svg']];
 for(const [method,path] of cases){
  const res=await landing.fetch(new Request(base+path,{method}),env);
  assert.equal(await res.text(),'UPSTREAM',path);
 }
 assert.deepEqual(seen,cases.map(c=>c.join(' ')));
});

async function submit(env,requestId,ctx){
 const gateway={GATEWAY:{fetch:req=>origin.fetch(req,env,ctx)}};
 const ip={'cf-connecting-ip':'203.0.113.9'};
 const token=await (await landing.fetch(new Request(base+'/api/contact-token',{headers:ip}),gateway)).json();
 return landing.fetch(new Request(base+'/api/contact',{method:'POST',headers:{...ip,origin:base,'content-type':'application/json'},
  body:JSON.stringify({mode:'quick',reply:'visitor@example.com',message:'رسالة اختبار محلية فقط',consent:true,website:'',token:token.token,requestId})}),gateway);
}
async function withMail(handler,run){
 const real=globalThis.fetch,calls=[];
 globalThis.fetch=async(url,init)=>{calls.push({url:String(url),init});return handler()};
 try{await run(calls)}finally{globalThis.fetch=real}
}
test('contact request is stored through the real site handler; no alert unless configured',async()=>{
 const {db,env}=localEnv();
 await withMail(()=>new Response('{}'),async calls=>{
  assert.equal((await submit(env,crypto.randomUUID())).status,201);
  assert.equal(calls.length,0);
 });
 assert.equal(db.prepare('SELECT count(*) AS n FROM mz_contact_requests').get().n,1);
});
test('configured alert is sent once per new request, without visitor data',async()=>{
 const {env}=localEnv();Object.assign(env,{RESEND_API_KEY:'test-key',MZ_NOTIFY_TO:'owner@example.com'});
 await withMail(()=>new Response('{"id":"x"}'),async calls=>{
  const id=crypto.randomUUID(),first=await submit(env,id),{reference}=await first.json();
  assert.equal(first.status,201);
  assert.equal((await submit(env,id)).status,200);
  assert.equal(calls.length,1);
  const body=calls[0].init.body;
  assert.ok(body.includes(reference)&&body.includes('owner@example.com'));
  assert.doesNotMatch(body,/visitor@example\.com|رسالة اختبار/);
 });
});
test('alert failure does not affect the stored request',async()=>{
 const {db,env}=localEnv();Object.assign(env,{RESEND_API_KEY:'test-key',MZ_NOTIFY_TO:'owner@example.com'});
 await withMail(()=>{throw Error('offline')},async()=>{
  const jobs=[];
  assert.equal((await submit(env,crypto.randomUUID(),{waitUntil:job=>jobs.push(job)})).status,201);
  await Promise.all(jobs);
 });
 assert.equal(db.prepare('SELECT count(*) AS n FROM mz_contact_requests').get().n,1);
});
