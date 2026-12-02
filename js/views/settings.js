import { h } from '../dom.js';
import { icon } from '../icons.js';
import * as calc from '../calc.js';
import { buildCategory } from '../form-model.js';
import { S, app } from '../state.js';
import { loading, opt, field, busy, busyToggle, attempt, toast } from '../ui.js';

const KINDS = ['bank', 'card', 'wallet', 'prepaid', 'person', 'other'];

export async function viewSettings(el, alive) {
  const holder = h('div', { class: 'stack' }, loading());
  el.append(holder);
  S.boot = await app.api.call('bootstrap');
  if (!alive()) return;
  const boot = S.boot;

  const accounts = h('section', { class: 'card' }, h('h2', null, 'Accounts'));
  boot.accounts.forEach((a) => {
    const active = h('input', { type: 'checkbox', checked: a.active, 'aria-label': `${a.name} is active`, onchange: async (e) => {
      const ok = await attempt(() => busyToggle(e.target, () => app.api.call('upsertAccount', { ...a, active: e.target.checked })));
      if (ok === undefined) e.target.checked = !e.target.checked; else { a.active = e.target.checked; toast(`${a.name} ${a.active ? 'is active' : 'is hidden from new entries'}`); }
    } });
    accounts.append(h('div', { class: 'kv' }, h('span', null, a.name, h('span', { class: 'muted small' }, ` · ${a.kind} · opening ${calc.inr(a.opening_balance)}`)), active));
  });
  const nName = h('input', { type: 'text', maxLength: 60, placeholder: 'e.g. Axis Bank' });
  const nKind = h('select', { value: 'bank' }, KINDS.map((k) => opt(k, k)));
  const nOpen = h('input', { type: 'text', inputMode: 'decimal', placeholder: '0' });
  const addAcct = h('button', { class: 'btn', type: 'button', onclick: async () => {
    const opening = nOpen.value.trim() === '' ? 0 : calc.evalExpression(nOpen.value);
    if (!nName.value.trim() || opening === null) { toast('Enter a name and a valid opening balance', { error: true }); return; }
    const ok = await attempt(() => busy(addAcct, () => app.api.call('upsertAccount', { name: nName.value, kind: nKind.value, opening_balance: opening })));
    if (ok !== undefined) { toast('Account added'); app.render(); }
  } }, 'Add account');
  accounts.append(h('h2', { class: 'card-title' }, 'Add an account'), field('Name', nName),
    h('div', { class: 'row2' }, field('Type', nKind), field('Opening balance', nOpen, 'Positive = they owe you, negative = you owe them')), addAcct);

  const cats = h('section', { class: 'card' }, h('h2', null, 'Categories'));
  const groups = [];
  boot.categories.slice().sort((a, b) => a.sort_order - b.sort_order).forEach((c) => {
    let g = groups.find((x) => x.name === c.group);
    if (!g) { g = { name: c.group, items: [] }; groups.push(g); }
    g.items.push(c);
  });
  groups.forEach((g) => {
    cats.append(h('div', { class: 'group-head' }, h('span', null, g.name)));
    g.items.forEach((c) => {
      const active = h('input', { type: 'checkbox', checked: c.active, 'aria-label': `${c.name} is active`, onchange: async (e) => {
        const ok = await attempt(() => busyToggle(e.target, () => app.api.call('upsertCategory', { ...c, active: e.target.checked })));
        if (ok === undefined) e.target.checked = !e.target.checked; else c.active = e.target.checked;
      } });
      cats.append(h('div', { class: 'kv' }, h('span', null, c.name, h('span', { class: 'muted small' }, c.kind === 'income' ? ' · income' : '')), active));
    });
  });
  const cName = h('input', { type: 'text', maxLength: 60, placeholder: 'e.g. Gifts' });
  const cType = h('select', null, opt('spend', 'Spending (counts against a budget)'), opt('income', 'Income (e.g. Salary, Dividends, Rewards)'));
  const cGroup = h('select', { value: 'Wants' }, groups.filter((g) => g.name !== 'Income').map((g) => opt(g.name, g.name)));
  const groupField = field('Group', cGroup);
  cType.addEventListener('change', () => { groupField.hidden = cType.value === 'income'; });
  const addCat = h('button', { class: 'btn', type: 'button', onclick: async () => {
    const r = buildCategory({ name: cName.value, type: cType.value, group: cGroup.value }, boot.categories);
    if (r.error) { toast(r.error, { error: true }); return; }
    const ok = await attempt(() => busy(addCat, () => app.api.call('upsertCategory', r.params)));
    if (ok !== undefined) { toast('Category added'); app.render(); }
  } }, 'Add category');
  cats.append(h('h2', { class: 'card-title' }, 'Add a category'), field('Name', cName), field('Type', cType, 'Income types are never counted as spending.'), groupField, addCat);

  const account = h('section', { class: 'card' }, h('h2', null, 'This device'),
    h('div', { class: 'kv' }, h('span', null, 'Signed in as'), h('span', { class: 'muted' }, app.auth.email || 'unknown')),
    h('button', { class: 'btn danger', type: 'button', onclick: () => { app.auth.signOut(); location.reload(); } }, 'Sign out'));
  if (app.auth.dev) account.append(h('p', { class: 'muted small' }, 'Local test mode: data lives in memory and resets when the dev server restarts.'));

  const backup = h('section', { class: 'card' }, h('h2', null, 'Backups'));
  const showBackup = (st) => {
    const hl = calc.backupHealth(st);
    backup.replaceChildren(h('h2', null, 'Backups'),
      h('div', { class: 'kv' }, h('span', null, hl.headline), h('span', { class: `pill center ${hl.level === 'ok' ? 'good' : hl.level === 'warn' ? 'mid' : 'over'}` }, hl.level === 'ok' ? 'OK' : hl.level === 'warn' ? 'Check' : 'Act')),
      ...hl.lines.map((l) => h('p', { class: 'muted small' }, l)),
      h('button', { class: 'btn', type: 'button', onclick: async (e) => {
        const next = await attempt(() => busy(e.currentTarget, () => app.api.call('backupNow'), 'Backing up…'));
        if (next !== undefined) { showBackup(next); toast(next.ok ? 'Backup saved' : 'Backup finished with a problem', { error: !next.ok }); }
      } }, 'Back up now'));
  };
  // The card is optional: an older server without backups just leaves it out.
  app.api.call('getBackupStatus').then((st) => { if (alive()) { showBackup(st); holder.insertBefore(backup, accounts); } }).catch(() => {});

  holder.replaceChildren(appearance(), accounts, cats, account);
}


const THEMES = [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon'], ['system', 'System', 'auto']];

/** Light / Dark / System. The choice is kept on this device only (js/theme-boot.js applies it before the page paints). */
function appearance() {
  const theme = window.FinanceTheme;
  const buttons = THEMES.map(([mode, label, ic]) => h('button', { type: 'button', 'aria-pressed': 'false', dataset: { mode }, onclick: () => { theme.set(mode); mark(); } }, icon(ic, 18), label));
  const mark = () => buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === theme.get())));
  mark();
  return h('section', { class: 'card' }, h('h2', null, 'Appearance'), h('div', { class: 'seg themes', role: 'group', 'aria-label': 'Theme' }, buttons),
    h('p', { class: 'muted small' }, 'System follows your phone. The choice is saved on this device only.'));
}
