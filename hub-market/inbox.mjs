export const memberInbox='/explore/inbox', ownerInbox='/market-review/inbox', ownerHost='admin.mzcodehub.com';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const plain=(s,status)=>new Response(s,{status,headers});
const redirect=path=>new Response(null,{status:303,headers:{...headers,Location:path}});
const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+esc(value)+'">';
export async function inboxRequest(request,env,{authenticate,verifiedSession,formBody,page,developers,review}){
 const url=new URL(request.url),path=url.pathname.replace(/\/$/,''),owner=url.hostname===ownerHost&&path===ownerInbox;
 if(url.protocol!=='https:'||(!owner&&(url.hostname!=='mzcodehub.com'||path!==memberInbox)))return plain('غير موجود',404);
 const actor=owner?(await authenticate(request,env)?{id:'owner'}:null):await verifiedSession(request,env);
 if(!actor)return plain('يلزم تسجيل الدخول بحساب مخوّل',403);
 if(!['GET','HEAD','POST'].includes(request.method))return plain('طريقة غير مدعومة',405);
 if(request.method==='HEAD')return plain(null,200);
 const db=env.DB,now=Math.floor(Date.now()/1000),direction=owner?'owner':'member',incoming=owner?'member':'owner',archive=owner?'owner_archived':'member_archived';
 const where=owner?'1=1':'account_id=?',scope=owner?[]:[actor.id];
 if(request.method==='POST'){
  if(request.headers.get('origin')!==url.origin)return plain('مصدر غير مقبول',403);
  const f=await formBody(request);if(f instanceof Response)return f;
  if(!uuid.test(f.id??''))return plain('طلب غير صالح',422);
  if(f.action==='send'){
   const recipient=owner?f.account_id:actor.id;
   if(!uuid.test(recipient??'')||typeof f.subject!=='string'||f.subject.length<3||f.subject.length>100||typeof f.body!=='string'||f.body.length<1||f.body.length>2000)return plain('راجع بيانات الرسالة',422);
   const day=Math.floor(now/86400)*86400;
   const r=await db.prepare('INSERT INTO hub_messages(id,account_id,direction,subject,body,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM hub_developers WHERE id=? AND verified_at IS NOT NULL) AND (SELECT count(*) FROM hub_messages WHERE created_at>=?)<500 AND (SELECT count(*) FROM hub_messages WHERE direction=? AND created_at>=? AND (?=\'owner\' OR account_id=?))<? ON CONFLICT DO NOTHING').bind(f.id,recipient,direction,f.subject,f.body,now,recipient,day,direction,day,direction,recipient,owner?200:10).run();
   if(!r.meta.changes){const same=await db.prepare('SELECT id FROM hub_messages WHERE id=? AND account_id=? AND direction=? AND subject=? AND body=?').bind(f.id,recipient,direction,f.subject,f.body).first();if(!same)return plain('تعذّر الإرسال أو تجاوز الحد اليومي',429);}
   return redirect(path);
  }
  if(f.action==='read'){
   await db.prepare('UPDATE hub_messages SET read_at=COALESCE(read_at,?) WHERE id=? AND direction=? AND '+where).bind(now,f.id,incoming,...scope).run();
  }else if(['archive','restore'].includes(f.action)){
   await db.prepare('UPDATE hub_messages SET '+archive+'=? WHERE id=? AND '+where).bind(f.action==='archive'?1:0,f.id,...scope).run();
  }else return plain('طلب غير صالح',422);
  return redirect(path);
 }
 const folder=url.searchParams.get('folder')||'inbox',p=Number(url.searchParams.get('p')||1);
 if(!['inbox','sent','archive'].includes(folder)||!Number.isInteger(p)||p<1||p>10000)return plain('صفحة غير صالحة',400);
 const filter=folder==='archive'?archive+'=1':archive+"=0 AND direction='"+(folder==='inbox'?incoming:direction)+"'";
 const rows=(await db.prepare('SELECT id,account_id,direction,subject,body,created_at,read_at FROM hub_messages WHERE '+where+' AND '+filter+' ORDER BY created_at DESC,id LIMIT 26 OFFSET ?').bind(...scope,(p-1)*25).all()).results;
 const unread=(await db.prepare('SELECT count(*) AS n FROM hub_messages WHERE '+where+' AND '+archive+'=0 AND direction=? AND read_at IS NULL').bind(...scope,incoming).first()).n;
 const accountField=owner?'<label>معرف الحساب المفعّل<input name="account_id" required maxlength="36" value="'+esc(url.searchParams.get('account')||'')+'"></label>':'';
 const send='<form method="post" class="form-grid">'+hidden('action','send')+hidden('id',crypto.randomUUID())+accountField+'<label>الموضوع<input name="subject" required minlength="3" maxlength="100"></label><label>الرسالة<textarea name="body" required maxlength="2000"></textarea></label><button class="btn primary">إرسال</button></form>';
 const cards=rows.slice(0,25).map(r=>'<article class="note"><h2>'+esc(r.subject)+'</h2><p>'+esc(r.body)+'</p><p>'+ (owner?esc(r.account_id):r.direction==='owner'?'إدارة MZcode':'أنت')+' · '+new Date(r.created_at*1000).toISOString().slice(0,16).replace('T',' ')+' UTC</p><form method="post">'+hidden('id',r.id)+(r.direction===incoming&&!r.read_at?'<button name="action" value="read">تحديد كمقروءة</button>':'')+'<button name="action" value="'+(folder==='archive'?'restore':'archive')+'">'+(folder==='archive'?'استعادة':'أرشفة')+'</button></form>'+(owner?'<a href="'+path+'?account='+encodeURIComponent(r.account_id)+'">مراسلة الحساب</a>':'')+'</article>').join('');
 const html='<section class="subhero"><h1>مراسلات MZcode</h1><p>غير مقروءة: '+Number(unread)+'</p><a href="'+(owner?'/market-review/control':'/explore/developers/account')+'">العودة إلى الحساب</a><nav class="buttons"><a href="?folder=inbox">الوارد</a> · <a href="?folder=sent">المرسل</a> · <a href="?folder=archive">الأرشيف</a></nav></section><section class="note"><h2>رسالة جديدة</h2><p>المراسلات بين الإدارة والحسابات المفعّلة فقط. لا ترسل كلمات المرور أو بيانات العملاء.</p>'+send+'</section>'+ (cards||'<p>لا توجد رسائل هنا.</p>')+'<nav>'+(p>1?'<a href="?folder='+folder+'&p='+(p-1)+'">السابق</a>':'')+(rows.length>25?'<a href="?folder='+folder+'&p='+(p+1)+'">التالي</a>':'')+'</nav>';
 return page(owner?review:developers,html);
}
