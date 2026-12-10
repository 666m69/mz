import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handle} from '../worker.mjs';
import {normalizeEmail,validPassword} from '../email-auth.mjs';
function setup(){
 const db=new DatabaseSync(':memory:');
 for(const f of ['schema.sql','accounts.sql','verified-feedback.sql'])db.exec(readFileSync(new URL('../'+f,import.meta.url),'utf8'));
 const sent=[];
 const env={DB:{prepare(sql){const stmt=db.prepare(sql);return{bind(...values){return{first:()=>stmt.get(...values),all:()=>({results:stmt.all(...values)}),run:()=>({meta:stmt.run(...values)})}}}}},AUTH_PEPPER:'synthetic-test-secret-only-32-characters',AUTH_MAILER:{async fetch(url,init){sent.push(JSON.parse(init.body));return new Response(null,{status:204})}},SENDER_KEY:'synthetic-sender'};
 return {db,env,sent};
}
const host='https://mzcodehub.com', account=host+'/explore/developers/account', item=host+'/explore/feedback?item=tool%3Aquote', owner='https://admin.mzcodehub.com/market-review/feedback';
const post=(url,fields,cookie='',origin=new URL(url).origin)=>new Request(url,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin,cookie,'cf-connecting-ip':'192.0.2.1'},body:new URLSearchParams(fields)});
const credentials={email:'demo@example.test',password:'a long example password'};
test('validation',()=>{assert.equal(normalizeEmail(' DEMO@EXAMPLE.TEST '),'demo@example.test');assert.equal(normalizeEmail('bad'),null);assert.equal(validPassword('short'),false);assert.equal(validPassword(credentials.password),true);});
test('activation, session, moderation and edited rating',async()=>{
 const {db,env,sent}=setup();
 const run=(req,owner=false)=>handle(req,env,async()=>owner);
 assert.equal((await run(post(account,{action:'email_signup',...credentials,consent:'v1'}))).status,202);
 assert.equal(sent.length,1);
 assert.equal((await run(post(account,{action:'email_login',...credentials}))).status,401);
 assert.equal((await run(post(item,{score:'5',comment:'test',consent:'v1'}))).status,401);
 const verified=await run(post(account,{action:'email_verify',...credentials,code:sent[0].code}));
 assert.equal(verified.status,303);
 const cookie=verified.headers.get('set-cookie').split(';')[0];
 assert.match(cookie,/^mz_user_session=/);
 assert.equal((await run(post(account,{action:'email_verify',...credentials,code:sent[0].code}))).status,401);
 const input={score:'5',comment:'<script>test</script>',consent:'v1'};
 assert.equal((await run(post(item,input,cookie,'https://evil.example'))).status,403);
 assert.equal((await run(post(item,{...input,score:'6'},cookie))).status,422);
 assert.equal((await run(post(item,input,cookie))).status,202);
 let html=await (await run(new Request(item))).text();assert.match(html,/لا توجد تقييمات معتمدة/);assert.doesNotMatch(html,/<script>test/);
 const row=db.prepare('SELECT developer_id,target,revision FROM hub_feedback').get();
 assert.equal((await run(post(owner,{...row,state:'approved'}))).status,403);
 assert.equal((await run(post(owner,{...row,state:'approved'}),true)).status,303);
 html=await (await run(new Request(item))).text();assert.match(html,/5\.0 \/ 5/);assert.match(html,/&lt;script&gt;test/);assert.doesNotMatch(html,/demo@example\.test/);
 assert.equal((await run(post(item,{...input,score:'3'},cookie))).status,202);
 assert.equal(db.prepare('SELECT count(*) AS n FROM hub_feedback').get().n,1);
 assert.equal((await run(post(owner,{...row,state:'approved'}),true)).status,409);
 assert.equal((await run(post(account,{action:'logout'},cookie))).status,303);
 assert.equal((await run(post(item,input,cookie))).status,401);
});
test('missing mail configuration fails closed',async()=>{const {env}=setup();delete env.AUTH_MAILER;assert.equal((await handle(post(account,{action:'email_signup',...credentials,consent:'v1'}),env)).status,503);});

test('signup, verification and login return to the selected product',async()=>{
 const {env,sent}=setup();
 const formUrl=account+'?item=tool%3Aquote';
 const visitor=await handle(new Request(item),env);
 assert.ok((await visitor.text()).includes('href="/explore/developers/account?item=tool%3Aquote"'));
 const signup=await handle(post(formUrl,{action:'email_signup',...credentials,consent:'v1'}),env);
 assert.equal(signup.status,202);
 assert.ok((await signup.text()).includes('href="/explore/developers/account?item=tool%3Aquote"'));
 const verified=await handle(post(formUrl,{action:'email_verify',...credentials,code:sent[0].code}),env);
 const cookie=verified.headers.get('set-cookie').split(';')[0];
 for(const res of [verified,await handle(new Request(formUrl,{headers:{cookie}}),env),
     await handle(post(formUrl,{action:'email_login',...credentials}),env)]){
   assert.equal(res.status,303);
   assert.equal(res.headers.get('location'),new URL(item).pathname+new URL(item).search);
 }
 const invalid=await handle(post(account+'?item=unknown',{action:'email_login',...credentials}),env);
 assert.equal(invalid.headers.get('location'),new URL(account).pathname);
});

test('owner can review older ratings and browse decisions by status',async()=>{
 const {db,env}=setup();
 const user=db.prepare('INSERT INTO hub_developers(id,credential_hash,session_expires,created_at,sender_day) VALUES(?,?,0,0,?)');
 const rating=db.prepare("INSERT INTO hub_feedback(developer_id,target,score,comment,state,updated_at) VALUES(?,'tool:quote',4,?,?,?)");
 for(let i=0;i<102;i++){
   const id=crypto.randomUUID();user.run(id,id,'sample');
   rating.run(id,'comment-'+i+'-end',i===101?'rejected':'pending',i);
 }
 const read=(query)=>handle(new Request(owner+query),env,async()=>true);
 const first=await (await read('')).text();
 assert.equal((first.match(/<article/g)||[]).length,25);
 assert.match(first,/comment-100-end/);
 assert.doesNotMatch(first,/comment-(0|101)-end/);
 const last=await (await read('?state=pending&p=5')).text();
 assert.match(last,/comment-0-end/);
 assert.doesNotMatch(last,/>التالي</);
 const rejected=await (await read('?state=rejected')).text();
 assert.match(rejected,/comment-101-end/);
 for(const q of ['?state=missing','?p=-1','?p=1.5'])assert.equal((await read(q)).status,400);
});
