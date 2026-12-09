/* =====================================================================
   إدارة المتجر — نظام نقطة بيع (POS) ومخزون للتاجر — السوق السوري
   ---------------------------------------------------------------------
   • جميع أسعار التكلفة والبيع محفوظة بالدولار ($) كأساس ثابت.
   • سعر الصرف الأساسي: يُجلب تلقائياً من الإنترنت (ويفشل بصمت) أو يُعدَّل يدوياً.
   • سعر الفواتير: السعر الذي تُحسب به الفواتير بالليرة (الأساسي + هامش، أو سعر ثابت).
   • التبويبات الأصلية محفوظة: الرئيسية، الجرد، المبيعات، المصاريف والديون
     + تبويب الفواتير وسجل المبيعات.
   • يحفظ كل شيء في LocalStorage على نفس مفتاح النسخة الأصلية (store_manager_v1)
     ومتوافق معها (items, sales, expenses, debts, useLocal).
   ===================================================================== */
'use strict';

/* ------------------------------ الثوابت ------------------------------ */
const STORAGE_KEY = 'store_manager_v1';
const DEFAULT_RATE_OLD = 15000;          // 1$ بالليرة القديمة
const LOW_STOCK = 3;                      // نفس حد التنبيه في الكود الأصلي
const FETCH_TIMEOUT = 7000;
const DEFAULT_CATS = ['ملابس', 'أحذية', 'إكسسوارات'];

/* مصادر عامة لسعر الصرف، تُجرَّب بالترتيب وأي فشل يُتجاهل بصمت */
const RATE_SOURCES = [
  { name: 'open.er-api.com', url: 'https://open.er-api.com/v6/latest/USD', pick: j => j && j.rates && j.rates.SYP },
  { name: 'currency-api', url: 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json', pick: j => j && j.usd && j.usd.syp },
  { name: 'currency-api', url: 'https://latest.currency-api.pages.dev/v1/currencies/usd.json', pick: j => j && j.usd && j.usd.syp }
];

const ICON = {
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/></svg>',
  scan: '<svg viewBox="0 0 24 24"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M10 8v8M13 8v8M17 8v8"/></svg>',
  receipt: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6M9 12h6M9 16h3"/></svg>',
  print: '<svg viewBox="0 0 24 24"><path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z"/></svg>',
  share: '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>',
  wa: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 0 1-11.8 7L4 20l1.1-4A8 8 0 1 1 20 12z"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  image: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M7 17L17 7M17 7H9M17 7v8"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M17 7L7 17M7 17h8M7 17V9"/></svg>',
  cash: '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>'
};

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

/* =====================================================================
   الحالة والتخزين (متوافقة مع النسخة الأصلية)
   ===================================================================== */
function defaultState() {
  return {
    // --- حقول النسخة الأصلية ---
    useLocal: false,
    items: [
      { id: 1, name: 'قميص كتان', cat: 'ملابس', cost: 12, price: 22, qty: 6 },
      { id: 2, name: 'حقيبة كتف', cat: 'إكسسوارات', cost: 8, price: 16, qty: 2 }
    ],
    sales: [],
    expenses: [],
    debts: [],
    // --- حقول جديدة ---
    schema: 2,
    display: 'both',                      // usd | syp | both
    rate: {
      scale: 'old',                       // old: الليرة القديمة | new: بعد حذف صفرين
      auto: null, raw: null, autoAt: null, source: null,
      manual: null,                       // سعر أساسي يدوي
      invoiceMode: 'markup',              // markup: الأساسي + نسبة | fixed: سعر ثابت
      invoiceMarkup: 0,                   // %
      invoiceFixed: null
    },
    invoices: [],
    invoiceSeq: 1000,
    cart: [],                             // [{ id, qty }]
    cartMeta: { discount: 0, discountType: 'usd', customer: '', payType: 'cash' },
    store: { name: 'إدارة المتجر', phone: '', address: '', footer: 'شكراً لتسوقكم معنا' }
  };
}

function safeParse(raw) { try { return JSON.parse(raw); } catch (e) { return null; } }

function normalize(s) {
  const d = defaultState();
  s = Object.assign({}, d, s || {});
  s.rate = Object.assign({}, d.rate, s.rate || {});
  s.cartMeta = Object.assign({}, d.cartMeta, s.cartMeta || {});
  s.store = Object.assign({}, d.store, s.store || {});
  ['items', 'sales', 'expenses', 'debts', 'invoices', 'cart'].forEach(k => { if (!Array.isArray(s[k])) s[k] = []; });
  if (!['usd', 'syp', 'both'].includes(s.display)) s.display = s.useLocal ? 'syp' : 'both';
  s.items = s.items.filter(Boolean).map(it => ({
    id: it.id, name: String(it.name || 'قطعة'), cat: String(it.cat || 'ملابس'),
    cost: num(it.cost) || 0, price: num(it.price) || 0,
    qty: Math.max(0, parseInt(it.qty, 10) || 0),
    barcode: it.barcode ? String(it.barcode) : '', img: it.img || '', createdAt: it.createdAt || null
  }));
  const ids = new Set(s.items.map(i => String(i.id)));
  s.cart = s.cart.filter(c => ids.has(String(c.id)) && c.qty > 0);
  return s;
}

function loadState() {
  const saved = safeParse(localStorage.getItem(STORAGE_KEY));
  if (saved && Array.isArray(saved.items)) return normalize(saved);
  return normalize(defaultState());
}

let state = loadState();

function persist() {
  state.useLocal = state.display === 'syp'; // إبقاء الحقل الأصلي متزامناً
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    toast('مساحة التخزين ممتلئة! احذف بعض صور المنتجات أو صدّر نسخة احتياطية.', 'error');
    return false;
  }
}
function commit() { persist(); render(); }

/* =====================================================================
   الأرقام والعملات
   ===================================================================== */
/* يقبل الأرقام العربية والفواصل */
function num(v) {
  if (typeof v === 'number') return isFinite(v) ? v : NaN;
  if (v == null) return NaN;
  const s = String(v)
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/٫/g, '.').replace(/[,،٬\s]/g, '').trim();
  return s === '' ? NaN : Number(s);
}
const round2 = n => Math.round(n * 100) / 100;
function fmt(n, dec) {
  const d = dec != null ? dec : (Math.abs(Math.round(n * 100) % 100) === 0 ? 0 : 2);
  return Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

const defaultRate = () => state.rate.scale === 'new' ? DEFAULT_RATE_OLD / 100 : DEFAULT_RATE_OLD;
/* سعر الصرف الأساسي */
const baseRate = () => state.rate.manual || state.rate.auto || defaultRate();
const baseKind = () => state.rate.manual ? 'manual' : state.rate.auto ? 'auto' : 'default';
/* سعر الفواتير */
function invoiceRate() {
  if (state.rate.invoiceMode === 'fixed' && state.rate.invoiceFixed > 0) return state.rate.invoiceFixed;
  return round2(baseRate() * (1 + (num(state.rate.invoiceMarkup) || 0) / 100));
}

/* نص مبلغ */
const usdT = v => `${fmt(v)} $`;
const sypT = (v, rate) => `${fmt(Math.round(v * rate), 0)} ل.س`;
const usdH = v => `<bdi>${fmt(v)}</bdi>&nbsp;$`;
const sypH = (v, rate) => `<bdi>${fmt(Math.round(v * rate), 0)}</bdi>&nbsp;ل.س`;
const rateH = r => `<bdi>${fmt(r)}</bdi>`;

/* المبلغ حسب وضع العرض: يعيد { main, sub } بصيغة HTML */
function money(usd, rate) {
  if (state.display === 'usd') return { main: usdH(usd), sub: '' };
  if (state.display === 'syp') return { main: sypH(usd, rate), sub: '' };
  return { main: usdH(usd), sub: sypH(usd, rate) };
}
const sell = usd => money(usd, invoiceRate());   // أسعار البيع: بسعر الفواتير
const base = usd => money(usd, baseRate());      // التكلفة، المخزون، المصاريف، الديون: بالسعر الأساسي
function moneyText(usd, rate) {
  if (state.display === 'usd') return usdT(usd);
  if (state.display === 'syp') return sypT(usd, rate);
  return `${usdT(usd)} (${sypT(usd, rate)})`;
}

/* مواءمة السعر المجلوب مع وحدة الليرة (القديمة/الجديدة) */
function normalizeFetched(v) {
  if (state.rate.scale === 'old' && v < 1000) return v * 100;
  if (state.rate.scale === 'new' && v >= 1000) return v / 100;
  return v;
}

/* =====================================================================
   أدوات عامة
   ===================================================================== */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function normAr(s) {
  return String(s || '').toLowerCase()
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
}
function hueOf(str) { let h = 0; for (const ch of String(str)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; }
function thumb(it, cls = '') {
  const inner = it.img
    ? `<img src="${esc(it.img)}" alt="" loading="lazy">`
    : `<span>${esc(String(it.name || '?').trim().charAt(0))}</span>`;
  return `<div class="thumb ${cls}" style="--h:${hueOf(it.cat)}">${inner}</div>`;
}
const findItem = id => state.items.find(x => String(x.id) === String(id));
const findByBarcode = code => state.items.find(x => x.barcode && normAr(x.barcode) === normAr(code));
const newId = () => Date.now() + Math.floor(Math.random() * 997);
function dateT(ts, withTime = true) {
  if (!ts) return '';
  const o = withTime ? { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' } : { year: 'numeric', month: 'short', day: 'numeric' };
  try { return new Date(ts).toLocaleString('ar-SY-u-nu-latn', o); } catch (e) { return new Date(ts).toLocaleString(); }
}
function vibrate(ms = 12) { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { /* */ } }
function beep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = beep.ctx || (beep.ctx = new Ctx());
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 1450; o.type = 'sine';
    g.gain.setValueAtTime(.18, ctx.currentTime); g.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + .12);
    o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + .13);
  } catch (e) { /* */ }
}
function flagInvalid(el, msg) {
  if (!el) return;
  el.classList.remove('invalid'); void el.offsetWidth; el.classList.add('invalid');
  el.focus();
  setTimeout(() => el.classList.remove('invalid'), 1300);
  if (msg) toast(msg, 'warn');
}

/* =====================================================================
   Toast
   ===================================================================== */
function toast(msg, type = 'success', action, key) {
  const stack = $('#toastStack');
  if (key) $$(`.toast[data-key="${key}"]`, stack).forEach(t => t.parentNode && t.parentNode.removeChild(t));
  const ic = { success: '✓', warn: '!', error: '✕', info: 'i' };
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  if (key) el.dataset.key = key;
  el.innerHTML = `<span class="toast-ico">${ic[type] || '✓'}</span><span class="toast-msg">${esc(msg)}</span>`;
  let gone = false;
  const dismiss = () => { if (gone) return; gone = true; el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  if (action) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'toast-action'; b.textContent = action.label;
    b.addEventListener('click', () => { action.run(); dismiss(); });
    el.appendChild(b);
  }
  while (stack.children.length >= 2) stack.firstChild.remove();
  stack.appendChild(el);
  el.addEventListener('click', e => { if (e.target === el || e.target.classList.contains('toast-msg')) dismiss(); });
  setTimeout(dismiss, action ? 3400 : 2500);
}

/* =====================================================================
   النافذة السفلية + زر الرجوع في أندرويد
   ===================================================================== */
let sheetOpen = false;
let sheetOnClose = null;
let sheetName = '';
function openSheet(html, onMount, { name = '', onClose = null } = {}) {
  if (sheetOpen && sheetOnClose) { const f = sheetOnClose; sheetOnClose = null; f(); }
  sheetName = name;
  sheetOnClose = onClose;
  $('#sheetBody').innerHTML = html;
  $('#sheetBody').scrollTop = 0;
  document.body.classList.add('sheet-open');
  if (!sheetOpen) {
    sheetOpen = true;
    try { history.pushState({ sheet: true }, ''); } catch (e) { /* */ }
  }
  if (onMount) onMount($('#sheetBody'));
}
let expectPop = 0;
function closeSheet(fromPop) {
  if (!sheetOpen) return;
  sheetOpen = false;
  sheetName = '';
  document.body.classList.remove('sheet-open');
  if (!fromPop) { expectPop++; try { history.back(); } catch (e) { expectPop--; } }
  if (sheetOnClose) { const f = sheetOnClose; sheetOnClose = null; f(); }
}
window.addEventListener('popstate', () => {
  if (expectPop > 0) { expectPop--; return; }   // رجوع ناتج عن إغلاق برمجي
  if (sheetOpen) closeSheet(true);               // زر الرجوع في الجهاز
});

function confirmSheet({ title, text, ok = 'تأكيد', danger = false }, onYes) {
  openSheet(`
    <div class="sheet-title"><h3>${esc(title)}</h3></div>
    <p class="sheet-sub">${esc(text)}</p>
    <div class="sheet-actions">
      <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="cfYes">${esc(ok)}</button>
      <button type="button" class="btn btn-light" data-action="close-sheet">إلغاء</button>
    </div>`, b => $('#cfYes', b).addEventListener('click', () => { closeSheet(); onYes(); }));
}

/* =====================================================================
   التنقل بين التبويبات
   ===================================================================== */
let currentView = 'home';
function switchTab(name) {
  if (!$('#view-' + name)) return;
  currentView = name;
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + name));
  $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  window.scrollTo(0, 0);
  renderCheckoutBar();
}

/* =====================================================================
   الرئيسية: التقارير
   ===================================================================== */
let period = 'all';
function periodStart() {
  const now = new Date();
  if (period === 'today') return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (period === 'week') return Date.now() - 7 * 864e5;
  if (period === 'month') return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  return null;
}
const inPeriod = rec => { const s = periodStart(); return s == null || (rec.date && rec.date >= s); };

function setKpi(id, m) {
  $('#' + id).innerHTML = m.main;
  const sub = $('#' + id + 'Sub');
  if (sub) sub.innerHTML = m.sub;
}

function renderHome() {
  const sales = state.sales.filter(inPeriod);
  const expenses = state.expenses.filter(inPeriod);
  const salesUsd = sales.reduce((s, x) => s + (num(x.total) || 0), 0);
  // الليرة الفعلية للمبيعات = حسب سعر الفاتورة وقت البيع
  const salesSyp = sales.reduce((s, x) => s + Math.round((num(x.total) || 0) * (x.rate || invoiceRate())), 0);
  const gross = sales.reduce((s, x) => s + (num(x.profit) || 0), 0);
  const expSum = expenses.reduce((s, x) => s + (num(x.amount) || 0), 0);
  const net = gross - expSum;
  const stockCost = state.items.reduce((s, x) => s + x.cost * x.qty, 0);
  const recv = state.debts.filter(d => d.dir === 'receivable').reduce((s, d) => s + (num(d.amount) || 0), 0);
  const pay = state.debts.filter(d => d.dir === 'payable').reduce((s, d) => s + (num(d.amount) || 0), 0);

  const netM = base(net);
  $('#kpiProfit').innerHTML = netM.main;
  $('#kpiProfit').className = 'hero-value ' + (net >= 0 ? 'pos' : 'neg');
  $('#kpiProfitSub').innerHTML = netM.sub;
  // المبيعات بالليرة: القيمة الفعلية المفوترة
  const salesM = state.display === 'usd' ? { main: usdH(salesUsd), sub: '' }
    : state.display === 'syp' ? { main: `<bdi>${fmt(salesSyp, 0)}</bdi>&nbsp;ل.س`, sub: '' }
      : { main: usdH(salesUsd), sub: `<bdi>${fmt(salesSyp, 0)}</bdi>&nbsp;ل.س` };
  setKpi('kpiSales', salesM);
  setKpi('kpiGross', base(gross));
  setKpi('kpiStock', base(stockCost));
  setKpi('kpiExpenses', base(expSum));
  setKpi('kpiRecv', base(recv));
  setKpi('kpiPay', base(pay));
  const invCount = state.invoices.filter(inPeriod).length;
  $('#heroInvoices').textContent = `${invCount} فاتورة`;

  // الأكثر مبيعاً
  const agg = new Map();
  sales.forEach(s => {
    const key = s.itemId != null ? 'id:' + s.itemId : 'n:' + s.itemName;
    const a = agg.get(key) || { name: s.itemName, qty: 0, total: 0, item: s.itemId != null ? findItem(s.itemId) : null };
    a.qty += num(s.qty) || 0; a.total += num(s.total) || 0;
    agg.set(key, a);
  });
  const top = Array.from(agg.values()).sort((a, b) => b.qty - a.qty || b.total - a.total).slice(0, 5);
  const maxQ = top.length ? top[0].qty : 1;
  $('#topHint').textContent = top.length ? 'حسب عدد القطع' : '';
  $('#topProducts').innerHTML = top.length ? top.map((t, i) => {
    const m = sell(t.total);
    return `<div class="top-row">
      <span class="top-rank">${i + 1}</span>
      <div style="min-width:0"><div class="top-name">${esc(t.name)}</div>
        <div class="top-bar"><i style="width:${Math.max(6, (t.qty / maxQ) * 100)}%"></i></div></div>
      <div class="top-val"><bdi>${fmt(t.qty, 0)}</bdi> قطعة<small>${m.main}</small></div>
    </div>`;
  }).join('') : '<div class="empty-line">لا توجد مبيعات في هذه الفترة.</div>';

  // نقص المخزون
  const low = state.items.filter(x => x.qty < LOW_STOCK).sort((a, b) => a.qty - b.qty);
  $('#lowStockList').innerHTML = low.length ? low.map(x => `
    <div class="alert-row"><span>${esc(x.name)}</span>
      <span class="badge ${x.qty <= 0 ? 'out' : 'low'} dot">${x.qty <= 0 ? 'نفدت الكمية' : 'متبقي: ' + x.qty}</span></div>`).join('')
    : '<div class="empty-line">لا توجد تنبيهات حالياً.</div>';
}

/* =====================================================================
   الجرد
   ===================================================================== */
const stockUI = { q: '', filter: 'all' };
function chipsHTML(active, action, withStatus) {
  const cats = new Map();
  state.items.forEach(i => cats.set(i.cat, (cats.get(i.cat) || 0) + 1));
  const c = (val, label, count, extra = '') =>
    `<button type="button" class="chip ${extra} ${active === val ? 'active' : ''}" data-action="${action}" data-val="${esc(val)}">${esc(label)}<span class="cnt">${count}</span></button>`;
  let html = c('all', 'الكل', state.items.length);
  if (withStatus) {
    html += c('low', 'منخفض', state.items.filter(i => i.qty > 0 && i.qty < LOW_STOCK).length, 'warn');
    html += c('out', 'نافد', state.items.filter(i => i.qty <= 0).length, 'danger');
  }
  cats.forEach((n, cat) => { html += c('cat:' + cat, cat, n); });
  return html;
}
function matchQuery(it, q) {
  if (!q) return true;
  const n = normAr(q);
  return normAr(it.name).includes(n) || normAr(it.cat).includes(n) || (it.barcode && normAr(it.barcode).includes(n));
}
function stockBadge(it) {
  if (it.qty <= 0) return '<span class="badge out dot">نفدت الكمية</span>';
  if (it.qty < LOW_STOCK) return `<span class="badge low dot">منخفض: ${it.qty}</span>`;
  return `<span class="badge ok dot">متوفر: ${it.qty}</span>`;
}

function renderStock() {
  $('#stockChips').innerHTML = chipsHTML(stockUI.filter, 'stock-filter', true);
  const f = stockUI.filter;
  const list = state.items.filter(it =>
    matchQuery(it, stockUI.q) &&
    (f === 'all' || (f === 'low' && it.qty > 0 && it.qty < LOW_STOCK) || (f === 'out' && it.qty <= 0) || f === 'cat:' + it.cat)
  ).sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
  const units = list.reduce((s, i) => s + i.qty, 0);
  $('#stockCount').textContent = `${list.length} صنف • ${units} قطعة`;
  $('#stockList').innerHTML = list.length ? list.map((x, i) => {
    const p = sell(x.price), c = base(x.cost);
    const margin = x.price > 0 ? Math.round(((x.price - x.cost) / x.price) * 100) : 0;
    return `
    <article class="stock-card" style="--i:${Math.min(i, 12)}">
      ${thumb(x)}
      <div class="stock-main">
        <div class="stock-title"><h3>${esc(x.name)}</h3>${stockBadge(x)}</div>
        <div class="stock-meta"><span class="badge">${esc(x.cat)}</span>
          <span class="badge ok">ربح ${margin}%</span>
          ${x.barcode ? `<span class="barcode-tag">▌${esc(x.barcode)}</span>` : ''}</div>
        <div class="stock-prices">
          <div><span>سعر البيع</span><strong>${p.main}</strong>${p.sub ? `<small>${p.sub}</small>` : ''}</div>
          <div><span>سعر التكلفة</span><strong>${c.main}</strong>${c.sub ? `<small>${c.sub}</small>` : ''}</div>
        </div>
        <div class="stock-foot">
          <div class="stepper">
            <button type="button" data-action="adjust" data-id="${esc(x.id)}" data-delta="1" aria-label="زيادة">${ICON.plus}</button>
            <span class="qty">${x.qty}</span>
            <button type="button" data-action="adjust" data-id="${esc(x.id)}" data-delta="-1" ${x.qty <= 0 ? 'disabled' : ''} aria-label="إنقاص">${ICON.minus}</button>
          </div>
          <div class="actions">
            <button type="button" class="icon-btn" data-action="edit-product" data-id="${esc(x.id)}" aria-label="تعديل">${ICON.edit}</button>
            <button type="button" class="icon-btn danger" data-action="delete-product" data-id="${esc(x.id)}" aria-label="حذف">${ICON.trash}</button>
          </div>
        </div>
      </div>
    </article>`;
  }).join('') : `<div class="list-empty"><span class="e-emoji">📦</span>${state.items.length ? 'لا توجد نتائج مطابقة.' : 'لا توجد قطع مضافة.'}</div>`;
}

function adjustQty(id, delta) {
  const it = findItem(id);
  if (!it) return;
  it.qty = Math.max(0, it.qty + delta);
  clampCart();
  vibrate();
  commit();
}

function clampCart() {
  state.cart.forEach(c => { const it = findItem(c.id); if (it && c.qty > it.qty) c.qty = it.qty; });
  state.cart = state.cart.filter(c => c.qty > 0 && findItem(c.id));
}

/* ---------- نموذج المنتج (إضافة / تعديل) ---------- */
function openProductForm(id, presetBarcode, draft) {
  const it = id != null ? findItem(id) : null;
  const v0 = draft || (it ? { name: it.name, cat: it.cat, cost: it.cost, price: it.price, qty: it.qty, barcode: it.barcode, img: it.img }
    : { name: '', cat: 'ملابس', cost: '', price: '', qty: '', barcode: presetBarcode || '', img: '' });
  let img = v0.img || '';
  const cats = Array.from(new Set(DEFAULT_CATS.concat(state.items.map(i => i.cat))));
  openSheet(`
    <div class="sheet-title"><h3>${it ? 'تعديل القطعة' : 'إضافة قطعة جديدة'}</h3></div>
    <p class="sheet-sub">الأسعار تُحفظ بالدولار وتُحوَّل لليرة تلقائياً.</p>
    <form id="pForm" class="form-stack" autocomplete="off" novalidate>
      <div class="img-picker">
        <div id="pThumb">${thumb({ name: v0.name || '؟', cat: v0.cat, img })}</div>
        <div class="btns">
          <button type="button" class="btn btn-ghost btn-sm" id="pCam">${ICON.camera} التقاط صورة</button>
          <button type="button" class="btn btn-ghost btn-sm" id="pGal">${ICON.image} من المعرض</button>
          <button type="button" class="link-btn danger ${img ? '' : 'hidden'}" id="pImgDel">إزالة الصورة</button>
        </div>
      </div>
      <label class="field-label" for="pName">اسم القطعة</label>
      <input id="pName" value="${esc(v0.name)}" placeholder="مثال: فستان قطني، حذاء رياضي" />
      <label class="field-label" for="pCat">القسم</label>
      <input id="pCat" list="pCats" value="${esc(v0.cat)}" />
      <datalist id="pCats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
      <div class="grid-2">
        <div><label class="field-label" for="pCost">سعر التكلفة ($)</label>
          <input id="pCost" inputmode="decimal" value="${esc(v0.cost)}" placeholder="0.00" /></div>
        <div><label class="field-label" for="pPrice">سعر البيع ($)</label>
          <input id="pPrice" inputmode="decimal" value="${esc(v0.price)}" placeholder="0.00" /></div>
      </div>
      <div class="preview-line" id="pPrev"></div>
      <label class="field-label" for="pQty">الكمية المتوفرة</label>
      <input id="pQty" inputmode="numeric" value="${esc(v0.qty)}" placeholder="0" />
      <label class="field-label" for="pBarcode">الباركود</label>
      <div class="input-with-btn">
        <input id="pBarcode" dir="ltr" value="${esc(v0.barcode)}" placeholder="امسح أو اكتب الرقم" />
        <button type="button" class="icon-btn" id="pScan" aria-label="مسح الباركود">${ICON.scan}</button>
      </div>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-success">${it ? 'حفظ التعديلات' : 'حفظ القطعة في الجرد'}</button>
        <button type="button" class="btn btn-light" data-action="close-sheet">إلغاء</button>
      </div>
    </form>`, b => {
    const setImg = data => {
      img = data;
      $('#pThumb', b).innerHTML = thumb({ name: $('#pName', b).value || '؟', cat: $('#pCat', b).value, img });
      $('#pImgDel', b).classList.toggle('hidden', !img);
    };
    const prev = () => {
      const c = num($('#pCost', b).value), p = num($('#pPrice', b).value);
      if (!(p > 0)) { $('#pPrev', b).textContent = 'أدخل سعر البيع لمعاينة ما يعادله بالليرة السورية'; return; }
      let h = `البيع ≈ <strong>${sypH(p, invoiceRate())}</strong>`;
      if (c >= 0) h += ` • ربح القطعة <strong class="${p - c >= 0 ? 'pos' : 'neg'}">${usdH(p - c)}</strong>`;
      $('#pPrev', b).innerHTML = h;
    };
    $('#pCost', b).addEventListener('input', prev);
    $('#pPrice', b).addEventListener('input', prev);
    prev();
    $('#pCam', b).addEventListener('click', () => pickImage('#imgCamera', setImg));
    $('#pGal', b).addEventListener('click', () => pickImage('#imgGallery', setImg));
    $('#pImgDel', b).addEventListener('click', () => setImg(''));
    // مسح الباركود ثم العودة للنموذج بنفس القيم المُدخلة
    $('#pScan', b).addEventListener('click', () => {
      const keep = { name: $('#pName', b).value, cat: $('#pCat', b).value, cost: $('#pCost', b).value, price: $('#pPrice', b).value, qty: $('#pQty', b).value, barcode: $('#pBarcode', b).value, img };
      openScanner(code => openProductForm(id, null, Object.assign(keep, { barcode: code })), () => openProductForm(id, null, keep));
    });

    $('#pForm', b).addEventListener('submit', e => {
      e.preventDefault();
      const name = $('#pName', b).value.trim();
      const cat = $('#pCat', b).value.trim() || 'ملابس';
      const cost = num($('#pCost', b).value);
      const price = num($('#pPrice', b).value);
      const qty = parseInt(num($('#pQty', b).value), 10);
      const barcode = $('#pBarcode', b).value.trim();
      if (!name) return flagInvalid($('#pName', b), 'يرجى إدخال اسم القطعة');
      if (isNaN(cost) || cost < 0) return flagInvalid($('#pCost', b), 'يرجى إدخال سعر تكلفة صحيح');
      if (isNaN(price) || price < 0) return flagInvalid($('#pPrice', b), 'يرجى إدخال سعر بيع صحيح');
      if (isNaN(qty) || qty < 0) return flagInvalid($('#pQty', b), 'يرجى إدخال كمية صحيحة');
      if (barcode) {
        const dup = findByBarcode(barcode);
        if (dup && (!it || String(dup.id) !== String(it.id))) return flagInvalid($('#pBarcode', b), `الباركود مستخدم مسبقاً للقطعة «${dup.name}»`);
      }
      const data = { name, cat, cost: round2(cost), price: round2(price), qty, barcode, img };
      if (it) Object.assign(it, data);
      else state.items.push(Object.assign({ id: Date.now(), createdAt: Date.now() }, data));
      clampCart();
      closeSheet();
      if (persist()) { render(); toast(it ? 'تم حفظ التعديلات' : 'تمت إضافة القطعة إلى الجرد'); }
    });
  });
}

/* اختيار صورة وتصغيرها لتوفير مساحة التخزين */
function pickImage(sel, cb) {
  const input = $(sel);
  input.onchange = () => {
    const f = input.files && input.files[0];
    input.value = '';
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const im = new Image();
      im.onload = () => {
        const max = 360;
        const s = Math.min(1, max / Math.max(im.width, im.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(im.width * s); cv.height = Math.round(im.height * s);
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        cb(cv.toDataURL('image/jpeg', 0.72));
      };
      im.onerror = () => toast('تعذر قراءة الصورة', 'error');
      im.src = reader.result;
    };
    reader.readAsDataURL(f);
  };
  input.click();
}

function deleteProduct(id) {
  const it = findItem(id);
  if (!it) return;
  confirmSheet({ title: 'حذف القطعة؟', text: `سيتم حذف «${it.name}» من الجرد. لن تتأثر الفواتير السابقة.`, ok: 'حذف', danger: true }, () => {
    state.items = state.items.filter(x => x !== it);
    clampCart();
    commit();
    toast('تم حذف القطعة', 'info');
  });
}

/* =====================================================================
   المبيعات: نقطة البيع
   ===================================================================== */
const posUI = { q: '', filter: 'all' };
const cartQty = id => { const l = state.cart.find(c => String(c.id) === String(id)); return l ? l.qty : 0; };

function renderPOS() {
  $('#posChips').innerHTML = chipsHTML(posUI.filter, 'pos-filter', false);
  const list = state.items.filter(it => matchQuery(it, posUI.q) && (posUI.filter === 'all' || posUI.filter === 'cat:' + it.cat))
    .sort((a, b) => (b.qty > 0) - (a.qty > 0) || a.name.localeCompare(b.name, 'ar'));
  $('#posGrid').innerHTML = list.length ? list.map((x, i) => {
    const p = sell(x.price), inCart = cartQty(x.id);
    const off = x.qty <= 0;
    return `<button type="button" class="pos-tile ${off ? 'disabled' : ''}" style="--i:${Math.min(i, 15)}" data-action="pos-add" data-id="${esc(x.id)}">
      ${thumb(x)}
      ${inCart ? `<span class="in-cart">${inCart}</span>` : ''}
      ${off ? '<span class="badge out qty-tag">نافد</span>' : x.qty < LOW_STOCK ? `<span class="badge low qty-tag">${x.qty}</span>` : ''}
      <h4>${esc(x.name)}</h4>
      <span class="p-main">${p.main}</span>${p.sub ? `<span class="p-sub">${p.sub}</span>` : ''}
    </button>`;
  }).join('') : `<div class="list-empty" style="grid-column:1/-1"><span class="e-emoji">🔎</span>${posUI.q ? 'لا توجد قطعة بهذا الاسم أو الباركود' : 'أضف قطعاً من تبويب الجرد'}</div>`;
  renderCheckoutBar();
}

function cartTotals() {
  let count = 0, sub = 0, cost = 0;
  state.cart.forEach(c => {
    const it = findItem(c.id);
    if (!it) return;
    count += c.qty; sub += it.price * c.qty; cost += it.cost * c.qty;
  });
  const m = state.cartMeta;
  let disc = num(m.discount) || 0;
  if (m.discountType === 'pct') disc = sub * Math.min(100, Math.max(0, disc)) / 100;
  disc = round2(Math.min(Math.max(0, disc), sub));
  const total = round2(sub - disc);
  return { count, sub: round2(sub), disc, total, profit: round2(total - cost) };
}

function renderCheckoutBar() {
  const t = cartTotals();
  const show = currentView === 'sales' && t.count > 0;
  $('#checkoutBar').classList.toggle('hidden', !show);
  $('#cbCount').textContent = t.count;
  $('#cbUsd').innerHTML = usdH(t.total);
  $('#cbSyp').innerHTML = `${sypH(t.total, invoiceRate())}${t.disc ? ' • بعد الخصم' : ''}`;
  const badge = $('#cartBadge');
  badge.textContent = t.count > 99 ? '99+' : t.count;
  badge.classList.toggle('hidden', t.count === 0);
}

function addToCart(id, qty = 1) {
  const it = findItem(id);
  if (!it) return false;
  if (it.qty <= 0) { toast('الكمية غير متوفرة في المخزون', 'warn'); return false; }
  const line = state.cart.find(c => String(c.id) === String(id));
  const cur = line ? line.qty : 0;
  if (cur + qty > it.qty) { toast(`المتوفر من «${it.name}» ${it.qty} فقط`, 'warn'); return false; }
  if (line) line.qty += qty; else state.cart.push({ id: it.id, qty });
  persist();
  renderPOS();
  if (sheetName === 'cart') renderCartSheet();
  vibrate(15);
  const tile = $(`.pos-tile[data-id="${CSS.escape(String(id))}"]`);
  if (tile) { tile.classList.remove('flash'); void tile.offsetWidth; tile.classList.add('flash'); }
  ['#cartBadge', '#cbCount'].forEach(s => { const el = $(s); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); });
  toast(`أُضيفت «${it.name}» إلى الفاتورة`, 'success', { label: 'الفاتورة', run: openCart }, 'cart-add');
  return true;
}

function changeLine(id, delta) {
  const line = state.cart.find(c => String(c.id) === String(id));
  const it = findItem(id);
  if (!line || !it) return;
  const next = line.qty + delta;
  if (next > it.qty) return toast('لا توجد كمية إضافية في المخزون', 'warn');
  if (next <= 0) state.cart = state.cart.filter(c => c !== line); else line.qty = next;
  vibrate();
  persist();
  renderPOS();
  if (!state.cart.length) { closeSheet(); return; }
  renderCartSheet();
}

/* البحث / الماسح في نقطة البيع: رقم باركود مطابق يضيف مباشرة */
function handlePosCode(code) {
  const it = findByBarcode(code);
  if (it) {
    beep();
    if (addToCart(it.id)) { $('#posSearch').value = ''; posUI.q = ''; renderPOS(); }
    return true;
  }
  return false;
}

function openCart() {
  if (!state.cart.length) return toast('الفاتورة فارغة، أضف قطعاً أولاً', 'info');
  openSheet('<div id="cartWrap"></div>', () => renderCartSheet(), { name: 'cart' });
}

function totalsHTML() {
  const t = cartTotals(), r = invoiceRate();
  return `
      <div class="t-row"><span>عدد القطع</span><strong>${t.count}</strong></div>
      <div class="t-row"><span>المجموع قبل الخصم</span><strong>${usdH(t.sub)}</strong></div>
      <div class="t-row"><span>الخصم</span><strong>${t.disc ? '- ' + usdH(t.disc) : '—'}</strong></div>
      <div class="t-row"><span>ربح الفاتورة</span><strong style="color:#6ee7b7">${usdH(t.profit)}</strong></div>
      <div class="t-grand">
        <span>الإجمالي المطلوب</span>
        <strong class="t-usd">${usdH(t.total)}</strong>
        <strong class="t-syp">${sypH(t.total, r)}</strong>
        <span class="t-rate">بسعر الفواتير: 1$ = ${rateH(r)} ل.س</span>
      </div>`;
}

function renderCartSheet() {
  const wrap = $('#cartWrap');
  if (!wrap) return;
  const m = state.cartMeta;
  wrap.innerHTML = `
    <div class="sheet-title"><h3>الفاتورة الحالية</h3>
      <button type="button" class="link-btn danger" id="cClear">إفراغ</button></div>
    <div class="cart-lines">
      ${state.cart.map(c => {
        const it = findItem(c.id);
        if (!it) return '';
        return `<div class="cart-line">
          ${thumb(it, 'sm')}
          <div style="min-width:0"><h5>${esc(it.name)}</h5>
            <div class="line-sub">${usdH(it.price)} × ${c.qty}</div>
            <div class="line-total">${sell(it.price * c.qty).main}</div></div>
          <div class="cart-line-side">
            <div class="stepper">
              <button type="button" data-line="${esc(it.id)}" data-d="1" ${c.qty >= it.qty ? 'disabled' : ''}>${ICON.plus}</button>
              <span class="qty">${c.qty}</span>
              <button type="button" data-line="${esc(it.id)}" data-d="-1">${ICON.minus}</button>
            </div>
          </div>
        </div>`;
      }).join('')}
    </div>

    <label class="field-label" for="cDisc">الخصم</label>
    <div class="discount-row">
      <input id="cDisc" inputmode="decimal" placeholder="0" value="${m.discount ? esc(m.discount) : ''}" />
      <div class="mini-seg">
        <button type="button" data-dt="usd" class="${m.discountType === 'usd' ? 'active' : ''}">$</button>
        <button type="button" data-dt="pct" class="${m.discountType === 'pct' ? 'active' : ''}">%</button>
      </div>
    </div>

    <label class="field-label" for="cCust">اسم الزبون</label>
    <input id="cCust" placeholder="مطلوب في البيع الآجل" value="${esc(m.customer)}" />

    <label class="field-label">طريقة الدفع</label>
    <div class="choice-group">
      <button type="button" class="choice ${m.payType === 'cash' ? 'active' : ''}" data-pay="cash">💵 نقدي<small>دفع فوري</small></button>
      <button type="button" class="choice ${m.payType === 'debt' ? 'active' : ''}" data-pay="debt">📒 آجل<small>دين على الزبون</small></button>
    </div>

    <div class="totals-box" id="cTotals">${totalsHTML()}</div>

    <div class="sheet-actions">
      <button type="button" class="btn btn-success" id="cIssue">${ICON.receipt} إصدار الفاتورة</button>
    </div>`;

  $$('[data-line]', wrap).forEach(b => b.addEventListener('click', () => changeLine(b.dataset.line, Number(b.dataset.d))));
  $('#cClear', wrap).addEventListener('click', () => {
    state.cart = []; state.cartMeta.discount = 0; persist(); closeSheet(); renderPOS(); toast('تم إفراغ الفاتورة', 'info');
  });
  const disc = $('#cDisc', wrap);
  const refreshTotals = () => { $('#cTotals', wrap).innerHTML = totalsHTML(); renderCheckoutBar(); };
  disc.addEventListener('input', () => { state.cartMeta.discount = num(disc.value) || 0; persist(); refreshTotals(); });
  disc.addEventListener('keydown', e => { if (e.key === 'Enter') disc.blur(); });
  $$('[data-dt]', wrap).forEach(b => b.addEventListener('click', () => {
    state.cartMeta.discount = num(disc.value) || 0;
    state.cartMeta.discountType = b.dataset.dt; persist();
    $$('[data-dt]', wrap).forEach(x => x.classList.toggle('active', x === b));
    refreshTotals();
  }));
  $('#cCust', wrap).addEventListener('input', e => { state.cartMeta.customer = e.target.value; persist(); });
  $$('[data-pay]', wrap).forEach(b => b.addEventListener('click', () => {
    state.cartMeta.payType = b.dataset.pay;
    $$('[data-pay]', wrap).forEach(x => x.classList.toggle('active', x === b));
    persist();
  }));
  $('#cIssue', wrap).addEventListener('click', () => {
    state.cartMeta.discount = num(disc.value) || 0;
    issueInvoice();
  });
}

function issueInvoice() {
  const m = state.cartMeta;
  const customer = String(m.customer || '').trim();
  if (m.payType === 'debt' && !customer) return flagInvalid($('#cCust'), 'اكتب اسم الزبون للبيع الآجل');
  for (const c of state.cart) {
    const it = findItem(c.id);
    if (!it || it.qty < c.qty) return toast(`الكمية غير متوفرة في المخزون: ${it ? it.name : ''}`, 'error');
  }
  const t = cartTotals();
  if (t.count <= 0) return;
  const now = Date.now();
  const rate = invoiceRate();
  const bRate = baseRate();
  const invId = newId();
  state.invoiceSeq = (state.invoiceSeq || 1000) + 1;
  const lines = state.cart.map(c => {
    const it = findItem(c.id);
    return { itemId: it.id, name: it.name, qty: c.qty, price: it.price, cost: it.cost, barcode: it.barcode || '' };
  });
  const inv = {
    id: invId, no: state.invoiceSeq, date: now, customer, type: m.payType,
    lines, subtotal: t.sub, discount: t.disc, total: t.total, profit: t.profit,
    rate, baseRate: bRate
  };
  // خصم المخزون + تسجيل المبيعات (بنفس صيغة السجل الأصلي)، مع توزيع الخصم على البنود
  lines.forEach((l, i) => {
    const it = findItem(l.itemId);
    it.qty -= l.qty;
    const lineSub = l.price * l.qty;
    const share = t.sub > 0 ? t.disc * (lineSub / t.sub) : 0;
    const total = round2(lineSub - share);
    state.sales.unshift({
      id: invId + i + 1, itemId: l.itemId, itemName: l.name, qty: l.qty,
      total, profit: round2(total - l.cost * l.qty),
      type: m.payType, customer, invoiceId: invId, invoiceNo: inv.no, date: now, rate
    });
  });
  if (m.payType === 'debt') {
    state.debts.unshift({ id: invId + 500, person: customer, dir: 'receivable', amount: t.total, note: `فاتورة #${inv.no}`, invoiceId: invId, date: now });
  }
  state.invoices.unshift(inv);
  state.cart = [];
  state.cartMeta = Object.assign(defaultState().cartMeta, { discountType: m.discountType });
  commit();
  beep();
  toast(`تم إصدار الفاتورة #${inv.no} وخصم الكميات من المخزون`, 'success');
  openInvoice(invId);   // تحل مكان نافذة السلة
}

/* =====================================================================
   الفواتير وسجل المبيعات
   ===================================================================== */
const invUI = { tab: 'invoices', q: '' };
function renderInvoices() {
  $$('#invSeg button').forEach(b => b.classList.toggle('active', b.dataset.tab === invUI.tab));
  $('#invoiceList').classList.toggle('hidden', invUI.tab !== 'invoices');
  $('#salesList').classList.toggle('hidden', invUI.tab !== 'sales');
  const q = normAr(invUI.q);

  const invs = state.invoices.filter(v => !q || String(v.no).includes(q) || normAr(v.customer).includes(q) || v.lines.some(l => normAr(l.name).includes(q)));
  let lastDay = '';
  $('#invoiceList').innerHTML = invs.length ? invs.map(v => {
    const day = dateT(v.date, false);
    const head = day !== lastDay ? `<div class="day-head">${esc(day)}</div>` : '';
    lastDay = day;
    const mm = money(v.total, v.rate);
    const items = v.lines.reduce((s, l) => s + l.qty, 0);
    return `${head}<button type="button" class="row-item" data-action="open-invoice" data-id="${esc(v.id)}">
      <span class="row-ico ${v.type === 'debt' ? 'amber' : 'green'}">${ICON.receipt}</span>
      <span class="row-main"><span class="row-title">فاتورة <bdi>#${v.no}</bdi> ${v.type === 'debt' ? `<span class="badge low">آجل: ${esc(v.customer)}</span>` : '<span class="badge ok">نقدي</span>'}</span>
        <span class="row-sub">${items} قطعة • ${esc(v.lines.map(l => l.name).join('، '))}</span></span>
      <span class="row-amount">${mm.main}${mm.sub ? `<small>${mm.sub}</small>` : ''}</span>
    </button>`;
  }).join('') : `<div class="list-empty"><span class="e-emoji">🧾</span>${state.invoices.length ? 'لا توجد نتائج' : 'لا توجد فواتير بعد. ابدأ البيع من تبويب المبيعات.'}</div>`;

  const sales = state.sales.filter(s => !q || normAr(s.itemName).includes(q) || normAr(s.customer).includes(q) || String(s.invoiceNo || '').includes(q));
  $('#salesList').innerHTML = sales.length ? sales.map(s => {
    const mm = money(num(s.total) || 0, s.rate || invoiceRate());
    const pm = base(num(s.profit) || 0);
    return `<div class="row-item">
      <span class="row-main"><span class="row-title">${esc(s.itemName)} × <bdi>${esc(s.qty)}</bdi>
        <span class="badge ${s.type === 'debt' ? 'low' : 'ok'}">${s.type === 'debt' ? 'آجل: ' + esc(s.customer) : 'نقدي'}</span></span>
        <span class="row-sub pos">ربح العملية: ${pm.main}${s.invoiceNo ? ` • #${s.invoiceNo}` : ''}${s.date ? ' • ' + esc(dateT(s.date)) : ''}</span></span>
      <span class="row-amount">${mm.main}${mm.sub ? `<small>${mm.sub}</small>` : ''}</span>
    </div>`;
  }).join('') : '<div class="list-empty"><span class="e-emoji">📈</span>لا توجد مبيعات بعد.</div>';
}

function invoiceHTML(v) {
  return `<div class="invoice-paper">
    <div class="inv-head">
      <div><h4>${esc(state.store.name)}</h4>
        <div class="inv-meta">${esc(state.store.address || '')}${state.store.phone ? ` • <bdi>${esc(state.store.phone)}</bdi>` : ''}</div></div>
      <div style="text-align:end"><div class="inv-no">#${v.no}</div><div class="inv-meta">${esc(dateT(v.date))}</div>
        <span class="stamp ${v.type === 'debt' ? 'debt' : 'paid'}">${v.type === 'debt' ? 'آجل' : 'مدفوعة'}</span></div>
    </div>
    ${v.customer ? `<div class="inv-meta" style="margin-top:8px">الزبون: <strong style="color:var(--ink)">${esc(v.customer)}</strong></div>` : ''}
    <table class="inv-table">
      <thead><tr><th>الصنف</th><th class="n">الكمية</th><th class="n">السعر</th><th class="n">المجموع</th></tr></thead>
      <tbody>${v.lines.map(l => `<tr><td>${esc(l.name)}</td><td class="n">${l.qty}</td><td class="n">${fmt(l.price)}$</td><td class="n">${fmt(l.price * l.qty)}$</td></tr>`).join('')}</tbody>
    </table>
    <div class="inv-sum"><span>المجموع</span><strong>${usdH(v.subtotal)}</strong></div>
    ${v.discount ? `<div class="inv-sum"><span>الخصم</span><strong>- ${usdH(v.discount)}</strong></div>` : ''}
    <div class="inv-grand">
      <div class="inv-sum"><span>الإجمالي بالدولار</span><strong>${usdH(v.total)}</strong></div>
      <div class="inv-sum syp"><span>الإجمالي بالليرة السورية</span><strong>${sypH(v.total, v.rate)}</strong></div>
      <div class="inv-sum" style="font-size:.72rem"><span>سعر الصرف المعتمد</span><span>1$ = ${rateH(v.rate)} ل.س</span></div>
    </div>
    <div class="inv-foot">${esc(state.store.footer || '')}</div>
  </div>`;
}

function invoiceText(v) {
  const L = [
    `🧾 ${state.store.name}`,
    `فاتورة رقم #${v.no}`,
    dateT(v.date),
    v.customer ? `الزبون: ${v.customer}` : '',
    '────────────',
    ...v.lines.map(l => `• ${l.name} × ${l.qty} = ${fmt(l.price * l.qty)}$`),
    '────────────',
    `المجموع: ${usdT(v.subtotal)}`,
    v.discount ? `الخصم: ${usdT(v.discount)}` : '',
    `الإجمالي: ${usdT(v.total)}`,
    `بالليرة السورية: ${sypT(v.total, v.rate)}`,
    `سعر الصرف: 1$ = ${fmt(v.rate)} ل.س`,
    v.type === 'debt' ? 'طريقة الدفع: آجل' : 'طريقة الدفع: نقدي',
    state.store.footer || ''
  ];
  return L.filter(Boolean).join('\n');
}

function openInvoice(id) {
  const v = state.invoices.find(x => String(x.id) === String(id));
  if (!v) return;
  openSheet(`
    ${invoiceHTML(v)}
    <div class="btn-grid" style="margin-top:12px">
      <button type="button" class="btn btn-primary" id="iPrint">${ICON.print} طباعة</button>
      <button type="button" class="btn btn-ghost" id="iShare">${ICON.share} مشاركة</button>
      <button type="button" class="btn btn-wa" id="iWa">${ICON.wa} واتساب</button>
      <button type="button" class="btn btn-light" id="iCopy">${ICON.copy} نسخ النص</button>
    </div>
    <button type="button" class="btn btn-light btn-block" style="margin-top:8px" data-action="close-sheet">إغلاق</button>
    <button type="button" class="link-btn danger" style="display:block;margin:6px auto 0" id="iVoid">إلغاء الفاتورة وإرجاع الكميات</button>
  `, b => {
    $('#iPrint', b).addEventListener('click', () => printInvoice(v));
    $('#iShare', b).addEventListener('click', () => shareText(invoiceText(v), `فاتورة #${v.no}`));
    $('#iWa', b).addEventListener('click', () => openExternal(`https://wa.me/?text=${encodeURIComponent(invoiceText(v))}`));
    $('#iCopy', b).addEventListener('click', () => copyText(invoiceText(v)));
    $('#iVoid', b).addEventListener('click', () => voidInvoice(v));
  });
}

function printInvoice(v) {
  $('#printArea').innerHTML = invoiceHTML(v);
  try {
    window.print();
  } catch (e) {
    toast('الطباعة غير مدعومة هنا، استخدم المشاركة', 'warn');
  }
}

function voidInvoice(v) {
  confirmSheet({ title: `إلغاء الفاتورة #${v.no}؟`, text: 'ستُعاد الكميات إلى المخزون وتُحذف المبيعات والدين المرتبط بها.', ok: 'إلغاء الفاتورة', danger: true }, () => {
    v.lines.forEach(l => { const it = findItem(l.itemId); if (it) it.qty += l.qty; });
    state.sales = state.sales.filter(s => String(s.invoiceId) !== String(v.id));
    state.debts = state.debts.filter(d => String(d.invoiceId) !== String(v.id));
    state.invoices = state.invoices.filter(x => x !== v);
    commit();
    toast(`تم إلغاء الفاتورة #${v.no}`, 'info');
  });
}

/* مشاركة: إضافة Capacitor Share إن وُجدت ← Web Share ← نسخ */
async function shareText(text, title) {
  const cap = window.Capacitor && window.Capacitor.Plugins;
  try {
    if (cap && cap.Share) { await cap.Share.share({ title, text, dialogTitle: title }); return; }
    if (navigator.share) { await navigator.share({ title, text }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  copyText(text);
}
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); }
    else {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    toast('تم النسخ إلى الحافظة');
  } catch (e) { toast('تعذر النسخ', 'error'); }
}
function openExternal(url) {
  const a = document.createElement('a');
  a.href = url; a.target = '_blank'; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
}

/* =====================================================================
   المصاريف والديون
   ===================================================================== */
function renderFinance() {
  $('#expenseList').innerHTML = state.expenses.length ? state.expenses.map(e => {
    const mm = base(num(e.amount) || 0);
    return `<div class="row-item">
      <span class="row-main"><span class="row-title">${esc(e.title)}</span>${e.date ? `<span class="row-sub">${esc(dateT(e.date))}</span>` : ''}</span>
      <span class="row-amount neg">${mm.main}${mm.sub ? `<small>${mm.sub}</small>` : ''}</span>
      <button type="button" class="icon-btn danger" data-action="del-expense" data-id="${esc(e.id)}" aria-label="حذف">${ICON.trash}</button>
    </div>`;
  }).join('') : '<div class="empty-line">لا توجد مصاريف مسجلة.</div>';

  const recv = state.debts.filter(d => d.dir === 'receivable').reduce((s, d) => s + (num(d.amount) || 0), 0);
  const pay = state.debts.filter(d => d.dir === 'payable').reduce((s, d) => s + (num(d.amount) || 0), 0);
  $('#debtRecvSum').innerHTML = base(recv).main;
  $('#debtPaySum').innerHTML = base(pay).main;

  $('#debtList').innerHTML = state.debts.length ? state.debts.map(d => {
    const mm = base(num(d.amount) || 0);
    const isR = d.dir === 'receivable';
    return `<div class="row-item">
      <span class="row-ico ${isR ? 'green' : 'amber'}">${isR ? ICON.up : ICON.down}</span>
      <span class="row-main"><span class="row-title">${esc(d.person)} <span class="badge ${isR ? 'ok' : 'out'}">${isR ? 'لنا' : 'علينا'}</span></span>
        <span class="row-sub">${esc(d.note || '')}${d.date ? (d.note ? ' • ' : '') + esc(dateT(d.date, false)) : ''}</span></span>
      <span class="row-amount">${mm.main}${mm.sub ? `<small>${mm.sub}</small>` : ''}</span>
      <button type="button" class="btn btn-ghost btn-sm" data-action="settle-debt" data-id="${esc(d.id)}">تسديد</button>
    </div>`;
  }).join('') : '<div class="empty-line">لا توجد ديون مسجلة.</div>';
}

/* =====================================================================
   سعر الصرف
   ===================================================================== */
function renderRateBar() {
  const b = baseRate(), inv = invoiceRate(), diff = round2(inv - b);
  const pct = b ? (diff / b) * 100 : 0;
  $('#rateBase').innerHTML = rateH(b);
  $('#rateInvoice').innerHTML = rateH(inv);
  $('#rateDiff').innerHTML = `${diff > 0 ? '+' : ''}<bdi>${fmt(diff)}</bdi> <small style="font-size:.68rem;opacity:.75">(${diff > 0 ? '+' : ''}${fmt(pct, 1)}%)</small>`;
  $('#rateDiff').className = diff > 0 ? 'up' : diff < 0 ? 'down' : '';
  const k = baseKind();
  const badge = $('#rateBadge');
  badge.textContent = { manual: 'يدوي', auto: 'تلقائي', default: 'افتراضي' }[k];
  badge.className = 'rate-badge ' + (k === 'manual' ? '' : k);
}

function openRateSheet(focus = 'base') {
  const r = state.rate;
  const k = baseKind();
  openSheet(`
    <div class="sheet-title"><h3>سعر الصرف</h3></div>
    <p class="sheet-sub">الأسعار محفوظة بالدولار، وأي تعديل هنا يحدّث كل الأسعار بالليرة فوراً.</p>

    <div class="rate-diff-box">
      <span>فرق السعر (الفواتير − الأساسي)</span>
      <strong id="rsDiff">—</strong>
    </div>

    <div class="rate-panel">
      <h4>سعر الصرف الأساسي <span class="rate-badge ${k === 'manual' ? '' : k}">${{ manual: 'يدوي', auto: 'تلقائي', default: 'افتراضي' }[k]}</span></h4>
      <p>${r.auto ? `آخر سعر من الإنترنت: <bdi>${fmt(r.auto)}</bdi> ل.س • ${esc(dateT(r.autoAt))}${r.source ? ' • ' + esc(r.source) : ''}` : 'لم يُجلب سعر من الإنترنت بعد.'}</p>
      <div class="rate-input">
        <span class="affix ltr">1 $ =</span>
        <input id="rsBase" inputmode="decimal" value="${fmt(baseRate())}" autocomplete="off" />
        <span class="affix">ل.س</span>
      </div>
      <div class="btn-grid" style="margin-top:8px">
        <button type="button" class="btn btn-primary btn-sm" id="rsSaveBase">حفظ السعر الأساسي</button>
        <button type="button" class="btn btn-ghost btn-sm" id="rsFetch">تحديث من الإنترنت</button>
      </div>
      ${r.manual ? '<button type="button" class="link-btn" id="rsAuto">إلغاء اليدوي واعتماد السعر التلقائي</button>' : ''}
    </div>

    <div class="rate-panel">
      <h4>سعر الفواتير</h4>
      <p>السعر الذي تُحسب به الفواتير والأسعار بالليرة للزبون.</p>
      <div class="mini-seg" style="margin-bottom:8px">
        <button type="button" data-im="markup" class="${r.invoiceMode !== 'fixed' ? 'active' : ''}" style="flex:1">الأساسي + نسبة</button>
        <button type="button" data-im="fixed" class="${r.invoiceMode === 'fixed' ? 'active' : ''}" style="flex:1">سعر ثابت</button>
      </div>
      <div id="rsMarkupBox" class="${r.invoiceMode === 'fixed' ? 'hidden' : ''}">
        <div class="rate-input">
          <span class="affix">هامش</span>
          <input id="rsMarkup" inputmode="decimal" value="${fmt(num(r.invoiceMarkup) || 0)}" autocomplete="off" />
          <span class="affix">%</span>
        </div>
      </div>
      <div id="rsFixedBox" class="${r.invoiceMode === 'fixed' ? '' : 'hidden'}">
        <div class="rate-input">
          <span class="affix ltr">1 $ =</span>
          <input id="rsFixed" inputmode="decimal" value="${fmt(invoiceRate())}" autocomplete="off" />
          <span class="affix">ل.س</span>
        </div>
      </div>
      <p id="rsInvPrev" style="margin-top:8px"></p>
      <button type="button" class="btn btn-primary btn-sm btn-block" id="rsSaveInv">حفظ سعر الفواتير</button>
    </div>

    <div class="rate-panel">
      <h4>وحدة الليرة السورية</h4>
      <p>بعد حذف صفرين من الليرة: يُقسم السعر على 100 أو يُضرب بـ 100 تلقائياً.</p>
      <div class="mini-seg">
        <button type="button" data-scale="old" class="${r.scale === 'old' ? 'active' : ''}" style="flex:1">الليرة القديمة</button>
        <button type="button" data-scale="new" class="${r.scale === 'new' ? 'active' : ''}" style="flex:1">الليرة الجديدة</button>
      </div>
    </div>
  `, b => {
    let mode = r.invoiceMode === 'fixed' ? 'fixed' : 'markup';
    const baseIn = $('#rsBase', b), mk = $('#rsMarkup', b), fx = $('#rsFixed', b);
    const calc = () => {
      const bv = num(baseIn.value) > 0 ? num(baseIn.value) : baseRate();
      const iv = mode === 'fixed' ? (num(fx.value) > 0 ? num(fx.value) : invoiceRate()) : round2(bv * (1 + (num(mk.value) || 0) / 100));
      const d = round2(iv - bv);
      $('#rsDiff', b).innerHTML = `${d > 0 ? '+' : ''}<bdi>${fmt(d)}</bdi> ل.س (${d > 0 ? '+' : ''}${fmt(bv ? d / bv * 100 : 0, 1)}%)`;
      $('#rsInvPrev', b).innerHTML = `سعر الفواتير: 1$ = <strong>${rateH(iv)}</strong> ل.س • منتج بـ 10$ = <strong>${fmt(Math.round(10 * iv), 0)}</strong> ل.س`;
    };
    [baseIn, mk, fx].forEach(i => { i.addEventListener('input', calc); i.addEventListener('focus', () => i.select()); });
    calc();
    $('#rsSaveBase', b).addEventListener('click', () => {
      const v = num(baseIn.value);
      if (!(v > 0)) return flagInvalid(baseIn, 'أدخل سعر صرف صحيحاً');
      state.rate.manual = round2(v);
      commit();
      toast(`تم حفظ السعر الأساسي: 1$ = ${fmt(v)} ل.س`);
      openRateSheet();
    });
    $('#rsFetch', b).addEventListener('click', async () => {
      $('#rsFetch', b).disabled = true;
      await fetchRate(true);
      if (sheetName === 'rate') openRateSheet();
    });
    const auto = $('#rsAuto', b);
    if (auto) auto.addEventListener('click', () => {
      state.rate.manual = null; commit();
      toast(state.rate.auto ? 'تم اعتماد السعر التلقائي' : 'لا يوجد سعر تلقائي بعد، سيُستخدم الافتراضي', 'info');
      openRateSheet();
      if (!state.rate.auto) fetchRate(true);
    });
    $$('[data-im]', b).forEach(btn => btn.addEventListener('click', () => {
      mode = btn.dataset.im;
      $$('[data-im]', b).forEach(x => x.classList.toggle('active', x === btn));
      $('#rsMarkupBox', b).classList.toggle('hidden', mode === 'fixed');
      $('#rsFixedBox', b).classList.toggle('hidden', mode !== 'fixed');
      calc();
    }));
    $('#rsSaveInv', b).addEventListener('click', () => {
      if (mode === 'fixed') {
        const v = num(fx.value);
        if (!(v > 0)) return flagInvalid(fx, 'أدخل سعر الفواتير');
        state.rate.invoiceMode = 'fixed'; state.rate.invoiceFixed = round2(v);
      } else {
        const p = num(mk.value);
        if (isNaN(p) || p < -50 || p > 200) return flagInvalid(mk, 'أدخل نسبة بين -50% و 200%');
        state.rate.invoiceMode = 'markup'; state.rate.invoiceMarkup = round2(p);
      }
      commit();
      toast(`تم حفظ سعر الفواتير: 1$ = ${fmt(invoiceRate())} ل.س`);
      openRateSheet();
    });
    $$('[data-scale]', b).forEach(btn => btn.addEventListener('click', () => { setScale(btn.dataset.scale); openRateSheet(); }));
    if (focus === 'base') setTimeout(() => { /* لا نفتح لوحة المفاتيح تلقائياً */ }, 0);
  }, { name: 'rate' });
}

function setScale(scale) {
  if (scale === state.rate.scale) return;
  const f = scale === 'new' ? 0.01 : 100;
  const r = state.rate;
  r.scale = scale;
  if (r.manual) r.manual = round2(r.manual * f);
  if (r.invoiceFixed) r.invoiceFixed = round2(r.invoiceFixed * f);
  if (r.raw) r.auto = round2(normalizeFetched(r.raw)); else if (r.auto) r.auto = round2(r.auto * f);
  commit();
  toast(scale === 'new' ? 'تم التحويل إلى الليرة الجديدة' : 'تم التحويل إلى الليرة القديمة');
}

async function fetchJSON(url) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const t = setTimeout(() => ctrl && ctrl.abort(), FETCH_TIMEOUT);
  try {
    const res = await fetch(url, { signal: ctrl ? ctrl.signal : undefined, cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    return await res.json();
  } finally { clearTimeout(t); }
}

let fetching = false;
/* loud=false عند فتح التطبيق: أي فشل يُتجاهل بصمت تام */
async function fetchRate(loud = false) {
  if (fetching) return;
  if (navigator.onLine === false) { if (loud) toast('لا يوجد اتصال بالإنترنت', 'warn'); return; }
  fetching = true;
  try {
    for (const src of RATE_SOURCES) {
      try {
        const v = Number(src.pick(await fetchJSON(src.url)));
        if (v > 0 && isFinite(v)) {
          state.rate.raw = v;
          state.rate.auto = round2(normalizeFetched(v));
          state.rate.autoAt = Date.now();
          state.rate.source = src.name;
          commit();
          if (loud) toast(state.rate.manual ? `السعر من الإنترنت ${fmt(state.rate.auto)} ل.س (اليدوي ما زال معتمداً)` : `تم التحديث: 1$ = ${fmt(state.rate.auto)} ل.س`, state.rate.manual ? 'info' : 'success');
          return;
        }
      } catch (e) { /* صمت والانتقال للمصدر التالي */ }
    }
    if (loud) toast('تعذر جلب السعر، يمكنك إدخاله يدوياً', 'warn');
  } finally { fetching = false; }
}

/* =====================================================================
   ماسح الباركود بالكاميرا
   (BarcodeDetector المدمج إن وُجد، وإلا مكتبة ZXing المحلية في vendor/)
   ===================================================================== */
let scanStop = null;
function loadZXing() {
  if (window.ZXing) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'vendor/zxing.min.js';
    s.onload = () => res(); s.onerror = () => rej(new Error('zxing'));
    document.head.appendChild(s);
  });
}

function openScanner(onCode, onCancel) {
  let done = false;
  openSheet(`
    <div class="sheet-title"><h3>مسح الباركود</h3></div>
    <div class="scanner"><video id="scVideo" playsinline muted autoplay></video><div class="scan-frame"></div><div class="scan-line"></div></div>
    <p class="scan-status" id="scStatus">جارٍ تشغيل الكاميرا...</p>
    <label class="field-label" for="scManual">أو اكتب الرقم يدوياً</label>
    <div class="input-with-btn">
      <input id="scManual" dir="ltr" inputmode="numeric" placeholder="1234567890123" />
      <button type="button" class="icon-btn" id="scOk" aria-label="تأكيد">✓</button>
    </div>
    <div class="sheet-actions"><button type="button" class="btn btn-light" data-action="close-sheet">إغلاق</button></div>
  `, async b => {
    const video = $('#scVideo', b), status = $('#scStatus', b);
    const finish = code => {
      if (done || !code) return;
      done = true;
      beep(); vibrate(40);
      stopScanner();
      sheetOnClose = null;
      onCode(String(code).trim());              // قد يفتح نافذة جديدة مكان الماسح
      if (sheetName === 'scanner') closeSheet();
    };
    $('#scOk', b).addEventListener('click', () => finish($('#scManual', b).value.trim()));
    $('#scManual', b).addEventListener('keydown', e => { if (e.key === 'Enter') finish(e.target.value.trim()); });

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      status.textContent = 'الكاميرا غير متاحة على هذا الجهاز، اكتب الرقم يدوياً.';
      return;
    }
    try {
      if ('BarcodeDetector' in window) {
        let formats = ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code', 'itf', 'codabar'];
        try { const sup = await window.BarcodeDetector.getSupportedFormats(); if (sup && sup.length) formats = formats.filter(f => sup.includes(f)); } catch (e) { /* */ }
        if (!formats.length) throw new Error('no-formats');
        const detector = new window.BarcodeDetector({ formats });
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        video.srcObject = stream;
        await video.play().catch(() => {});
        status.textContent = 'وجّه الكاميرا نحو الباركود';
        let raf = 0, alive = true;
        const tick = async () => {
          if (!alive) return;
          try {
            if (video.readyState >= 2) {
              const codes = await detector.detect(video);
              if (codes && codes.length) return finish(codes[0].rawValue);
            }
          } catch (e) { /* */ }
          raf = setTimeout(tick, 180);
        };
        tick();
        scanStop = () => { alive = false; clearTimeout(raf); stream.getTracks().forEach(t => t.stop()); };
      } else {
        await loadZXing();
        const reader = new window.ZXing.BrowserMultiFormatReader();
        scanStop = () => { try { reader.reset(); } catch (e) { /* */ } };
        status.textContent = 'وجّه الكاميرا نحو الباركود';
        await reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, video, (result) => {
          if (result) finish(result.getText());
        });
      }
    } catch (e) {
      const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      status.textContent = denied ? 'لم يُسمح باستخدام الكاميرا. فعّل الإذن من إعدادات التطبيق أو اكتب الرقم يدوياً.' : 'تعذر تشغيل الكاميرا، اكتب الرقم يدوياً.';
    }
  }, { name: 'scanner', onClose: () => { stopScanner(); if (!done && onCancel) onCancel(); } });
}
function stopScanner() { if (scanStop) { const f = scanStop; scanStop = null; f(); } }

/* =====================================================================
   الإعدادات والنسخ الاحتياطي
   ===================================================================== */
function openSettings() {
  const s = state.store;
  openSheet(`
    <div class="sheet-title"><h3>الإعدادات</h3></div>
    <div class="settings-group">
      <h4>بيانات المتجر (تظهر على الفاتورة)</h4>
      <div class="form-stack">
        <input id="stName" value="${esc(s.name)}" placeholder="اسم المتجر" maxlength="40" />
        <input id="stPhone" value="${esc(s.phone)}" placeholder="رقم الهاتف" inputmode="tel" dir="ltr" />
        <input id="stAddr" value="${esc(s.address)}" placeholder="العنوان" />
        <input id="stFoot" value="${esc(s.footer)}" placeholder="رسالة أسفل الفاتورة" />
        <button type="button" class="btn btn-primary btn-sm" id="stSave">حفظ البيانات</button>
      </div>
    </div>
    <div class="settings-group">
      <h4>سعر الصرف</h4>
      <button type="button" class="btn btn-ghost btn-block btn-sm" id="stRate">فتح إعدادات سعر الصرف</button>
    </div>
    <div class="settings-group">
      <h4>النسخ الاحتياطي</h4>
      <div class="btn-grid">
        <button type="button" class="btn btn-primary btn-sm" id="stExport">تصدير نسخة</button>
        <button type="button" class="btn btn-ghost btn-sm" id="stImport">استيراد نسخة</button>
      </div>
      <button type="button" class="link-btn" id="stCopy">نسخ البيانات كنص (JSON)</button>
    </div>
    <div class="settings-group">
      <h4>منطقة الخطر</h4>
      <button type="button" class="btn btn-danger-soft btn-block btn-sm" id="stReset">مسح جميع البيانات</button>
    </div>
    <p class="app-version">إدارة المتجر • الإصدار 2.0 • البيانات محفوظة على هذا الجهاز فقط</p>
  `, b => {
    $('#stSave', b).addEventListener('click', () => {
      state.store.name = $('#stName', b).value.trim() || 'إدارة المتجر';
      state.store.phone = $('#stPhone', b).value.trim();
      state.store.address = $('#stAddr', b).value.trim();
      state.store.footer = $('#stFoot', b).value.trim();
      commit(); toast('تم حفظ بيانات المتجر');
    });
    $('#stRate', b).addEventListener('click', () => openRateSheet());
    $('#stExport', b).addEventListener('click', exportData);
    $('#stImport', b).addEventListener('click', () => $('#importFile').click());
    $('#stCopy', b).addEventListener('click', () => copyText(JSON.stringify(state)));
    $('#stReset', b).addEventListener('click', () => confirmSheet({ title: 'مسح جميع البيانات؟', text: 'سيتم حذف الجرد والمبيعات والفواتير والمصاريف والديون. ننصح بتصدير نسخة احتياطية أولاً.', ok: 'مسح الكل', danger: true }, () => {
      const keep = { rate: state.rate, store: state.store, display: state.display };
      state = normalize(Object.assign(defaultState(), { items: [] }, keep));
      commit(); toast('تم مسح البيانات', 'info');
    }));
  }, { name: 'settings' });
}

async function exportData() {
  const json = JSON.stringify(state, null, 2);
  const name = `store-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const cap = window.Capacitor && window.Capacitor.Plugins;
  try {
    // داخل تطبيق Capacitor (إن كانت إضافتا Filesystem و Share مثبتتين)
    if (cap && cap.Filesystem && cap.Share) {
      const w = await cap.Filesystem.writeFile({ path: name, data: json, directory: 'CACHE', encoding: 'utf8' });
      await cap.Share.share({ title: name, url: w.uri, dialogTitle: 'حفظ النسخة الاحتياطية' });
      return;
    }
    const blob = new Blob([json], { type: 'application/json' });
    if (typeof File !== 'undefined' && navigator.canShare) {
      const file = new File([blob], name, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    toast('تم تصدير النسخة الاحتياطية', 'success', { label: 'نسخ كنص', run: () => copyText(json) });
  } catch (e) {
    if (e && e.name === 'AbortError') return;
    copyText(json);
  }
}

function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    const data = safeParse(reader.result);
    if (!data || !Array.isArray(data.items)) return toast('ملف النسخة غير صالح', 'error');
    confirmSheet({ title: 'استيراد النسخة الاحتياطية؟', text: `سيتم استبدال البيانات الحالية (${data.items.length} صنف، ${(data.sales || []).length} عملية بيع).`, ok: 'استيراد' }, () => {
      state = normalize(data);
      commit();
      toast('تم استيراد البيانات بنجاح');
    });
  };
  reader.readAsText(file);
}

/* =====================================================================
   الرسم الكامل
   ===================================================================== */
function render() {
  $('#storeNameEl').textContent = state.store.name || 'إدارة المتجر';
  $$('[data-action="set-display"]').forEach(b => {
    const on = b.dataset.display === state.display;
    b.classList.toggle('active', on); b.setAttribute('aria-checked', on);
  });
  $$('#periodSeg button').forEach(b => b.classList.toggle('active', b.dataset.period === period));
  renderRateBar();
  renderHome();
  renderStock();
  renderPOS();
  renderInvoices();
  renderFinance();
  if (sheetName === 'cart') renderCartSheet();
}

/* =====================================================================
   الأحداث
   ===================================================================== */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const id = el.dataset.id;
  switch (el.dataset.action) {
    case 'go': switchTab(el.dataset.view); break;
    case 'set-display': state.display = el.dataset.display; vibrate(); commit(); break;
    case 'open-rate': openRateSheet(); break;
    case 'open-settings': openSettings(); break;
    case 'close-sheet': closeSheet(); break;
    case 'set-period': period = el.dataset.period; render(); break;
    case 'stock-filter': stockUI.filter = el.dataset.val; renderStock(); break;
    case 'pos-filter': posUI.filter = el.dataset.val; renderPOS(); break;
    case 'new-product': openProductForm(null); break;
    case 'edit-product': openProductForm(id); break;
    case 'delete-product': deleteProduct(id); break;
    case 'adjust': adjustQty(id, Number(el.dataset.delta)); break;
    case 'pos-add': addToCart(id); break;
    case 'open-cart': openCart(); break;
    case 'inv-tab': invUI.tab = el.dataset.tab; renderInvoices(); break;
    case 'open-invoice': openInvoice(id); break;
    case 'scan':
      openScanner(code => {
        if (el.dataset.target === 'pos') {
          if (!handlePosCode(code)) {
            toast(`لا توجد قطعة بالباركود ${code}`, 'warn', { label: 'إضافتها', run: () => openProductForm(null, code) });
          }
        } else {
          const it = findByBarcode(code);
          if (it) { $('#stockSearch').value = code; stockUI.q = code; renderStock(); toast(`تم العثور على «${it.name}»`); }
          else toast(`باركود جديد ${code}`, 'info', { label: 'إضافة قطعة', run: () => openProductForm(null, code) });
        }
      });
      break;
    case 'del-expense':
      state.expenses = state.expenses.filter(x => String(x.id) !== String(id)); commit(); toast('تم حذف المصروف', 'info'); break;
    case 'settle-debt': {
      const d = state.debts.find(x => String(x.id) === String(id));
      if (!d) break;
      confirmSheet({ title: 'تسديد الدين؟', text: `${d.person}: ${moneyText(num(d.amount) || 0, baseRate())}`, ok: 'تم التسديد' }, () => {
        state.debts = state.debts.filter(x => x !== d); commit(); toast('تم تسديد الدين');
      });
      break;
    }
  }
});

/* البحث في الجرد */
$('#stockSearch').addEventListener('input', e => { stockUI.q = e.target.value; renderStock(); });
/* البحث في نقطة البيع + دعم قارئ الباركود الخارجي (يكتب الرقم ثم Enter) */
$('#posSearch').addEventListener('input', e => { posUI.q = e.target.value; renderPOS(); });
$('#posSearch').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const q = e.target.value.trim();
  if (!q) return;
  if (handlePosCode(q)) return;
  const list = state.items.filter(it => matchQuery(it, q) && it.qty > 0);
  if (list.length === 1) { addToCart(list[0].id); e.target.value = ''; posUI.q = ''; renderPOS(); }
});
$('#invSearch').addEventListener('input', e => { invUI.q = e.target.value; renderInvoices(); });

$('#expAmount').addEventListener('input', e => {
  const v = num(e.target.value);
  $('#expPreview').innerHTML = v > 0 ? `≈ <strong>${sypH(v, baseRate())}</strong> بالسعر الأساسي` : '';
});
$('#expenseForm').addEventListener('submit', e => {
  e.preventDefault();
  const t = $('#expTitle'), a = $('#expAmount');
  const amount = num(a.value);
  if (!t.value.trim()) return flagInvalid(t, 'أدخل بند المصروف');
  if (!(amount > 0)) return flagInvalid(a, 'أدخل المبلغ');
  state.expenses.unshift({ id: Date.now(), title: t.value.trim(), amount: round2(amount), date: Date.now() });
  t.value = a.value = ''; $('#expPreview').innerHTML = '';
  commit(); toast('تم تسجيل المصروف');
});
$('#debtForm').addEventListener('submit', e => {
  e.preventDefault();
  const p = $('#debtPerson'), a = $('#debtAmt');
  const amount = num(a.value);
  if (!p.value.trim()) return flagInvalid(p, 'أدخل الاسم');
  if (!(amount > 0)) return flagInvalid(a, 'أدخل المبلغ');
  state.debts.unshift({ id: Date.now(), person: p.value.trim(), dir: $('#debtDir').value, amount: round2(amount), date: Date.now() });
  p.value = a.value = '';
  commit(); toast('تمت إضافة الدين');
});
$('#importFile').addEventListener('change', e => {
  const f = e.target.files && e.target.files[0];
  if (f) importData(f);
  e.target.value = '';
});

window.addEventListener('online', () => fetchRate(false));
window.addEventListener('afterprint', () => { $('#printArea').innerHTML = ''; });

/* =====================================================================
   التشغيل
   ===================================================================== */
render();
persist();
fetchRate(false); // محاولة جلب السعر عند الفتح، وأي خطأ يُتجاهل بصمت
