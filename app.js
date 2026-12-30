const CATEGORIES = ['Food', 'Groceries', 'Transport', 'Bills', 'Shopping', 'Entertainment', 'Health', 'Travel', 'Other'];
const CURRENCY = '₹';
const STORAGE_KEY = 'expenses-v1';
const PALETTE = ['#0f766e', '#f59e0b', '#6366f1', '#ef4444', '#10b981', '#ec4899', '#3b82f6', '#84cc16', '#94a3b8'];

const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, '0');
const sum = arr => arr.reduce((t, e) => t + e.amount, 0);
const monthKey = iso => iso.slice(0, 7);
const money = n => CURRENCY + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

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

let expenses = loadExpenses();
let selectedCategory = null;
const charts = {};

if (window.Chart) {
  Chart.defaults.color = matchMedia('(prefers-color-scheme: dark)').matches ? '#c9d6d0' : '#4b5563';
}

function loadExpenses() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch { return []; }
}
function saveExpenses() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(expenses));
}

/* ---------- Entry form ---------- */

function renderPills() {
  const wrap = $('pills');
  wrap.innerHTML = '';
  CATEGORIES.forEach(cat => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pill' + (cat === selectedCategory ? ' selected' : '');
    b.textContent = cat;
    b.onclick = () => {
      selectedCategory = cat;
      renderPills();
      updateSubmit();
    };
    wrap.appendChild(b);
  });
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
  saveExpenses();

  $('amount').value = '';
  selectedCategory = null;
  renderPills();
  updateSubmit();
  refresh();
  $('amount').focus();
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
    const dt = document.createElement('small');
    dt.textContent = formatDate(x.date);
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
      saveExpenses();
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

  // Month view: totals per month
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

  // Category split for the selected month
  const inMonth = expenses.filter(e => monthKey(e.date) === chosen);
  draw('categoryPie', {
    type: 'doughnut',
    data: {
      labels: CATEGORIES,
      datasets: [{
        data: CATEGORIES.map(c => sum(inMonth.filter(e => e.category === c))),
        backgroundColor: PALETTE
      }]
    },
    options: { plugins: { legend: { position: 'bottom' } } }
  });

  // Category view: each category stacked across months
  draw('categoryStack', {
    type: 'bar',
    data: {
      labels: months.map(monthLabel),
      datasets: CATEGORIES.map((c, i) => ({
        label: c,
        backgroundColor: PALETTE[i],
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
  const payload = { app: 'expenses', version: 1, exportedAt: new Date().toISOString(), expenses };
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

    const valid = incoming.filter(isValidExpense);
    const existing = new Set(expenses.map(x => x.id));
    let added = 0;
    valid.forEach(x => {
      if (existing.has(x.id)) return;
      existing.add(x.id);
      expenses.push({
        id: x.id,
        amount: Number(x.amount),
        category: x.category,
        date: x.date,
        createdAt: x.createdAt || 0
      });
      added++;
    });

    saveExpenses();
    refresh();
    alert(`Imported ${added} expenses. ${valid.length - added} were already on this device.`);
  } catch (err) {
    alert('Import failed: ' + err.message);
  }
};

function isValidExpense(x) {
  return x && typeof x.id === 'string'
    && Number(x.amount) > 0
    && typeof x.category === 'string'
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