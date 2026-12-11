import {escape,page,note,review,market} from './views.mjs';
import {uuid,feedbackLink} from './feedback-targets.mjs';

export const guestEnabled=env=>env.HUB_GUEST_COMMENTS==='1';
// Keep owner moderation available during a public pause, but only after the migration.
export const guestModerationEnabled=env=>guestEnabled(env)||env.HUB_GUEST_MODERATION==='1';
const reviewUrl=review+'/feedback';
const guestQueue=(state='pending',p=1)=>reviewUrl+'?'+new URLSearchParams({kind:'guest',state,p});
const reply=(code,title,body,link)=>page(market,note(title,body,link),code);
const statusNames={pending:'بانتظار المراجعة',approved:'منشور',reported:'بلاغات',rejected:'مخفي'};
const enc=new TextEncoder();

async function rateLimit(env,request,action,now) {
 const ip=request.headers.get('cf-connecting-ip');
 if(!ip||typeof env.SENDER_KEY!=='string'||!env.SENDER_KEY)return null;
 const period=Math.floor(now/3600);
 const key=await crypto.subtle.importKey('raw',enc.encode(env.SENDER_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
 const buckets=await Promise.all([digest('guest|'+action+'|'+period+'|address|'+ip),digest('guest|'+action+'|'+period+'|all')]);
 // Bound writes and discard obsolete hourly pseudonyms; never store the raw address.
 await env.DB.prepare('DELETE FROM hub_guest_limits WHERE period<?').bind(period-1).run();
 for(const [i,limit] of (action==='guest_comment'?[4,60]:[8,100]).entries()){
   const result=await env.DB.prepare('INSERT INTO hub_guest_limits(bucket,period,hits) VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<?').bind(buckets[i],period,limit).run();
   if(!result.meta.changes)return false;
 }
 return true;
}

export async function handleGuest(request,env,target,f){
 const link=feedbackLink(target);
 if(!guestEnabled(env))return reply(503,'التعليقات غير متاحة حاليًا','جرّب لاحقًا.',link);
 const now=Math.floor(Date.now()/1000);
 if(f.action==='guest_comment'){
   if(typeof f.comment!=='string'||!f.comment||f.comment.length>600||(f.name??'').length>60||f.consent!=='v1'||Object.hasOwn(f,'score'))
     return reply(422,'راجع التعليق','اكتب تعليقًا من حرف إلى 600 حرف، ووافق على نشره بعد المراجعة.',link);
 }else if(!uuid.test(f.id))return reply(422,'بلاغ غير صالح','اختر تعليقًا منشورًا.',link);
 const allowed=await rateLimit(env,request,f.action,now);
 if(allowed===null)return reply(503,'التعليقات غير متاحة حاليًا','جرّب لاحقًا.',link);
 if(!allowed)return reply(429,'تجاوزت حد الإرسال','أعد المحاولة لاحقًا.',link);
 if(f.action==='guest_comment'){
   await env.DB.prepare('INSERT INTO hub_guest_comments(id,target,display_name,comment,consent_version,created_at) VALUES(?,?,?,?,?,?)')
     .bind(crypto.randomUUID(),target,f.name??'',f.comment,f.consent,now).run();
   return reply(202,'وصل تعليقك','تعليقك بانتظار المراجعة ولن يظهر قبل اعتماده.',link);
 }
 await env.DB.prepare("UPDATE hub_guest_comments SET reported_at=?,revision=revision+1 WHERE id=? AND target=? AND state='approved' AND reported_at IS NULL").bind(now,f.id,target).run();
 return reply(202,'وصل البلاغ','تراجع الإدارة البلاغات.',link);
}

export async function publicGuestComments(db,target){
 const {results}=await db.prepare("SELECT id,display_name,comment FROM hub_guest_comments WHERE target=? AND state='approved' ORDER BY created_at DESC,id LIMIT 30").bind(target).all();
 return '<section class="note"><h2>علّق بدون حساب</h2><form method="post" class="form-grid"><input type="hidden" name="action" value="guest_comment"><label>اسم العرض (اختياري)<input name="name" maxlength="60"></label><label>تعليقك<textarea name="comment" maxlength="600" required></textarea></label><p>لا تكتب بريدك أو رقم جوالك أو أي بيانات خاصة. تعليقك لا يغيّر تقييم النجوم.</p><label class="check"><input type="checkbox" name="consent" value="v1" required> أوافق على نشر الاسم والتعليق بعد المراجعة وفق <a href="/explore/privacy">سياسة الخصوصية</a>.</label><button class="btn primary">أرسل تعليقك</button></form></section>'+
   '<section class="section"><h2>تعليقات الزوار</h2>'+results.map(row=>'<article class="card"><h3 dir="auto">'+escape(row.display_name||'زائر')+'</h3><p dir="auto">'+escape(row.comment)+'</p><form method="post"><input type="hidden" name="action" value="report_guest"><input type="hidden" name="id" value="'+row.id+'"><button class="btn" aria-label="إبلاغ عن التعليق">إبلاغ</button></form></article>').join('')+'</section>';
}

export async function moderateGuest(db,url,f){
 const state=url.searchParams.get('state')??'pending',number=url.searchParams.get('p')??'1';
 if(!Object.hasOwn(statusNames,state)||!/^[1-9]\d{0,5}$/.test(number))
   return page(review,note('صفحة غير صالحة','افتح قائمة تعليقات الزوار.',guestQueue()),400);
 const p=Number(number);
 if(f){
   if(!uuid.test(f.id)||!['approved','rejected'].includes(f.state)||!/^\d{1,10}$/.test(f.revision))
     return page(review,note('قرار غير صالح','راجع البيانات.',guestQueue(state,p)),422);
   const row=await db.prepare('UPDATE hub_guest_comments SET state=?,revision=revision+1,reviewed_at=?,reported_at=NULL WHERE id=? AND revision=?').bind(f.state,Math.floor(Date.now()/1000),f.id,Number(f.revision)).run();
   return row.meta.changes?new Response(null,{status:303,headers:{Location:guestQueue(state,p),'Cache-Control':'no-store'}}):
     page(review,note('تغيّر التعليق','أعد تحميل القائمة.',guestQueue(state,p)),409);
 }
 const {results}=await db.prepare("SELECT id,target,display_name,comment,revision FROM hub_guest_comments WHERE (?='reported' AND state='approved' AND reported_at IS NOT NULL) OR state=? ORDER BY created_at DESC,id LIMIT 26 OFFSET ?").bind(state,state,(p-1)*25).all();
 const tabs=Object.entries(statusNames).map(([key,label])=>'<a class="btn" '+(state===key?'aria-current="page" ':'')+'href="'+escape(guestQueue(key))+'">'+label+'</a>').join(' ');
 const cards=results.slice(0,25).map(row=>'<article class="note"><h2>'+escape(row.target)+' · '+escape(row.display_name||'زائر')+'</h2><p dir="auto">'+escape(row.comment)+'</p><form method="post" class="form-grid"><input type="hidden" name="id" value="'+row.id+'"><input type="hidden" name="revision" value="'+row.revision+'"><button name="state" value="approved">اعتماد أو إبقاء</button><button name="state" value="rejected">رفض أو إخفاء</button></form></article>').join('');
 const prev=p>1?'<a class="btn" href="'+escape(guestQueue(state,p-1))+'">السابق</a>':'';
 const next=results.length>25?'<a class="btn" href="'+escape(guestQueue(state,p+1))+'">التالي</a>':'';
 return page(review,'<section class="subhero"><h1>مراجعة تعليقات الزوار</h1><a href="'+reviewUrl+'">مراجعة التقييمات</a></section><nav class="buttons" aria-label="حالة التعليق">'+tabs+'</nav>'+(cards||'<p>لا توجد تعليقات في هذه الصفحة.</p>')+'<nav class="buttons" aria-label="صفحات التعليقات">'+prev+next+'</nav>');
}
