// فحص تدفق الواجهة في DOM محاكى (jsdom). ليس ضمن npm test لأنه يحتاج jsdom.
// الاستخدام: npm i --no-save jsdom@25 ثم node apps/shift-close/build-preview.mjs /tmp/p.html ثم node apps/shift-close/tests/ui-flow.check.cjs /tmp/p.html
const fs = require('fs');
const { JSDOM } = require('jsdom');
const assert = require('assert/strict');
const html = fs.readFileSync(process.argv[2], 'utf8');
const results = [];
const check = (name, fn) => { try { fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.message]); } };

function boot(storage) {
  const opened = [];
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://preview.local/',
    beforeParse(w) {
      w.open = (u) => { opened.push(u); return {}; };
      w.scrollTo = () => {};
      if (storage) for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
    },
  });
  return { dom, w: dom.window, d: dom.window.document, opened };
}
const visible = (d, view) => !d.querySelector(`[data-view="${view}"]`).hidden;
const set = (w, sel, v) => { const el = w.document.querySelector(sel); el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
const submit = (w, sel) => w.document.querySelector(sel).dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));

const { w, d } = boot();
check('أول فتح يعرض الإعدادات', () => assert.ok(visible(d, 'settings') && !visible(d, 'close')));
check('رقم جوال خاطئ يرفض برسالة عربية', () => {
  set(w, '#set-branch', 'فرع العوالي'); set(w, '#set-phone', '1234'); set(w, '#set-threshold', '20');
  submit(w, '#settings-form');
  assert.ok(visible(d, 'settings')); assert.match(d.querySelector('#toast').textContent, /رقم جوال/);
});
check('حفظ الإعدادات ينقل لشاشة الإقفال ويحفظ محليًا', () => {
  set(w, '#set-phone', '٠٥٥١٢٣٤٥٦٧'); submit(w, '#settings-form');
  assert.ok(visible(d, 'close'));
  assert.equal(JSON.parse(w.localStorage.getItem('mz-shift-close-v1')).settings.ownerPhone, '966551234567');
});
check('المعاينة الحية تحسب الفرق أثناء الكتابة', () => {
  set(w, '#employee', 'سالم'); set(w, '#shift', 'مسائية'); set(w, '#opening', '100');
  set(w, '#cash-sales', '1250.50'); set(w, '#card-sales', '800');
  d.querySelector('#expenses .note').value = 'ثلج'; set(w, '#expenses .amount', '30');
  d.querySelector('#waste .note').value = 'خبز'; set(w, '#waste .amount', '12');
  set(w, '#counted', '1250');
  const live = d.querySelector('#live');
  assert.ok(!live.hidden); assert.match(live.textContent, /عجز 70.50/); assert.match(live.className, /alert/);
});
check('إضافة سطر مصروف وحذفه', () => {
  d.querySelector('#add-expense').click(); assert.equal(d.querySelectorAll('#expenses .row').length, 2);
  d.querySelector('#expenses .row:last-child .del').click(); assert.equal(d.querySelectorAll('#expenses .row').length, 1);
});
check('الإقفال يحفظ السجل ويعرض الفرق والتنبيه', () => {
  submit(w, '#close-form');
  assert.ok(visible(d, 'done'));
  assert.match(d.querySelector('#done-diff').textContent, /عجز 70.50/);
  assert.ok(!d.querySelector('#done-alert').hidden);
  assert.equal(JSON.parse(w.localStorage.getItem('mz-shift-close-v1')).records.length, 1);
});
check('زر واتساب يفتح wa.me برقم المالك ونص الملخص', () => {
  const a = d.querySelector('#send-shift');
  assert.equal(a.tagName, 'A'); assert.equal(a.target, '_blank');
  assert.ok(a.href.startsWith('https://wa.me/966551234567?text='));
  assert.match(decodeURIComponent(a.href), /فرق الصندوق: عجز 70.50 ريال/);
});
check('إقفال وردية أخرى يفرّغ النموذج ويحفظ اسم الموظف', () => {
  d.querySelector('#new-close').click();
  assert.ok(visible(d, 'close')); assert.equal(d.querySelector('#counted').value, ''); assert.equal(d.querySelector('#employee').value, 'سالم');
});
check('حقل ناقص لا يحفظ ويعرض خطأ', () => {
  set(w, '#shift', 'ليلية'); set(w, '#cash-sales', '500'); submit(w, '#close-form');
  assert.ok(visible(d, 'close')); assert.match(d.querySelector('#toast').textContent, /مبلغ/);
  assert.equal(JSON.parse(w.localStorage.getItem('mz-shift-close-v1')).records.length, 1);
});
check('وردية ثانية مطابقة', () => {
  set(w, '#counted', '500'); submit(w, '#close-form');
  assert.match(d.querySelector('#done-diff').textContent, /مطابق/); assert.ok(d.querySelector('#done-alert').hidden);
});
check('ملخص الليلة يجمع الورديتين ويرسل', () => {
  d.querySelector('[data-go="night"]').click();
  assert.ok(visible(d, 'night'));
  assert.equal(d.querySelectorAll('#night-list li').length, 2);
  const a = d.querySelector('#send-night');
  assert.equal(a.getAttribute('aria-disabled'), 'false');
  assert.match(decodeURIComponent(a.href), /عدد الورديات: 2/);
});
check('البيانات تبقى بعد إعادة الفتح', () => {
  const again = boot({ 'mz-shift-close-v1': w.localStorage.getItem('mz-shift-close-v1') });
  assert.ok(visible(again.d, 'close'));
  again.d.querySelector('[data-go="night"]').click();
  assert.equal(again.d.querySelectorAll('#night-list li').length, 2);
});
check('ملخص يوم بلا ورديات يعطّل زر الإرسال', () => {
  const x = d.querySelector('#night-day'); x.value = '2020-01-01'; x.dispatchEvent(new w.Event('change'));
  assert.equal(d.querySelector('#send-night').getAttribute('aria-disabled'), 'true');
  assert.match(d.querySelector('#night-stats').textContent, /لا توجد/);
});
check('بيانات تالفة لا تكسر التطبيق', () => {
  const bad = boot({ 'mz-shift-close-v1': '{oops' });
  assert.ok(visible(bad.d, 'settings'));
});
check('الشعار ظاهر مع رابط الرئيسية', () => {
  const img = d.querySelector('header a img'); assert.ok(img && img.src.startsWith('data:image/svg+xml'));
  assert.equal(d.querySelector('header a').href, 'https://mzcodehub.com/');
});
check('كل حقل إدخال له وسم', () => {
  for (const el of d.querySelectorAll('input,select')) {
    const ok = el.id && d.querySelector(`label[for="${el.id}"]`) || el.getAttribute('aria-label');
    assert.ok(ok, el.outerHTML.slice(0, 80));
  }
});
for (const r of results) console.log(r.join(' | '));
console.log(`${results.filter(r => r[0] === 'PASS').length}/${results.length}`);
if (results.some(r => r[0] === 'FAIL')) process.exitCode = 1;
