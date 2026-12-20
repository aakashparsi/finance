// Pure helpers: amount expressions, money and date formatting, balance colours, investments maths.
// No DOM and no network, so everything here is unit-tested.

/** Evaluate a typed amount such as "1500+1500+2000" or "(120*3)-20". Returns a number rounded to 2 decimals, or null. */
export function evalExpression(src) {
  if (typeof src !== 'string' || src.length > 80) return null;
  const s = src.replace(/,/g, '').replace(/\s+/g, '');
  if (!s || !/^[0-9+\-*/().]+$/.test(s)) return null;
  let i = 0;
  const fail = () => { throw new Error('bad'); };
  const number = () => {
    const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (!m) fail();
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const factor = () => {
    if (s[i] === '-') { i++; return -factor(); }
    if (s[i] === '+') { i++; return factor(); }
    if (s[i] === '(') { i++; const v = expr(); if (s[i] !== ')') fail(); i++; return v; }
    return number();
  };
  const term = () => {
    let v = factor();
    while (s[i] === '*' || s[i] === '/') {
      const op = s[i++];
      const r = factor();
      if (op === '*') v *= r; else { if (r === 0) fail(); v /= r; }
    }
    return v;
  };
  const expr = () => {
    let v = term();
    while (s[i] === '+' || s[i] === '-') { const op = s[i++]; const r = term(); v = op === '+' ? v + r : v - r; }
    return v;
  };
  try {
    const v = expr();
    if (i !== s.length || !Number.isFinite(v)) return null;
    return Math.round((v + Number.EPSILON) * 100) / 100;
  } catch (e) {
    return null;
  }
}

const NF_INT = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const NF_DEC = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Indian-style rupees: ₹1,23,456 or ₹1,234.50. opts.sign adds "+" for positive; negatives use a real minus. */
export function inr(n, opts = {}) {
  if (n === null || n === undefined || Number.isNaN(n)) return '–';
  const rounded = Math.round((n + Number.EPSILON) * 100) / 100;
  const abs = Math.abs(rounded);
  const body = '₹' + (Number.isInteger(abs) ? NF_INT.format(abs) : NF_DEC.format(abs));
  if (rounded < 0) return '−' + body;
  return opts.sign && rounded > 0 ? '+' + body : body;
}

export function pct(x, digits = 1) {
  return x === null || x === undefined ? '–' : (x * 100).toFixed(digits) + '%';
}

// ---- months and dates (all "yyyy-mm" / "yyyy-mm-dd" strings, no time zones involved)
export function monthLabel(m) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** "Nov 2026": short enough for a half-width dropdown on a phone. */
export function monthLabelShort(m) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function monthShort(m) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
}

export function shiftMonth(m, delta) {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function monthOfDate(iso) {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.slice(0, 7) : '';
}

export function todayISO(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function currentMonth(now = new Date()) {
  return todayISO(now).slice(0, 7);
}

export function fyMonths(start, n = 12) {
  return Array.from({ length: n }, (_, i) => shiftMonth(start, i));
}

export function dateLabel(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return 'No date';
  const [y, m, d] = iso.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${monthShort(`${y}-${String(m).padStart(2, '0')}`)}`;
}

// ---- colours: same bands as the old sheet (over budget / nearly used up / half used / plenty left)
export function balanceClass(budget, balance) {
  if (balance < -0.005) return 'over';
  if (!(budget > 0)) return 'none';
  const r = balance / budget;
  if (r < 0.35) return 'low';
  if (r < 0.6) return 'mid';
  return 'good';
}

export const BALANCE_HINT = { over: 'Over budget', low: 'Almost used up', mid: 'About half left', good: 'Plenty left', none: '' };

/** Plain-words meaning of an account balance, following the rule positive = they owe you. */
export function balanceWords(kind, closing) {
  if (Math.abs(closing) < 0.005) return '';
  if (kind === 'person') return closing > 0 ? 'owes you' : 'you owe';
  if (kind === 'card') return closing < 0 ? 'you owe' : 'credit';
  if (closing < 0) return 'overdrawn';
  return '';
}

// ---- ids
export function newClientId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') return globalThis.crypto.randomUUID();
  let s = '';
  for (let i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16);
  return s;
}

// ---- entries list: show both legs of a transfer as one row
export function groupForDisplay(txns) {
  const byGroup = new Map();
  txns.forEach((t) => { if (t.group_id) byGroup.set(t.group_id, (byGroup.get(t.group_id) || []).concat(t)); });
  // Only a group of exactly two opposite money legs is a transfer. Any other group (for example a split bill
  // with three rows) is shown row by row, so no entry is ever hidden.
  const transfers = new Map();
  byGroup.forEach((legs, gid) => {
    const debit = legs.find((l) => l.direction === 'Debit' && l.account && !l.category);
    const credit = legs.find((l) => l.direction === 'Credit' && l.account && !l.category);
    if (legs.length === 2 && debit && credit && Math.abs(debit.amount - credit.amount) < 0.005) {
      transfers.set(gid, { kind: 'transfer', key: gid, from: debit.account, to: credit.account, amount: debit.amount,
                           date: debit.date, budget_month: debit.budget_month, description: debit.description || credit.description,
                           status: debit.status, legs, id: debit.id });
    }
  });
  const emitted = new Set();
  const items = [];
  txns.forEach((t) => {
    if (t.group_id && transfers.has(t.group_id)) {
      if (!emitted.has(t.group_id)) { emitted.add(t.group_id); items.push(transfers.get(t.group_id)); }
      return;
    }
    items.push({ kind: 'single', key: t.id, row: t, id: t.id });
  });
  return items;
}

// ---- investments
export const INVEST_CLASSES = ['IND Stocks', 'US Stocks', 'Mutual Funds', 'RD', 'NPS'];
export const CLASS_OF_CATEGORY = { 'Stocks': 'IND Stocks', 'US Stocks': 'US Stocks', "MF's": 'Mutual Funds', 'RD': 'RD', 'NPS': 'NPS' };

/**
 * One row per month: money put in (derived from your entries), month-end values you typed, running totals.
 * A class with no value typed for a month carries the previous month's value, marked in `carried`.
 * `types` (kpi.investTypes) adds the other Investment types, such as Crypto or one added later: they are listed in a month
 * (`row.classes`) only while they hold money or have entries that month, so a type sold years ago does not clutter every card.
 */
export function investmentRows(txns, values, settings, months, types = { classes: INVEST_CLASSES, classOf: CLASS_OF_CATEGORY }) {
  const extra = types.classes.filter((c) => !INVEST_CLASSES.includes(c));
  const all = INVEST_CLASSES.concat(extra);
  const priorInvested = INVEST_CLASSES.reduce((s, c) => s + (parseFloat(settings['prior_invested.' + c]) || 0), 0);
  const typed = new Map(values.map((v) => [v.budget_month + '|' + v['class'], v.current_value]));
  const lastValue = {}, lastTyped = {};
  INVEST_CLASSES.forEach((c) => { const p = parseFloat(settings['prior_value.' + c]); lastValue[c] = Number.isFinite(p) ? p : null; });
  // the other types have no prior_value setting: they start from the last value typed before the first month
  extra.forEach((c) => {
    const before = values.filter((v) => v['class'] === c && v.budget_month < months[0]).sort((a, b) => (a.budget_month < b.budget_month ? -1 : 1)).pop();
    lastValue[c] = before ? before.current_value : null;
    lastTyped[c] = before ? before.budget_month : null;
  });
  const invested = new Map();
  txns.forEach((t) => {
    if (t.deleted) return;
    const cls = types.classOf[t.category];
    if (!cls || !all.includes(cls)) return;
    const k = t.budget_month + '|' + cls;
    invested.set(k, (invested.get(k) || 0) + (t.direction === 'Credit' ? -t.amount : t.amount));
  });
  const boughtSince = {};                                                    // other types: money put in since their last typed value
  let cumulative = priorInvested;
  return months.map((month) => {
    const inv = {}, val = {}, carried = {}, classes = [];
    let investedTotal = 0, allKnown = true, valueTotal = 0, anyTyped = false;
    all.forEach((c) => {
      const isExtra = extra.includes(c);
      inv[c] = Math.round((invested.get(month + '|' + c) || 0) * 100) / 100;
      investedTotal += inv[c];
      const k = month + '|' + c;
      if (typed.has(k)) { lastValue[c] = typed.get(k); carried[c] = false; anyTyped = true; boughtSince[c] = false; } else { carried[c] = true; if (inv[c] > 0) boughtSince[c] = true; }
      val[c] = lastValue[c];
      // a type bought again after it was sold: its old 0 says nothing about what the new money is worth
      if (isExtra && carried[c] && boughtSince[c] && !(val[c] > 0)) val[c] = null;
      if (isExtra && !inv[c] && !(val[c] > 0) && !(val[c] === null && boughtSince[c])) return;    // not held and nothing happened: left out
      classes.push(c);
      if (val[c] === null) allKnown = false; else valueTotal += val[c];
    });
    cumulative += investedTotal;
    const hasValues = anyTyped && allKnown;
    return {
      month, classes, invested: inv, investedTotal: Math.round(investedTotal * 100) / 100, cumulativeInvested: Math.round(cumulative * 100) / 100,
      values: val, carried, hasValues, valueTotal: hasValues ? Math.round(valueTotal * 100) / 100 : null,
      gain: hasValues && cumulative > 0 ? (valueTotal - cumulative) / cumulative : null
    };
  });
}

/** "2 hours ago", "3 days ago": for the backup card. */
export function ago(iso, now = Date.now()) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'never';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 90) return 'just now';
  const m = Math.round(s / 60);
  if (m < 90) return `${m} minutes ago`;
  const hrs = Math.round(m / 60);
  if (hrs < 36) return `${hrs} hours ago`;
  return `${Math.round(hrs / 24)} days ago`;
}

/** Turns the server's backup status into one headline, a level (ok / warn / bad) and detail lines. */
export function backupHealth(st) {
  if (!st || !st.has_run) {
    return { level: 'bad', headline: 'No backup has run yet', lines: ['Run installBackupTrigger and backupNow in the Apps Script editor, or tap "Back up now".'] };
  }
  const now = st.now ? Date.parse(st.now) : Date.now();
  const lines = [];
  const d = st.drive || {};
  lines.push(d.last_ok_at ? `Google Drive: ${ago(d.last_ok_at, now)}${d.folder ? ` (folder ${d.folder})` : ''}` : 'Google Drive: no good backup yet');
  const g = st.github || {};
  lines.push(g.configured ? (g.last_ok_at ? `GitHub: checked ${ago(g.last_ok_at, now)}` : 'GitHub: no good backup yet') : 'GitHub: not set up yet');
  if (!st.trigger_installed) lines.push('The backup schedule is not installed (run installBackupTrigger in the editor).');
  if (st.ok === false && st.error) lines.push(`Last attempt failed: ${st.error}`);
  let level = 'ok', headline = 'Backups are up to date';
  if (st.stale || st.ok === false || !st.trigger_installed) {
    level = st.stale ? 'bad' : 'warn';
    headline = st.stale ? 'Backup is overdue' : 'Backup needs attention';
  } else if (!g.configured) {
    level = 'warn';
    headline = 'Only one backup copy (Drive); GitHub copy not set up';
  }
  return { level, headline, lines };
}
