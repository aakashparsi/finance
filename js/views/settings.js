import { h } from '../dom.js';
import { icon } from '../icons.js';
import * as calc from '../calc.js';
import { buildCategory } from '../form-model.js';
import { S, app } from '../state.js';
import { loading, opt, field, busy, busyToggle, attempt, toast, openSheet } from '../ui.js';
import * as years from '../years-model.js';
import * as speed from '../speed.js';
import * as paceModel from '../summary-model.js';
import { FORM_MAX_AGE_MS } from '../store.js';

const KINDS = ['bank', 'card', 'wallet', 'prepaid', 'person', 'other'];

export async function viewSettings(el, alive) {
  const holder = h('div', { class: 'stack' }, loading());
  el.append(holder);
  S.boot = await app.store.get('bootstrap', {}, { maxAge: FORM_MAX_AGE_MS });   // see viewBudget
  if (!alive()) return;
  const boot = S.boot;

  // Accounts in use first; switched-off ones wait in their own fold, so the list shows only what is used (open item 20).
  const acctRow = (a) => {
    const active = h('input', { type: 'checkbox', checked: a.active, 'aria-label': `${a.name} is active`, onchange: async (e) => {
      const ok = await attempt(() => busyToggle(e.target, () => app.api.call('upsertAccount', { ...a, active: e.target.checked })));
      if (ok === undefined) e.target.checked = !e.target.checked; else { a.active = e.target.checked; toast(`${a.name} ${a.active ? 'is active' : 'is hidden from new entries'}`); }
    } });
    return h('div', { class: 'kv' }, h('span', null, a.name, h('span', { class: 'muted small' }, ` · ${a.kind} · opening ${calc.inr(a.opening_balance)}`)), active);
  };
  const nName = h('input', { type: 'text', maxLength: 60, placeholder: 'e.g. Axis Bank' });
  const nKind = h('select', { value: 'bank' }, KINDS.map((k) => opt(k, k)));
  const nOpen = h('input', { type: 'text', inputMode: 'decimal', placeholder: '0' });
  const addAcct = h('button', { class: 'btn', type: 'button', onclick: async () => {
    const opening = nOpen.value.trim() === '' ? 0 : calc.evalExpression(nOpen.value);
    if (!nName.value.trim() || opening === null) { toast('Enter a name and a valid opening balance', { error: true }); return; }
    const ok = await attempt(() => busy(addAcct, () => app.api.call('upsertAccount', { name: nName.value, kind: nKind.value, opening_balance: opening })));
    if (ok !== undefined) { toast('Account added'); app.render(); }
  } }, 'Add account');
  const accOn = boot.accounts.filter((a) => a.active), accOff = boot.accounts.filter((a) => !a.active);
  const accounts = settingsFold('accounts', 'Accounts', `${accOn.length} active`,
    accOn.map(acctRow),
    inactiveFold(accOff.map(acctRow)),
    subFold('Add an account', field('Name', nName),
      h('div', { class: 'row2' }, field('Type', nKind), field('Opening balance', nOpen, 'Positive = they owe you, negative = you owe them')), addAcct));

  // Categories, with the Everyday tick (open item 19) as a second switch on each row, so each category is listed once.
  boot.settings = boot.settings || {};
  const chosen = new Set(paceModel.everydayOf(boot.settings));
  const boxes = [];
  const catMeta = h('span', null);
  const showCatMeta = () => { catMeta.textContent = `${boot.categories.filter((c) => c.active).length} active · ${chosen.size} everyday`; };
  const catRow = (c) => {
    const active = h('input', { type: 'checkbox', checked: c.active, 'aria-label': `${c.name} is active`, onchange: async (e) => {
      const ok = await attempt(() => busyToggle(e.target, () => app.api.call('upsertCategory', { ...c, active: e.target.checked })));
      if (ok === undefined) e.target.checked = !e.target.checked; else { c.active = e.target.checked; showCatMeta(); }
    } });
    let every = h('span');
    if (c.kind === 'spend' && c.group !== 'Investment') {           // investments and income never count toward the pace
      every = h('input', { type: 'checkbox', checked: chosen.has(c.name), 'aria-label': `${c.name} is everyday spending`, onchange: async (e) => {
        const list = boxes.filter((b) => b.checked).map((b) => b.dataset.name);
        const ok = await attempt(() => busyToggle(e.target, () => app.api.call('setEverydayCategories', { categories: list })));
        if (ok === undefined) { e.target.checked = !e.target.checked; return; }
        boot.settings['pace.everyday'] = JSON.stringify(ok.categories);
        chosen.clear(); ok.categories.forEach((n) => chosen.add(n)); showCatMeta();
        toast(ok.categories.length ? 'Saved: the Summary checks pace on these' : 'No everyday categories: the Summary shows no pace check');
      } });
      every.dataset.name = c.name;
      boxes.push(every);
    }
    return h('div', { class: 'cat-row' }, h('span', null, c.name, h('span', { class: 'muted small' }, c.kind === 'income' ? ' · income' : '')), every, active);
  };
  const sorted = boot.categories.slice().sort((a, b) => a.sort_order - b.sort_order);
  const groups = [];
  sorted.filter((c) => c.active).forEach((c) => {
    let g = groups.find((x) => x.name === c.group);
    if (!g) { g = { name: c.group, items: [] }; groups.push(g); }
    g.items.push(c);
  });
  const cName = h('input', { type: 'text', maxLength: 60, placeholder: 'e.g. Gifts' });
  const cType = h('select', null, opt('spend', 'Spending (counts against a budget)'), opt('income', 'Income (e.g. Salary, Dividends, Rewards)'));
  const allGroups = [...new Set(sorted.map((c) => c.group))].filter((g) => g !== 'Income');
  const cGroup = h('select', { value: 'Wants' }, allGroups.map((g) => opt(g, g)));
  const groupField = field('Group', cGroup);
  cType.addEventListener('change', () => { groupField.hidden = cType.value === 'income'; });
  const addCat = h('button', { class: 'btn', type: 'button', onclick: async () => {
    const r = buildCategory({ name: cName.value, type: cType.value, group: cGroup.value }, boot.categories);
    if (r.error) { toast(r.error, { error: true }); return; }
    const ok = await attempt(() => busy(addCat, () => app.api.call('upsertCategory', r.params)));
    if (ok !== undefined) { toast('Category added'); app.render(); }
  } }, 'Add category');
  showCatMeta();
  const cats = settingsFold('categories', 'Categories', catMeta,
    h('p', { class: 'muted small' }, 'Everyday: the Summary checks your pace on these only, so tick what varies day to day (food, fuel, shopping) and leave out bills paid on a fixed date. Active: offered when you add entries.'),
    h('div', { class: 'cat-row cat-head' }, h('span', null), h('span', null, 'Everyday'), h('span', null, 'Active')),
    groups.map((g) => [h('div', { class: 'group-head' }, h('span', null, g.name)), g.items.map(catRow)]),
    inactiveFold(sorted.filter((c) => !c.active).map(catRow)),
    subFold('Add a category', field('Name', cName), field('Type', cType, 'Income types are never counted as spending.'), groupField, addCat));

  const account = h('section', { class: 'card' }, h('h2', null, 'This device'),
    h('div', { class: 'kv' }, h('span', null, 'Signed in as'), h('span', { class: 'muted' }, app.auth.email || 'unknown')),
    app.auth.passUntil ? h('p', { class: 'muted small' }, `Stays signed in on this device until ${new Date(app.auth.passUntil).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, then Google asks again.`) : null,
    h('div', { class: 'btn-col' },
    h('button', { class: 'btn danger', type: 'button', onclick: () => { app.auth.signOut(); location.reload(); } }, 'Sign out on this device'),
    h('button', { class: 'btn', type: 'button', onclick: async (e) => {
      if (!window.confirm('Sign out on every device? Each one will need Google sign-in again.')) return;
      const done = await attempt(() => busy(e.currentTarget, () => app.api.call('signOutEverywhere'), 'Signing out…'));
      if (done) { app.auth.signOut(); location.reload(); }
    } }, 'Sign out on all devices')));
  if (app.auth.dev) account.append(h('p', { class: 'muted small' }, 'Local test mode: data lives in memory and resets when the dev server restarts.'));

  const backupMeta = h('span', null, 'Checking…');
  const backupBody = h('div', null, h('p', { class: 'muted small' }, 'Checking the last backup…'));
  const backup = settingsFold('backups', 'Backups', backupMeta, backupBody);
  const showBackup = (st) => {
    const hl = calc.backupHealth(st);
    const word = hl.level === 'ok' ? 'OK' : hl.level === 'warn' ? 'Check' : 'Act';
    backupMeta.textContent = word;
    backupBody.replaceChildren(
      h('div', { class: 'kv' }, h('span', null, hl.headline), h('span', { class: `pill center ${hl.level === 'ok' ? 'good' : hl.level === 'warn' ? 'mid' : 'over'}` }, word)),
      ...hl.lines.map((l) => h('p', { class: 'muted small' }, l)),
      h('button', { class: 'btn', type: 'button', onclick: async (e) => {
        const next = await attempt(() => busy(e.currentTarget, () => app.api.call('backupNow'), 'Backing up…'));
        if (next !== undefined) { showBackup(next); toast(next.ok ? 'Backup saved' : 'Backup finished with a problem', { error: !next.ok }); }
      } }, 'Back up now'));
  };
  // The status takes a few seconds, so the card holds its place from the start and nothing moves when the answer arrives.
  // The card is optional: an older server without backups just leaves it out.
  app.api.call('getBackupStatus').then((st) => { if (alive()) showBackup(st); }).catch(() => backup.remove());

  // Appearance and This device stay open; everything else is folded (open item 20, owner's choice).
  const openYears = years.yearsOf(boot).filter((y) => y.status === 'open').map((y) => y.fy);
  holder.replaceChildren(appearance(), accounts, cats, toFold(yearsCard(boot), 'years', openYears.length ? `${openYears.join(', ')} open` : ''),
    toFold(speedCard(), 'speed', ''), backup, account);
}

/** A card that folds away, closed until opened; whether it is open is remembered while the app stays open. */
function settingsFold(key, title, meta, ...body) {
  const d = h('details', { class: 'card fold' },
    h('summary', null, h('span', { class: 't' }, title), h('span', { class: 'm' }, meta, icon('chevron-down', 18))),
    h('div', { class: 'body' }, body));
  d.open = !!S.open['settings:' + key];
  d.addEventListener('toggle', () => { S.open['settings:' + key] = d.open; });
  return d;
}

/** The same fold around a card built as a plain section: its first child (the h2) becomes the title. */
function toFold(section, key, meta) {
  const kids = [...section.childNodes];
  return settingsFold(key, kids.shift().textContent, meta, kids);
}

/** A small fold inside a card (the Add forms, the switched-off items). */
function subFold(title, ...body) {
  return h('details', { class: 'sub-fold' }, h('summary', null, title, icon('chevron-down', 16)), h('div', { class: 'sub-body' }, body));
}

function inactiveFold(rows) {
  if (!rows.length) return null;
  return subFold(`Inactive (${rows.length})`, h('p', { class: 'muted small' }, 'Switched off: hidden when you add entries, kept for past entries. Switch one on to use it again.'), rows);
}


const STATUS_WORDS = { open: 'Open', closed: 'Closed', notstarted: 'Not started' };

/**
 * Financial years (open item 7, stage S3). A closed year is read-only. "Start" opens the next year: it closes the newest one and
 * carries each account's closing balance into the new year as its opening balance. The latest closed year can be reopened to add
 * something forgotten; closing it again refreshes the next year's opening balances.
 */
function yearsCard(boot) {
  const card = h('section', { class: 'card' }, h('h2', null, 'Financial years'));
  const list = years.yearsOf(boot).slice().reverse();
  list.forEach((y) => {
    const act = (label, action, ask, done) => h('button', { class: 'btn small', type: 'button', onclick: async (e) => {
      if (ask && !window.confirm(ask)) return;
      const r = await attempt(() => busy(e.currentTarget, () => app.api.call(action, { fy: y.fy }), '…'));
      if (r !== undefined) { toast(done(r)); app.render(); }
    } }, label);
    const buttons = [];
    if (y.can_reopen) buttons.push(act('Reopen', 'reopenYear', `Reopen ${y.fy}? You can then add or fix entries in it. Close it again when you are done.`, () => `${y.fy} is open again`));
    if (y.can_close) buttons.push(act('Close', 'closeYear', null, (r) => (r.refreshed ? `${y.fy} closed; the next year's opening balances were refreshed` : `${y.fy} closed`)));
    card.append(h('div', { class: 'kv' },
      h('span', null, y.fy, h('span', { class: 'muted small' }, ` · ${calc.monthLabelShort(y.start)} to ${calc.monthLabelShort(y.end)}`)),
      h('span', { class: 'year-actions' }, h('span', { class: `chip chip-${y.status === 'open' ? 'ok' : 'info'}` }, STATUS_WORDS[y.status] || y.status), ...buttons)));
  });
  if (boot.next_fy) {
    const fy = boot.next_fy;
    card.append(h('button', { class: 'btn', type: 'button', onclick: () => openSheet(`Start ${fy}`, (body, close) => {
      const go = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        const r = await attempt(() => busy(go, () => app.api.call('startYear', { fy }), 'Starting…'));
        if (r !== undefined) { close(); toast(`${fy} started`); app.render(); }
      } }, `Start ${fy}`);
      body.append(
        h('p', null, `This closes ${list[0].fy} (it becomes read-only) and opens ${fy}. Each account's balance at the end of ${list[0].fy} becomes its opening balance in ${fy}.`),
        h('p', { class: 'muted small' }, `You can reopen ${list[0].fy} afterwards if you forgot something, and close it again to refresh the opening balances.`),
        h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: close }, 'Cancel'), go));
    }) }, `Start ${fy}`));
  }
  return card;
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


/**
 * Speed check (open item 11). Runs the read-only calls twice and shows, for each, the browser's total time, the time spent inside
 * the script, the part of that spent reading the Sheet, and the rest (Apps Script start-up, redirect, network). Also lists the last
 * calls made while the app was used normally. Writes nothing.
 */
function speedCard() {
  const results = h('div', { class: 'speed-results' });
  const recentBox = h('div', { class: 'speed-recent' });
  const table = (rows) => h('table', { class: 'speed' },
    h('thead', null, h('tr', null, ['What', 'Total', 'Script', 'Sheet', 'KB', 'Cache'].map((t, i) => h('th', { class: i ? 'num' : '' }, t)))),
    h('tbody', null, rows.map((r) => h('tr', null, h('td', null, r.label), h('td', { class: 'num' }, String(r.total)), h('td', { class: 'num' }, r.server === null ? '?' : String(r.server)),
      h('td', { class: 'num' }, r.sheet === null ? '?' : String(r.sheet)), h('td', { class: 'num' }, r.kb === null ? '?' : String(r.kb)), h('td', { class: 'num' }, r.cache || '–')))));
  const showRecent = () => {
    const rows = app.api.recent().slice(-12).reverse().map((r) => speed.describe(r));
    recentBox.replaceChildren(h('h3', null, 'Last calls while you used the app'), rows.length ? table(rows) : h('p', { class: 'muted small' }, 'Nothing yet.'));
  };
  const run = async (e) => {
    const passes = [];
    const calls = speed.checkCalls(S.month);
    const btn = e.currentTarget;
    await busy(btn, async () => {
      for (let pass = 0; pass < 2; pass++) {
        const rows = [];
        for (const c of calls) {
          try { await app.api.call(c.action, c.params); } catch (err) { /* shown as a failed row below */ }
          const rec = app.api.recent().slice(-1)[0];
          rows.push(speed.describe(rec || { action: c.action, ms: 0, ok: false }, c.label));
        }
        passes.push(rows);
      }
      return true;
    }, 'Measuring…');
    const ov = speed.overview(passes[1]);
    results.replaceChildren(
      h('h3', null, 'Run 1 (may include a cold start)'), table(passes[0]),
      h('h3', null, 'Run 2'), table(passes[1]),
      ov ? h('p', { class: 'muted small' }, `Typical call in run 2: ${ov.total} ms in total, ${ov.server} ms inside the script (${ov.serverShare}%), of which ${ov.sheet} ms reading the Sheet. The rest is Apps Script start-up and the network.`)
        : h('p', { class: 'muted small' }, 'The server did not report timing: the new backend version is not deployed yet.'),
      h('button', { class: 'btn small', type: 'button', onclick: async () => {
        try { await navigator.clipboard.writeText(speed.toText(passes)); toast('Copied'); } catch (x) { toast('Could not copy; take a screenshot instead', { error: true }); }
      } }, 'Copy results'));
    showRecent();
  };
  showRecent();
  return h('section', { class: 'card' }, h('h2', null, 'Speed check'),
    h('p', { class: 'muted small' }, 'Times five read-only requests, twice. It changes nothing. Total = what you wait; Script = time inside the server code; Sheet = part of that spent reading your Google Sheet; Cache = whether the server already had the five small tabs ready (hit) or had to read them (miss). Times in milliseconds.'),
    h('button', { class: 'btn', type: 'button', onclick: run }, 'Run speed check'), results, recentBox);
}
