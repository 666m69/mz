import pages from './pages.json' with { type: 'json' };

export const demand = '/explore/demand';
export const developers = '/explore/developers';
export const market = '/explore/market';
export const review = '/market-review';
export const states = { pending: 'قيد المراجعة', accepted: 'مقبول للمُتابعة', declined: 'مغلق', listed: 'منشور' };
export const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);

const css = `
.form-grid{display:grid;gap:1rem;max-width:45rem}.form-grid label{display:grid;gap:.35rem;font-weight:600}
.form-grid input:not([type=checkbox]),.form-grid textarea,.form-grid select{box-sizing:border-box;width:100%;min-width:0;padding:.7rem .9rem;border:1px solid #9e8e9e;border-radius:.6rem;font:inherit;color:inherit;background:#1c1620}
.form-grid .check{display:flex;align-items:baseline;gap:.55rem;font-weight:400}.form-grid button{font:inherit;cursor:pointer;justify-self:start}
details{margin-block:1rem}summary{cursor:pointer;color:var(--gold)}.note p,.note code,.card h3,.card p{overflow-wrap:anywhere}.note code{user-select:all}textarea{resize:vertical}input:focus-visible,textarea:focus-visible,select:focus-visible,button:focus-visible,summary:focus-visible{outline:3px solid var(--gold);outline-offset:3px}
`;
export function page(path, main, status=200) {
  const privatePage = path === review;
  let html = pages[privatePage ? demand : path].replace('</style>',css+'</style>')
    .replace(/(<main[^>]*>)[\s\S]*?(<\/main>)/, (_,open,close)=>open+main+close);
  if (privatePage) html = html.replace(/<title>.*?<\/title>/,'<title>مراجعة المشاركات | MZcode</title>')
    .replace(/<link rel="canonical"[^>]+>/,'').replace(/<header[\s\S]*?<\/header>/,'<header class="wrap top"><a class="brand" href="/market-review/control">إدارة MZcode</a></header>')
    .replace(/<footer[\s\S]*?<\/footer>/,'');
  return new Response(html,{status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'strict-origin','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; img-src data: 'self'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",...(privatePage?{'X-Robots-Tag':'noindex, nofollow'}:{})}});
}
export function note(title, text, path) {
  return '<section class="note"><h1>'+escape(title)+'</h1><p>'+escape(text)+'</p><a class="btn" href="'+path+'">العودة</a></section>';
}
function listings(rows, empty, rate=false) {
  if (!rows.length) return '<p>'+empty+'</p>';
  return '<div class="grid">'+rows.map(r=>'<article class="card"><h3>'+escape(r.listing_title)+'</h3>'+(r.version_label?'<p>الإصدار <bdi>'+escape(r.version_label)+'</bdi></p>':'')+'<p>'+escape(r.listing_summary)+'</p>'+(rate?'<a href="/explore/feedback?item='+encodeURIComponent('project:'+(r.project_id||r.id))+'">التقييم والتعليقات</a>':'')+'</article>').join('')+'</div>';
}
const mzTools = [
  ['/tools/quote/','صانع عروض الأسعار','أدخل البنود والكميات وأنشئ عرض سعر عربيًا.'],
  ['/tools/recipe/','حاسبة تكلفة الوصفات','احسب تكلفة الحصة من مقادير الوصفة وأسعار مكوّناتها.'],
  ['/tools/clients/','متابعة العملاء والمشاريع','تابع ما دُفع والمتبقي لكل مشروع.'],
  ['/tools/property/','صانع إعلانات العقار','جهّز إعلانًا من صور العقار ومواصفاته.'],
  ['/tools/images/','مجهّز صور المنتجات','عدّل مقاس صور منتجاتك وأضف شعارك.']
];
function mzDirectory() {
  const cards=mzTools.map(([url,name,summary])=>`<article class="card"><h3>${name}</h3><p>${summary}</p><a href="${url}" aria-label="افتح ${name}">افتح الأداة ←</a><p><a href="/explore/feedback?item=${encodeURIComponent('tool:'+url.split('/')[2])}">التقييم والتعليقات</a></p></article>`);
  return '<section class="section"><h2>أدوات MZ المتاحة</h2><div class="grid">'+cards.join('')+'</div></section><section class="section"><h2>الألعاب</h2><a class="btn" href="/games/">استكشف ألعاب MZ</a></section>';
}
export function publicView(path, rows, nonce) {
  if (path === market) return '<section class="subhero"><h1>سوق MZ</h1><p>تعرّف على المشاريع التي راجعها فريق المنصة.</p></section><section class="section"><h2>مشاريع المطورين</h2>'+listings(rows,'لم تُنشر مشاريع في الدليل حتى الآن.',true)+'<div class="buttons"><a class="btn primary" href="'+developers+'">قدّم مشروعك</a><a class="btn" href="'+demand+'">اطلب أداة</a><a class="btn" href="/explore/">خدمات MZ للمنشآت</a></div></section>'+mzDirectory();
  const dev = path === developers;
  return `<section class="subhero"><h1>${dev?'شارك كمطوّر':'وش تحتاج؟'}</h1><p>${dev?'عرّفنا بمنتجك ومرحلة تطويره والأجهزة التي يدعمها.':'صف المشكلة التي تواجهها والنتيجة التي تتوقعها من الأداة.'}</p></section>
  ${dev?'<section class="note"><h2>مساحة المطوّر</h2><p>قدّم مشاريعك وتحديثاتها وتابع كل إصدار من حسابك، أو استخدم نموذج المشاركة الفردية أدناه.</p><a class="btn primary" href="/explore/developers/account">دخول أو إنشاء حساب مطوّر</a></section>':''}
  <section class="note"><form method="post" action="${path}" class="form-grid">
  <input type="hidden" name="action" value="submit"><input type="hidden" name="id" value="${nonce}">
  <label>${dev?'اسم المشروع':'عنوان الاحتياج'}<input name="title" required minlength="3" maxlength="90"></label>
  <label>${dev?'وصف المنتج والترخيص':'تفاصيل الاحتياج'}<textarea name="details" required minlength="15" maxlength="1500" rows="4"></textarea></label>
  <label>بريد التواصل ${dev?'':'(اختياري)'}<input type="email" dir="ltr" autocomplete="email" name="contact" maxlength="180" ${dev?'required':''}></label>
  <details><summary>كيف تُستخدم بيانات المشاركة؟</summary><p>نحفظ العنوان والوصف والبريد وحالة المراجعة في Cloudflare D1. نشتق معرّفًا يوميًا من عنوان الاتصال لتنظيم الإرسال. يُستخدم البريد للمتابعة فقط. يُتاح للزائر صاحب رقم المتابعة الاطلاع على الحالة. لطلب التصحيح أو الحذف راسل info@mzcodehub.com واذكر الرقم. تجنّب بيانات العملاء والأسرار.</p><a href="/explore/privacy">سياسة الخصوصية</a></details>
  <label class="check"><input type="checkbox" name="consent" value="v1" required> أوافق على حفظ المشاركة ومراجعتها والتواصل معي بشأنها.</label>
  <label class="check"><input type="checkbox" name="allow" value="yes"> أوافق على نشر ملخص محرّر من مشاركتي بعد المراجعة.</label>
  <button class="btn primary">إرسال ${dev?'المشروع':'الاحتياج'}</button></form></section>
  <details class="note"><summary>متابعة مشاركة سابقة</summary><form class="form-grid" method="post" action="${path}"><input type="hidden" name="action" value="track"><label>رقم المتابعة<input name="id" required maxlength="36" dir="ltr" autocomplete="off"></label><button class="btn">عرض الحالة</button></form></details>
  ${dev?'<section class="section"><a class="btn" href="/explore/trust">معايير المراجعة</a> <a class="btn" href="/explore/market">المشاريع المنشورة</a></section>':'<section class="section"><h2>بنك الاحتياجات</h2>'+listings(rows,'لا توجد احتياجات منشورة بعد.')+'</section>'}`;
}
export function reviewView(rows, pageNo, hasMore) {
  let cards=rows.map(r=>`<article class="note"><h2>${escape(r.title)}</h2><p>${r.kind==='developer'?'منتج مطوّر':'احتياج'} · ${states[r.state]} ${r.version_label?' · الإصدار '+escape(r.version_label):''} · ${new Date(r.created_at*1000).toISOString().slice(0,10)}</p><p>${escape(r.details)}</p><p>${escape(r.contact)}</p>
  <form method="post" action="${review}" class="form-grid"><input type="hidden" name="id" value="${escape(r.id)}"><input type="hidden" name="revision" value="${r.revision}">
  <label>القرار<select name="state">${Object.entries(states).filter(([s])=>s!=='listed'||r.allow_listing).map(([s,t])=>'<option value="'+s+'"'+(s===r.state?' selected':'')+'>'+t+'</option>').join('')}</select></label>
  ${r.allow_listing?`<label>العنوان المنشور<input name="listing_title" maxlength="90" value="${escape(r.listing_title)}"></label><label>الملخص المنشور دون معلومات التواصل<textarea name="listing_summary" maxlength="400">${escape(r.listing_summary)}</textarea></label>`:'<p>المشاركة خاصة باختيار صاحبها.</p>'}
  <button class="btn">حفظ القرار</button></form></article>`).join('');
  return '<section class="subhero"><h1>مراجعة المشاركات</h1><a href="/market-review/control">مركز تحكم المالك</a> · <a href="/market-review/feedback">مراجعة التقييمات والتعليقات</a></section>'+ (cards||'<p>لا توجد مشاركات في هذه الصفحة.</p>')+'<nav class="buttons">'+(pageNo>1?'<a class="btn" href="?p='+(pageNo-1)+'">السابق</a>':'')+(hasMore?'<a class="btn" href="?p='+(pageNo+1)+'">التالي</a>':'')+'</nav>';
}
