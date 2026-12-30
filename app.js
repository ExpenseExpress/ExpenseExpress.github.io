const DEFAULT_CATEGORIES = ['Food', 'Groceries', 'Transport', 'Bills', 'Shopping', 'Entertainment', 'Health', 'Travel', 'Other'];
const FALLBACK = 'Other';
const MAX_NAME_LENGTH = 20;
const CURRENCY = '₹';
const EXPENSES_KEY = 'expenses-v1';
const CATEGORIES_KEY = 'expense-categories-v1';
const PALETTE = ['#0f766e', '#f59e0b', '#6366f1', '#ef4444', '#10b981', '#ec4899', '#3b82f6', '#84cc16', '#94a3b8', '#a855f7', '#14b8a6', '#f97316'];

const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, '0');
const sum = arr => arr.reduce((t, e) => t + e.amount, 0);
const monthKey = iso => iso.slice(0, 7);
const money = n => CURRENCY + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const colorFor = i => PALETTE[i % PALETTE.length];

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function formatDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
function monthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
}

function loadExpenses() {
  try { return JSON.parse(localStorage.getItem(EXPENSES_KEY)) || []; }
  catch { return []; }
}
function loadCategories() {
  try {
    const saved = JSON.parse(localStorage.getItem(CATEGORIES_KEY));
    if (Array.isArray(saved) && saved.length) return saved;
  } catch {}
  return [...DEFAULT_CATEGORIES];
}
function persist() {
  localStorage.setItem(EXPENSES_KEY, JSON.stringify(expenses));
  localStorage.setItem(CATEGORIES_KEY, JSON.stringify(categories));
}

let expenses = loadExpenses();
let categories = loadCategories();
let selectedCategory = null;
const charts = {};

// Make sure the fallback exists and no expense points at a missing category
if (!categories.includes(FALLBACK)) categories.push(FALLBACK);
expenses.forEach(e => { if (!categories.includes(e.category)) categories.push(e.category); });

if (window.Chart) {
  Chart.defaults.color = matchMedia('(prefers-color-scheme: dark)').matches ? '#c9d6d0' : '#4b5563';
}

/* ---------- Category helpers ---------- */

function cleanName(raw) {
  return (raw || '').trim().slice(0, MAX_NAME_LENGTH);
}
function isTaken(name, except = null) {
  const n = name.toLowerCase();
  return categories.some(c => c !== except && c.toLowerCase() === n);
}
// Returns the existing category with the same name (ignoring case), or adds it
function resolveCategory(name) {
  const match = categories.find(c => c.toLowerCase() === name.toLowerCase());
  if (match) return match;
  categories.push(name);
  return name;
}

/* ---------- Long press ---------- */

let suppressClick = false;
function attachLongPress(el, onLong) {
  let timer = null;
  const start = () => {
    suppressClick = false;
    timer = setTimeout(() => {
      timer = null;
      suppressClick = true;
      if (navigator.vibrate) navigator.vibrate(20);
      onLong();
    }, 500);
  };
  const cancel = () => { clearTimeout(timer); timer = null; };
  el.addEventListener('pointerdown', start);
  el.addEventListener('pointerup', cancel);
  el.addEventListener('pointerleave', cancel);
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('contextmenu', e => e.preventDefault());
}

/* ---------- Bottom sheet ---------- */

function openSheet(title, actions) {
  const overlay = document.createElement('div');
  overlay.className = 'sheet';
  const box = document.createElement('div');
  box.className = 'sheet-box';

  const heading = document.createElement('p');
  heading.className = 'sheet-title';
  heading.textContent = title;
  box.appendChild(heading);

  const close = () => overlay.remove();
  actions.forEach(a => {
    const b = document.createElement('button');
    b.className = 'sheet-btn' + (a.danger ? ' danger' : '');
    b.textContent = a.label;
    b.onclick = () => { close(); a.run(); };
    box.appendChild(b);
  });

  const cancel = document.createElement('button');
  cancel.className = 'sheet-btn cancel';
  cancel.textContent = 'Cancel';
  cancel.onclick = close;
  box.appendChild(cancel);

  overlay.appendChild(box);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  document.body.appendChild(overlay);
}

function openCategoryMenu(cat) {
  if (cat === FALLBACK) {
    alert(`"${FALLBACK}" is the catch-all category and can't be edited or deleted.`);
    return;
  }
  openSheet(cat, [
    { label: 'Edit name', run: () => renameCategory(cat) },
    { label: 'Delete', danger: true, run: () => deleteCategory(cat) }
  ]);
}

function addCategory() {
  const name = cleanName(prompt('New category name'));
  if (!name) return;
  if (isTaken(name)) {
    alert(`"${name}" already exists.`);
    return;
  }
  categories.push(name);
  selectedCategory = name;
  persist();
  renderPills();
  updateSubmit();
}

function renameCategory(oldName) {
  const name = cleanName(prompt('New name', oldName));
  if (!name || name === oldName) return;
  if (isTaken(name, oldName)) {
    alert(`"${name}" already exists.`);
    return;
  }
  categories[categories.indexOf(oldName)] = name;
  expenses.forEach(e => { if (e.category === oldName) e.category = name; });
  if (selectedCategory === oldName) selectedCategory = name;
  persist();
  renderPills();
  updateSubmit();
  refresh();
}

function deleteCategory(cat) {
  const count = expenses.filter(e => e.category === cat).length;
  const msg = count
    ? `Delete "${cat}"? ${count} transaction${count > 1 ? 's' : ''} will be moved to ${FALLBACK}.`
    : `Delete "${cat}"?`;
  if (!confirm(msg)) return;

  categories = categories.filter(c => c !== cat);
  expenses.forEach(e => { if (e.category === cat) e.category = FALLBACK; });
  if (selectedCategory === cat) selectedCategory = null;
  persist();
  renderPills();
  updateSubmit();
  refresh();
}

/* ---------- Entry form ---------- */

function renderPills() {
  const wrap = $('pills');
  wrap.innerHTML = '';

  categories.forEach(cat => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pill' + (cat === selectedCategory ? ' selected' : '');
    b.textContent = cat;
    attachLongPress(b, () => openCategoryMenu(cat));
    b.onclick = () => {
      if (suppressClick) { suppressClick = false; return; }
      selectedCategory = cat;
      renderPills();
      updateSubmit();
    };
    wrap.appendChild(b);
  });

  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'pill add';
  add.textContent = '+';
  add.setAttribute('aria-label', 'Add category');
  add.onclick = addCategory;
  wrap.appendChild(add);
}

function updateSubmit() {
  const amount = parseFloat($('amount').value);
  $('submit').disabled = !(amount > 0 && selectedCategory);
}

$('amount').addEventListener('input', updateSubmit);

$('entry').addEventListener('submit', e => {
  e.preventDefault();
  const amount = Math.round(parseFloat($('amount').value) * 100) / 100;
  if (!(amount > 0) || !selectedCategory) return;

  expenses.push({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    amount,
    category: selectedCategory,
    date: todayISO(),
    createdAt: Date.now()
  });
  persist();

  $('amount').value = '';
  selectedCategory = null;
  renderPills();
  updateSubmit();
  refresh();
  $('amount').focus();
});

/* ---------- Date editor (one hidden picker, reused) ---------- */

const dateEditor = document.createElement('input');
dateEditor.type = 'date';
dateEditor.className = 'hidden-date';
dateEditor.tabIndex = -1;
document.body.appendChild(dateEditor);
let dateTargetId = null;

function openDateEditor(id, current) {
  dateTargetId = id;
  dateEditor.value = current;
  try { dateEditor.showPicker(); }
  catch { dateEditor.click(); }
}

dateEditor.addEventListener('change', () => {
  const value = dateEditor.value;
  const tx = expenses.find(e => e.id === dateTargetId);
  if (!tx || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
  tx.date = value;
  persist();
  refresh();
});

/* ---------- Transactions list ---------- */

function renderList() {
  const list = $('list');
  list.innerHTML = '';
  if (!expenses.length) {
    list.innerHTML = '<p class="empty">No expenses yet.</p>';
    return;
  }

  const sorted = [...expenses].sort((a, b) =>
    b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));

  sorted.forEach(x => {
    const row = document.createElement('div');
    row.className = 'row-item';

    const info = document.createElement('div');
    info.className = 'info';

    const cat = document.createElement('strong');
    cat.textContent = x.category;

    const dt = document.createElement('button');
    dt.className = 'date-btn';
    dt.textContent = formatDate(x.date);
    dt.setAttribute('aria-label', 'Change date');
    dt.onclick = () => openDateEditor(x.id, x.date);

    info.append(cat, dt);

    const amt = document.createElement('span');
    amt.className = 'amt';
    amt.textContent = money(x.amount);

    const del = document.createElement('button');
    del.className = 'del';
    del.textContent = '×';
    del.setAttribute('aria-label', 'Delete expense');
    del.onclick = () => {
      if (!confirm('Delete this expense?')) return;
      expenses = expenses.filter(e => e.id !== x.id);
      persist();
      refresh();
    };

    row.append(info, amt, del);
    list.appendChild(row);
  });
}

function updateSummary() {
  const thisMonth = monthKey(todayISO());
  const total = sum(expenses.filter(e => monthKey(e.date) === thisMonth));
  $('summary').textContent = `This month: ${money(total)}`;
}

/* ---------- Charts ---------- */

function draw(id, config) {
  if (charts[id]) charts[id].destroy();
  charts[id] = new Chart($(id), config);
}

function renderCharts() {
  if (!window.Chart) return;

  const months = [...new Set([...expenses.map(e => monthKey(e.date)), monthKey(todayISO())])].sort();
  const sel = $('monthSelect');
  const previous = sel.value;
  sel.innerHTML = '';
  [...months].reverse().forEach(m => sel.add(new Option(monthLabel(m), m)));
  if (months.includes(previous)) sel.value = previous;
  const chosen = sel.value;

  draw('monthChart', {
    type: 'bar',
    data: {
      labels: months.map(monthLabel),
      datasets: [{
        label: 'Total',
        data: months.map(m => sum(expenses.filter(e => monthKey(e.date) === m))),
        backgroundColor: PALETTE[0]
      }]
    },
    options: { plugins: { legend: { display: false } } }
  });

  const inMonth = expenses.filter(e => monthKey(e.date) === chosen);
  draw('categoryPie', {
    type: 'doughnut',
    data: {
      labels: categories,
      datasets: [{
        data: categories.map(c => sum(inMonth.filter(e => e.category === c))),
        backgroundColor: categories.map((_, i) => colorFor(i))
      }]
    },
    options: { plugins: { legend: { position: 'bottom' } } }
  });

  draw('categoryStack', {
    type: 'bar',
    data: {
      labels: months.map(monthLabel),
      datasets: categories.map((c, i) => ({
        label: c,
        backgroundColor: colorFor(i),
        data: months.map(m => sum(expenses.filter(e => e.category === c && monthKey(e.date) === m)))
      }))
    },
    options: { scales: { x: { stacked: true }, y: { stacked: true } } }
  });
}

$('monthSelect').addEventListener('change', renderCharts);

/* ---------- Tabs ---------- */

document.querySelectorAll('.tab').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === btn.dataset.tab));
    if (btn.dataset.tab === 'charts') renderCharts();
  };
});

/* ---------- Export / import ---------- */

$('exportBtn').onclick = () => {
  const payload = {
    app: 'expenses',
    version: 2,
    exportedAt: new Date().toISOString(),
    categories,
    expenses
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `expenses-${todayISO()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

$('importBtn').onclick = () => $('importFile').click();

$('importFile').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const incoming = Array.isArray(data) ? data : data.expenses;
    if (!Array.isArray(incoming)) throw new Error('no expenses list found in file');

    if (!Array.isArray(data) && Array.isArray(data.categories)) {
      data.categories.forEach(c => {
        const name = cleanName(c);
        if (name) resolveCategory(name);
      });
    }

    const valid = incoming.filter(isValidExpense);
    const existing = new Set(expenses.map(x => x.id));
    let added = 0;
    valid.forEach(x => {
      if (existing.has(x.id)) return;
      existing.add(x.id);
      expenses.push({
        id: x.id,
        amount: Number(x.amount),
        category: resolveCategory(cleanName(x.category)),
        date: x.date,
        createdAt: x.createdAt || 0
      });
      added++;
    });

    persist();
    renderPills();
    updateSubmit();
    refresh();
    alert(`Imported ${added} expenses. ${valid.length - added} were already on this device.`);
  } catch (err) {
    alert('Import failed: ' + err.message);
  }
};

function isValidExpense(x) {
  return x && typeof x.id === 'string'
    && Number(x.amount) > 0
    && typeof x.category === 'string' && cleanName(x.category) !== ''
    && /^\d{4}-\d{2}-\d{2}$/.test(x.date);
}

/* ---------- Init ---------- */

function refresh() {
  renderList();
  updateSummary();
  if ($('charts').classList.contains('active')) renderCharts();
}

renderPills();
updateSubmit();
refresh();

if (new URLSearchParams(location.search).has('add')) $('amount').focus();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js');
}