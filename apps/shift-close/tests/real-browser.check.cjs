// فحص في Chromium حقيقي بعرض 360 و390px. ليس ضمن npm test لأنه يحتاج متصفحًا.
// الاستخدام: npm i --no-save @sparticuz/chromium@131 puppeteer-core@23 ثم node apps/shift-close/tests/real-browser.check.cjs apps/shift-close/
// يحفظ لقطات الشاشة في مجلد التشغيل الحالي.
const chromium = require('@sparticuz/chromium');
const puppeteer = require('puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const root = process.argv[2];
const types = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(b); } });
}).listen(8765);
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'PASS' : 'FAIL'} | ${name}${extra ? ' | ' + extra : ''}`);
(async () => {
  const browser = await puppeteer.launch({ args: chromium.args.filter(a => a !== '--single-process' && !a.startsWith('--use-gl')), executablePath: await chromium.executablePath(), headless: true });
  const errors = [];
  for (const width of [360, 390]) {
    const ctx = await browser.createBrowserContext();
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(`${width}: ${e.message}`));
    p.on('console', m => { if (m.type() === 'error') errors.push(`${width} console: ${m.text()}`); });
    await p.setViewport({ width, height: 800, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await p.goto('http://127.0.0.1:8765/', { waitUntil: 'networkidle0' });
    await p.waitForSelector('html[data-ready]');
    const vis = v => p.$eval(`[data-view="${v}"]`, e => !e.hidden);
    ok(`${width}: أول فتح يعرض الإعدادات`, await vis('settings'));
    await p.screenshot({ path: `shot-${width}-settings.png` });
    await p.type('#set-branch', 'فرع العوالي'); await p.type('#set-phone', '0551234567');
    await p.$eval('#set-threshold', e => e.value = ''); await p.type('#set-threshold', '20');
    await p.tap('#settings-form button[type=submit]');
    ok(`${width}: حفظ الإعدادات بالضغط ينقل للإقفال`, await vis('close'));
    await p.type('#employee', 'سالم'); await p.type('#shift', 'مسائية'); await p.type('#opening', '١٠٠');
    await p.type('#cash-sales', '1250.50'); await p.type('#card-sales', '800');
    await p.type('#expenses .note', 'ثلج'); await p.type('#expenses .amount', '30');
    await p.type('#waste .note', 'خبز'); await p.type('#waste .amount', '12');
    await p.type('#counted', '1250');
    const live = await p.$eval('#live', e => ({ hidden: e.hidden, text: e.textContent }));
    ok(`${width}: الفرق يظهر أثناء الكتابة بالأرقام العربية`, !live.hidden && live.text.includes('عجز 70.50'), live.text.replace(/\s+/g, ' '));
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(`${width}: لا تمرير أفقي`, overflow <= 0, `زيادة ${overflow}px`);
    const small = await p.$$eval('button, a.primary, input, select', els => els.filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.id || e.className || e.tagName));
    ok(`${width}: أهداف اللمس 44px على الأقل`, small.length === 0, small.join(','));
    await p.screenshot({ path: `shot-${width}-close.png`, fullPage: true });
    await p.tap('#close-form button[type=submit]');
    ok(`${width}: الإقفال يعرض شاشة النتيجة`, await vis('done'));
    const href = await p.$eval('#send-shift', e => e.href);
    ok(`${width}: رابط واتساب صحيح`, href.startsWith('https://wa.me/966551234567?text=') && decodeURIComponent(href).includes('عجز 70.50'));
    await p.screenshot({ path: `shot-${width}-done.png`, fullPage: true }); ok(`${width}: التنبيه المنبثق لا يغطي النتيجة`, await p.$eval('#toast', e => e.hidden)); ok(`${width}: لا نجوم في النص المعروض`, !(await p.$eval('#done-text', e => e.textContent.includes('*'))));
    await p.reload({ waitUntil: 'networkidle0' }); await p.waitForSelector('html[data-ready]');
    ok(`${width}: بعد إعادة التحميل تبقى الإعدادات`, await vis('close'));
    await p.tap('[data-go="night"]');
    const n = await p.$$eval('#night-list li', l => l.length);
    ok(`${width}: ملخص الليلة بعد إعادة التحميل`, n === 1, `${n} وردية`);
    await p.screenshot({ path: `shot-${width}-night.png`, fullPage: true });
    const logo = await p.$eval('header img', e => e.naturalWidth > 0);
    ok(`${width}: الشعار محمّل`, logo);
    await ctx.close();
  }
  ok('لا أخطاء JavaScript', errors.length === 0, errors.join(' ; '));
  await browser.close(); srv.close();
  console.log(out.join('\n'));
  console.log(`${out.filter(x => x.startsWith('PASS')).length}/${out.length}`);
})().catch(e => { console.error(e); srv.close(); process.exit(1); });
