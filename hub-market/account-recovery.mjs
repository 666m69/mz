import { normalizeEmail, validPassword, derivePassword } from './email-auth.mjs';
import { mailerConfigured, sendActivation } from './mail-transport.mjs';
import { developers, page, note } from './views.mjs';
const account=developers+'/account', enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const token=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const digest=async(p,v)=>hex(await crypto.subtle.digest('SHA-256',enc.encode(p+'|'+v)));
const validCode=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const reply=(status,title,description)=>page(developers,note(title,description,account),status);
const generic=()=>reply(202,'استلمنا الطلب','إذا كانت البيانات مؤهلة، سيصلك رمز صالح لمدة 30 دقيقة.');
const invalid=()=>reply(401,'تعذّر التحقق','راجع البيانات والرمز أو اطلب رمزًا جديدًا.');
const fields='<label>البريد الإلكتروني<input type="email" name="email" autocomplete="email" required maxlength="180"></label>';
const pwd='<label>كلمة المرور الجديدة<input type="password" name="password" autocomplete="new-password" required minlength="15" maxlength="128"></label>';
const code='<label>رمز البريد<input name="code" autocomplete="one-time-code" required minlength="64" maxlength="64" dir="ltr"></label>';
const form=(action,content,label)=>'<form method="post" class="form-grid"><input type="hidden" name="action" value="'+action+'">'+content+'<button class="btn">'+label+'</button></form>';
export const resetForms=()=>'<section class="note"><h2>استعادة كلمة المرور</h2>'+form('reset_request',fields,'طلب رمز الاستعادة')+form('reset_confirm',fields+pwd+code,'تعيين كلمة مرور جديدة')+'</section>';
export const linkForms=()=>'<section class="note"><h2>ربط حسابك القديم بالبريد</h2><p>تبقى مشاريعك في حسابك نفسه. لن يتوقف مفتاح الدخول القديم حتى نجاح التفعيل.</p>'+form('link_request',fields+pwd+'<label>مفتاح الدخول القديم<input type="password" name="key" required minlength="64" maxlength="64"></label><label class="check"><input type="checkbox" name="consent" value="v1" required> أوافق على معالجة البريد لإدارة الحساب.</label>','إرسال رمز الربط')+form('link_confirm',fields+code+'<label>مفتاح الدخول القديم<input type="password" name="key" required minlength="64" maxlength="64"></label>','تأكيد الربط')+'</section>';
async function take(db,bucket,period,max){const r=await db.prepare('INSERT INTO hub_auth_limits(bucket,period,hits) VALUES(?,?,1) ON CONFLICT(bucket,period) DO UPDATE SET hits=hits+1 WHERE hits<?').bind(bucket,period,max).run();return !!r.meta.changes;}
async function quota(env,request,email,now){
 const period=Math.floor(now/3600),key=await crypto.subtle.importKey('raw',enc.encode(env.AUTH_PEPPER),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 for(const [name,max] of [['global',120],['ip|'+(request.headers.get('cf-connecting-ip')||'unknown'),15],['email|'+email,8]]){
  const bucket=hex(await crypto.subtle.sign('HMAC',key,enc.encode('quota|'+period+'|'+name)));
  if(!await take(env.DB,bucket,period,max))return false;
 }return true;
}
async function send(env,email,raw,now){if(await take(env.DB,'activation-mail-day',Math.floor(now/86400),80))await sendActivation(env,email,raw);return generic();}
export async function recoveryAction(request,env,f,actor=null){
 if(typeof env.AUTH_PEPPER!=='string'||env.AUTH_PEPPER.length<32||(['reset_request','link_request'].includes(f.action)&&!mailerConfigured(env)))return reply(503,'الخدمة غير متاحة','حاول لاحقًا.');
 const email=normalizeEmail(f.email),now=Math.floor(Date.now()/1000),db=env.DB;
 if(!email)return reply(422,'راجع البريد','أدخل بريدًا صالحًا.');
 if(!await quota(env,request,email,now))return reply(429,'تجاوزت حد المحاولات','حاول لاحقًا.');
 if(f.action==='reset_request'){
  const raw=token(),hash=await digest('reset',raw);
  const r=await db.prepare('UPDATE hub_developers SET reset_hash=?,reset_expires=? WHERE email=? AND verified_at IS NOT NULL').bind(hash,now+1800,email).run();
  return r.meta.changes?send(env,email,raw,now):generic();
 }
 if(f.action==='reset_confirm'){
  if(!validCode(f.code)||!validPassword(f.password))return invalid();
  const salt=token(),ph=await derivePassword(f.password,salt,env.AUTH_PEPPER);
  const r=await db.prepare('UPDATE hub_developers SET password_salt=?,password_hash=?,reset_hash=NULL,reset_expires=NULL,session_hash=NULL,session_expires=0 WHERE email=? AND verified_at IS NOT NULL AND reset_hash=? AND reset_expires>?').bind(salt,ph,email,await digest('reset',f.code),now).run();
  return r.meta.changes?reply(200,'تم تغيير كلمة المرور','سجّل الدخول بكلمة المرور الجديدة. أُغلقت الجلسات السابقة.'):invalid();
 }
 if(!actor||!validCode(f.key))return invalid();
 const old=await digest('credential',f.key);
 if(f.action==='link_request'){
  if(!validPassword(f.password)||f.consent!=='v1')return reply(422,'راجع البيانات','أدخل كلمة مرور صالحة ووافق على المعالجة.');
  const raw=token(),salt=token(),ph=await derivePassword(f.password,salt,env.AUTH_PEPPER);
  const r=await db.prepare('UPDATE hub_developers SET link_email=?,link_salt=?,link_password_hash=?,link_code_hash=?,link_expires=? WHERE id=? AND credential_hash=? AND session_hash=? AND session_expires>? AND email IS NULL AND NOT EXISTS(SELECT 1 FROM hub_developers WHERE email=?)').bind(email,salt,ph,await digest('link',raw),now+1800,actor.id,old,actor.session_hash,now,email).run();
  return r.meta.changes?send(env,email,raw,now):generic();
 }
 if(f.action==='link_confirm'){
  if(!validCode(f.code))return invalid();
  const r=await db.prepare('UPDATE hub_developers SET email=link_email,password_salt=link_salt,password_hash=link_password_hash,verified_at=?,credential_hash=?,session_hash=NULL,session_expires=0,link_email=NULL,link_salt=NULL,link_password_hash=NULL,link_code_hash=NULL,link_expires=NULL WHERE id=? AND credential_hash=? AND session_hash=? AND session_expires>? AND email IS NULL AND link_email=? AND link_code_hash=? AND link_expires>? AND NOT EXISTS(SELECT 1 FROM hub_developers WHERE email=?)').bind(now,await digest('credential',token()),actor.id,old,actor.session_hash,now,email,await digest('link',f.code),now,email).run();
  return r.meta.changes?reply(200,'تم ربط الحساب','سجّل الدخول بالبريد وكلمة المرور الجديدة. جميع مشاريعك محفوظة.'):invalid();
 }
 return invalid();
}
