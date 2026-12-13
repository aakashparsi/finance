// Shared UI pieces: toast, bottom sheet, form fields, option lists, month navigation.
import { h, $, clear } from './dom.js';
import { icon } from './icons.js';
import * as calc from './calc.js';
import * as years from './years-model.js';
import { friendlyError } from './api.js';
import { S, app } from './state.js';

let uidN = 0;
export const uid = (p = 'f') => `${p}${++uidN}`;

let toastTimer;
export function toast(msg, opts = {}) {
  const t = $('#toast');
  clear(t);
  t.className = 'toast' + (opts.error ? ' error' : '');
  t.append(String(msg));
  if (opts.action) {
    t.append(h('button', { type: 'button', onclick: () => { t.hidden = true; opts.action.run(); } }, opts.action.label));
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, opts.error ? 7000 : (opts.action ? 6000 : 3500));
}

/** Run fn; on failure show a friendly message instead of throwing. */
export async function attempt(fn) {
  try {
    return await fn();
  } catch (e) {
    toast(friendlyError(e), { error: true });
    return undefined;
  }
}

/** Disable a button, show a spinner and a label while fn runs, then put the button back exactly as it was. */
export async function busy(btn, fn, label = 'Saving…') {
  const saved = [...btn.childNodes];
  btn.disabled = true;
  btn.classList.add('is-busy');
  btn.setAttribute('aria-busy', 'true');
  btn.replaceChildren(h('span', { class: 'spinner', 'aria-hidden': 'true' }), label);
  try {
    return await fn();
  } finally {
    btn.disabled = false;
    btn.classList.remove('is-busy');
    btn.removeAttribute('aria-busy');
    btn.replaceChildren(...saved);
  }
}

/** Same idea for a checkbox: it is locked and shows a small spinner beside it while the change is saved. */
export async function busyToggle(input, fn) {
  const spin = h('span', { class: 'spinner', role: 'status', 'aria-label': 'Saving' });
  input.disabled = true;
  input.before(spin);
  try {
    return await fn();
  } finally {
    input.disabled = false;
    spin.remove();
  }
}

export const opt = (value, label) => h('option', { value }, label);

export function field(label, input, hint, cls) {
  const id = uid();
  input.id = id;
  return h('div', { class: 'field' + (cls ? ' ' + cls : '') }, h('label', { for: id }, label), input, hint ? h('div', { class: 'hint' }, hint) : null);
}

const KIND_ORDER = ['bank', 'card', 'wallet', 'prepaid', 'person', 'other'];

export function accountOptions({ blank, include } = {}) {
  const accts = S.boot.accounts.filter((a) => a.active || a.name === include)
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
  return [blank !== undefined ? opt('', blank) : null, ...accts.map((a) => opt(a.name, a.name))];
}

export function categoryOptions({ kind, blank, include } = {}) {
  const cats = S.boot.categories.filter((c) => (!kind || c.kind === kind) && (c.active || c.name === include))
    .sort((a, b) => a.sort_order - b.sort_order);
  const groups = [];
  cats.forEach((c) => {
    let g = groups.find((x) => x.name === c.group);
    if (!g) { g = { name: c.group, items: [] }; groups.push(g); }
    g.items.push(c);
  });
  return [blank !== undefined ? opt('', blank) : null,
          ...groups.map((g) => h('optgroup', { label: g.name }, g.items.map((c) => opt(c.name, c.name))))];
}

/**
 * The months of every known financial year up to the current month, plus `ahead` more (what the picker and the arrows move
 * through). Months that have not started are not offered, except where planning ahead makes sense: the next month for a budget
 * or for an entry that counts toward it.
 */
export function fyMonthList(ahead = 0) { return years.allMonths(S.boot, calc.shiftMonth(calc.currentMonth(), ahead)); }

/** Months where entries and budgets may be added or changed (open years only), up to the next month. */
export function openMonthList(ahead = 1) { return years.openMonths(S.boot, calc.shiftMonth(calc.currentMonth(), ahead)); }

/** A note under the month picker when the month cannot be changed; null for an open year. */
export function readOnlyNote(month) {
  const text = years.readOnlyNote(S.boot, month);
  return text ? h('p', { class: 'readonly muted small', role: 'note' }, text) : null;
}

export function monthNav(onChange, { ahead = 0 } = {}) {
  const through = calc.shiftMonth(calc.currentMonth(), ahead);
  const months = fyMonthList(ahead);
  if (!months.includes(S.month)) S.month = years.defaultMonth(S.boot, through);
  const step = (d) => () => {
    const next = calc.shiftMonth(S.month, d);
    if (months.includes(next)) { S.month = next; onChange(); }
  };
  const sel = h('select', { 'aria-label': 'Month', value: S.month, onchange: (e) => { S.month = e.target.value; onChange(); } },
    years.monthGroups(S.boot, through).map((g) => h('optgroup', { label: years.groupLabel(g) }, g.months.map((m) => opt(m, calc.monthLabel(m))))));
  return h('div', { class: 'monthnav' },
    h('button', { type: 'button', 'aria-label': 'Previous month', disabled: !months.includes(calc.shiftMonth(S.month, -1)), onclick: step(-1) }, icon('chevron-left', 22)),
    sel,
    h('button', { type: 'button', 'aria-label': 'Next month', disabled: !months.includes(calc.shiftMonth(S.month, 1)), onclick: step(1) }, icon('chevron-right', 22)));
}

export function openSheet(title, build) {
  const root = $('#sheet-root');
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { clear(root); document.removeEventListener('keydown', onKey); };
  const body = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('h2', null, title));
  build(body, close);
  const backdrop = h('div', { class: 'backdrop', onclick: (e) => { if (e.target === backdrop) close(); } }, body);
  clear(root);
  root.append(backdrop);
  document.addEventListener('keydown', onKey);
  const first = body.querySelector('input, select, button');
  if (first) first.focus();
  return close;
}

export function errorCard(e, retry) {
  return h('section', { class: 'card' },
    h('div', { class: 'card-title' }, 'Could not load'),
    h('p', { class: 'error' }, friendlyError(e)),
    retry ? h('button', { class: 'btn', type: 'button', onclick: retry }, 'Try again') : null);
}

/** Skeleton cards while a page loads (the shimmer stops for people who asked for reduced motion). */
export function loading(cards = 3) {
  return h('div', { class: 'skel', role: 'status' }, h('span', { class: 'sr-only' }, 'Loading…'), Array.from({ length: cards }, () => h('div')));
}

export function openEntriesFor(filters) {
  S.filters = { filter: 'all', category: '', account: '', search: '', ...filters };
  S.keepFilters = true;                      // arriving from a link: show exactly what was asked for
  app.go('entries');
}
