import { developers, escape, note, page, states } from './views.mjs';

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
  const value=request.headers.get('cookie')?.match(/(?:^|;\s*)mz_dev_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if(!value) return null;
  return env.DB.prepare('SELECT id, session_hash FROM hub_developers WHERE session_hash=? AND session_expires>?')
    .bind(await hash('session',value),now).first();
}
function entry() {
  return `<section class="subhero"><h1>حساب المطوّر</h1><p>احفظ مشاريعك وتابع قرارات المراجعة وأرسل إصدارًا جديدًا من حساب واحد.</p></section>
  <section class="note"><h2>الدخول</h2><form method="post" class="form-grid"><input type="hidden" name="action" value="login"><label>مفتاح حساب المطوّر<input name="key" type="password" dir="ltr" autocomplete="current-password" required minlength="64" maxlength="64"></label><button class="btn primary">دخول</button></form></section>
  <section class="note"><h2>حساب جديد</h2><p>سنصدر لك مفتاح دخول خاصًا. احفظه في مدير كلمات المرور. تحتاج المفتاح للعودة إلى الحساب، ولا تتوفر حاليًا استعادة بالبريد. نستخدم ملف ارتباط للجلسة مدّته سبعة أيام، وينهي الدخول من جهاز آخر الجلسة السابقة.</p>
  <form method="post" class="form-grid"><input type="hidden" name="action" value="signup"><button class="btn">إنشاء حساب مطوّر</button></form></section>`;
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
  if(request.method==='GET')return render(actor?await dashboard(env.DB,actor.id):entry());
  if(request.method!=='POST')return feedback(405,'طريقة غير مدعومة','استخدم صفحة الحساب.');
  if(request.headers.get('origin')!==new URL(request.url).origin)return feedback(403,'مصدر غير مقبول','افتح صفحة الحساب.');
  const f=await formBody(request);
  if(f instanceof Response)return f;
  if(f.action==='logout'){
    if(actor)await env.DB.prepare('UPDATE hub_developers SET session_hash=NULL,session_expires=0 WHERE id=? AND session_hash=?').bind(actor.id,actor.session_hash).run();
    return withCookie(redirect(),'',0);
  }
  if(f.action==='release'){
    if(!actor)return feedback(401,'يلزم الدخول','سجّل الدخول ثم أعد إرسال الإصدار.');
    return submit(request,env,developers,{...f,action:'submit'},actor.id);
  }
  if(f.action!=='login' && f.action!=='signup')return feedback(422,'طلب غير صالح','استخدم نموذج الحساب.');
  if(actor)return redirect();
  const rawSession=token(), digest=await hash('session',rawSession);
  if(f.action==='login'){
    const invalid=()=>feedback(401,'تعذّر الدخول','تحقق من مفتاح حساب المطوّر.');
    if(!codePattern.test(f.key))return invalid();
    const r=await env.DB.prepare('UPDATE hub_developers SET session_hash=?,session_expires=? WHERE credential_hash=?')
      .bind(digest,now+week,await hash('credential',f.key)).run();
    return r.meta.changes?withCookie(redirect(),rawSession,week):invalid();
  }
  const day=Math.floor(now/86400)*86400;
  const sender=await senderKey(env.SENDER_KEY,day,'signup|'+(request.headers.get('cf-connecting-ip')||'unknown'));
  const key=token();
  const r=await env.DB.prepare(`INSERT INTO hub_developers(id,credential_hash,session_hash,session_expires,created_at,sender_day)
    SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM hub_developers WHERE created_at>=?)<40
    AND (SELECT count(*) FROM hub_developers WHERE created_at>=? AND sender_day=?)<3`)
    .bind(crypto.randomUUID(),await hash('credential',key),digest,now+week,now,sender,day,day,sender).run();
  if(!r.meta.changes)return feedback(429,'بلغ التسجيل حدّه اليومي','حاول في يوم آخر.');
  return withCookie(render('<section class="note"><h1>تم إنشاء حساب المطوّر</h1><p>احفظ هذا المفتاح الآن في مدير كلمات المرور. يُعرض مرة واحدة. من يملكه يستطيع دخول الحساب.</p><code dir="ltr">'+key+'</code><p><a class="btn primary" href="'+account+'">فتح مشاريعي</a></p></section>',201),rawSession,week);
}
