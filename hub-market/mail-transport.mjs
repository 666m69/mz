// Outbound transport. Only the recipient and activation code reach the mail provider.
const validEmail=e=>typeof e==='string'&&e.length<=180&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e);
export function mailerConfigured(env){return typeof env.AUTH_MAILER?.fetch==='function'||(typeof env.RESEND_API_KEY==='string'&&env.RESEND_API_KEY.length>=20&&validEmail(env.AUTH_FROM)&&env.AUTH_FROM.toLowerCase().endsWith('@notify.mzcodehub.com'));}
export async function sendActivation(env,email,code,transport=fetch){
 if(!validEmail(email)||!/^[a-f0-9]{64}$/.test(code)||!mailerConfigured(env))return false;
 try{
  if(typeof env.AUTH_MAILER?.fetch==='function'){
   const r=await env.AUTH_MAILER.fetch('https://auth-mailer.internal/activation',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({to:email,code,expiresIn:1800})});
   return r.ok;
  }
  const result=await transport('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:env.AUTH_FROM,to:[email],subject:'رمز تفعيل حساب MZcode',text:'رمز التفعيل الخاص بك:\n'+code+'\n\nصالح لمدة 30 دقيقة. لا تشارك الرمز. إذا لم تطلب إنشاء الحساب فتجاهل هذه الرسالة.'}),redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!result.ok)return false;
  const data=await result.json();
  return typeof data.id==='string'&&data.id.length>0;
 }catch{return false;}
}
