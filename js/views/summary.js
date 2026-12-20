import { h, append } from '../dom.js';
import { icon } from '../icons.js';
import * as calc from '../calc.js';
import * as model from '../summary-model.js';
import { S, app } from '../state.js';
import { monthNav, loading, openEntriesFor, toast, readOnlyNote } from '../ui.js';
import { sameData } from '../store.js';

export async function viewSummary(el, alive) {
  append(el, [monthNav(app.render), readOnlyNote(S.month)]);      // dom append: skips null (the native one would print "null")
  const holder = h('div', { class: 'stack' }, loading());
  el.append(holder);
  const params = { budget_month: S.month };
  // A month seen before appears at once from memory; the fresh copy replaces it only if something changed.
  const seen = app.store.peek('getSummary', params);
  if (seen) holder.replaceChildren(...cards(seen.value));
  let s;
  try {
    s = await app.store.fetch('getSummary', params);
  } catch (e) {
    if (!seen) throw e;
    if (alive()) toast('Could not refresh: showing the last numbers loaded', { error: true });
    return;
  }
  if (!alive()) return;
  if (!seen || !sameData(seen.value, s)) holder.replaceChildren(...cards(s));
}

const whole = (n) => calc.inr(Math.round(n));
const percent = (x) => `${Math.round(x * 100)}%`;
const investmentValues = () => (S.boot && S.boot.investment_values) || [];
// chip class and wording per budget-health level (see summary-model.js for how the level is decided)
const LEVEL = { nobudget: ['info', 'No budget set'], over: ['bad', 'Over budget'], upcoming: ['info', 'Not started'], under: ['ok', 'Within budget'],
  ahead: ['warn', 'Ahead of pace'], ontrack: ['ok', 'On track'], nopace: ['ok', 'Within budget so far'] };

const paceLine = (hl) => `Everyday spending is ${percent(hl.everyday.usedPct)} of its budget with ${percent(hl.elapsedPct)} of the month gone. All spending: ${percent(hl.usedPct)} of the budget.`;

function snapshot(s) {
  const hl = model.health(s, new Date(), model.everydayOf(S.boot && S.boot.settings));
  const [chipKind, chipText] = LEVEL[hl.level];
  const detail = {
    nobudget: () => 'Set this month\'s budget in the Budget tab.',
    over: () => `Spent ${calc.inr(hl.spent)} of ${calc.inr(hl.budget)} (${percent(hl.usedPct)} of the budget).`,
    upcoming: () => `Budget ${calc.inr(hl.budget)} for ${calc.monthLabel(s.budget_month)}.`,
    under: () => `Spent ${percent(hl.usedPct)} of the budget.`,
    ahead: () => paceLine(hl),
    ontrack: () => paceLine(hl),
    nopace: () => `Spent ${percent(hl.usedPct)} of the budget. Tick your everyday categories under Settings > Everyday spending to get a pace check.`
  }[hl.level]();
  const meterKind = hl.level === 'over' ? 'bad' : '';
  const eFill = hl.everyday ? Math.min(1, Math.max(0, hl.everyday.usedPct)) : 0;
  const fill = hl.usedPct === null ? 0 : Math.min(1, Math.max(0, hl.usedPct));
  return h('section', { class: 'card hero snap' },
    h('div', { class: 'top' }, h('div', { class: 'hero-label' }, 'Left to spend'), h('span', { class: `chip chip-${chipKind}` }, chipText)),
    h('div', { class: `big num ${hl.left < 0 ? 'out' : ''}` }, calc.inr(hl.left)),
    hl.usedPct === null ? null : h('div', { class: `meter ${meterKind}`, role: 'img', 'aria-label': `${percent(hl.usedPct)} of the budget spent` },
      h('div', { class: 'fill', style: `width:${(fill * 100).toFixed(1)}%` }),
      ),
    hl.everyday ? h('div', { class: 'pace' },
      h('div', { class: 'pace-label' }, h('span', null, 'Everyday spending'), h('span', { class: 'num' }, `${calc.inr(hl.everyday.spent)} of ${calc.inr(hl.everyday.budget)}`)),
      h('div', { class: `meter sm ${hl.level === 'ahead' ? 'warn' : ''}`, role: 'img', 'aria-label': `${percent(hl.everyday.usedPct)} of the everyday budget spent, ${percent(hl.elapsedPct)} of the month gone` },
        h('div', { class: 'fill', style: `width:${(eFill * 100).toFixed(1)}%` }),
        h('div', { class: 'tick', style: `left:${(hl.elapsedPct * 100).toFixed(1)}%`, title: 'Today' }))) : null,
    h('p', { class: 'detail' }, detail));
}

function tiles(s) {
  const status = { 'ALL GOOD': ['good', 'All good'], 'EXTRA AMOUNT': ['extra', 'Has extra'], 'RE-CHECK': ['recheck', 'Re-check'] }[s.extra.status];
  const nw = model.netWorth(s, investmentValues(), s.budget_month);
  return h('div', { class: 'tiles' },
    h('section', { class: 'card tile' }, h('div', { class: 'label' }, 'Extra amount'), h('div', { class: 'val num' }, calc.inr(s.extra.amount)),
      h('span', { class: `chip chip-${status[0]}` }, status[1]),
      h('p', { class: 'sub' }, 'Money in your accounts minus the budget not spent yet.')),
    h('section', { class: 'card tile' }, h('div', { class: 'label' }, 'Net worth'), h('div', { class: 'val num' }, whole(nw.total)),
      h('p', { class: 'sub' }, nw.investments === null
        ? `Accounts ${whole(nw.accounts)}. No investment values typed yet.`
        : `Accounts ${whole(nw.accounts)} + investments ${whole(nw.investments)} (values as of ${calc.monthLabelShort(nw.investmentsAsOf)}).`)));
}

function spending(s) {
  const b = model.spendingBreakdown(s);
  if (!(b.total > 0)) return null;
  return h('section', { class: 'card' }, h('h2', null, `Where the money went · ${whole(b.total)}`),
    h('div', { class: 'stackbar', role: 'img', 'aria-label': b.groups.map((g) => `${g.group} ${percent(g.pct)}`).join(', ') },
      b.groups.map((g, i) => h('span', { class: `g${Math.min(i, 3)}`, style: `flex:${g.spent} 1 0` }))),
    b.groups.map((g, i) => h('div', { class: 'legend-row' }, h('span', { class: `dot g${Math.min(i, 3)}` }), h('span', { class: 'nm' }, g.group),
      h('span', { class: 'num' }, whole(g.spent)), h('span', { class: 'pc num' }, percent(g.pct)))),
    b.top.length ? h('div', { class: 'rank-title' }, 'Biggest categories (not counting investments)') : null,
    b.top.map((t) => h('button', { class: 'rank brow-reset', type: 'button', onclick: () => openEntriesFor({ category: t.category }) },
      h('span', null, t.category), h('span', { class: 'num' }, whole(t.spent)),
      h('div', { class: 'bar-track', 'aria-hidden': 'true' }, h('div', { class: 'bar', style: `width:${Math.max(3, Math.round(t.share * 100))}%` })))));
}

/** A card whose details fold away. Whether it is open is remembered while you move between months. */
function fold(key, title, meta, ...body) {
  const d = h('details', { class: 'card fold' },
    h('summary', null, h('span', { class: 't' }, title), h('span', { class: 'm' }, meta, icon('chevron-down', 18))),
    h('div', { class: 'body' }, body));
  d.open = !!S.open[key];
  d.addEventListener('toggle', () => { S.open[key] = d.open; });
  return d;
}

function budgetFold(s) {
  const over = model.overBudgetCount(s);
  const grid = [h('div', { class: 'grid-head' }, h('span', null, 'Category · budget'), h('span', null, 'Spent'), h('span', null, 'Left'))];
  s.groups.forEach((g) => {
    grid.push(h('div', { class: 'group-head' }, h('span', null, g.group), h('small', null, `${calc.pct(g.pct)} of budget`)));
    s.categories.filter((c) => c.group === g.group).forEach((c) => {
      const cls = calc.balanceClass(c.budget, c.balance);
      grid.push(h('button', { class: 'brow', type: 'button', onclick: () => openEntriesFor({ category: c.category }) },
        h('span', { class: 'name' }, c.category, h('span', { class: 'sub num' }, `Budget ${calc.inr(c.budget)}`)),
        h('span', { class: 'num' }, calc.inr(c.spend)),
        h('span', { class: 'num' }, h('span', { class: `pill ${cls}`, title: calc.BALANCE_HINT[cls] }, calc.inr(c.balance)))));
    });
  });
  grid.push(h('div', { class: 'trow' }, h('span', null, 'Total', h('span', { class: 'sub num' }, `Budget ${calc.inr(s.totals.budget)}`)),
    h('span', { class: 'num' }, calc.inr(s.totals.spend)),
    h('span', { class: 'num' }, h('span', { class: `pill ${calc.balanceClass(s.totals.budget, s.totals.balance)}` }, calc.inr(s.totals.balance)))));
  return fold('budget', 'Budget by category', over ? h('span', { class: 'out' }, `${over} over budget`) : 'All within budget', ...grid);
}

function accountRow(a) {
  const words = calc.balanceWords(a.kind, a.closing);
  const cls = a.closing < -0.005 ? 'out' : (a.kind === 'person' && a.closing > 0.005 ? 'in' : '');
  return h('button', { class: 'acct brow-reset', type: 'button', onclick: () => openEntriesFor({ account: a.name }) },
    h('div', null, h('div', null, a.name),
      h('div', { class: 'meta' }, `Opening ${calc.inr(a.opening)} · Out ${calc.inr(a.debited)} · In ${calc.inr(a.credited)}`)),
    h('div', { class: 'cur num' }, h('span', { class: cls }, calc.inr(a.closing)), words ? h('span', { class: 'words' }, words) : null));
}

function accountsFold(s) {
  const { active, settled } = model.splitAccounts(s);
  const body = active.map(accountRow);
  body.push(h('div', { class: 'trow2' }, h('span', null, 'Total in accounts'), h('span', { class: 'num' }, calc.inr(s.accounts_total.closing))));
  if (settled.length) {
    const d = h('details', { class: 'settled' },
      h('summary', null, icon('chevron-down', 16), `${settled.length} settled ${settled.length === 1 ? 'account' : 'accounts'} (nothing held, no activity)`),
      h('div', { class: 'names' }, settled.map((a) => h('span', null, a.name))));
    d.open = !!S.open.settled;
    d.addEventListener('toggle', () => { S.open.settled = d.open; });
    body.push(d);
  }
  return fold('accounts', 'Accounts', `${active.length} with a balance or activity`, ...body);
}

function cards(s) {
  const out = [];
  const last = model.lastExpenseLine(s);
  if (last) out.push(h('p', { class: 'lastexp muted small' }, last));
  out.push(snapshot(s));
  const w = s.warnings;
  const review = w.unidentified + w.needs_review;
  if (review > 0) {
    out.push(h('section', { class: 'card attention' },
      h('div', { class: 'card-title' }, 'Needs your attention'),
      h('p', null, `${review} ${review === 1 ? 'entry' : 'entries'} in ${calc.monthLabel(s.budget_month)} ${review === 1 ? 'needs' : 'need'} a review` +
        (w.undated ? `; ${w.undated} ${w.undated === 1 ? 'has' : 'have'} no date.` : '.')),
      h('button', { class: 'btn small', type: 'button', onclick: () => openEntriesFor({ filter: 'review' }) }, 'Review now')));
  }
  // Months before the first balance period have no opening balances, so only spend and budget are shown for them.
  const balances = s.balances !== false;
  if (balances) out.push(tiles(s));
  const spent = spending(s);
  if (spent) out.push(spent);
  out.push(budgetFold(s));
  if (balances) out.push(accountsFold(s));
  else out.push(h('p', { class: 'muted small' }, 'Account balances are not kept for this period, only spending and budgets.'));
  if (s.income.by_category.length) {
    const inc = h('section', { class: 'card' }, h('h2', null, 'Income this month'));
    s.income.by_category.forEach((r) => inc.append(h('div', { class: 'kv' }, h('span', null, r.category), h('span', { class: 'num in' }, calc.inr(r.amount)))));
    out.push(inc);
  }
  return out;
}
