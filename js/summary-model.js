// What the Summary headline says, computed from the getSummary reply. Pure and unit-tested; the view only formats and draws.
import * as kpi from './kpi.js';
import { dateLabel } from './calc.js';

const EPS = 0.005;
const PACE_TOLERANCE = 0.10;       // spending may run this far ahead of the calendar before it is called "ahead of pace"
const pad = (n) => String(n).padStart(2, '0');

/** 'past' | 'current' | 'future' for a budget month, against the local calendar. */
export function monthState(month, now = new Date()) {
  const cur = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  return month < cur ? 'past' : month > cur ? 'future' : 'current';
}

export const daysInMonth = (month) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();

/**
 * Budget health. level: nobudget | over | upcoming | under (a finished month within budget) | ahead | ontrack | nopace.
 * The pace is judged on the EVERYDAY categories the owner ticked in Settings only: the rest of the budget is investments and bills
 * paid on fixed dates early in the month, which would make almost every month look "ahead" (open item 19). With none ticked there is
 * no pace verdict (nopace). `everyday` is a list of category names.
 */
export function health(s, now = new Date(), everyday = []) {
  const budget = s.totals.budget, spent = s.totals.spend;
  const left = Math.round((budget - spent) * 100) / 100;
  const usedPct = budget > EPS ? spent / budget : null;
  const state = monthState(s.budget_month, now);
  const base = { budget, spent, left, usedPct, state, elapsedPct: null };
  if (!(budget > EPS)) return { ...base, level: 'nobudget' };
  if (spent > budget + EPS) return { ...base, level: 'over', over: Math.round((spent - budget) * 100) / 100 };
  if (state === 'future') return { ...base, level: 'upcoming' };
  if (state === 'past') return { ...base, level: 'under' };
  const elapsedPct = Math.min(1, now.getDate() / daysInMonth(s.budget_month));
  const chosen = new Set(everyday), mine = s.categories.filter((c) => chosen.has(c.category));
  const eBudget = mine.reduce((t, c) => t + c.budget, 0), eSpent = mine.reduce((t, c) => t + c.spend, 0);
  if (!(eBudget > EPS)) return { ...base, elapsedPct, level: 'nopace' };
  const eUsed = eSpent / eBudget;
  return { ...base, elapsedPct, everyday: { budget: eBudget, spent: eSpent, usedPct: eUsed }, level: eUsed > elapsedPct + PACE_TOLERANCE ? 'ahead' : 'ontrack' };
}

/** The everyday categories saved in the settings (a JSON list under pace.everyday); anything unreadable means none. */
export function everydayOf(settings) {
  try {
    const v = JSON.parse((settings && settings['pace.everyday']) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch (e) { return []; }
}

/** Where the month's money went: spend per budget group, and the biggest categories outside the investment group. */
export function spendingBreakdown(s, investmentGroup = 'Investment') {
  const byGroup = new Map();
  s.groups.forEach((g) => byGroup.set(g.group, 0));
  s.categories.forEach((c) => { if (c.spend > EPS) byGroup.set(c.group, (byGroup.get(c.group) || 0) + c.spend); });
  const total = [...byGroup.values()].reduce((t, v) => t + v, 0);
  const groups = [...byGroup.entries()].filter(([, v]) => v > EPS).map(([group, spent]) => ({ group, spent, pct: total > 0 ? spent / total : 0 }));
  const top = s.categories.filter((c) => c.group !== investmentGroup && c.spend > EPS)
    .sort((a, b) => b.spend - a.spend).slice(0, 5).map((c) => ({ category: c.category, group: c.group, spent: c.spend }));
  const biggest = top.length ? top[0].spent : 0;
  return { total, groups, top: top.map((t) => ({ ...t, share: biggest > 0 ? t.spent / biggest : 0 })) };
}

/** Accounts plus investments. Investments are the latest typed values at or before the month (null when none exist yet). */
export function netWorth(s, investmentValues, month) {
  const series = kpi.valueSeries(investmentValues || []);
  const investments = kpi.totalValueAt(series, month);
  const accounts = s.accounts_total.closing;
  return { accounts, investments, investmentsAsOf: investments === null ? null : kpi.latestValueMonth(series, month), total: accounts + (investments || 0) };
}

/** Accounts that did nothing this month and hold nothing are "settled": the view folds them away. */
export function splitAccounts(s) {
  const settled = (a) => Math.abs(a.closing) < EPS && Math.abs(a.opening) < EPS && Math.abs(a.debited) < EPS && Math.abs(a.credited) < EPS;
  return { active: s.accounts.filter((a) => !settled(a)), settled: s.accounts.filter(settled) };
}

/** How many categories are over budget (for the collapsed Budget header). */
export function overBudgetCount(s) {
  return s.categories.filter((c) => c.balance < -EPS).length;
}

/**
 * The "Last expense: 06 Dec" line for the month on screen. The server decides which entry counts (see lastExpenseDate_ in Summary.gs); this only words it.
 * Returns null when the reply has no such field (an older backend still deployed), so the screen simply shows nothing.
 * The year is added only when it is not the current one.
 */
export function lastExpenseLine(s, now = new Date()) {
  if (!s || !s.last_expense) return null;
  const d = s.last_expense.date;
  if (!d) return 'Last expense: not updated this month';
  return `Last expense: ${dateLabel(d)}${Number(d.slice(0, 4)) === now.getFullYear() ? '' : ' ' + d.slice(0, 4)}`;
}

/** What the Extra amount tile says under its figure. The server decides what is set aside (see Summary.gs). */
export function extraLine(s) {
  if (s.extra.month_over) return 'All the money in your accounts at the end of this month.';
  return s.totals.balance < 0
    ? 'All the money in your accounts. You are over budget, so nothing is set aside.'
    : 'Money in your accounts minus the budget not spent yet.';
}
