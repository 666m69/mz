import { demand, developers, market, review, states, page, note, publicView, reviewView } from './views.mjs';
import { account, accountRequest } from './accounts.mjs';
import { verifyOwner } from './owner.mjs';
import { controlPath, controlRequest } from './control.mjs';
import { memberInbox, ownerInbox, ownerHost, inboxRequest } from './inbox.mjs';
import { verifiedSession } from './email-auth.mjs';
import { feedbackPath, feedbackReview, feedbackRequest } from './feedback.mjs';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const message = (path,status,title,info) => page(path,note(title,info,path),status);
const plain = (text,status,extra={}) => new Response(text,{status,headers:{'Cache-Control':'no-store',...extra}});
const email = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const sized = (s,min,max) => typeof s === 'string' && s.length >= min && s.length <= max;

async function formBody(request) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') return plain('نوع البيانات غير مدعوم',415);
  const reader = request.body?.getReader();
  if (!reader) return plain('النموذج فارغ',400);
  let size=0, body='';
  const decoder=new TextDecoder();
  while(true) {
    const {done,value}=await reader.read();
    if(done) break;
    size+=value.length;
    if(size>24576) {await reader.cancel(); return plain('النموذج أطول من المسموح',413);}
    body+=decoder.decode(value,{stream:true});
  }
  const values=new URLSearchParams(body+decoder.decode());
  if(new Set(values.keys()).size!==values.size) return plain('حقول مكررة',400);
  return Object.fromEntries(Array.from(values,([k,v])=>[k,k==='password'?v:v.trim()]));
}
async function senderKey(secret,day,address) {
  const enc=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const hash=await crypto.subtle.sign('HMAC',key,enc.encode(day+'|'+address));
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
async function submit(request,env,path,f,developerId=null) {
  const kind=path===demand?'demand':'developer';
  if (!uuid.test(f.id)) return message(path,400,'رقم غير صالح','افتح النموذج مجددًا.');
  if (f.action==='track') {
    const row=await env.DB.prepare('SELECT state FROM hub_submissions WHERE id=? AND kind=?').bind(f.id,kind).first();
    return row?message(path,200,'حالة المشاركة',states[row.state]):message(path,404,'تعذّر العثور على المشاركة','راجع رقم المتابعة والقسم.');
  }
  if (f.action!=='submit' || f.consent!=='v1' || !sized(f.title,3,90) || !sized(f.details,15,1500) || !sized(f.contact,0,180) ||
      ((kind==='developer'||f.contact) && !email.test(f.contact)) || (f.allow && f.allow!=='yes')) {
    return message(path,422,'راجع بيانات المشاركة','أدخل عنوانًا ووصفًا واضحًا وبريدًا صالحًا حيث يُطلب.');
  }
  let project=null,version=null;
  if (developerId) {
    if (!/^[0-9A-Za-z][0-9A-Za-z.+_-]{0,31}$/.test(f.version??'') || (f.project && !uuid.test(f.project))) return message(path,422,'راجع بيانات الإصدار','استخدم رقم إصدار واضحًا مثل 1.0.0.');
    project=f.project||f.id;version=f.version;
    if (f.project && !await env.DB.prepare('SELECT id FROM hub_submissions WHERE id=project_id AND id=? AND developer_id=?').bind(project,developerId).first()) return message(path,404,'المشروع غير موجود','اختر أحد مشاريع حسابك.');
  }
  const now=Math.floor(Date.now()/1000), day=Math.floor(now/86400)*86400;
  if (!env.SENDER_KEY) return plain('الخدمة غير متاحة',503);
  const sender=await senderKey(env.SENDER_KEY,day,request.headers.get('cf-connecting-ip')||'unknown');
  const consent=f.allow==='yes'?1:0;
  const insert=env.DB.prepare(`INSERT INTO hub_submissions (id,kind,title,details,contact,allow_listing,created_at,sender_day,consent_version,developer_id,project_id,version_label)
    SELECT ?,?,?,?,?,?,?,?,'v1',?,?,? WHERE (SELECT COUNT(*) FROM hub_submissions WHERE created_at>=?)<80
    AND (SELECT COUNT(*) FROM hub_submissions WHERE sender_day=? AND created_at>=?)<5 ON CONFLICT DO NOTHING`)
    .bind(f.id,kind,f.title,f.details,f.contact,consent,now,sender,developerId,project,version,day,sender,day);
  const result=await insert.run();
  if (!result.meta.changes) {
    const same=await env.DB.prepare('SELECT 1 AS same FROM hub_submissions WHERE id=? AND kind=? AND title=? AND details=? AND contact=? AND allow_listing=? AND developer_id IS ? AND project_id IS ? AND version_label IS ?')
      .bind(f.id,kind,f.title,f.details,f.contact,consent,developerId,project,version).first();
    if (!same && developerId && await env.DB.prepare('SELECT id FROM hub_submissions WHERE developer_id=? AND project_id=? AND version_label=?').bind(developerId,project,version).first()) return message(path,409,'سبق إرسال هذا الإصدار','استخدم رقم إصدار مختلفًا للتحديث التالي.');
    if (!same) return message(path,429,'تعذّر تسجيل المشاركة','تجاوزت حد الإرسال أو استُخدم النموذج. أعد المحاولة لاحقًا.');
  }
  if (developerId) return new Response(null,{status:303,headers:{Location:account,'Cache-Control':'no-store'}});
  return page(path,'<section class="note"><h1>استلمنا مشاركتك</h1><p>احفظ رقم المتابعة لمعرفة قرار المراجعة.</p><code dir="ltr">'+f.id+'</code><p><a class="btn" href="'+path+'">العودة إلى القسم</a></p></section>', result.meta.changes?201:200);
}
async function moderate(db,f) {
  if (!uuid.test(f.id) || !/^\d{1,10}$/.test(f.revision) || !Object.hasOwn(states,f.state)) return plain('قرار غير صالح',422);
  const listed=f.state==='listed';
  const title=listed?f.listing_title:'',summary=listed?f.listing_summary:'';
  if (listed && (!sized(title,3,90)||!sized(summary,15,400)||/[@]|https?:\/\//i.test(title+' '+summary))) {
    return message(review,422,'يلزم تحرير الملخص','اكتب عنوانًا وملخصًا عامًا واحذف البريد والروابط.');
  }
  const result=await db.prepare(`UPDATE hub_submissions SET state=?,listing_title=?,listing_summary=?,revision=revision+1
    WHERE id=? AND revision=? AND (?!='listed' OR allow_listing=1)`).bind(f.state,title,summary,f.id,Number(f.revision),f.state).run();
  return result.meta.changes?new Response(null,{status:303,headers:{Location:review,'Cache-Control':'no-store'}}):
    message(review,409,'لم يُحفظ القرار','حدّث الصفحة وراجع آخر تعديل وموافقة صاحب المشاركة.');
}
export async function handle(request,env,authenticate=verifyOwner) {
  const url=new URL(request.url),path=url.pathname.replace(/\/$/,'');
  if(url.protocol==='https:' && url.hostname==='mzcodehub.com' && path===account) return accountRequest(request,env,{formBody,senderKey,submit});
  if(url.protocol==='https:'&&((url.hostname==='mzcodehub.com'&&path===feedbackPath)||(url.hostname==='admin.mzcodehub.com'&&path===feedbackReview)))return feedbackRequest(request,env,{formBody,authenticate});
  if(url.protocol==='https:'&&url.hostname==='admin.mzcodehub.com'&&path===controlPath)return controlRequest(request,env,authenticate);
  if((url.hostname==='mzcodehub.com'&&path===memberInbox)||(url.hostname===ownerHost&&path===ownerInbox))return inboxRequest(request,env,{authenticate,verifiedSession,formBody,page,developers,review});
  const isReview=url.hostname==='admin.mzcodehub.com' && path===review;
  if (url.protocol!=='https:' || (!isReview && (url.hostname!=='mzcodehub.com'||![market,demand,developers].includes(path)))) return plain('غير موجود',404);
  if (isReview && !await authenticate(request,env)) return plain('يلزم دخول المالك',403);
  const allowed=path===market?['GET','HEAD']:['GET','HEAD','POST'];
  if (!allowed.includes(request.method)) return plain('طريقة غير مدعومة',405,{Allow:allowed.join(', ')});
  if (request.method==='POST') {
    if (request.headers.get('origin')!==url.origin) return plain('مصدر غير مقبول',403);
    const f=await formBody(request);
    if (f instanceof Response) return f;
    return isReview?moderate(env.DB,f):submit(request,env,path,f);
  }
  if (request.method==='HEAD') return new Response(null,{headers:page(path,'').headers});
  if (isReview) {
    const pageNo=Number(url.searchParams.get('p')||1);
    if (!Number.isInteger(pageNo)||pageNo<1||pageNo>100000) return plain('صفحة غير موجودة',404);
    const {results}=await env.DB.prepare('SELECT * FROM hub_submissions ORDER BY created_at DESC,id LIMIT 21 OFFSET ?').bind(20*(pageNo-1)).all();
    return page(path,reviewView(results.slice(0,20),pageNo,results.length>20));
  }
  const rows=path===developers?[]:(await env.DB.prepare(`SELECT id,project_id,listing_title,listing_summary,version_label FROM hub_submissions
    WHERE kind=? AND state='listed' AND allow_listing=1 ORDER BY created_at DESC,id LIMIT 60`).bind(path===market?'developer':'demand').all()).results;
  return page(path,publicView(path,rows,crypto.randomUUID()));
}
export default {async fetch(request,env) {
  try {return await handle(request,env);} catch {return plain('تعذر الوصول للخدمة. حاول لاحقًا.',503);}
}};
