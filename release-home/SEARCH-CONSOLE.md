# تسجيل mzcodehub.com في Google Search Console

التسجيل يتم من حساب Google الخاص بالمالك، ولا يحتاج أي ملف في المستودع. الطريقة المقترحة هي «نطاق» (Domain) لأنها تغطي كل روابط الموقع.

1. افتح https://search.google.com/search-console من متصفح الجوال وسجّل الدخول بحساب Google الخاص بك.
2. اختر «إضافة موقع» ثم «النطاق» (Domain)، واكتب `mzcodehub.com`.
3. ستظهر قيمة تحقق من نوع TXT تبدأ بـ `google-site-verification=`. إن عرضت Google زر التحقق عبر Cloudflare فاستخدمه وسجّل الدخول إلى Cloudflare، وإلا فانسخ القيمة.
4. في لوحة Cloudflare افتح النطاق mzcodehub.com ثم DNS ثم «إضافة سجل»: النوع TXT، الاسم `@`، والمحتوى هو القيمة المنسوخة. احفظ.
5. ارجع إلى Search Console واضغط «تحقق». قد يتأخر التحقق دقائق.
6. بعد نشر هذا الفرع، افتح «خرائط الموقع» (Sitemaps) وأرسل `sitemap.xml`.
7. اختياري: سجّل الموقع في Bing Webmaster Tools واختر الاستيراد من Google Search Console.

إضافة سجل DNS تغيير على الإعداد الحي، فلا يُجرى إلا بيد المالك أو بموافقته الصريحة.
