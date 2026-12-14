// إقفال الوردية — منطق الحساب (بلا واجهة، قابل للاختبار في Node)
// الحساب بالهللة كأعداد صحيحة، ومنقول من محرك «وردية» R07:
// moneyInput (يقبل الأرقام العربية والفاصلة العربية) ومعادلة الصندوق المتوقع
// expected = opening + cashSales - cashExpenses.
// المنتج ليس نظام كاشير ولا فوترة إلكترونية ولا محاسبة؛ يعمل فوق نظام المنشأة الحالي.

export const VERSION = 1;
export const RIYADH_OFFSET_MIN = 180; // السعودية بلا توقيت صيفي
export const MAX_ROWS = 30;

const ARABIC = /[٠-٩]/g, PERSIAN = /[۰-۹]/g;
export function toLatinDigits(v) {
  return String(v ?? '').replace(ARABIC, c => String(c.charCodeAt(0) - 1632)).replace(PERSIAN, c => String(c.charCodeAt(0) - 1776));
}

// يعيد المبلغ بالهللة. الفارغ يساوي صفرًا فقط عند allowEmpty.
export function parseMoney(v, { allowEmpty = false } = {}) {
  let s = toLatinDigits(v).trim().replace('٫', '.').replace(/[,،\s]/g, '');
  if (s === '' && allowEmpty) return 0;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) throw Error('أدخل مبلغًا موجبًا أو صفرًا، بمنزلتين عشريتين كحد أقصى.');
  const [w, f = ''] = s.split('.');
  return Number(w) * 100 + Number(f.padEnd(2, '0'));
}

export function formatSAR(h) {
  const neg = h < 0, a = Math.abs(h), w = Math.floor(a / 100), f = a % 100;
  const whole = String(w).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '-' : '') + whole + (f ? '.' + String(f).padStart(2, '0') : '') + ' ريال';
}

// رقم جوال سعودي بصيغة دولية لرابط واتساب: 9665XXXXXXXX
export function normalizePhone(v) {
  let s = toLatinDigits(v).replace(/[\s\-()]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('00')) s = s.slice(2);
  if (/^05\d{8}$/.test(s)) s = '966' + s.slice(1);
  else if (/^5\d{8}$/.test(s)) s = '966' + s;
  if (!/^9665\d{8}$/.test(s)) throw Error('أدخل رقم جوال سعودي صحيح، مثل 05XXXXXXXX.');
  return s;
}

function cleanText(v, max, label, required = true) {
  const s = String(v ?? '').trim().replace(/\s+/g, ' ');
  if (required && !s) throw Error(`اكتب ${label}.`);
  if (s.length > max) throw Error(`${label} أطول من ${max} حرفًا.`);
  return s;
}

function rows(list, label) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const r of list) {
    const note = String(r?.note ?? '').trim();
    const raw = String(r?.amount ?? '').trim();
    if (!note && !raw) continue; // سطر فارغ يُتجاهل
    if (!raw) throw Error(`اكتب مبلغ ${label}: ${note}`);
    const amount = parseMoney(raw);
    if (!amount) throw Error(`مبلغ ${label} يجب أن يكون أكبر من صفر.`);
    out.push({ note: cleanText(note, 60, `بيان ${label}`), amount });
  }
  if (out.length > MAX_ROWS) throw Error(`الحد الأعلى ${MAX_ROWS} سطرًا في ${label}.`);
  return out;
}

// يحوّل مدخلات النموذج (نصوص) إلى سجل إقفال محسوب. يرمي خطأ عربيًا عند أي مدخل غير صالح.
export function buildClose(form, settings, now = new Date().toISOString()) {
  const s = validSettings(settings);
  const opening = parseMoney(form.opening, { allowEmpty: true });
  const cashSales = parseMoney(form.cashSales);
  const cardSales = parseMoney(form.cardSales, { allowEmpty: true });
  const counted = parseMoney(form.counted);
  const expenses = rows(form.expenses, 'المصروف');
  const waste = rows(form.waste, 'الهدر');
  const rec = {
    v: VERSION,
    id: String(form.id || `${Date.parse(now)}-${Math.random().toString(36).slice(2, 8)}`),
    branch: s.branch,
    employee: cleanText(form.employee, 40, 'اسم الموظف'),
    shift: cleanText(form.shift, 30, 'اسم الوردية'),
    closedAt: now,
    opening, cashSales, cardSales, counted, expenses, waste,
  };
  return { ...rec, ...computeClose(rec, s.threshold) };
}

export function computeClose(rec, threshold) {
  const cashExpenses = rec.expenses.reduce((a, r) => a + r.amount, 0);
  const wasteTotal = rec.waste.reduce((a, r) => a + r.amount, 0);
  const expected = rec.opening + rec.cashSales - cashExpenses;
  const diff = rec.counted - expected;
  const status = diff === 0 ? 'match' : diff < 0 ? 'short' : 'over';
  return { cashExpenses, wasteTotal, expected, diff, status, alert: Math.abs(diff) > threshold, threshold };
}

export function validSettings(v) {
  if (!v || typeof v !== 'object') throw Error('أكمل إعدادات الفرع أولًا.');
  const branch = cleanText(v.branch, 40, 'اسم الفرع');
  const ownerPhone = normalizePhone(v.ownerPhone);
  const threshold = typeof v.threshold === 'number' ? v.threshold : parseMoney(v.threshold);
  const cutoffHour = Number(toLatinDigits(v.cutoffHour ?? 4));
  if (!Number.isInteger(cutoffHour) || cutoffHour < 0 || cutoffHour > 8) throw Error('ساعة نهاية اليوم بين 0 و8 صباحًا.');
  if (!Number.isSafeInteger(threshold) || threshold < 0) throw Error('حد التنبيه غير صالح.');
  return { branch, ownerPhone, threshold, cutoffHour };
}

// يوم العمل بتوقيت الرياض: الإقفال قبل ساعة القطع (مثل 4 فجرًا) يُحسب لليوم السابق.
export function businessDay(iso, cutoffHour = 4) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) throw Error('وقت غير صالح.');
  const local = new Date(t + RIYADH_OFFSET_MIN * 60000 - cutoffHour * 3600000);
  return local.toISOString().slice(0, 10);
}

export function riyadhTime(iso) {
  const d = new Date(Date.parse(iso) + RIYADH_OFFSET_MIN * 60000);
  let h = d.getUTCHours(); const m = String(d.getUTCMinutes()).padStart(2, '0');
  const suffix = h < 12 ? 'ص' : 'م'; h = h % 12 || 12;
  return `${h}:${m} ${suffix}`;
}

const STATUS = { match: 'مطابق ✅', short: 'عجز', over: 'زيادة' };
export function diffLabel(r) {
  return r.status === 'match' ? STATUS.match : `${STATUS[r.status]} ${formatSAR(Math.abs(r.diff))}`;
}

export function shiftMessage(r) {
  const lines = [
    `*إقفال وردية — ${r.branch}*`,
    `الوردية: ${r.shift} · الموظف: ${r.employee}`,
    `وقت الإقفال: ${riyadhTime(r.closedAt)}`,
    '',
    `نقدي حسب النظام: ${formatSAR(r.cashSales)}`,
    `شبكة: ${formatSAR(r.cardSales)}`,
    `عهدة البداية: ${formatSAR(r.opening)}`,
    `مصروفات نقدية: ${formatSAR(r.cashExpenses)}`,
    ...r.expenses.map(e => `  - ${e.note}: ${formatSAR(e.amount)}`),
    `هدر: ${formatSAR(r.wasteTotal)}`,
    ...r.waste.map(e => `  - ${e.note}: ${formatSAR(e.amount)}`),
    '',
    `المتوقع في الصندوق: ${formatSAR(r.expected)}`,
    `الموجود فعلًا: ${formatSAR(r.counted)}`,
    `فرق الصندوق: ${diffLabel(r)}`,
  ];
  if (r.alert) lines.push(`⚠️ تنبيه: الفرق تجاوز الحد (${formatSAR(r.threshold)})`);
  return lines.join('\n');
}

export function nightSummary(records, day, cutoffHour = 4) {
  const list = records.filter(r => businessDay(r.closedAt, cutoffHour) === day)
    .sort((a, b) => Date.parse(a.closedAt) - Date.parse(b.closedAt));
  const sum = k => list.reduce((a, r) => a + r[k], 0);
  return {
    day, list, count: list.length,
    cashSales: sum('cashSales'), cardSales: sum('cardSales'),
    cashExpenses: sum('cashExpenses'), wasteTotal: sum('wasteTotal'),
    diff: sum('diff'), alerts: list.filter(r => r.alert).length,
  };
}

export function nightMessage(summary, branch) {
  if (!summary.count) return `*ملخص ليلة ${summary.day} — ${branch}*\nلا توجد ورديات مقفلة.`;
  const total = summary.cashSales + summary.cardSales;
  const net = { diff: summary.diff, status: summary.diff === 0 ? 'match' : summary.diff < 0 ? 'short' : 'over' };
  return [
    `*ملخص ليلة ${summary.day} — ${branch}*`,
    `عدد الورديات: ${summary.count}`,
    `المبيعات: ${formatSAR(total)} (نقدي ${formatSAR(summary.cashSales)} · شبكة ${formatSAR(summary.cardSales)})`,
    `المصروفات النقدية: ${formatSAR(summary.cashExpenses)}`,
    `الهدر: ${formatSAR(summary.wasteTotal)}`,
    `صافي فرق الصندوق: ${diffLabel(net)}`,
    '',
    ...summary.list.map(r => `• ${r.shift} (${r.employee}): ${diffLabel(r)}${r.alert ? ' ⚠️' : ''}`),
    ...(summary.alerts ? ['', `⚠️ ${summary.alerts} وردية تجاوزت حد التنبيه`] : []),
  ].join('\n');
}

export function whatsappLink(phone, text) {
  return `https://wa.me/${normalizePhone(phone)}?text=${encodeURIComponent(text)}`;
}

// تحقق صارم من السجلات المحفوظة قبل عرضها (حماية من بيانات تالفة أو معدلة يدويًا).
export function validRecord(r) {
  const int = x => Number.isSafeInteger(x) && x >= 0, sint = x => Number.isSafeInteger(x);
  const row = x => x && typeof x.note === 'string' && x.note.length <= 60 && int(x.amount) && x.amount > 0;
  if (!r || r.v !== VERSION || typeof r.id !== 'string' || !r.id) return false;
  if (![r.branch, r.employee, r.shift].every(x => typeof x === 'string' && x.trim())) return false;
  if (!Number.isFinite(Date.parse(r.closedAt))) return false;
  if (![r.opening, r.cashSales, r.cardSales, r.counted, r.threshold].every(int)) return false;
  if (!Array.isArray(r.expenses) || !Array.isArray(r.waste) || !r.expenses.every(row) || !r.waste.every(row)) return false;
  const c = computeClose(r, r.threshold);
  return sint(r.diff) && ['cashExpenses', 'wasteTotal', 'expected', 'diff', 'status', 'alert'].every(k => c[k] === r[k]);
}

export function loadState(raw) {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!v || v.v !== VERSION) return { v: VERSION, settings: null, records: [] };
    let settings = null;
    try { settings = v.settings ? validSettings(v.settings) : null; } catch { settings = null; }
    const records = Array.isArray(v.records) ? v.records.filter(validRecord) : [];
    return { v: VERSION, settings, records };
  } catch { return { v: VERSION, settings: null, records: [] }; }
}
