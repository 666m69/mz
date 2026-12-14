// واجهة إقفال الوردية: تحفظ على الجهاز فقط (localStorage) وترسل الملخص عبر رابط واتساب مجاني.
import {
  buildClose, validSettings, loadState, shiftMessage, nightSummary, nightMessage,
  whatsappLink, businessDay, formatSAR, diffLabel, riyadhTime, parseMoney, VERSION,
} from './shift-close-core.mjs';

const KEY = 'mz-shift-close-v1', KEEP = 400;
const $ = s => document.querySelector(s);

let memory = null; // بديل عند منع التخزين (وضع التصفح الخاص أو المعاينة)
function readStore() {
  try { return localStorage.getItem(KEY); } catch { return memory; }
}
function writeStore(state) {
  const text = JSON.stringify({ ...state, records: state.records.slice(-KEEP) });
  try { localStorage.setItem(KEY, text); return true; } catch { memory = text; return false; }
}
let state = loadState(readStore());

function toast(msg, bad = false) {
  const t = $('#toast'); t.textContent = msg; t.className = bad ? 'toast bad' : 'toast'; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3000);
}

function show(view) {
  $('#toast').hidden = true; clearTimeout(toast.t);
  for (const v of document.querySelectorAll('[data-view]')) v.hidden = v.dataset.view !== view;
  for (const b of document.querySelectorAll('nav button')) b.setAttribute('aria-current', b.dataset.go === view ? 'page' : 'false');
  if (view === 'night') renderNight();
  if (view === 'settings') fillSettings();
  window.scrollTo(0, 0);
}

function setWhatsApp(link, text) {
  link.href = text ? whatsappLink(state.settings.ownerPhone, text) : '#';
  link.setAttribute('aria-disabled', String(!text));
}

// ---------- الإعدادات ----------
function fillSettings() {
  const s = state.settings;
  $('#set-branch').value = s?.branch || '';
  $('#set-phone').value = s ? '0' + s.ownerPhone.slice(3) : '';
  $('#set-threshold').value = s ? String(s.threshold / 100) : '20';
  $('#set-cutoff').value = String(s?.cutoffHour ?? 4);
}
$('#settings-form').addEventListener('submit', e => {
  e.preventDefault();
  try {
    state.settings = validSettings({
      branch: $('#set-branch').value, ownerPhone: $('#set-phone').value,
      threshold: parseMoney($('#set-threshold').value), cutoffHour: $('#set-cutoff').value,
    });
    const saved = writeStore(state);
    show('close');
    toast(saved ? 'حُفظت إعدادات الفرع.' : 'حُفظت مؤقتًا فقط: المتصفح يمنع الحفظ الدائم.', !saved);
  } catch (err) { toast(err.message, true); }
});

// ---------- سطور المصروفات والهدر ----------
function addRow(list, note = '', amount = '') {
  const box = $(list), i = box.children.length + 1;
  const row = document.createElement('div'); row.className = 'row';
  const label = list === '#expenses' ? 'مصروف' : 'هدر';
  row.innerHTML = `<input class="note" maxlength="60" placeholder="${list === '#expenses' ? 'مثال: ثلج' : 'مثال: خبز تالف'}" aria-label="بيان ${label} ${i}">
    <input class="amount" inputmode="decimal" placeholder="0" aria-label="مبلغ ${label} ${i}">
    <button type="button" class="del" aria-label="حذف سطر ${label} ${i}">×</button>`;
  row.querySelector('.note').value = note; row.querySelector('.amount').value = amount;
  row.querySelector('.del').onclick = () => { row.remove(); preview(); };
  box.append(row);
}
const readRows = list => [...document.querySelectorAll(`${list} .row`)].map(r => ({
  note: r.querySelector('.note').value, amount: r.querySelector('.amount').value,
}));
$('#add-expense').onclick = () => { addRow('#expenses'); $('#expenses .row:last-child .note').focus(); };
$('#add-waste').onclick = () => { addRow('#waste'); $('#waste .row:last-child .note').focus(); };

// ---------- نموذج الإقفال ----------
function formValues() {
  return {
    employee: $('#employee').value, shift: $('#shift').value, opening: $('#opening').value,
    cashSales: $('#cash-sales').value, cardSales: $('#card-sales').value, counted: $('#counted').value,
    expenses: readRows('#expenses'), waste: readRows('#waste'),
  };
}
function preview() {
  const box = $('#live');
  if (!state.settings) { box.hidden = true; return; }
  try {
    const r = buildClose(formValues(), state.settings);
    box.hidden = false;
    box.className = 'live ' + (r.alert ? 'alert' : r.status);
    box.innerHTML = `<span>المتوقع في الصندوق: <b>${formatSAR(r.expected)}</b></span><strong>${diffLabel(r)}</strong>${r.alert ? '<span>⚠️ الفرق تجاوز حد التنبيه</span>' : ''}`;
  } catch { box.hidden = true; }
}
$('#close-form').addEventListener('input', preview);

$('#close-form').addEventListener('submit', e => {
  e.preventDefault();
  if (!state.settings) { show('settings'); toast('أكمل إعدادات الفرع أولًا.', true); return; }
  let r;
  try { r = buildClose(formValues(), state.settings); } catch (err) { toast(err.message, true); return; }
  state.records.push(r);
  const saved = writeStore(state);
  try { localStorage.setItem(KEY + ':last-employee', r.employee); } catch {}
  renderDone(r, saved);
});

function renderDone(r, saved) {
  $('#done-diff').textContent = diffLabel(r);
  $('#done-diff').className = 'big ' + (r.alert ? 'alert' : r.status);
  $('#done-alert').hidden = !r.alert;
  $('#done-alert').textContent = `الفرق تجاوز حد التنبيه (${formatSAR(r.threshold)}). أرسل الملخص للمالك الآن.`;
  $('#done-text').textContent = shiftMessage(r).replace(/\*/g, ''); // النجمتان للخط العريض في واتساب فقط
  $('#done-saved').hidden = saved;
  setWhatsApp($('#send-shift'), shiftMessage(r));
  show('done');
}
$('#new-close').onclick = () => { resetForm(); show('close'); };

function resetForm() {
  $('#close-form').reset();
  $('#expenses').replaceChildren(); $('#waste').replaceChildren();
  addRow('#expenses'); addRow('#waste');
  try { $('#employee').value = localStorage.getItem(KEY + ':last-employee') || ''; } catch {}
  preview();
}

// ---------- ملخص الليلة ----------
function currentDay() { return businessDay(new Date().toISOString(), state.settings?.cutoffHour ?? 4); }
function renderNight() {
  if (!state.settings) { show('settings'); return; }
  const input = $('#night-day');
  if (!input.value) input.value = currentDay();
  const sum = nightSummary(state.records, input.value, state.settings.cutoffHour);
  $('#night-stats').innerHTML = sum.count ? `
    <div><small>المبيعات</small><b>${formatSAR(sum.cashSales + sum.cardSales)}</b></div>
    <div><small>المصروفات</small><b>${formatSAR(sum.cashExpenses)}</b></div>
    <div><small>الهدر</small><b>${formatSAR(sum.wasteTotal)}</b></div>
    <div class="${sum.diff ? (sum.diff < 0 ? 'short' : 'over') : 'match'}"><small>صافي الفرق</small><b>${diffLabel({ diff: sum.diff, status: sum.diff === 0 ? 'match' : sum.diff < 0 ? 'short' : 'over' })}</b></div>` :
    '<p class="muted">لا توجد ورديات مقفلة على هذا الجهاز في هذا اليوم.</p>';
  const list = $('#night-list'); list.replaceChildren();
  for (const r of sum.list) {
    const li = document.createElement('li');
    li.className = r.alert ? 'alert' : r.status;
    li.textContent = `${r.shift} · ${r.employee} · ${riyadhTime(r.closedAt)} — ${diffLabel(r)}${r.alert ? ' ⚠️' : ''}`;
    list.append(li);
  }
  setWhatsApp($('#send-night'), sum.count ? nightMessage(sum, state.settings.branch) : '');
}
$('#night-day').addEventListener('change', renderNight);

// ---------- التنقل والبدء ----------
for (const b of document.querySelectorAll('[data-go]')) b.addEventListener('click', () => show(b.dataset.go));
resetForm();
show(state.settings ? 'close' : 'settings');
document.documentElement.dataset.ready = String(VERSION);

if ('serviceWorker' in navigator && location.protocol === 'https:' && !document.documentElement.hasAttribute('data-preview')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
