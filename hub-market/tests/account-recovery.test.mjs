import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {emailAction,verifiedSession} from '../email-auth.mjs';
import {recoveryAction} from '../account-recovery.mjs';
const request=(cookie='')=>new Request('https://mzcodehub.com/explore/developers/account',{headers:{cookie,'cf-connecting-ip':'192.0.2.4'}});
const digest=(p,v)=>createHash('sha256').update(p+'|'+v).digest('hex');
const password='original password example',newPassword='new secure password example',email='demo@example.test';
function setup(){
 const db=new DatabaseSync(':memory:');
 for(const f of ['schema.sql','accounts.sql','verified-feedback.sql','account-recovery.sql'])db.exec(readFileSync(new URL('../'+f,import.meta.url),'utf8'));
 const sent=[],env={DB:{prepare(sql){const stmt=db.prepare(sql);return{bind(...values){return{first:()=>stmt.get(...values),all:()=>({results:stmt.all(...values)}),run:()=>({meta:stmt.run(...values)})}}}}},AUTH_PEPPER:'synthetic-test-secret-only-32-characters',AUTH_MAILER:{async fetch(url,init){sent.push(JSON.parse(init.body));return new Response(null,{status:204})}}};
 return {db,env,sent,auth:(f)=>emailAction(request(),env,f),recover:(f,actor)=>recoveryAction(request(),env,f,actor)};
}
async function activate(s){
 assert.equal((await s.auth({action:'email_signup',email,password,consent:'v1'})).status,202);
 assert.equal((await s.auth({action:'email_login',email,password})).status,401);
 const r=await s.auth({action:'email_verify',email,password,code:s.sent.at(-1).code});assert.equal(r.status,303);return r.headers.get('set-cookie').split(';')[0];
}
test('activation, reset, single-use, session revocation, and login without mail transport',async()=>{
 const s=setup(),cookie=await activate(s);assert.ok(await verifiedSession(request(cookie),s.env));
 assert.equal((await s.recover({action:'reset_request',email})).status,202);
 const code=s.sent.at(-1).code;assert.notEqual(s.db.prepare('SELECT reset_hash FROM hub_developers').get().reset_hash,code);
 assert.equal((await s.recover({action:'reset_confirm',email,password:newPassword,code:'f'.repeat(64)})).status,401);
 assert.equal((await s.recover({action:'reset_confirm',email,password:newPassword,code})).status,200);
 assert.equal((await s.recover({action:'reset_confirm',email,password:newPassword,code})).status,401);
 assert.equal(await verifiedSession(request(cookie),s.env),undefined);
 delete s.env.AUTH_MAILER;
 assert.equal((await s.auth({action:'email_login',email,password})).status,401);
 // The eight-attempt email rate cap applies across auth and recovery. Advance only the test database counters.
 s.db.exec('DELETE FROM hub_auth_limits');
 assert.equal((await s.auth({action:'email_login',email,password:newPassword})).status,303);
});
test('unknown and unverified addresses receive the same response and no reset mail',async()=>{
 const s=setup();const a=await s.recover({action:'reset_request',email});
 await s.auth({action:'email_signup',email,password,consent:'v1'});
 const b=await s.recover({action:'reset_request',email});assert.equal(a.status,b.status);assert.equal(await a.text(),await b.text());assert.equal(s.sent.length,1);
});
test('expired reset code cannot change the password',async()=>{
 const s=setup();await activate(s);await s.recover({action:'reset_request',email});s.db.exec('UPDATE hub_developers SET reset_expires=0');
 assert.equal((await s.recover({action:'reset_confirm',email,password:newPassword,code:s.sent.at(-1).code})).status,401);
 assert.equal((await s.auth({action:'email_login',email,password})).status,303);
});
function legacy(s){
 const id=crypto.randomUUID(),key='a'.repeat(64),session_hash=digest('session','b'.repeat(64)),now=Math.floor(Date.now()/1000);
 s.db.prepare('INSERT INTO hub_developers(id,credential_hash,session_hash,session_expires,created_at,sender_day) VALUES(?,?,?,?,?,?)').run(id,digest('credential',key),session_hash,now+600,now,'day');
 s.db.prepare("INSERT INTO hub_submissions(id,kind,title,details,contact,created_at,sender_day,consent_version,developer_id) VALUES(?,'developer','project','details','x@example.test',?,'day','v1',?)").run(crypto.randomUUID(),now,id);
 return {actor:{id,session_hash},key};
}
test('legacy binding preserves projects, requires proof, and retires old credential only after verification',async()=>{
 const s=setup(),{actor,key}=legacy(s);const f={action:'link_request',email,password,consent:'v1',key};
 assert.equal((await s.recover(f)).status,401);
 assert.equal((await s.recover({...f,key:'c'.repeat(64)},actor)).status,202);assert.equal(s.sent.length,0);
 assert.equal((await s.recover(f,actor)).status,202);assert.equal(s.sent.length,1);
 assert.equal(s.db.prepare('SELECT email FROM hub_developers').get().email,null);
 const code=s.sent.at(-1).code;assert.equal((await s.recover({action:'link_confirm',email,key,code},actor)).status,200);
 const row=s.db.prepare('SELECT * FROM hub_developers').get();assert.equal(row.id,actor.id);assert.equal(row.email,email);assert.equal(row.session_hash,null);assert.notEqual(row.credential_hash,digest('credential',key));assert.equal(row.link_code_hash,null);
 assert.equal(s.db.prepare('SELECT developer_id FROM hub_submissions').get().developer_id,actor.id);
 assert.equal((await s.recover({action:'link_confirm',email,key,code},actor)).status,401);
 assert.equal((await s.auth({action:'email_login',email,password})).status,303);
});
test('linking cannot overwrite another verified email',async()=>{
 const s=setup();await activate(s);const {actor,key}=legacy(s);const before=s.sent.length;
 assert.equal((await s.recover({action:'link_request',email,password,consent:'v1',key},actor)).status,202);assert.equal(s.sent.length,before);
 assert.equal(s.db.prepare('SELECT email FROM hub_developers WHERE id=?').get(actor.id).email,null);
});
