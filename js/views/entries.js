import { h, append } from '../dom.js';
import { icon } from '../icons.js';
import * as calc from '../calc.js';
import { buildEdit } from '../form-model.js';
import { S, app } from '../state.js';
import { sameData } from '../store.js';
import { monthNav, loading, opt, field, accountOptions, categoryOptions, openMonthList, openSheet, busy, attempt, toast, readOnlyNote } from '../ui.js';

export async function viewEntries(el, alive) {
  const F = S.filters;
  append(el, [monthNav(app.render), readOnlyNote(S.month)]);
  let rows = [];

  const search = h('input', { type: 'search', placeholder: 'Search notes', value: F.search, 'aria-label': 'Search notes',
    oninput: (e) => { F.search = e.target.value; draw(); } });
  const filter = h('select', { 'aria-label': 'Show', value: F.filter, onchange: (e) => { F.filter = e.target.value; draw(); } },
    opt('all', 'All entries'), opt('review', 'Needs review'), opt('undated', 'No date'));
  const cat = h('select', { 'aria-label': 'Category', value: F.category, onchange: (e) => { F.category = e.target.value; draw(); } },
    categoryOptions({ blank: 'All categories' }));
  const acct = h('select', { 'aria-label': 'Account', value: F.account, onchange: (e) => { F.account = e.target.value; draw(); } },
    accountOptions({ blank: 'All accounts' }));
  const count = h('p', { class: 'muted small', role: 'status' });
  const list = h('div', null, loading());
  el.append(h('div', { class: 'filters' }, search, filter, cat, acct), count, list);

  const params = { budget_month: S.month, limit: 1000 };
  const seen = app.store.peek('listTransactions', params);          // a month seen before appears at once, then refreshes quietly
  if (seen) { rows = seen.value.transactions; draw(); }
  let data;
  try {
    data = await app.store.fetch('listTransactions', params);
  } catch (e) {
    if (!seen) throw e;
    if (alive()) toast('Could not refresh: showing the last entries loaded', { error: true });
    return;
  }
  if (!alive()) return;
  if (!seen || !sameData(seen.value, data)) { rows = data.transactions; draw(); }

  function matches(item) {
    const q = F.search.trim().toLowerCase();
    const legs = item.kind === 'transfer' ? item.legs : [item.row];
    const some = (fn) => legs.some(fn);
    if (F.filter === 'review' && !some((t) => t.status === 'needs_review' || t.status === 'unidentified')) return false;
    if (F.filter === 'undated' && !some((t) => !t.date)) return false;
    if (F.category && !some((t) => t.category === F.category)) return false;
    if (F.account && !some((t) => t.account === F.account)) return false;
    if (q && !some((t) => `${t.description} ${t.category} ${t.account}`.toLowerCase().includes(q))) return false;
    return true;
  }

  function draw() {
    const order = new Map(rows.map((t, i) => [t.id, i]));
    const items = calc.groupForDisplay(rows).filter(matches);
    items.sort((a, b) => {
      const da = (a.kind === 'transfer' ? a.date : a.row.date) || '0000-00-00';
      const db = (b.kind === 'transfer' ? b.date : b.row.date) || '0000-00-00';
      return da === db ? order.get(b.id) - order.get(a.id) : (da < db ? 1 : -1);
    });
    count.textContent = `${items.length} ${items.length === 1 ? 'entry' : 'entries'} in ${calc.monthLabel(S.month)}`;
    list.replaceChildren(...(items.length ? items.map(entryButton)
      : [h('div', { class: 'empty' }, rows.length ? 'Nothing matches these filters.' : 'No entries yet for this month.')]));
  }

  function entryButton(item) {
    if (item.kind === 'transfer') {
      return h('button', { class: 'entry', type: 'button', onclick: () => openTransfer(item) },
        h('div', { class: 'l' }, h('div', { class: 't' }, item.description || 'Transfer'),
          h('div', { class: 's' }, `${calc.dateLabel(item.date)} · ${item.from}`, h('span', { class: 'inline-arrow' }, icon('arrow-right', 13)), item.to)),
        h('div', { class: 'r' }, h('span', { class: 'num' }, calc.inr(item.amount)), h('small', null, 'transfer')));
    }
    const t = item.row;
    const sub = [calc.dateLabel(t.date), t.category, t.account].filter(Boolean).join(' · ') +
      (t.date && calc.monthOfDate(t.date) !== t.budget_month ? ` · counts toward ${calc.monthShort(t.budget_month)}` : '');
    const chip = t.status === 'unidentified' ? h('span', { class: 'chip chip-recheck' }, 'Unidentified')
      : (t.status === 'needs_review' ? h('span', { class: 'chip chip-review' }, 'Review') : null);
    const amt = t.direction === 'Debit' ? h('span', { class: 'num out' }, '−' + calc.inr(t.amount))
      : (t.direction === 'Credit' ? h('span', { class: 'num in' }, '+' + calc.inr(t.amount)) : h('span', { class: 'num' }, calc.inr(t.amount)));
    return h('button', { class: 'entry', type: 'button', onclick: () => openEdit(t) },
      h('div', { class: 'l' }, h('div', { class: 't' }, t.description || t.category || (t.account ? `${t.direction} · ${t.account}` : 'Entry'), chip), h('div', { class: 's' }, sub)),
      h('div', { class: 'r' }, amt, t.direction ? null : h('small', null, 'budget only')));
  }
}

async function removeEntry(id, label, month) {
  await app.api.call('deleteTransaction', { id, budget_month: month });         // the month names the year, so only that year is read
  toast(`Deleted ${label}`, { action: { label: 'Undo', run: () => attempt(async () => {
    await app.api.call('restoreTransaction', { id, budget_month: month });
    toast('Restored');
    app.render();
  }) } });
  app.render();
}

function deleteButton(close, id, label, month) {
  let armed = false, timer;
  const btn = h('button', { class: 'btn danger', type: 'button', onclick: async () => {
    if (!armed) {
      armed = true; btn.textContent = 'Tap again to delete';
      timer = setTimeout(() => { armed = false; btn.textContent = 'Delete'; }, 4000);
      return;
    }
    clearTimeout(timer);
    await attempt(() => busy(btn, async () => { await removeEntry(id, label, month); close(); }, 'Deleting…'));
  } }, 'Delete');
  return btn;
}

function openTransfer(item) {
  openSheet('Transfer', (body, close) => {
    const locked = readOnlyNote(item.budget_month);
    append(body, [
      h('p', null, `${calc.inr(item.amount)} from ${item.from} to ${item.to}`),
      h('p', { class: 'muted small' }, `${calc.dateLabel(item.date)} · counts toward ${calc.monthLabel(item.budget_month)}` + (item.description ? ` · ${item.description}` : '')),
      h('p', { class: 'muted small' }, 'To change a transfer, delete it and add it again. Both sides are removed together.'),
      locked,
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: close }, 'Close'),
        locked ? null : deleteButton(close, item.id, 'transfer', item.budget_month))]);
  });
}

function openEdit(row) {
  openSheet('Edit entry', (body, close) => {
    const v = { amount: String(row.amount), date: row.date, budget_month: row.budget_month, direction: row.direction, account: row.account,
      category: row.category, description: row.description, tags: row.tags, status: row.status };
    const error = h('p', { class: 'error', role: 'alert', hidden: true });
    const bind = (el, key) => { el.addEventListener('input', () => { v[key] = el.value; }); el.addEventListener('change', () => { v[key] = el.value; }); return el; };

    const amount = bind(h('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', value: v.amount }), 'amount');
    const date = bind(h('input', { type: 'date', value: v.date }), 'date');
    const choices = openMonthList();
    const month = bind(h('select', { value: v.budget_month }, choices.concat(choices.includes(v.budget_month) ? [] : [v.budget_month]).map((m) => opt(m, calc.monthLabelShort(m)))), 'budget_month');
    const direction = bind(h('select', { value: v.direction }, opt('', 'No money moved (budget only)'), opt('Debit', 'Money out'), opt('Credit', 'Money in')), 'direction');
    const account = bind(h('select', { value: v.account }, accountOptions({ blank: '(none)', include: row.account })), 'account');
    const category = bind(h('select', { value: v.category }, categoryOptions({ blank: '(none)', include: row.category })), 'category');
    const desc = bind(h('input', { type: 'text', maxLength: 200, value: v.description }), 'description');
    const status = bind(h('select', { value: v.status }, opt('ok', 'OK'), opt('needs_review', 'Needs review'), opt('unidentified', 'Unidentified')), 'status');

    const save = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      const r = buildEdit(row, v);
      if (r.error) { error.textContent = r.error; error.hidden = false; return; }
      if (!r.changed) { close(); return; }
      error.hidden = true;
      try {
        await busy(save, () => app.api.call(r.action, r.params));
        toast('Saved');
        close();
        app.render();
      } catch (e) {
        await attempt(() => { throw e; });
        if (e.code === 'CONFLICT') { close(); app.render(); }
      }
    } }, 'Save');

    const locked = readOnlyNote(row.budget_month);
    if (locked) {
      [amount, date, month, direction, account, category, desc, status].forEach((x) => { x.disabled = true; });
      save.disabled = true;
    }
    append(body, [
      locked,
      field('Amount', amount, 'You can type a sum like 1500+200', 'amount'),
      h('div', { class: 'row2' }, field('Date', date), field('Counts toward', month)),
      h('div', { class: 'row2' }, field('Money', direction), field('Account', account)),
      field('Category', category), field('Note', desc), field('Review status', status), error,
      h('div', { class: 'actions' }, save, locked ? null : deleteButton(close, row.id, 'entry', row.budget_month))]);
  });
}
