Approved homepage only, Dec 12 2026. Existing introduction worker handles all non-root paths and legal query variants. Preserve previous Cloudflare version 4c2b04ee-4cf7-4149-be6d-7933b51a0974 for rollback. No account or database migration. Store/tools/apps link existing market; opportunities link demand; academy links guide. No purchases or jobs claimed live.

## مصدر عامل mzcodehub-intro

- `landing-src.mjs` منطق العامل، و`landing-pages.json` صفحات /explore كما كانت منشورة في 12 ديسمبر 2026، و`index.html` الصفحة الرئيسية المعتمدة، و`sitemap.xml` خريطة الموقع.
- `node release-home/build-landing.mjs` يكتب `build/landing.mjs`، وهو الملف الوحيد الذي يُنشر باسم mzcodehub-intro. يشغّله `npm test` تلقائيًا، واختباراته في `tests/landing.test.mjs`.
- سياسة CSP تسمح بسكربت Cloudflare Web Analytics وبإرسال القياس إليه.
- `/maintenance.html` وأي مسار غير معروف يعيدان صفحة «الصفحة غير متاحة» برمز 404 مع noindex، بدل الصفحة الرئيسية برمز 200.
- `/sitemap.xml` يُخدم من هذا العامل بعد إضافة مسار له في Cloudflare. نسخة مطابقة في `site/sitemap.xml`.
- خطوات Search Console في `SEARCH-CONSOLE.md`.
