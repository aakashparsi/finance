// Investment KPIs. Pure functions (no screen, no network), unit-tested against an independent Python calculation.
//
// Inputs: the entries (transactions), the typed month-end values, the budgets. Definitions (agreed with the owner):
//   invested   = money put in, net of money taken out (a Credit on an investment category is a withdrawal; a sale is one)
//   value      = the latest month-end value typed for the class, up to the "as of" month
//   gain       = value - invested, and gain % on invested
//   per year   = XIRR over every dated entry, with the value as the last cash flow (null when it cannot be computed)
//   this FY    = value now - value at the end of last March - money added since (Modified Dietz % on average money at work)
//   by FY      = the same, for each earlier financial year whose opening values cover every class that held money
// Advance deposits (Adv RD, a prepaid account) are NOT investments: they count when the instalment is paid.

export const KPI_CLASSES = ['IND Stocks', 'US Stocks', 'Mutual Funds', 'RD', 'NPS', 'Crypto'];
export const CATEGORY_CLASS = { 'Stocks': 'IND Stocks', 'US Stocks': 'US Stocks', "MF's": 'Mutual Funds', 'RD': 'RD', 'NPS': 'NPS', 'Crypto': 'Crypto' };
/** The only categories the Invest screen reads, so it asks the server for these rows instead of every entry. */
export const INVEST_CATEGORIES = Object.keys(CATEGORY_CLASS);
const LEGACY_STOCKS = 'Stocks (IND+US)';   // the old tab's combined class before Mar 2025
/** The six types the screen knew before it followed the Investment group; also what tests and the speed check use. */
export const DEFAULT_TYPES = { classes: KPI_CLASSES, classOf: CATEGORY_CLASS, categories: INVEST_CATEGORIES };
// Two categories have always had their values typed under another name.
const CLASS_NAME = { 'Stocks': 'IND Stocks', "MF's": 'Mutual Funds' };

/**
 * The investment types (open item 25): every category in the Investment group that is switched on or has a month-end value, so
 * a category the owner adds there (Silver, Land) becomes a type. A switched-off one that was never valued (Gold) stays out, as
 * decided when the history was imported. The six known types keep their order; new ones follow in category order.
 */
export function investTypes(categories, values) {
  if (!categories) return DEFAULT_TYPES;
  const valued = new Set((values || []).map((v) => v['class']));
  const classOf = {};
  categories.filter((c) => c.group === 'Investment').sort((a, b) => a.sort_order - b.sort_order).forEach((c) => {
    const cls = CLASS_NAME[c.name] || c.name;
    if (c.active || valued.has(cls)) classOf[c.name] = cls;
  });
  const rank = (c) => (KPI_CLASSES.includes(c) ? KPI_CLASSES.indexOf(c) : KPI_CLASSES.length);
  const classes = [...new Set(Object.values(classOf))].map((c, i) => [c, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
  return { classes, classOf, categories: Object.keys(classOf).sort() };
}
const MS_DAY = 86400000;
const MIN_DAYS_FOR_ANNUAL = 60;

// ----------------------------------------------------------------------------- dates
export const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
export const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)); };
export const monthStart = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1, 1)); };
export const shiftMonth = (m, delta) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const days = (a, b) => Math.round((b - a) / MS_DAY);
const FAR_DAYS = 45;

/** The date an entry counts from. A date more than 45 days outside its budget month is treated as a typo (the same rule the history import uses): the 1st of the budget month. */
export function effectiveDate(t) {
  const first = monthStart(t.budget_month), last = monthEnd(t.budget_month);
  if (!t.date) return first;
  const d = parseISO(t.date);
  const outside = d < first ? days(d, first) : d > last ? days(last, d) : 0;
  return outside > FAR_DAYS ? first : d;
}

// ----------------------------------------------------------------------------- the maths
/** Annualised money-weighted return. cfs: [{date: Date, amount}] where money you put in is NEGATIVE and money you get back POSITIVE. */
export function xirr(cfs) {
  if (cfs.length < 2) return null;
  const sorted = cfs.slice().sort((a, b) => a.date - b.date);
  if (!sorted.some((c) => c.amount < 0) || !sorted.some((c) => c.amount > 0)) return null;
  if (days(sorted[0].date, sorted[sorted.length - 1].date) < MIN_DAYS_FOR_ANNUAL) return null;
  const t0 = sorted[0].date;
  const f = (r) => sorted.reduce((s, c) => s + c.amount / Math.pow(1 + r, days(t0, c.date) / 365), 0);
  let lo = -0.95, hi = 10;
  if (f(lo) * f(hi) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (f(lo) * f(mid) <= 0) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}

/** Earnings over a period and the return on the average money at work. flows: [{date, amount}] money added (+) or taken out (-) inside the period. */
export function modifiedDietz({ openValue, flows, endValue, start, end }) {
  const total = Math.max(days(start, end), 1);
  const added = flows.reduce((s, f) => s + f.amount, 0);
  const weighted = flows.reduce((s, f) => s + f.amount * (days(f.date, end) / total), 0);
  const earned = endValue - openValue - added;
  const base = openValue + weighted;
  return { earned, added, pct: base > 0 ? earned / base : null };
}

// ----------------------------------------------------------------------------- values and flows
/** Map class -> [{month, value}] sorted by month. */
export function valueSeries(values) {
  const m = new Map();
  values.forEach((v) => {
    const list = m.get(v['class']) || [];
    list.push({ month: v.budget_month, value: Number(v.current_value) });
    m.set(v['class'], list);
  });
  m.forEach((list) => list.sort((a, b) => (a.month < b.month ? -1 : 1)));
  return m;
}

/** The latest typed value of a class at or before `month`, or null. */
export function valueAtOrBefore(series, cls, month) {
  const list = series.get(cls) || [];
  let found = null;
  for (const e of list) { if (e.month <= month) found = e; else break; }
  return found;
}

/** The newest month (at or before `month`) for which any current class has a typed value: the "as of" of a total. */
export function latestValueMonth(series, month, classes = KPI_CLASSES) {
  let latest = null;
  [...classes, LEGACY_STOCKS].forEach((cls) => {
    const v = valueAtOrBefore(series, cls, month);
    if (v && (!latest || v.month > latest)) latest = v.month;
  });
  return latest;
}

/** Total value at a month, summing the classes once: the old combined Stocks class only counts when no IND/US value exists yet. */
export function totalValueAt(series, month, classes = KPI_CLASSES) {
  let total = 0, any = false;
  for (const cls of classes) {
    const v = valueAtOrBefore(series, cls, month);
    if (v) { total += v.value; any = true; }
  }
  const split = valueAtOrBefore(series, 'IND Stocks', month) || valueAtOrBefore(series, 'US Stocks', month);
  if (!split) {
    const legacy = valueAtOrBefore(series, LEGACY_STOCKS, month);
    if (legacy) { total += legacy.value; any = true; }
  }
  return any ? total : null;
}

/** Dated money in (+) and out (-) per class, up to `asOfDate`. Deleted rows, zero amounts and other categories are ignored. */
export function investmentFlows(txns, asOfDate, types = DEFAULT_TYPES) {
  const out = Object.fromEntries(types.classes.map((c) => [c, []]));
  txns.forEach((t) => {
    if (t.deleted) return;
    const cls = types.classOf[t.category];
    if (!cls || !(t.amount > 0)) return;
    const date = effectiveDate(t);
    if (date > asOfDate) return;
    out[cls].push({ date, amount: t.direction === 'Credit' ? -t.amount : t.amount, month: t.budget_month, cls });
  });
  types.classes.forEach((c) => out[c].sort((a, b) => a.date - b.date));
  return out;
}

/** The latest month that has a typed value for one of the current classes. */
export function asOfMonthOf(values, types = DEFAULT_TYPES) {
  let m = null;
  values.forEach((v) => { if (types.classes.includes(v['class']) && (!m || v.budget_month > m)) m = v.budget_month; });
  return m;
}

// ----------------------------------------------------------------------------- the KPIs
const ymOf = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

function oneClass({ cls, flows, series, asOf, asOfDate, fyStart }) {
  const invested = flows.reduce((s, f) => s + f.amount, 0);
  const v = valueAtOrBefore(series, cls, asOf);
  const value = v ? v.value : 0;
  const hasAnything = flows.length > 0 || value > 0;
  const cfs = flows.map((f) => ({ date: f.date, amount: -f.amount }));
  if (value > 0) cfs.push({ date: asOfDate, amount: value });
  const openMonth = shiftMonth(fyStart, -1);
  const open = valueAtOrBefore(series, cls, openMonth);
  const fyFlows = flows.filter((f) => f.date >= monthStart(fyStart));
  const fy = modifiedDietz({ openValue: open ? open.value : 0, flows: fyFlows, endValue: value, start: monthEnd(openMonth), end: asOfDate });
  return {
    cls, hasAnything, invested, value, valueMonth: v ? v.month : null, carried: !!v && v.month < asOf,
    since: flows.length ? ymOf(flows[0].date) : null, until: flows.length ? ymOf(flows[flows.length - 1].date) : null,   // first and last entry month (flows are sorted by date)
    gain: invested > 0 || value > 0 ? value - invested : null, gainPct: invested > 0 ? (value - invested) / invested : null,
    realised: invested < 0 && value === 0 ? -invested : null,     // a closed position: money back minus money in
    xirr: xirr(cfs), fy: { open: open ? open.value : 0, added: fy.added, earned: fy.earned, pct: fy.pct }
  };
}

/**
 * The month a type was last emptied, if it was bought again afterwards (open item 25): a month-end value of 0 typed after money went in,
 * or a sale that brought back at least everything put in with no value above 0 typed that month. null when the type was never emptied
 * or nothing was bought after. Flows are sorted by date and already cut at the as-of month.
 */
export function lastExit(flows, series, cls, asOf) {
  const list = (series.get(cls) || []).filter((e) => e.month <= asOf);
  const exits = new Set(list.filter((e) => e.value === 0 && flows.some((f) => f.date <= monthEnd(e.month))).map((e) => e.month));
  let net = 0;
  flows.forEach((f) => {
    net += f.amount;
    const m = ymOf(f.date), typed = list.find((e) => e.month === m);
    if (f.amount < 0 && net <= 0.005 && !(typed && typed.value > 0)) exits.add(m);
  });
  const later = [...exits].filter((m) => flows.some((f) => f.date > monthEnd(m))).sort();
  return later.length ? later[later.length - 1] : null;
}

/** Everything the screen shows. opts: { fyStart: 'yyyy-MM', asOf?: 'yyyy-MM', types? (investTypes) } */
export function computeKpis(txns, values, opts) {
  const fyStart = opts.fyStart;
  const types = opts.types || DEFAULT_TYPES;
  const series = valueSeries(values);
  const asOf = opts.asOf || asOfMonthOf(values, types);
  if (!asOf) return null;
  const asOfDate = monthEnd(asOf);
  const flows = investmentFlows(txns, asOfDate, types);
  // Two views of each type: its whole history, which the portfolio totals use (they must not change when a type is emptied and
  // bought again), and the holding it is in now, which its own tile shows, with the earlier holding as a note.
  const full = types.classes.map((cls) => oneClass({ cls, flows: flows[cls], series, asOf, asOfDate, fyStart })).filter((c) => c.hasAnything);
  const classes = full.map((c) => {
    const exit = lastExit(flows[c.cls], series, c.cls, asOf);
    if (!exit) return { ...c };
    const before = flows[c.cls].filter((f) => f.date <= monthEnd(exit)), after = flows[c.cls].filter((f) => f.date > monthEnd(exit));
    const own = new Map(series);
    own.set(c.cls, (series.get(c.cls) || []).filter((e) => e.month > exit));
    const now = oneClass({ cls: c.cls, flows: after, series: own, asOf, asOfDate, fyStart });
    // it ends at its last entry, like a sold type's line, not at the month its 0 was typed
    now.earlier = { since: ymOf(before[0].date), until: ymOf(before[before.length - 1].date), gain: -before.reduce((s, f) => s + f.amount, 0) };
    return now;
  });

  const allFlows = types.classes.flatMap((c) => flows[c]);
  const invested = full.reduce((s, c) => s + c.invested, 0);
  const value = full.reduce((s, c) => s + c.value, 0);
  const cfs = allFlows.map((f) => ({ date: f.date, amount: -f.amount }));
  if (value > 0) cfs.push({ date: asOfDate, amount: value });
  const openMonth = shiftMonth(fyStart, -1);
  const openTotal = full.reduce((s, c) => s + c.fy.open, 0);
  const fyFlows = allFlows.filter((f) => f.date >= monthStart(fyStart));
  const fy = modifiedDietz({ openValue: openTotal, flows: fyFlows, endValue: value, start: monthEnd(openMonth), end: asOfDate });
  const total = { invested, value, gain: value - invested, gainPct: invested > 0 ? (value - invested) / invested : null, xirr: xirr(cfs),
    fy: { open: openTotal, added: fy.added, earned: fy.earned, pct: fy.pct } };
  classes.forEach((c) => { c.share = value > 0 ? c.value / value : null; });
  const missing = classes.filter((c) => c.valueMonth === null && c.invested > 0).map((c) => c.cls);
  return { asOf, fyStart, classes, total, byFy: fyHistory(allFlows, series, asOf, asOfDate, fyStart, types.classes), notValued: missing };
}

// ----------------------------------------------------------------------------- portfolio over time (open item 26)
/**
 * One point per month that has any month-end value typed, up to `asOf`: {month, value, putIn, gain, gainPct}.
 * value = each type's latest typed value (the owner's rule: a value is carried until a value is typed again, and is 0 only once 0 is
 * typed, as for Crypto after its sale; so the last point is the Portfolio figure even while a month is only partly typed);
 * putIn = net money put in up to that month's end, from every dated entry (a month with no entries adds nothing).
 * A type joins BOTH sums from the first month it has a value typed: RD held money from 2022 but was first valued in Mar 2024, and
 * counting its money without its value would draw a loss that never happened. IND and US Stocks join with the old combined
 * 'Stocks (IND+US)' value, which stands for both until they were typed apart (Mar 2025).
 */
export function portfolioSeries(txns, values, asOf, types = DEFAULT_TYPES) {
  if (!asOf) return [];
  const STOCKS = ['IND Stocks', 'US Stocks', LEGACY_STOCKS];
  const typed = new Map(), first = {};
  values.forEach((v) => {
    const c = v['class'], m = v.budget_month;
    if ((!types.classes.includes(c) && c !== LEGACY_STOCKS) || m > asOf) return;
    if (!typed.has(m)) typed.set(m, new Map());
    typed.get(m).set(c, Number(v.current_value));
    if (!first[c] || m < first[c]) first[c] = m;
  });
  const stocksFrom = STOCKS.map((c) => first[c]).filter(Boolean).sort()[0];
  const joins = (c) => (STOCKS.includes(c) ? stocksFrom : first[c]);
  const splitFrom = ['IND Stocks', 'US Stocks'].map((c) => first[c]).filter(Boolean).sort()[0];
  const flows = investmentFlows(txns, monthEnd(asOf), types);
  const last = {};
  return [...typed.keys()].sort().map((month) => {
    const row = typed.get(month), end = monthEnd(month);
    row.forEach((v, c) => { last[c] = v; });
    let value = 0, putIn = 0;
    types.classes.forEach((c) => {
      const from = joins(c);
      if (!from || month < from) return;
      value += last[c] || 0;
      for (const f of flows[c]) { if (f.date > end) break; putIn += f.amount; }
    });
    // the old combined value stands for IND and US until they were first typed apart
    if (!(splitFrom && month >= splitFrom)) value += last[LEGACY_STOCKS] || 0;
    value = Math.round(value * 100) / 100; putIn = Math.round(putIn * 100) / 100;
    return { month, value, putIn, gain: Math.round((value - putIn) * 100) / 100, gainPct: putIn > 0 ? (value - putIn) / putIn : null };
  });
}

/** The points of one period of the switch: the last 6 or 12 calendar months up to the last point, or all. */
export function seriesWindow(series, range) {
  if (!series.length || range === 'all') return series;
  const last = series[series.length - 1].month;
  const from = shiftMonth(last, range === '1y' ? -11 : -5);
  return series.filter((p) => p.month >= from);
}

/** Earnings for every financial year whose opening values cover every class that held money (otherwise the year would be nonsense). */
export function fyHistory(allFlows, series, asOf, asOfDate, currentFyStart, classes = KPI_CLASSES) {
  if (!allFlows.length) return [];
  const sorted = allFlows.slice().sort((a, b) => a.date - b.date);
  const firstYear = sorted[0].date.getUTCFullYear();
  const out = [];
  for (let y = firstYear - 1; y <= Number(currentFyStart.slice(0, 4)); y++) {
    const start = `${y}-04`, openMonth = `${y}-03`, closeMonth = `${y + 1}-03`;
    const current = start === currentFyStart;
    const endMonth = current ? asOf : closeMonth;
    if (!current && endMonth > asOf) continue;
    const label = `FY${String(y).slice(2)}-${String(y + 1).slice(2)}`;
    const flowsOf = (cls) => allFlows.filter((f) => f.cls === cls);
    const open = totalValueAt(series, openMonth, classes);
    const close = totalValueAt(series, endMonth, classes);
    // every class (stocks as one group) that held money at the opening needs an opening value
    const heldAtOpen = (cls) => flowsOf(cls).filter((f) => f.date <= monthEnd(openMonth)).reduce((s, f) => s + f.amount, 0) > 0;
    const stocksHeld = heldAtOpen('IND Stocks') || heldAtOpen('US Stocks');
    const stocksValued = !!(valueAtOrBefore(series, 'IND Stocks', openMonth) || valueAtOrBefore(series, 'US Stocks', openMonth) || valueAtOrBefore(series, LEGACY_STOCKS, openMonth));
    const gaps = classes.filter((c) => !['IND Stocks', 'US Stocks', 'Crypto'].includes(c) && heldAtOpen(c) && !valueAtOrBefore(series, c, openMonth));
    if (stocksHeld && !stocksValued) gaps.push('Stocks');
    if (open === null || close === null || gaps.length) {
      out.push({ fy: label, ok: false, reason: open === null || close === null ? 'no values typed' : `no opening value for ${gaps.join(', ')}` });
      continue;
    }
    const inFy = allFlows.filter((f) => f.date > monthEnd(openMonth) && f.date <= monthEnd(endMonth));
    const d = modifiedDietz({ openValue: open, flows: inFy, endValue: close, start: monthEnd(openMonth), end: monthEnd(endMonth) });
    out.push({ fy: label, ok: true, open, added: d.added, close, earned: d.earned, pct: d.pct, current });
  }
  return out;
}

/**
 * Budget against money put in, per class and in total, from the start of the financial year to `toMonth` (the current month,
 * so this month's budget counts at once: the owner aims to invest 100% of it). Months follow budget_month, as on the Budget tab.
 * Every investment type counts, Crypto included now that it can be bought again (open item 25). null when no investment budget is set.
 * budgets: [{budget_month, category, amount}]
 */
export function budgetVsInvested(txns, budgets, fyStart, toMonth, types = DEFAULT_TYPES) {
  const yearEnd = shiftMonth(fyStart, 11);
  const to = toMonth < yearEnd ? toMonth : yearEnd;
  const inRange = (m) => m >= fyStart && m <= to;
  const by = {};
  const slot = (cat) => { const cls = types.classOf[cat]; return cls ? (by[cls] = by[cls] || { budgeted: 0, invested: 0 }) : null; };
  budgets.forEach((b) => { const s = inRange(b.budget_month) && slot(b.category); if (s) s.budgeted += Number(b.amount) || 0; });
  txns.forEach((t) => {
    const s = !t.deleted && t.amount > 0 && inRange(t.budget_month) && slot(t.category);
    if (s) s.invested += t.direction === 'Credit' ? -t.amount : t.amount;
  });
  const r2 = (x) => Math.round(x * 100) / 100;
  const done = (s) => ({ budgeted: r2(s.budgeted), invested: r2(s.invested), gap: r2(s.budgeted - s.invested), pct: s.budgeted > 0 ? s.invested / s.budgeted : null });
  const classes = {};
  Object.keys(by).forEach((c) => { classes[c] = done(by[c]); });
  const total = done(Object.values(by).reduce((a, s) => ({ budgeted: a.budgeted + s.budgeted, invested: a.invested + s.invested }), { budgeted: 0, invested: 0 }));
  return total.budgeted > 0 ? { from: fyStart, to, classes, total } : null;
}

/** Cash set aside in prepaid accounts (the Adv RD): shown next to RD, never counted as invested. summaryAccounts: [{name, kind, closing}] */
export function advanceBalances(summaryAccounts) {
  return (summaryAccounts || []).filter((a) => a.kind === 'prepaid' && a.closing > 0.005).map((a) => ({ name: a.name, balance: a.closing }));
}
