import fs from 'node:fs';
export const productPages=Object.freeze({
  "tool:quote": "tools/quote/index.html",
  "tool:recipe": "tools/recipe/index.html",
  "tool:clients": "tools/clients/index.html",
  "tool:property": "tools/property/index.html",
  "tool:images": "tools/images/index.html",
  "tool:menu": "tools/menu/index.html",
  "tool:hydroponics": "tools/hydroponics/index.html",
  "tool:opportunities": "tools/opportunities/index.html",
  "tool:teacher": "tools/teacher/index.html",
  "game:code": "games/code/index.html",
  "game:caravan": "games/caravan/index.html",
  "game:baad-marib": "games/baad-marib/index.html",
  "app:coreresto": "coreresto/index.html"
});
export function insertFeedback(html,target){
 if(!Object.hasOwn(productPages,target))throw new Error('Unknown feedback target');
 if(html.includes('id="mz-product-feedback"'))return html;
 const end=html.lastIndexOf('</main>');
 if(end<0)throw new Error('Missing main: '+target);
 const label=target==='app:coreresto'?'شارك رأيك في فكرة المنتج التجريبي':'قيّم تجربتك واقرأ التعليقات';
 const section='<section id="mz-product-feedback" aria-labelledby="mz-product-feedback-title"><h2 id="mz-product-feedback-title">التقييم والتعليقات</h2><p><a href="/explore/feedback?item='+encodeURIComponent(target)+'">'+label+'</a></p><p>التقييم اختياري، ويتطلب حسابًا مفعّلًا. لا تُرسل بيانات الأداة أو ملفاتك عند فتح صفحة التقييم.</p></section>';
 return html.slice(0,end)+section+html.slice(end);
}
export function installFeedbackLinks(root){
 for(const [target,path] of Object.entries(productPages)){
   const url=new URL(path,root),html=fs.readFileSync(url,'utf8');
   const next=insertFeedback(html,target);
   if(next!==html)fs.writeFileSync(url,next);
 }
}
