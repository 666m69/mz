import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../hub-market/worker.mjs';
import { database } from '../hub-market/tests/db.mjs';

const host='https://mzcodehub.com', office='https://admin.mzcodehub.com';
const demand=host+'/explore/demand',dev=host+'/explore/developers',market=host+'/explore/market',review=office+'/market-review';
const env=()=>({DB:database(),SENDER_KEY:'synthetic-test-key'});
const sample=()=>({action:'submit',consent:'v1',id:crypto.randomUUID(),title:'نظام مواعيد',details:'نحتاج لتنظيم مواعيد مراجعة المنتجات الداخلية.',contact:'test@example.invalid',allow:'yes'});
const get=(url,e)=>handle(new Request(url),e);
const post=(url,body,e,owner=false)=>handle(new Request(url,{method:'POST',headers:{origin:new URL(url).origin},body:new URLSearchParams(body)}),e,async()=>owner);
const decision=(id,extra={})=>({id,revision:'0',state:'listed',listing_title:'تنسيق الحجوزات',listing_summary:'أداة تجريبية لتنظيم مواعيد المكتب.',...extra});

test('submission, retry, tracking, consented review, withdrawal and stale edit',async()=>{
  const e=env(),s=sample();
  const receipt=await post(dev,s,e);assert.equal(receipt.status,201);assert.match(await receipt.text(),new RegExp(s.id));
  assert.equal((await post(dev,s,e)).status,200);
  assert.equal((await get(market,e)).status,200);assert.doesNotMatch(await (await get(market,e)).text(),/test@example|نظام مواعيد/);
  assert.match(await (await post(dev,{action:'track',id:s.id},e)).text(),/قيد المراجعة/);
  assert.equal((await post(demand,{action:'track',id:s.id},e)).status,404);
  assert.equal((await post(review,decision(s.id),e,true)).status,303);
  const publicHtml=await (await get(market,e)).text();assert.match(publicHtml,/تنسيق الحجوزات/);assert.doesNotMatch(publicHtml,/test@example|نظام مواعيد/);
  assert.equal((await post(review,decision(s.id),e,true)).status,409);
  assert.equal((await post(review,decision(s.id,{state:'accepted',revision:'1'}),e,true)).status,303);
  assert.doesNotMatch(await (await get(market,e)).text(),/تنسيق الحجوزات/);
});
test('private input never published without consent and draft text is escaped',async()=>{
  const e=env(),s=sample();s.title='<b>تجربة</b>';delete s.allow;s.contact='';
  assert.equal((await post(demand,s,e)).status,201);
  const response=await handle(new Request(review),e,async()=>true);assert.match(await response.text(),/&lt;b&gt;تجربة/);
  assert.equal((await post(review,decision(s.id),e,true)).status,409);
  assert.doesNotMatch(await (await get(demand,e)).text(),/تنسيق الحجوزات/);
});
test('same-origin, owner isolation, required fields and payload cap',async()=>{
  const e=env(),s=sample();
  assert.equal((await handle(new Request('https://ghazlh.mzcodehub.com/market-review'),e,async()=>true)).status,404);
  assert.equal((await get(review,e)).status,403);assert.equal((await get(host+'/market-review',e)).status,404);
  assert.equal((await post(review,decision(s.id),e)).status,403);
  assert.equal((await handle(new Request(dev,{method:'POST',body:new URLSearchParams(s)}),e)).status,403);
  for(const overrides of [{consent:''},{contact:''},{contact:'bad'},{title:'x'},{details:'x'},{id:'<a>'}]) assert.ok((await post(dev,{...s,...overrides},e)).status>=400);
  assert.equal((await post(dev,{...s,details:'a'.repeat(25000)},e)).status,413);
});
test('daily limit is atomic and an identical retry succeeds after reaching it',async()=>{
  const e=env(); const submissions=Array.from({length:6},sample);
  for (const s of submissions.slice(0,5)) assert.equal((await post(demand,s,e)).status,201);
  assert.equal((await post(demand,submissions[5],e)).status,429);
  assert.equal((await post(demand,submissions[0],e)).status,200);
});
test('review gate checks signed owner identity and configured application',async()=>{
  const {verifyOwner}=await import('../hub-market/owner.mjs');
  const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const jwk=await crypto.subtle.exportKey('jwk',keys.publicKey);jwk.kid='test';
  const e={ACCESS_ISSUER:'https://qa.cloudflareaccess.com',ACCESS_AUD:'market-test',OWNER_EMAIL:'owner@example.invalid'};
  const exp=Math.floor(Date.now()/1000)+300;
  const claims={iss:e.ACCESS_ISSUER,aud:[e.ACCESS_AUD],email:e.OWNER_EMAIL,exp,iat:exp-300};
  const saved=globalThis.fetch;
  globalThis.fetch=async()=>Response.json({keys:[jwk]});
  async function authenticate(payload) {
    const encode=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
    const unsigned=encode({alg:'RS256',kid:'test'})+'.'+encode(payload);
    const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(unsigned));
    return verifyOwner(new Request(review,{headers:{'cf-access-jwt-assertion':unsigned+'.'+Buffer.from(sig).toString('base64url')}}),e);
  }
  try {
    assert.equal(await authenticate(claims),true);
    for(const override of [{email:'other@example.invalid'},{aud:['other']},{exp:1},{iss:'other'}]) assert.equal(await authenticate({...claims,...override}),false);
  } finally {globalThis.fetch=saved;}
});
test('market links to the five reopened first-party tools and games',async()=>{
  const html=await (await get(market,env())).text();
  for(const slug of ['quote','recipe','property','images','clients'])assert.ok(html.includes('href="/tools/'+slug+'/"'));
  assert.ok(html.includes('href="/games/"'));
});
test('developer workspace signup, sign in, scoped releases, review, replacement and logout',async()=>{
 const e=env(),portal=dev+'/account';
 const send=(f,cookie='')=>handle(new Request(portal,{method:'POST',headers:{origin:host,cookie},body:new URLSearchParams(f)}),e);
 const password='test account password only';
 const email='tester@example.invalid';
 let code;
 e.AUTH_PEPPER='integration-test-only-synthetic-pepper';
 e.AUTH_MAILER={async fetch(url,init){code=JSON.parse(init.body).code;return new Response(null,{status:204});}};
 const signup=async address=>{
   assert.equal((await send({action:'email_signup',email:address,password,consent:'v1'})).status,202);
   const verified=await send({action:'email_verify',email:address,password,code});
   assert.equal(verified.status,303);
   assert.match(verified.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Strict/);
   return verified.headers.get('set-cookie').split(';')[0];
 };
 assert.equal((await send({action:'signup'})).status,422);
 const cookie=await signup(email);
 const s={...sample(),action:'release',version:'1.0.0',project:''};
 assert.equal((await send(s,cookie)).status,303);
 assert.equal((await send(s,cookie)).status,303);
 assert.equal((await post(review,decision(s.id),e,true)).status,303);
 const second={...s,id:crypto.randomUUID(),version:'1.1.0',project:s.id};
 assert.equal((await send(second,cookie)).status,303);
 assert.equal((await send({...second,id:crypto.randomUUID()},cookie)).status,409);
 assert.equal((await post(review,decision(second.id,{listing_title:'إصدار محدّث'}),e,true)).status,303);
 const html=await (await get(market,e)).text();assert.match(html,/إصدار محدّث/);assert.doesNotMatch(html,/تنسيق الحجوزات/);
 const otherCookie=await signup('other@example.invalid');
 assert.equal((await send({...second,id:crypto.randomUUID(),version:'2.0'},otherCookie)).status,404);
 assert.equal((await send({action:'logout'},cookie)).status,303);assert.equal((await send(second,cookie)).status,401);
 assert.equal((await send({action:'login',key:'0'.repeat(64)})).status,401);
 const login=await send({action:'email_login',email,password});assert.equal(login.status,303);
 const dashboard=await handle(new Request(portal,{headers:{cookie:login.headers.get('set-cookie').split(';')[0]}}),e);
 const content=await dashboard.text();assert.match(content,/1\.1\.0/);assert.doesNotMatch(content,new RegExp(password));
});
