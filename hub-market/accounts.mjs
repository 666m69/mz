import {feedbackLink,isFeedbackItem} from './feedback-targets.mjs';
import { developers, escape, note, page, states } from './views.mjs';
import { emailAction, emailForms, verifiedSession, clearVerifiedCookie } from './email-auth.mjs';
import { recoveryAction, resetForms, linkForms } from './account-recovery.mjs';

export const account = developers+'/account';
const cookieName='mz_dev_session';
const week=7*24*60*60;
const codePattern=/^[a-f0-9]{64}$/;
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
const hex=buffer=>Array.from(new Uint8Array(buffer),n=>n.toString(16).padStart(2,'0')).join('');
const hash=async(purpose,value)=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(purpose+'|'+value)));
const render=(main,status)=>page(developers,main,status);
const feedback=(status,title,description)=>render(note(title,description,account),status);
function withCookie(response,value,age) {
  response.headers.set('Set-Cookie',cookieName+'='+value+'; Path='+account+'; Max-Age='+age+'; HttpOnly; Secure; SameSite=Strict');
  return response;
}
function redirect(){return new Response(null,{status:303,headers:{Location:account,'Cache-Control':'no-store'}});}
async function session(request,env,now) {
  const verified=await verifiedSession(request,env,now);
  if(verified)return verified;
  const value=request.headers.get('cookie')?.match(/(?:^|;\s*)mz_dev_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if(!value) return null;
  return env.DB.prepare('SELECT id, session_hash FROM hub_developers WHERE session_hash=? AND session_expires>? AND email IS NULL')
    .bind(await hash('session',value),now).first();
}
function entry() {
 return emailForms()+resetForms()+'<details class="note"><summary>حساب قديم بمفتاح الدخول</summary><form method="post" class="form-grid"><input type="hidden" name="action" value="login"><label>المفتاح<input name="key" type="password" minlength="64" maxlength="64" required></label><button class="btn">دخول الحساب القديم</button></form><p>اربط بريدك من لوحة الحساب القديم لتفعيل التقييم دون فقد المشاريع.</p></details>';
}
async function dashboard(db,id) {
  const projects=(await db.prepare('SELECT id,title FROM hub_submissions WHERE developer_id=? AND project_id=id ORDER BY created_at DESC,id LIMIT 200').bind(id).all()).results;
  const history=(await db.prepare('SELECT title,version_label,state,created_at FROM hub_submissions WHERE developer_id=? ORDER BY created_at DESC,id DESC LIMIT 100').bind(id).all()).results;
  return `<section class="subhero"><h1>مشاريعي وإصداراتي</h1><form method="post"><input type="hidden" name="action" value="logout"><button class="btn">تسجيل الخروج</button></form></section>
  <section class="note"><h2>تقديم إصدار للمراجعة</h2><form method="post" class="form-grid"><input type="hidden" name="action" value="release"><input type="hidden" name="id" value="${crypto.randomUUID()}">
  <label>المشروع<select name="project"><option value="">مشروع جديد</option>${projects.map(p=>'<option value="'+escape(p.id)+'">'+escape(p.title)+'</option>').join('')}</select></label>
  <label>اسم المنتج<input name="title" minlength="3" maxlength="90" required></label><label>رقم الإصدار<input dir="ltr" name="version" placeholder="1.0.0" required maxlength="32"></label>
  <label>وصف الإصدار والتغييرات والترخيص<textarea rows="4" name="details" minlength="15" maxlength="1500" required></textarea></label>
  <label>بريد المتابعة<input name="contact" type="email" dir="ltr" maxlength="180" required></label><p>يبقى الإصدار المنشور متاحًا إلى أن يعتمد المالك نشر إصدار بديل. تجنّب إرسال الأسرار وبيانات العملاء.</p>
  <label class="check"><input type="checkbox" name="consent" value="v1" required> أوافق على حفظ المشاركة ومراجعتها والتواصل معي بشأنها.</label>
  <label class="check"><input type="checkbox" name="allow" value="yes"> أوافق على نشر ملخص محرّر لهذا الإصدار.</label>
  <a href="/explore/privacy">سياسة الخصوصية</a><button class="btn primary">إرسال الإصدار</button></form></section>
  <section class="section"><h2>آخر الإصدارات</h2>${history.length?'<div class="grid">'+history.map(r=>'<article class="card"><h3>'+escape(r.title)+'</h3><p>الإصدار <bdi>'+escape(r.version_label)+'</bdi></p><p>'+states[r.state]+'</p></article>').join('')+'</div>':'<p>لم ترسل إصدارات بعد.</p>'}</section>`;
}
export async function accountRequest(request,env,{formBody,senderKey,submit}) {
  const now=Math.floor(Date.now()/1000);
  if(request.method==='HEAD')return new Response(null,{headers:render('').headers});
  const actor=await session(request,env,now);
  if(request.method==='GET'){
    if(!actor)return render(entry());
    const item=new URL(request.url).searchParams.get('item');
    const row=await env.DB.prepare('SELECT email,verified_at FROM hub_developers WHERE id=?').bind(actor.id).first();
    if(isFeedbackItem(item) && row?.verified_at!=null)return new Response(null,{status:303,headers:{Location:feedbackLink(item),'Cache-Control':'no-store'}});
    return render((await dashboard(env.DB,actor.id))+(row?.email===null?linkForms():'<section class="note"><h2>صندوق المراسلات</h2><a class="btn" href="/explore/inbox">فتح البريد الداخلي</a></section>'));
  }
  if(request.method!=='POST')return feedback(405,'طريقة غير مدعومة','استخدم صفحة الحساب.');
  if(request.headers.get('origin')!==new URL(request.url).origin)return feedback(403,'مصدر غير مقبول','افتح صفحة الحساب.');
  const f=await formBody(request);
  if(f instanceof Response)return f;
  if(f.action==='logout'){
    if(actor)await env.DB.prepare('UPDATE hub_developers SET session_hash=NULL,session_expires=0 WHERE id=? AND session_hash=?').bind(actor.id,actor.session_hash).run();
    return clearVerifiedCookie(withCookie(redirect(),'',0));
  }
  if(['reset_request','reset_confirm','link_request','link_confirm'].includes(f.action))return recoveryAction(request,env,f,actor);
  if(f.action==='release'){
    if(!actor)return feedback(401,'يلزم الدخول','سجّل الدخول ثم أعد إرسال الإصدار.');
    return submit(request,env,developers,{...f,action:'submit'},actor.id);
  }
  if(['email_signup','email_login','email_verify'].includes(f.action))return actor?redirect():emailAction(request,env,f);
  if(f.action!=='login')return feedback(422,'طلب غير صالح','استخدم نموذج الحساب.');
  if(actor)return redirect();
  const rawSession=token(), digest=await hash('session',rawSession);
  if(f.action==='login'){
    const invalid=()=>feedback(401,'تعذّر الدخول','تحقق من مفتاح حساب المطوّر.');
    if(!codePattern.test(f.key))return invalid();
    const r=await env.DB.prepare('UPDATE hub_developers SET session_hash=?,session_expires=? WHERE credential_hash=? AND email IS NULL')
      .bind(digest,now+week,await hash('credential',f.key)).run();
    return r.meta.changes?withCookie(redirect(),rawSession,week):invalid();
  }
}
