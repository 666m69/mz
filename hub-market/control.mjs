export const controlPath='/market-review/control';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"};
const response=(body,status=200)=>new Response(body,{status,headers});
const fmt=n=>Number(n).toLocaleString('ar-SA');
const date=n=>Number.isFinite(n)?new Date(n*1000).toISOString().slice(0,10):'—';
const mask=email=>{if(!email)return 'حساب قديم';const at=email.lastIndexOf('@');return at>0?email.slice(0,1)+'•••'+email.slice(at):'—';};
const count=async(db,sql)=>Number((await db.prepare(sql).first()).n);
export async function controlRequest(request,env,authenticate){
 const url=new URL(request.url);
 if(url.protocol!=='https:'||url.hostname!=='admin.mzcodehub.com'||url.pathname.replace(/\/$/,'')!==controlPath)return response('غير موجود',404);
 if(!await authenticate(request,env))return response('يلزم دخول المالك',403);
 if(!['GET','HEAD'].includes(request.method))return new Response('طريقة غير مدعومة',{status:405,headers:{...headers,Allow:'GET, HEAD'}});
 if(request.method==='HEAD')return response(null);
 const p=Number(url.searchParams.get('p')||1);
 if(!Number.isInteger(p)||p<1||p>10000)return response('صفحة غير صالحة',400);
 const db=env.DB;
 const [accounts,verified,pending,listed,ratings,approved]=await Promise.all([
  count(db,'SELECT count(*) AS n FROM hub_developers'),
  count(db,'SELECT count(*) AS n FROM hub_developers WHERE verified_at IS NOT NULL'),
  count(db,"SELECT count(*) AS n FROM hub_submissions WHERE state='pending'"),
  count(db,"SELECT count(*) AS n FROM hub_submissions WHERE kind='developer' AND state='listed' AND allow_listing=1"),
  count(db,"SELECT count(*) AS n FROM hub_feedback WHERE state='pending'"),
  count(db,"SELECT count(*) AS n FROM hub_feedback WHERE state='approved'")]);
 const rows=(await db.prepare('SELECT id,email,verified_at,created_at FROM hub_developers ORDER BY created_at DESC,id LIMIT 26 OFFSET ?').bind(25*(p-1)).all()).results;
 const cards=[['الحسابات',accounts],['البريد المفعّل',verified],['طلبات تنتظر المراجعة',pending],['إصدارات منشورة',listed],['تقييمات تنتظر المراجعة',ratings],['تقييمات معتمدة',approved]].map(([label,n])=>'<article><span>'+label+'</span><strong>'+fmt(n)+'</strong></article>').join('');
 const table=rows.slice(0,25).map(r=>'<tr><td><bdi>'+esc(r.id)+'</bdi> '+(r.verified_at!=null?'<a href="/market-review/inbox?account='+encodeURIComponent(r.id)+'">مراسلة</a>':'')+'</td><td><bdi>'+esc(mask(r.email))+'</bdi></td><td>'+(!r.email?'قديم':r.verified_at!=null?'مفعّل':'بانتظار التفعيل')+'</td><td>'+date(r.created_at)+'</td></tr>').join('');
 return response('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>مركز تحكم MZcode</title><style>body{margin:0;background:#111520;color:#f3f5f8;font:16px/1.7 system-ui,sans-serif}main{max-width:1100px;margin:auto;padding:24px}header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}h1{font-size:clamp(24px,5vw,36px);margin:0}small,span{color:#bac4d5}a{color:#b3e4d3}a:focus-visible{outline:2px solid #fff;outline-offset:4px}nav{display:flex;flex-wrap:wrap;gap:18px;margin:22px 0}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}article,section{background:#1c2432;border:1px solid #354254;border-radius:12px;padding:18px}strong{display:block;font-size:30px;color:#9ce3c7}section{margin-top:20px}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;text-align:right;white-space:nowrap}th,td{padding:10px;border-bottom:1px solid #354254}bdi{font-family:monospace}p{color:#bac4d5}</style></head><body><main><header><div><small>MZcode / Super Admin</small><h1>مركز التحكم</h1></div><span>لوحة المالك الخاصة</span></header><nav aria-label="أقسام الإدارة"><a href="/market-review">مراجعة الطلبات والمنتجات</a><a href="/market-review/feedback">مراجعة التعليقات والتقييمات</a><a href="/market-review/inbox">صندوق المراسلات</a></nav><div class="grid">'+cards+'</div><section><h2>الحسابات</h2><p>قائمة متابعة للقراءة فقط. البريد مختصر لحماية البيانات.</p><div class="scroll"><table><thead><tr><th>معرّف الحساب</th><th>البريد</th><th>الحالة</th><th>تاريخ الإنشاء</th></tr></thead><tbody>'+(table||'<tr><td colspan="4">لا توجد حسابات في هذه الصفحة</td></tr>')+'</tbody></table></div><nav>'+(p>1?'<a href="?p='+(p-1)+'">السابق</a>':'')+(rows.length>25?'<a href="?p='+(p+1)+'">التالي</a>':'')+'</nav></section><section><h2>نطاق المتابعة</h2><p>الإحصاءات من قاعدة السوق الحالية فقط. لا تتوفر بعد بيانات الإيرادات أو المدفوعات أو زيارات الموقع أو تنفيذ الوكلاء في هذه اللوحة.</p></section></main></body></html>');
}
