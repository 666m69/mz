import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseMoney, formatSAR, normalizePhone, buildClose, computeClose, validSettings, businessDay,
  shiftMessage, nightSummary, nightMessage, whatsappLink, validRecord, loadState, riyadhTime,
} from '../shift-close-core.mjs';

const settings = { branch: 'فرع العوالي', ownerPhone: '0551234567', threshold: '20', cutoffHour: 4 };
const T = '2026-12-14T19:30:00.000Z'; // 10:30 م بتوقيت الرياض
const form = (o = {}) => ({ employee: 'سالم', shift: 'مسائية', opening: '100', cashSales: '1,250.50', cardSales: '800',
  counted: '1300.5', expenses: [{ note: 'ثلج', amount: '30' }, { note: '', amount: '' }], waste: [{ note: 'خبز', amount: '12' }], ...o });

test('parseMoney: أرقام عربية وفاصلة عربية وهللات', () => {
  assert.equal(parseMoney('١٢٣٫٥'), 12350);
  assert.equal(parseMoney('0.05'), 5);
  assert.equal(parseMoney('1,250.50'), 125050);
  assert.equal(parseMoney('', { allowEmpty: true }), 0);
});
test('parseMoney: يرفض السالب والنص وأكثر من منزلتين والفارغ الإلزامي', () => {
  for (const bad of ['-5', 'abc', '1.234', '', '12345678']) assert.throws(() => parseMoney(bad));
});
test('formatSAR', () => {
  assert.equal(formatSAR(125050), '1,250.50 ريال');
  assert.equal(formatSAR(-300), '-3 ريال');
  assert.equal(formatSAR(0), '0 ريال');
});
test('normalizePhone: صيغ الجوال السعودي', () => {
  for (const v of ['0551234567', '551234567', '+966551234567', '00966551234567', '٠٥٥١٢٣٤٥٦٧', '055 123 4567'])
    assert.equal(normalizePhone(v), '966551234567');
  for (const bad of ['0451234567', '12345', '', '9665512345678']) assert.throws(() => normalizePhone(bad));
});
test('حساب الصندوق: المتوقع = العهدة + النقدي - المصروفات النقدية، والهدر لا يغيّره', () => {
  const r = buildClose(form(), settings, T);
  assert.equal(r.expected, 10000 + 125050 - 3000);
  assert.equal(r.wasteTotal, 1200);
  assert.equal(r.diff, 130050 - 132050);
  assert.equal(r.status, 'short');
  assert.equal(r.alert, false); // عجز 20 ريال لا يتجاوز الحد 20
  assert.equal(r.expenses.length, 1); // السطر الفارغ تجاهل
});
test('التنبيه عند تجاوز الحد فقط', () => {
  assert.equal(buildClose(form({ counted: '1300.49' }), settings, T).alert, true);
  const over = buildClose(form({ counted: '1400' }), settings, T);
  assert.equal(over.status, 'over'); assert.equal(over.alert, true);
  const ok = buildClose(form({ counted: '1320.50' }), settings, T);
  assert.equal(ok.status, 'match'); assert.equal(ok.diff, 0);
});
test('مدخلات ناقصة ترمي رسائل عربية', () => {
  assert.throws(() => buildClose(form({ employee: ' ' }), settings, T), /اسم الموظف/);
  assert.throws(() => buildClose(form({ counted: '' }), settings, T), /مبلغ/);
  assert.throws(() => buildClose(form({ expenses: [{ note: 'ثلج', amount: '' }] }), settings, T), /مبلغ المصروف/);
  assert.throws(() => buildClose(form({ waste: [{ note: 'خبز', amount: '0' }] }), settings, T), /أكبر من صفر/);
  assert.throws(() => buildClose(form(), null, T), /إعدادات/);
});
test('validSettings يحوّل الحد للهللة ويرفض ساعة قطع غير منطقية', () => {
  const s = validSettings(settings);
  assert.deepEqual(s, { branch: 'فرع العوالي', ownerPhone: '966551234567', threshold: 2000, cutoffHour: 4 });
  assert.throws(() => validSettings({ ...settings, cutoffHour: 12 }));
  assert.throws(() => validSettings({ ...settings, branch: '' }));
});
test('يوم العمل بتوقيت الرياض مع ساعة القطع', () => {
  assert.equal(businessDay('2026-12-14T19:30:00Z', 4), '2026-12-14'); // 10:30 م
  assert.equal(businessDay('2026-12-14T22:30:00Z', 4), '2026-12-14'); // 1:30 فجرًا يُحسب لليلة السابقة
  assert.equal(businessDay('2026-12-15T01:30:00Z', 4), '2026-12-15'); // 4:30 فجرًا يوم جديد
  assert.equal(businessDay('2026-12-14T22:30:00Z', 0), '2026-12-15');
  assert.equal(riyadhTime('2026-12-14T22:30:00Z'), '1:30 ص');
});
test('رسالة الوردية تحتوي الأرقام والتنبيه', () => {
  const r = buildClose(form({ counted: '1250' }), settings, T);
  const m = shiftMessage(r);
  for (const part of ['فرع العوالي', 'سالم', 'شبكة: 800 ريال', 'ثلج: 30 ريال', 'هدر: 12 ريال', 'عجز 70.50 ريال', '⚠️'])
    assert.ok(m.includes(part), part);
});
test('ملخص الليلة يجمع ورديات نفس يوم العمل فقط', () => {
  const a = buildClose(form(), settings, '2026-12-14T09:00:00Z');
  const b = buildClose(form({ counted: '1400', shift: 'ليلية' }), settings, '2026-12-14T23:00:00Z'); // 2 فجرًا
  const c = buildClose(form(), settings, '2026-12-15T09:00:00Z');
  const s = nightSummary([c, b, a], '2026-12-14', 4);
  assert.equal(s.count, 2);
  assert.deepEqual(s.list.map(r => r.shift), ['مسائية', 'ليلية']);
  assert.equal(s.cashSales, 250100);
  assert.equal(s.diff, a.diff + b.diff);
  assert.equal(s.alerts, 1);
  const m = nightMessage(s, 'فرع العوالي');
  assert.ok(m.includes('عدد الورديات: 2') && m.includes('1 وردية تجاوزت'));
  assert.ok(nightMessage(nightSummary([], '2026-12-14'), 'x').includes('لا توجد'));
});
test('رابط واتساب مجاني wa.me بنص مرمّز', () => {
  const u = whatsappLink('0551234567', 'فرق & صندوق');
  assert.ok(u.startsWith('https://wa.me/966551234567?text='));
  assert.equal(decodeURIComponent(u.split('text=')[1]), 'فرق & صندوق');
});
test('validRecord يرفض السجل المعدّل يدويًا', () => {
  const r = buildClose(form(), settings, T);
  assert.ok(validRecord(r));
  assert.equal(validRecord({ ...r, diff: 0 }), false);
  assert.equal(validRecord({ ...r, counted: -1 }), false);
  assert.equal(validRecord({ ...r, closedAt: 'x' }), false);
  assert.equal(validRecord({ ...r, expenses: [{ note: 'x', amount: 0 }] }), false);
});
test('loadState يتعافى من بيانات تالفة ويحتفظ بالسليم', () => {
  const r = buildClose(form(), settings, T);
  assert.deepEqual(loadState('not json'), { v: 1, settings: null, records: [] });
  assert.deepEqual(loadState(null).records, []);
  const st = loadState(JSON.stringify({ v: 1, settings: validSettings(settings), records: [r, { bad: 1 }] }));
  assert.equal(st.records.length, 1);
  assert.equal(st.settings.threshold, 2000);
  assert.equal(loadState({ v: 1, settings: { branch: '' }, records: [] }).settings, null);
});
test('computeClose مستقل عن الإعدادات', () => {
  const c = computeClose({ opening: 0, cashSales: 1000, counted: 900, expenses: [], waste: [] }, 50);
  assert.deepEqual({ diff: c.diff, status: c.status, alert: c.alert }, { diff: -100, status: 'short', alert: true });
});
