'use strict';

// ============ Константы ============
const CATEGORIES = [
  { id: 'food',        label: 'Еда',                  icon: '🍜' },
  { id: 'shopping',    label: 'Шоппинг',              icon: '🛍' },
  { id: 'attractions', label: 'Достопримечательности', icon: '⛩' },
  { id: 'transport',   label: 'Транспорт',            icon: '🚆' }
];
const CAT_BY_ID = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));

const STORAGE = {
  settings: 'trip.settings',
  expenses: 'trip.expenses'
};

const DEFAULT_SETTINGS = {
  tripDays: 11,
  tripStartDate: '2026-06-07',
  jpyRate: 3.5,
  categoryBudgets: {
    food: 220000,
    shopping: 165000,
    attractions: 110000,
    transport: 55000
  },
  version: 2
};

// ============ State ============
function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE.settings);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    const merged = { ...DEFAULT_SETTINGS, ...parsed, categoryBudgets: { ...DEFAULT_SETTINGS.categoryBudgets, ...(parsed.categoryBudgets || {}) } };
    delete merged.dailyBudget; // больше не хранится — вычисляется
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
function saveSettingsRaw(s) {
  localStorage.setItem(STORAGE.settings, JSON.stringify(s));
}
function loadExpenses() {
  try {
    const raw = localStorage.getItem(STORAGE.expenses);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}
function saveExpensesRaw(arr) {
  localStorage.setItem(STORAGE.expenses, JSON.stringify(arr));
}

let state = {
  settings: loadSettings(),
  expenses: loadExpenses()
};

// ============ Helpers ============
function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

function parseLocalDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function computeDayIndex(dateStr, startStr) {
  const d = parseLocalDate(dateStr);
  const s = parseLocalDate(startStr);
  const diff = Math.round((d - s) / 86400000);
  return diff + 1;
}

function getTodayDayIndex() {
  return computeDayIndex(todayISO(), state.settings.tripStartDate);
}

function convertToKzt(amount, currency) {
  if (currency === 'KZT') return Math.round(amount);
  if (currency === 'JPY') return Math.round(amount * state.settings.jpyRate);
  return Math.round(amount);
}

function formatKzt(n) {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(Math.round(n));
  return sign + abs.toLocaleString('ru-RU') + ' ₸';
}
function formatJpy(n) {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(Math.round(n));
  return sign + abs.toLocaleString('ru-RU') + ' ¥';
}
function kztToJpy(kzt) {
  const r = state.settings.jpyRate;
  if (!r || r <= 0) return 0;
  return kzt / r;
}
function formatBoth(kzt) {
  return `${formatKzt(kzt)} · ${formatJpy(kztToJpy(kzt))}`;
}

function uid() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
}

// ============ Aggregations ============
function getSpentByCategory(catId) {
  return state.expenses
    .filter(e => e.category === catId)
    .reduce((s, e) => s + e.amountKzt, 0);
}
function getRemainingByCategory(catId) {
  return (state.settings.categoryBudgets[catId] || 0) - getSpentByCategory(catId);
}
function getSpentByDay(dayIdx) {
  return state.expenses
    .filter(e => e.dayIndex === dayIdx)
    .reduce((s, e) => s + e.amountKzt, 0);
}
function getFoodSpentByDay(dayIdx) {
  return state.expenses
    .filter(e => e.dayIndex === dayIdx && e.category === 'food')
    .reduce((s, e) => s + e.amountKzt, 0);
}
function getSpentToday() {
  const idx = getTodayDayIndex();
  if (idx < 1 || idx > state.settings.tripDays) return 0;
  return getFoodSpentByDay(idx);
}
function getDailyBudget() {
  const days = state.settings.tripDays;
  if (days <= 0) return 0;
  return (state.settings.categoryBudgets.food || 0) / days;
}
function getRemainingToday() {
  return getDailyBudget() - getSpentToday();
}
function getSpentTotal() {
  return state.expenses.reduce((s, e) => s + e.amountKzt, 0);
}
function getTotalBudget() {
  const cb = state.settings.categoryBudgets || {};
  return CATEGORIES.reduce((s, c) => s + (Number(cb[c.id]) || 0), 0);
}
function getRemainingTotal() {
  return getTotalBudget() - getSpentTotal();
}

function dateForDayIndex(dayIdx) {
  const start = parseLocalDate(state.settings.tripStartDate);
  const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + dayIdx - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}
function formatDateShort(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y.slice(2)}`;
}
const WEEKDAYS = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
function weekdayShort(iso) {
  return WEEKDAYS[parseLocalDate(iso).getDay()];
}

// ============ Mutations ============
function saveSettings(patch) {
  const oldStart = state.settings.tripStartDate;
  state.settings = { ...state.settings, ...patch, categoryBudgets: { ...state.settings.categoryBudgets, ...(patch.categoryBudgets || {}) } };
  saveSettingsRaw(state.settings);

  if (patch.tripStartDate && patch.tripStartDate !== oldStart) {
    state.expenses = state.expenses.map(e => ({
      ...e,
      dayIndex: computeDayIndex(e.date, state.settings.tripStartDate)
    }));
    saveExpensesRaw(state.expenses);
  }
  renderAll();
}

function addExpense({ name, amount, currency, category, date }) {
  const amt = Number(amount);
  if (!name || !name.trim()) throw new Error('Введите название');
  if (!Number.isFinite(amt) || amt <= 0) throw new Error('Сумма должна быть > 0');
  if (!CAT_BY_ID[category]) throw new Error('Выберите категорию');
  if (!date) throw new Error('Выберите дату');

  const expense = {
    id: uid(),
    name: name.trim(),
    amountKzt: convertToKzt(amt, currency),
    originalAmount: amt,
    originalCurrency: currency,
    category,
    date,
    dayIndex: computeDayIndex(date, state.settings.tripStartDate),
    createdAt: new Date().toISOString()
  };
  state.expenses.push(expense);
  saveExpensesRaw(state.expenses);
  renderAll();
}

function showConfirm({ title, text, okText = 'Удалить', icon = '⚠️' }) {
  return new Promise((resolve) => {
    const modal = document.getElementById('confirm-modal');
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-text').textContent = text;
    document.getElementById('confirm-icon').textContent = icon;
    document.getElementById('confirm-ok').textContent = okText;

    const okBtn = document.getElementById('confirm-ok');
    const cancelBtn = document.getElementById('confirm-cancel');
    const backdrop = modal.querySelector('[data-confirm-close]');

    const close = (result) => {
      modal.classList.remove('open');
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      backdrop.removeEventListener('click', onCancel);
      document.removeEventListener('keydown', onKey);
      resolve(result);
    };
    const onOk = () => close(true);
    const onCancel = () => close(false);
    const onKey = (e) => {
      if (e.key === 'Escape') onCancel();
      if (e.key === 'Enter') onOk();
    };

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    backdrop.addEventListener('click', onCancel);
    document.addEventListener('keydown', onKey);

    modal.classList.add('open');
  });
}

async function deleteExpense(id) {
  const exp = state.expenses.find(e => e.id === id);
  if (!exp) return;
  const ok = await showConfirm({
    title: 'Удалить расход?',
    text: `«${exp.name}» — ${formatKzt(exp.amountKzt)}`,
    okText: 'Удалить',
    icon: '🗑'
  });
  if (!ok) return;
  state.expenses = state.expenses.filter(e => e.id !== id);
  saveExpensesRaw(state.expenses);
  renderAll();
}

async function resetAllData() {
  const ok1 = await showConfirm({
    title: 'Сбросить все данные?',
    text: 'Удалятся все расходы и настройки вернутся к значениям по умолчанию.',
    okText: 'Продолжить',
    icon: '⚠️'
  });
  if (!ok1) return;
  const ok2 = await showConfirm({
    title: 'Точно сбросить?',
    text: 'Это действие нельзя отменить. Все записи о расходах будут потеряны навсегда.',
    okText: 'Да, сбросить',
    icon: '🗑'
  });
  if (!ok2) return;
  localStorage.removeItem(STORAGE.settings);
  localStorage.removeItem(STORAGE.expenses);
  state.settings = loadSettings();
  state.expenses = [];
  renderAll();
}

// ============ Render ============
function pickColor(spent, budget) {
  if (budget <= 0) return 'green';
  const pct = spent / budget;
  if (pct >= 0.9) return 'red';
  if (pct >= 0.6) return 'yellow';
  return 'green';
}

function renderDashboard() {
  const todayIdx = getTodayDayIndex();
  const { tripDays } = state.settings;
  const dailyBudget = getDailyBudget();
  const hero = document.getElementById('hero');
  const heroAmount = document.getElementById('hero-amount');
  const heroAmountAlt = document.getElementById('hero-amount-alt');
  const heroLabel = document.getElementById('hero-label');
  const heroSub = document.getElementById('hero-subtitle');

  if (todayIdx < 1) {
    hero.style.display = 'none';
  } else if (todayIdx > tripDays) {
    hero.style.display = '';
    heroLabel.textContent = 'Поездка завершилась';
    heroAmount.textContent = formatKzt(getRemainingTotal());
    heroAmountAlt.textContent = formatJpy(kztToJpy(getRemainingTotal()));
    heroAmount.className = 'hero-amount';
    heroSub.textContent = `Длилась ${tripDays} дн.`;
  } else {
    hero.style.display = '';
    const remaining = getRemainingToday();
    const spent = getSpentToday();
    heroLabel.textContent = 'Остаток на еду сегодня 🍜';
    heroAmount.textContent = formatKzt(remaining);
    heroAmountAlt.textContent = formatJpy(kztToJpy(remaining));
    heroAmount.className = 'hero-amount ' + pickColor(spent, dailyBudget);
    heroSub.textContent = `День ${todayIdx} из ${tripDays} · потрачено ${formatKzt(spent)}`;
  }

  document.getElementById('total-remaining').textContent = formatBoth(getRemainingTotal());
  document.getElementById('total-spent').textContent = formatBoth(getSpentTotal());
  document.getElementById('total-budget').textContent = formatBoth(getTotalBudget());
  document.getElementById('total-daily').textContent = formatBoth(dailyBudget);

  // Категории
  const bars = document.getElementById('category-bars');
  bars.innerHTML = '';
  for (const cat of CATEGORIES) {
    const spent = getSpentByCategory(cat.id);
    const budget = state.settings.categoryBudgets[cat.id] || 0;
    const pct = budget > 0 ? Math.min(100, (spent / budget) * 100) : 0;
    const color = pickColor(spent, budget);
    const remaining = budget - spent;
    const div = document.createElement('div');
    div.className = 'cat-bar';
    div.innerHTML = `
      <div class="cat-bar-head">
        <span class="cat-bar-name">${cat.icon} ${cat.label}</span>
        <span class="cat-bar-meta">${formatKzt(spent)} / ${formatKzt(budget)}</span>
      </div>
      <div class="cat-bar-track">
        <div class="cat-bar-fill ${color}" style="width:${pct}%"></div>
      </div>
      <div class="cat-bar-meta" style="margin-top:4px">Остаток: ${formatKzt(remaining)} · ${formatJpy(kztToJpy(remaining))}</div>
    `;
    bars.appendChild(div);
  }

  // Последние 3 расхода
  const recent = document.getElementById('recent-list');
  const last3 = [...state.expenses].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);
  if (last3.length === 0) {
    recent.innerHTML = '<div class="empty-state">Пока ничего не добавлено</div>';
  } else {
    recent.innerHTML = '';
    for (const e of last3) recent.appendChild(buildExpenseEl(e, false));
  }
}

function buildExpenseEl(e, withDelete = true) {
  const cat = CAT_BY_ID[e.category] || { icon: '•', label: '—' };
  const div = document.createElement('div');
  div.className = 'expense-item';
  const original = e.originalCurrency === 'JPY'
    ? `<div class="expense-original">${formatJpy(e.originalAmount)}</div>`
    : '';
  div.innerHTML = `
    <div class="expense-icon">${cat.icon}</div>
    <div class="expense-info">
      <div class="expense-name">${escapeHtml(e.name)}</div>
      <div class="expense-meta">${cat.label} · ${e.date}</div>
    </div>
    <div class="expense-amount">
      ${formatKzt(e.amountKzt)}
      ${original}
    </div>
  `;
  if (withDelete) {
    const btn = document.createElement('button');
    btn.className = 'expense-delete';
    btn.setAttribute('aria-label', 'Удалить');
    btn.textContent = '×';
    btn.addEventListener('click', () => deleteExpense(e.id));
    div.appendChild(btn);
  }
  return div;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function renderExpenseList() {
  const root = document.getElementById('expense-list');
  if (state.expenses.length === 0) {
    root.innerHTML = '<div class="empty-state">Пока ничего не добавлено</div>';
    return;
  }
  const sorted = [...state.expenses].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const groups = new Map();
  for (const e of sorted) {
    const key = e.dayIndex;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  const sortedKeys = [...groups.keys()].sort((a, b) => b - a);
  root.innerHTML = '';
  for (const dayIdx of sortedKeys) {
    const items = groups.get(dayIdx);
    const grp = document.createElement('div');
    grp.className = 'day-group';
    let title;
    if (dayIdx < 1) title = `До поездки · ${items[0].date}`;
    else if (dayIdx > state.settings.tripDays) title = `После поездки · ${items[0].date}`;
    else title = `День ${dayIdx} · ${items[0].date}`;
    const sum = items.reduce((s, e) => s + e.amountKzt, 0);
    grp.innerHTML = `<div class="day-group-title">${title} — ${formatKzt(sum)}</div>`;
    for (const e of items) grp.appendChild(buildExpenseEl(e, true));
    root.appendChild(grp);
  }
}

function renderSettings() {
  const s = state.settings;
  document.getElementById('set-start').value = s.tripStartDate;
  document.getElementById('set-days').value = s.tripDays;
  document.getElementById('set-rate').value = s.jpyRate;
  document.getElementById('set-food').value = s.categoryBudgets.food;
  document.getElementById('set-shopping').value = s.categoryBudgets.shopping;
  document.getElementById('set-attractions').value = s.categoryBudgets.attractions;
  document.getElementById('set-transport').value = s.categoryBudgets.transport;
  const sumEl = document.getElementById('set-sum');
  if (sumEl) sumEl.textContent = `${formatKzt(getTotalBudget())} · ${formatJpy(kztToJpy(getTotalBudget()))} (≈ ${formatKzt(getDailyBudget())}/день)`;
}

function renderDays() {
  const root = document.getElementById('days-list');
  if (!root) return;
  const { tripDays } = state.settings;
  const dailyBudget = getDailyBudget();
  const todayIdx = getTodayDayIndex();
  root.innerHTML = '';

  for (let dayIdx = 1; dayIdx <= tripDays; dayIdx++) {
    const dateIso = dateForDayIndex(dayIdx);
    const dayExpenses = state.expenses
      .filter(e => e.dayIndex === dayIdx)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const spentTotal = dayExpenses.reduce((s, e) => s + e.amountKzt, 0);
    const foodSpent = getFoodSpentByDay(dayIdx);
    const remaining = dailyBudget - foodSpent;
    const color = pickColor(foodSpent, dailyBudget);
    const isToday = dayIdx === todayIdx;

    const block = document.createElement('div');
    block.className = 'day-block' + (isToday ? ' day-today' : '');
    block.innerHTML = `
      <div class="day-block-head">
        <div>
          <div class="day-block-title">День ${dayIdx} · ${formatDateShort(dateIso)} <span class="day-wd">${weekdayShort(dateIso)}</span>${isToday ? ' <span class="day-badge">сегодня</span>' : ''}</div>
          <div class="day-block-sub">Потрачено: ${formatKzt(spentTotal)} · 🍜 ${formatKzt(foodSpent)}</div>
        </div>
        <div class="day-block-remaining ${color}">
          <div>${formatKzt(remaining)}</div>
          <div class="day-block-jpy">${formatJpy(kztToJpy(remaining))}</div>
        </div>
      </div>
      <div class="day-block-body"></div>
    `;
    const body = block.querySelector('.day-block-body');
    if (dayExpenses.length === 0) {
      body.innerHTML = '<div class="empty-state-sm">Расходов нет</div>';
    } else {
      for (const e of dayExpenses) body.appendChild(buildExpenseEl(e, true));
    }
    root.appendChild(block);
  }
}

function renderAll() {
  renderDashboard();
  renderExpenseList();
  renderDays();
  renderSettings();
}

// ============ Modal & Add Form ============
let selectedCategory = 'food';

function buildCategoryGrid() {
  const grid = document.getElementById('cat-grid');
  grid.innerHTML = '';
  for (const cat of CATEGORIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cat-btn' + (cat.id === selectedCategory ? ' active' : '');
    btn.dataset.cat = cat.id;
    btn.innerHTML = `<span class="cat-btn-icon">${cat.icon}</span><span>${cat.label}</span>`;
    btn.addEventListener('click', () => {
      selectedCategory = cat.id;
      grid.querySelectorAll('.cat-btn').forEach(b => b.classList.toggle('active', b.dataset.cat === selectedCategory));
    });
    grid.appendChild(btn);
  }
}

function updateConvertHint() {
  const amount = Number(document.getElementById('add-amount').value || 0);
  const currency = document.querySelector('input[name=currency]:checked').value;
  const hint = document.getElementById('convert-hint');
  if (amount > 0) {
    if (currency === 'JPY') {
      hint.textContent = `≈ ${formatKzt(amount * state.settings.jpyRate)} (курс ${state.settings.jpyRate})`;
    } else {
      hint.textContent = `≈ ${formatJpy(amount / state.settings.jpyRate)}`;
    }
  } else {
    hint.textContent = '';
  }
}

function openAddModal() {
  document.getElementById('add-name').value = '';
  document.getElementById('add-amount').value = '';
  document.getElementById('add-date').value = todayISO();
  document.querySelector('input[name=currency][value=KZT]').checked = true;
  selectedCategory = 'food';
  buildCategoryGrid();
  updateConvertHint();
  document.getElementById('modal').classList.add('open');
  setTimeout(() => document.getElementById('add-name').focus(), 50);
}
function closeAddModal() {
  document.getElementById('modal').classList.remove('open');
}

// ============ Events ============
function switchView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('view-active', v.id === `view-${name}`));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('tab-active', t.dataset.view === name));
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function initEventListeners() {
  // Табы
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => switchView(tab.dataset.view));
  });

  // FAB и кнопка в шапке
  document.getElementById('fab').addEventListener('click', openAddModal);
  document.getElementById('header-add').addEventListener('click', openAddModal);

  // Modal close
  document.querySelectorAll('[data-close]').forEach(el => {
    el.addEventListener('click', closeAddModal);
  });

  // Currency / amount → hint
  document.querySelectorAll('input[name=currency]').forEach(r => r.addEventListener('change', updateConvertHint));
  document.getElementById('add-amount').addEventListener('input', updateConvertHint);

  // Add form
  document.getElementById('add-form').addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      addExpense({
        name: document.getElementById('add-name').value,
        amount: document.getElementById('add-amount').value,
        currency: document.querySelector('input[name=currency]:checked').value,
        category: selectedCategory,
        date: document.getElementById('add-date').value
      });
      closeAddModal();
    } catch (err) {
      alert(err.message);
    }
  });

  // Settings form
  document.getElementById('settings-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const patch = {
      tripStartDate: document.getElementById('set-start').value,
      tripDays: Number(document.getElementById('set-days').value),
      jpyRate: Number(document.getElementById('set-rate').value),
      categoryBudgets: {
        food: Number(document.getElementById('set-food').value),
        shopping: Number(document.getElementById('set-shopping').value),
        attractions: Number(document.getElementById('set-attractions').value),
        transport: Number(document.getElementById('set-transport').value)
      }
    };
    if (!patch.tripStartDate || patch.tripDays < 1 || patch.jpyRate <= 0) {
      alert('Проверьте значения настроек');
      return;
    }
    saveSettings(patch);
    alert('Сохранено');
    switchView('dashboard');
  });

  // Live-обновление "Итого" в настройках при вводе бюджетов
  ['set-food', 'set-shopping', 'set-attractions', 'set-transport', 'set-days', 'set-rate'].forEach(id => {
    document.getElementById(id).addEventListener('input', () => {
      const draft = {
        food: Number(document.getElementById('set-food').value) || 0,
        shopping: Number(document.getElementById('set-shopping').value) || 0,
        attractions: Number(document.getElementById('set-attractions').value) || 0,
        transport: Number(document.getElementById('set-transport').value) || 0
      };
      const total = Object.values(draft).reduce((s, v) => s + v, 0);
      const days = Number(document.getElementById('set-days').value) || 1;
      const rate = Number(document.getElementById('set-rate').value) || state.settings.jpyRate;
      const daily = total / days;
      const totalJpy = rate > 0 ? total / rate : 0;
      const dailyJpy = rate > 0 ? daily / rate : 0;
      document.getElementById('set-sum').textContent =
        `${formatKzt(total)} · ${formatJpy(totalJpy)} (≈ ${formatKzt(daily)} · ${formatJpy(dailyJpy)}/день)`;
    });
  });

  // Reset
  document.getElementById('btn-reset').addEventListener('click', resetAllData);

  // Закрытие модалки на Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAddModal();
  });
}

// ============ SW ============
function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./service-worker.js').catch(err => console.warn('SW registration failed', err));
    });
  }
}

// ============ Init ============
function init() {
  // Сохраняем дефолты при первом запуске, если их ещё нет
  if (!localStorage.getItem(STORAGE.settings)) {
    saveSettingsRaw(state.settings);
  }
  initEventListeners();
  renderAll();
  registerServiceWorker();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
