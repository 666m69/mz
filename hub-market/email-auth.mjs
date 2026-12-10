import {accountForFeedback,feedbackLink,isFeedbackItem} from './feedback-targets.mjs';
import {developers,page,note} from './views.mjs';
import {mailerConfigured,sendActivation} from './mail-transport.mjs';
const account=developers+'/account';
const enc=new TextEncoder(), week=604800;
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const tokenPattern=/^[a-f0-9]{64}$/;
const digest=async(purpose,value)=>hex(await crypto.subtle.digest('SHA-256',enc.encode(purpose+'|'+value)));
const nowSec=()=>Math.floor(Date.now()/1000);
const config=env=>typeof env.AUTH_PEPPER==='string'&&env.AUTH_PEPPER.length>=32&&mailerConfigured(env);
const emailPattern=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
export function normalizeEmail(value){const e=String(value??'').trim().toLowerCase();return e.length<=180&&emailPattern.test(e)?e:null;}
export function validPassword(p){return typeof p==='string'&&p.length>=15&&p.length<=128&&p===p.trim();}
function equal(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;}
async function hmac(secret,value){const k=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',k,enc.encode(value)));}
export async function derivePassword(password,salt,pepper){
 const material=await hmac(pepper,'password-v1|'+password);
 const key=await crypto.subtle.importKey('raw',enc.encode(material),'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:100000},key,256));
}
async function quota(env,request,email){
 const period=Math.floor(nowSec()/3600);
 const entries=[['global',120],['ip|'+(request.headers.get('cf-connecting-ip')||'unknown'),15],['email|'+email,8]];
 for(const [name,max] of entries){
   const bucket=await hmac(env.AUTH_PEPPER,'quota|'+period+'|'+name);
   const result=await env.DB.prepare('INSERT INTO hub_auth_limits(bucket,period,hits) VALUES(?,?,1) ON CONFLICT(bucket,period) DO UPDATE SET hits=hits+1 WHERE hits<?').bind(bucket,period,max).run();
   if(!result.meta.changes)return false;
 }
 return true;
}
export async function verifiedSession(request,env,now=nowSec()){
 const t=request.headers.get('cookie')?.match(/(?:^|;\s*)mz_user_session=([a-f0-9]{64})(?:;|$)/)?.[1];
 if(!t)return null;
 return env.DB.prepare('SELECT id,session_hash FROM hub_developers WHERE session_hash=? AND session_expires>? AND verified_at IS NOT NULL').bind(await digest('session',t),now).first();
}
async function openSession(env,id,now,passwordHash,destination){
 const raw=random(),hash=await digest('session',raw);
 const r=await env.DB.prepare('UPDATE hub_developers SET session_hash=?,session_expires=? WHERE id=? AND verified_at IS NOT NULL AND password_hash=?').bind(hash,now+week,id,passwordHash).run();
 if(!r.meta.changes)return page(developers,note('تعذّر الدخول','تحقق من البيانات.',account),401);
 return new Response(null,{status:303,headers:{Location:destination,'Cache-Control':'no-store','Set-Cookie':'mz_user_session='+raw+'; Path=/explore; Max-Age='+week+'; HttpOnly; Secure; SameSite=Strict'}});
}
export function clearVerifiedCookie(response){response.headers.append('Set-Cookie','mz_user_session=; Path=/explore; Max-Age=0; HttpOnly; Secure; SameSite=Strict');return response;}
export function emailForms(){
 const fields='<label>البريد الإلكتروني<input name="email" type="email" dir="ltr" autocomplete="email" maxlength="180" required></label>';
 const pwd='<label>كلمة المرور<input name="password" type="password" autocomplete="current-password" minlength="15" maxlength="128" required></label>';
 const form=(action,content,label)=>'<form method="post" class="form-grid"><input type="hidden" name="action" value="'+action+'">'+content+'<button class="btn primary">'+label+'</button></form>';
 return '<section class="subhero"><h1>حساب MZcode</h1><p>حساب واحد للمستخدم والمطوّر. فعّل بريدك قبل الدخول والمشاركة.</p></section>'+
 '<section class="note"><h2>تسجيل الدخول</h2>'+form('email_login',fields+pwd,'دخول')+'</section>'+
 '<section class="note"><h2>إنشاء حساب أو إعادة إرسال التفعيل</h2><p>استخدم كلمة مرور من 15 إلى 128 حرفًا دون مسافات في بدايتها أو نهايتها. لا ترسل كلمة المرور إلى أي شخص.</p>'+
 form('email_signup',fields+pwd.replace('current-password','new-password')+'<label class="check"><input type="checkbox" name="consent" value="v1" required> أوافق على معالجة البريد لإدارة الحساب والتفعيل وفق <a href="/explore/privacy">سياسة الخصوصية</a>.</label>','إرسال التفعيل')+'</section>'+
 '<section class="note"><h2>تفعيل البريد</h2><p>انسخ رمز التفعيل من الرسالة. صالح لمدة 30 دقيقة.</p>'+form('email_verify',fields+pwd+'<label>رمز التفعيل<input name="code" dir="ltr" autocomplete="one-time-code" minlength="64" maxlength="64" required></label>','تفعيل وفتح الحساب')+'</section>';
}
export async function emailAction(request,env,f){
 const item=new URL(request.url).searchParams.get('item');
 const returnToItem=isFeedbackItem(item);
 const accountPage=returnToItem?accountForFeedback(item):account;
 const destination=returnToItem?feedbackLink(item):account;
 const reply=(status,title,description)=>page(developers,note(title,description,accountPage),status);
 if(typeof env.AUTH_PEPPER!=='string'||env.AUTH_PEPPER.length<32||(f.action==='email_signup'&&!config(env)))return reply(503,'تسجيل البريد غير متاح حاليًا','لم تُهيأ خدمة التفعيل بعد.');
 const email=normalizeEmail(f.email),password=f.password;
 if(!email||!validPassword(password))return reply(422,'راجع بيانات الحساب','أدخل بريدًا صالحًا وكلمة مرور مطابقة للشروط.');
 if(!await quota(env,request,email))return reply(429,'تجاوزت حد المحاولات','أعد المحاولة لاحقًا.');
 const now=nowSec();
 let row=await env.DB.prepare('SELECT id,email,password_salt,password_hash,verified_at,activation_hash,activation_expires FROM hub_developers WHERE email=?').bind(email).first();
 const salt=row?.password_salt||random();
 const ph=await derivePassword(password,salt,env.AUTH_PEPPER);
 const matches=!!row&&equal(ph,row.password_hash);
 const invalid=()=>reply(401,'تعذّر الدخول أو التفعيل','راجع البريد وكلمة المرور ورمز التفعيل.');
 if(f.action==='email_login')return matches&&row.verified_at?openSession(env,row.id,now,ph,destination):invalid();
 if(f.action==='email_verify'){
   if(!matches||row.verified_at||!tokenPattern.test(f.code)||row.activation_expires<=now)return invalid();
   const codeHash=await digest('activation',f.code);
   const result=await env.DB.prepare('UPDATE hub_developers SET verified_at=?,activation_hash=NULL,activation_expires=NULL WHERE id=? AND verified_at IS NULL AND activation_hash=? AND activation_expires>? AND password_hash=?').bind(now,row.id,codeHash,now,ph).run();
   if(!result.meta.changes)return invalid();
   return openSession(env,row.id,now,ph,destination);
 }
 if(f.action!=='email_signup'||f.consent!=='v1')return reply(422,'طلب غير صالح','وافق على معالجة البريد وأعد المحاولة.');
 const generic=()=>reply(202,'طلب التفعيل','إذا كانت البيانات صالحة سيُرسل رمز التفعيل إلى البريد. تحقق من صندوق الرسائل.');
 if(row&&(row.verified_at||(!matches&&row.activation_expires>now)))return generic();
 const raw=random(), activation=await digest('activation',raw);
 if(row){
   const change=await env.DB.prepare('UPDATE hub_developers SET activation_hash=?,activation_expires=?  ,password_salt=?,password_hash=? WHERE id=? AND verified_at IS NULL AND (password_hash=? OR activation_expires<=?)').bind(activation,now+1800,salt,ph,row.id,ph,now).run();
   if(!change.meta.changes)return generic();
 }else{
   const id=crypto.randomUUID(),legacy=await digest('credential',random());
   const change=await env.DB.prepare('INSERT INTO hub_developers(id,credential_hash,session_hash,session_expires,created_at,sender_day,email,password_salt,password_hash,activation_hash,activation_expires) VALUES(?,?,NULL,0,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING').bind(id,legacy,now,await hmac(env.AUTH_PEPPER,'signup|'+Math.floor(now/86400)),email,salt,ph,activation,now+1800).run();
   if(!change.meta.changes)return generic();
 }
 // Atomic daily budget shared across recipients, including failed sends.
 const day=Math.floor(now/86400);
 const budget=await env.DB.prepare('INSERT INTO hub_auth_limits(bucket,period,hits) VALUES(?,?,1) ON CONFLICT(bucket,period) DO UPDATE SET hits=hits+1 WHERE hits<80').bind('activation-mail-day',day).run();
 if(!budget.meta.changes)return reply(429,'بلغ الإرسال حدّه اليومي','أعد طلب التفعيل غدًا.');
 if(!await sendActivation(env,email,raw))return reply(503,'تعذّر إرسال التفعيل','أعد طلب التفعيل لاحقًا.');
 return generic();
}
