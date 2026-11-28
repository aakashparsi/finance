import { h } from '../dom.js';
import * as calc from '../calc.js';
import { S, app } from '../state.js';
import { monthNav, loading, openEntriesFor } from '../ui.js';

export async function viewSummary(el, alive) {
  el.append(monthNav(app.render));
  const holder = h('div', { class: 'stack' }, loading());
  el.append(holder);
  const s = await app.api.call('getSummary', { budget_month: S.month });
  if (!alive()) return;
  holder.replaceChildren(...cards(s));
}

function cards(s) {
  const out = [];
  const status = { 'ALL GOOD': ['good', 'All good'], 'EXTRA AMOUNT': ['extra', 'Extra amount'], 'RE-CHECK': ['recheck', 'Re-check'] }[s.extra.status];
  out.push(h('section', { class: 'card hero' },
    h('div', { class: 'hero-label' }, 'Extra amount'),
    h('div', { class: 'hero-value num' }, calc.inr(s.extra.amount)),
    h('span', { class: `chip chip-${status[0]}` }, status[1]),
    h('p', { class: 'muted small' }, 'Money in your accounts minus the budget you have not spent yet.')));

  const w = s.warnings;
  const review = w.unidentified + w.needs_review;
  if (review > 0) {
    out.push(h('section', { class: 'card attention' },
      h('div', { class: 'card-title' }, 'Needs your attention'),
      h('p', null, `${review} ${review === 1 ? 'entry' : 'entries'} in ${calc.monthLabel(s.budget_month)} ${review === 1 ? 'needs' : 'need'} a review` +
        (w.undated ? `; ${w.undated} ${w.undated === 1 ? 'has' : 'have'} no date.` : '.')),
      h('button', { class: 'btn small', type: 'button', onclick: () => openEntriesFor({ filter: 'review' }) }, 'Review now')));
  }

  const budget = h('section', { class: 'card' }, h('h2', null, 'Budget'),
    h('div', { class: 'grid-head' }, h('span', null, 'Category · budget'), h('span', null, 'Spent'), h('span', null, 'Left')));
  s.groups.forEach((g) => {
    budget.append(h('div', { class: 'group-head' }, h('span', null, g.group), h('small', null, `${calc.pct(g.pct)} of budget`)));
    s.categories.filter((c) => c.group === g.group).forEach((c) => {
      const cls = calc.balanceClass(c.budget, c.balance);
      budget.append(h('button', { class: 'brow', type: 'button', onclick: () => openEntriesFor({ category: c.category }) },
        h('span', { class: 'name' }, c.category, h('span', { class: 'sub num' }, `Budget ${calc.inr(c.budget)}`)),
        h('span', { class: 'num' }, calc.inr(c.spend)),
        h('span', { class: 'num' }, h('span', { class: `pill ${cls}`, title: calc.BALANCE_HINT[cls] }, calc.inr(c.balance)))));
    });
  });
  budget.append(h('div', { class: 'trow' }, h('span', null, 'Total', h('span', { class: 'sub num' }, `Budget ${calc.inr(s.totals.budget)}`)),
    h('span', { class: 'num' }, calc.inr(s.totals.spend)),
    h('span', { class: 'num' }, h('span', { class: `pill ${calc.balanceClass(s.totals.budget, s.totals.balance)}` }, calc.inr(s.totals.balance)))));
  out.push(budget);

  const accounts = h('section', { class: 'card' }, h('h2', null, 'Accounts'));
  s.accounts.forEach((a) => {
    const words = calc.balanceWords(a.kind, a.closing);
    const cls = a.closing < -0.005 ? 'out' : (a.kind === 'person' && a.closing > 0.005 ? 'in' : '');
    accounts.append(h('button', { class: 'acct brow-reset', type: 'button', onclick: () => openEntriesFor({ account: a.name }) },
      h('div', null, h('div', null, a.name),
        h('div', { class: 'meta' }, `Opening ${calc.inr(a.opening)} · Out ${calc.inr(a.debited)} · In ${calc.inr(a.credited)}`)),
      h('div', { class: 'cur num' }, h('span', { class: cls }, calc.inr(a.closing)), words ? h('span', { class: 'words' }, words) : null)));
  });
  accounts.append(h('div', { class: 'trow2' }, h('span', null, 'Total in accounts'), h('span', { class: 'num' }, calc.inr(s.accounts_total.closing))));
  out.push(accounts);

  if (s.income.by_category.length) {
    const inc = h('section', { class: 'card' }, h('h2', null, 'Income this month'));
    s.income.by_category.forEach((r) => inc.append(h('div', { class: 'kv' }, h('span', null, r.category), h('span', { class: 'num in' }, calc.inr(r.amount)))));
    out.push(inc);
  }
  return out;
}
