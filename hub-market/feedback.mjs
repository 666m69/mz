import {guestEnabled,guestModerationEnabled,handleGuest,moderateGuest,publicGuestComments} from './guest-comments.mjs';
import {market,review,escape,page,note} from './views.mjs';
import {verifiedSession} from './email-auth.mjs';
import {feedbackPath, feedbackLink, accountForFeedback, isFeedbackItem, targets, uuid} from './feedback-targets.mjs';
export {feedbackPath, feedbackLink};
export const feedbackReview=review+'/feedback';
export function validFeedback(score,comment){return /^[1-5]$/.test(score??'')&&typeof comment==='string'&&comment.length<=600;}
async function targetName(db,target){
 if(Object.hasOwn(targets,target))return targets[target];
 if(!isFeedbackItem(target))return null;
 const row=await db.prepare("SELECT listing_title FROM hub_submissions WHERE kind='developer' AND state='listed' AND allow_listing=1 AND COALESCE(project_id,id)=? LIMIT 1").bind(target.slice(8)).first();
 return row?.listing_title??null;
}

const reviewStates = {pending:'بانتظار المراجعة', approved:'معتمد', rejected:'مخفي'};
const reviewPageSize = 25;
function reviewLocation(state, pageNumber) {
  return feedbackReview + '?' + new URLSearchParams({state, p:String(pageNumber)});
}
async function reviewList(db, state, pageNumber, allowGuests) {
  const {results} = await db.prepare(
    'SELECT developer_id,target,score,comment,revision,state FROM hub_feedback WHERE state=? ORDER BY updated_at DESC,developer_id,target LIMIT ? OFFSET ?'
  ).bind(state,reviewPageSize+1,(pageNumber-1)*reviewPageSize).all();
  const tabs = Object.entries(reviewStates).map(([key,label]) =>
    '<a class="btn" '+(key===state?'aria-current="page" ':'')+'href="'+escape(reviewLocation(key,1))+'">'+label+'</a>').join(' ');
  const cards = results.slice(0,reviewPageSize).map(r=>'<article class="note"><h2>'+escape(r.target)+' · '+r.score+'/5</h2><p>'+escape(r.comment)+'</p><p>'+reviewStates[r.state]+'</p><form method="post" class="form-grid"><input type="hidden" name="developer_id" value="'+escape(r.developer_id)+'"><input type="hidden" name="target" value="'+escape(r.target)+'"><input type="hidden" name="revision" value="'+r.revision+'"><button name="state" value="approved">اعتماد</button><button name="state" value="rejected">رفض أو إخفاء</button></form></article>').join('');
  const previous = pageNumber>1 ? '<a class="btn" href="'+escape(reviewLocation(state,pageNumber-1))+'">السابق</a>' : '';
  const next = results.length>reviewPageSize ? '<a class="btn" href="'+escape(reviewLocation(state,pageNumber+1))+'">التالي</a>' : '';
  return page(review,'<section class="subhero"><h1>مراجعة التقييمات</h1><a href="'+review+'">مراجعة المشاريع</a>'+
    (allowGuests?'<a href="'+feedbackReview+'?kind=guest">مراجعة تعليقات الزوار</a>':'')+'</section>'+
    '<nav class="buttons" aria-label="حالة التقييم">'+tabs+'</nav>'+ (cards||'<p>لا توجد تقييمات في هذه الصفحة.</p>')+
    '<nav class="buttons" aria-label="صفحات التقييمات">'+previous+next+'</nav>');
}

const msg=(status,title,desc,path=market)=>page(market,note(title,desc,path),status);
export async function feedbackRequest(request,env,{formBody,authenticate}){
 const url=new URL(request.url),isReview=url.hostname==='admin.mzcodehub.com';
 if(isReview&&!await authenticate(request,env))return new Response('يلزم دخول المالك',{status:403,headers:{'Cache-Control':'no-store'}});
 if(!['GET','HEAD','POST'].includes(request.method))return msg(405,'طريقة غير مدعومة','استخدم نموذج التقييم.');
 if(request.method==='HEAD')return new Response(null,{headers:page(isReview?review:market,'').headers});
 let f;
 if(request.method==='POST'){
   if(request.headers.get('origin')!==url.origin)return msg(403,'مصدر غير مقبول','افتح الصفحة مباشرة.');
   f=await formBody(request);if(f instanceof Response)return f;
 }
 if(isReview){
   if(url.searchParams.get('kind')==='guest'){
     if(!guestModerationEnabled(env))return page(review,note('التعليقات غير مفعلة','افتح قائمة التقييمات.',feedbackReview),404);
     return moderateGuest(env.DB,url,f);
   }
   const state=url.searchParams.get('state')??'pending';
   const number=url.searchParams.get('p')??'1';
   if(!Object.hasOwn(reviewStates,state)||!(/^[1-9]\d{0,5}$/).test(number))
     return page(review,note('صفحة غير صالحة','افتح قائمة التقييمات.',feedbackReview),400);
   const pageNumber=Number(number);
   if(f){
     if(!uuid.test(f.developer_id)||!['approved','rejected'].includes(f.state)||!/^\d{1,10}$/.test(f.revision))return msg(422,'قرار غير صالح','راجع البيانات.');
     const r=await env.DB.prepare('UPDATE hub_feedback SET state=?,revision=revision+1 WHERE developer_id=? AND target=? AND revision=?').bind(f.state,f.developer_id,f.target,Number(f.revision)).run();
     return r.meta.changes?new Response(null,{status:303,headers:{Location:reviewLocation(state,pageNumber),'Cache-Control':'no-store'}}):msg(409,'تغير التقييم','أعد تحميل الصفحة.');
   }
   return reviewList(env.DB,state,pageNumber,guestModerationEnabled(env));
 }
 const target=url.searchParams.get('item')||'',name=await targetName(env.DB,target);
 if(!name)return msg(404,'العنصر غير موجود','اختر منتجًا من السوق.');
 if(f&&(f.action==='guest_comment'||f.action==='report_guest'))return handleGuest(request,env,target,f);
 const actor=await verifiedSession(request,env);
 if(f){
   if(!actor)return msg(401,'يلزم حساب مفعّل','سجّل الدخول أولًا.',accountForFeedback(target));
   if(!validFeedback(f.score,f.comment)||f.consent!=='v1')return msg(422,'راجع التقييم','اختر من نجمة إلى خمس نجوم وتعليقًا لا يتجاوز 600 حرف.',feedbackLink(target));
   const now=Math.floor(Date.now()/1000);
   const period=Math.floor(now/3600);
   const limit=await env.DB.prepare('INSERT INTO hub_auth_limits(bucket,period,hits) VALUES(?,?,1) ON CONFLICT(bucket,period) DO UPDATE SET hits=hits+1 WHERE hits<20').bind('feedback|'+actor.id,period).run();
   if(!limit.meta.changes)return msg(429,'تجاوزت حد التقييمات','أعد المحاولة لاحقًا.',feedbackLink(target));
   // One rating per verified account and item; edits return to moderation.
   await env.DB.prepare("INSERT INTO hub_feedback(developer_id,target,score,comment,state,updated_at) VALUES(?,?,?,?,'pending',?) ON CONFLICT(developer_id,target) DO UPDATE SET score=excluded.score,comment=excluded.comment,state='pending',updated_at=excluded.updated_at,revision=hub_feedback.revision+1").bind(actor.id,target,Number(f.score),f.comment,now).run();
   return msg(202,'استلمنا تقييمك','سيظهر بعد المراجعة. يمكنك تعديله من حسابك.',feedbackLink(target));
 }
 const agg=await env.DB.prepare("SELECT count(*) AS total,avg(score) AS average FROM hub_feedback WHERE target=? AND state='approved'").bind(target).first();
 const comments=(await env.DB.prepare("SELECT score,comment FROM hub_feedback WHERE target=? AND state='approved' AND comment<>'' ORDER BY updated_at DESC LIMIT 30").bind(target).all()).results;
 const previous=actor?await env.DB.prepare('SELECT score,comment,state FROM hub_feedback WHERE developer_id=? AND target=?').bind(actor.id,target).first():null;
 const form=actor?'<form method="post" class="form-grid"><label>التقييم<select name="score">'+[1,2,3,4,5].map(n=>'<option value="'+n+'"'+(previous?.score===n?' selected':'')+'>'+n+' / 5</option>').join('')+'</select></label><label>التعليق (اختياري)<textarea name="comment" maxlength="600">'+escape(previous?.comment)+'</textarea></label><label class="check"><input type="checkbox" name="consent" value="v1" required> أوافق على نشر تقييمي وتعليقي دون اسمي أو بريدي بعد المراجعة.</label><button class="btn primary">إرسال التقييم</button></form>':'<a class="btn primary" href="'+accountForFeedback(target)+'">دخول أو إنشاء حساب للتقييم</a>';
 const guest=guestEnabled(env)?await publicGuestComments(env.DB,target):'';
 return page(market,'<section class="subhero"><h1>'+escape(name)+'</h1><p>'+(agg.total?Number(agg.average).toFixed(1)+' / 5 · '+agg.total+' تقييم':'لا توجد تقييمات معتمدة بعد')+'</p></section><section class="note"><h2>تقييمك</h2>'+form+'</section><section class="section"><h2>التعليقات المعتمدة</h2>'+comments.map(r=>'<article class="card"><p>'+r.score+' / 5</p><p>'+escape(r.comment)+'</p></article>').join('')+'</section>'+guest);
}
