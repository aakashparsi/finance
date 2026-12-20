import { h } from '../dom.js';
import * as calc from '../calc.js';
import * as kpi from '../kpi.js';
import { buildInvestmentValues } from '../form-model.js';
import { S, app } from '../state.js';
import { loading, opt, field, openSheet, busy, attempt, toast } from '../ui.js';
import { sameData } from '../store.js';
import { portfolioChart } from './portfolio-chart.js';

// The investment types follow the Investment group in Settings > Categories (kpi.investTypes), so a type added there shows up here.
const typesOf = (boot) => kpi.investTypes(boot && boot.categories, boot && boot.investment_values);
// Only investment-category rows: the screen ignores every other entry, and a long history of spending must not slow it or hit the row cap.
const allParams = (boot) => ({ categories: typesOf(boot).categories, limit: 5000 });
const asOfParams = (boot) => { const m = kpi.asOfMonthOf(boot.investment_values, typesOf(boot)); return m ? { budget_month: m } : null; };

/**
 * Loads what the screen needs with as few requests in a row as possible: the lists and every entry go out together, and the
 * advance-balance Summary (for the month the values are as of) is asked for at once when an earlier copy of the lists tells us
 * which month that is, otherwise right after the lists arrive.
 */
async function loadInvest() {
  const store = app.store;
  const known = store.peek('bootstrap');
  const guess = known ? asOfParams(known.value) : null;
  const guessP = guess ? store.fetch('getSummary', guess).catch(() => null) : null;
  const asked = allParams(known && known.value);
  let allP = store.fetch('listTransactions', asked);
  allP.catch(() => {});                                                  // its failure is reported below; do not leave it unhandled meanwhile
  const boot = await store.fetch('bootstrap');
  const need = allParams(boot);
  // a type added or switched on since the copy in memory: ask again for the categories as they are now
  if (need.categories.join('|') !== asked.categories.join('|')) { allP = store.fetch('listTransactions', need); allP.catch(() => {}); }
  const want = asOfParams(boot);
  let summary = null;
  if (want) summary = guess && guess.budget_month === want.budget_month ? await guessP : await store.fetch('getSummary', want).catch(() => null);
  return { boot, all: await allP, summary };
}

const typingIn = (el) => { const a = document.activeElement; return !!a && el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };

export async function viewInvest(el, alive) {
  const holder = h('div', { class: 'stack' }, loading());
  el.append(holder);
  const store = app.store;

  // Shown at once from memory when this screen was loaded before; the fresh copy replaces it only if something changed.
  let shown = null;
  const cb = store.peek('bootstrap'), ca = cb ? store.peek('listTransactions', allParams(cb.value)) : null;
  if (cb && ca) {
    const sp = asOfParams(cb.value);
    const cs = sp ? store.peek('getSummary', sp) : null;
    if (!sp || cs) { shown = { boot: cb.value, all: ca.value, summary: cs ? cs.value : null }; render(shown); }
  }
  let fresh;
  try {
    fresh = await loadInvest();
  } catch (e) {
    if (!shown) throw e;
    if (alive()) toast('Could not refresh: showing the last numbers loaded', { error: true });
    return;
  }
  if (!alive()) return;
  if (shown && (sameData(shown, fresh) || typingIn(el))) return;         // unchanged, or you are typing: do not redraw under your fingers
  render(fresh);

  function render({ boot, all, summary }) {
    S.boot = boot;
    const start = boot.settings.fy_start || '2026-04';
    const last = all.transactions.reduce((m, t) => (t.budget_month > m ? t.budget_month : m), calc.currentMonth());
    const months = [];
    for (let m = start; m <= last && months.length < 24; m = calc.shiftMonth(m, 1)) months.push(m);
    const types = typesOf(boot);
    const rows = calc.investmentRows(all.transactions, boot.investment_values, boot.settings, months, types);
    const latest = [...rows].reverse().find((r) => r.hasValues) || rows[rows.length - 1];
    const k = kpi.computeKpis(all.transactions, boot.investment_values, { fyStart: start, types });
    const budget = k ? kpi.budgetVsInvested(all.transactions, boot.budgets, start, calc.currentMonth(), types) : null;
    let advance = [];
    // the advance is read for the same month as the values (the KPI as-of month), so RD and the advance are never from different dates
    try { if (k && summary) advance = kpi.advanceBalances(summary.accounts); } catch (e) { /* optional */ }
  
    const out = [];
    if (k) out.push(performanceHero(k, kpi.portfolioSeries(all.transactions, boot.investment_values, k.asOf, types)));
    else out.push(h('section', { class: 'card hero' },
      h('div', { class: 'hero-label' }, `Portfolio · ${calc.monthLabel(latest.month)}`),
      h('div', { class: 'hero-value num' }, latest.valueTotal === null ? '–' : calc.inr(latest.valueTotal)),
      latest.gain === null ? h('span', { class: 'chip chip-info' }, 'Enter month-end values to see gain')
        : h('span', { class: `chip ${latest.gain >= 0 ? 'chip-good' : 'chip-recheck'}` }, `${latest.gain >= 0 ? '+' : ''}${calc.pct(latest.gain)} on ${calc.inr(latest.cumulativeInvested)} invested`),
      h('p', { class: 'muted small' }, 'Invested comes from your entries. Values are what you type at month end.')));
    if (k) out.push(...performanceCards(k, budget, advance, calc.monthLabel(k.asOf)));
    out.push(h('button', { class: 'btn primary', type: 'button', onclick: () => openValues(boot, rows, types) }, 'Update month-end values'));
  
    [...rows].reverse().forEach((r) => {
      out.push(h('section', { class: 'card inv-month' },
        h('div', { class: 'inv-top' }, h('span', null, calc.monthLabel(r.month)),
          r.gain === null ? h('span', { class: 'muted small' }, 'no values yet') : h('span', { class: r.gain >= 0 ? 'in' : 'out' }, `${r.gain >= 0 ? '+' : ''}${calc.pct(r.gain)}`)),
        h('div', { class: 'kv small' }, h('span', { class: 'muted' }, 'Put in this month'), h('span', { class: 'num' }, calc.inr(r.investedTotal))),
        h('div', { class: 'kv small' }, h('span', { class: 'muted' }, 'Total invested'), h('span', { class: 'num' }, calc.inr(r.cumulativeInvested))),
        h('div', { class: 'kv small' }, h('span', { class: 'muted' }, 'Total value'), h('span', { class: 'num' }, r.valueTotal === null ? '–' : calc.inr(r.valueTotal))),
        h('div', { class: 'inv-classes' }, r.classes.map((c) =>
          h('div', null, c, h('b', null, calc.inr(r.invested[c])), h('span', { class: 'muted' }, r.values[c] === null ? 'no value' : `${r.carried[c] ? 'carried ' : ''}${calc.inr(r.values[c])}`))))));
    });
    holder.replaceChildren(...out);
  }
}

function openValues(boot, rows, types) {
  openSheet('Month-end values', (body, close) => {
    const typedFor = (m) => Object.fromEntries(boot.investment_values.filter((v) => v.budget_month === m).map((v) => [v['class'], v]));
    let month = S.month;
    const inputs = {};
    const grid = h('div', null);
    const monthSel = h('select', { value: month, 'aria-label': 'Month', onchange: (e) => { month = e.target.value; fill(); } },
      rows.map((r) => opt(r.month, calc.monthLabel(r.month))));
    function fill() {
      const typed = typedFor(month);
      const row = rows.find((r) => r.month === month);
      // every type: one you start holding needs a box before its first value exists
      grid.replaceChildren(...[...new Set(calc.INVEST_CLASSES.concat(types.classes))].map((c) => {
        const inp = h('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', value: typed[c] ? (typed[c].components || String(typed[c].current_value)) : '',
          placeholder: row && row.values[c] !== null ? String(row.values[c]) : '0' });
        inputs[c] = inp;
        return field(c, inp);
      }));
    }
    fill();
    const save = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      const typed = typedFor(month);
      const current = Object.fromEntries(Object.entries(typed).map(([k, v]) => [k, v.current_value]));
      const r = buildInvestmentValues(month, current, Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()])));
      if (r.error) { toast(r.error, { error: true }); return; }
      if (!r.calls.length) { toast('No changes to save'); return; }
      const ok = await attempt(() => busy(save, async () => { for (const c of r.calls) await app.api.call(c.action, c.params); return true; }));
      if (ok) { toast(`Saved ${r.calls.length} ${r.calls.length === 1 ? 'value' : 'values'}`); close(); app.render(); }
    } }, 'Save');
    body.append(field('Month', monthSel), h('p', { class: 'muted small' }, 'Type the value, or a sum such as 301710+196177. Leave a box empty to keep the previous value.'), grid, save);
  });
}


// ----------------------------------------------------------------------------- performance (see kpi.js for the definitions)
/**
 * Budget against money put in (kpi.budgetVsInvested), as a bar with a tick at 100%: the owner aims for 100% or more, so below it the
 * bar is amber and says what is left to invest. Over 100% the bar is rescaled so the tick moves left and the overshoot shows.
 */
function budgetBar(b, span) {
  if (!b || !(b.budgeted > 0)) return h('div', { class: 'kpi-sub' }, 'Budget vs invested: no budget set');
  const pct = b.invested / b.budgeted, scale = Math.max(1, pct), short = b.gap >= 0.5;
  const words = short ? `${rs(b.gap)} to invest` : b.gap <= -0.5 ? `${rs(-b.gap)} ahead` : 'on target';
  return h('div', { class: 'budget-bar' },
    h('div', { class: 'pace-label' }, h('span', null, 'Budget vs invested'), h('span', null, span)),
    h('div', { class: `meter sm ${short ? 'warn' : ''}`, role: 'img', 'aria-label': `${Math.round(pct * 100)}% of the budget invested, ${words}` },
      h('div', { class: 'fill', style: `width:${Math.max(0, Math.min(100, (pct / scale) * 100)).toFixed(1)}%` }),
      h('div', { class: 'tick', style: `left:calc(${(100 / scale).toFixed(1)}% - 1px)` })),
    h('div', { class: 'budget-foot' }, h('span', { class: 'num' }, `${rs(b.invested)} of ${rs(b.budgeted)}`),
      h('span', { class: `num ${short ? 'short' : 'in'}` }, `${Math.round(pct * 100)}% · ${words}`)));
}

const rs = (n) => calc.inr(n === null ? null : Math.round(n));                       // whole rupees: paise are noise here
const signed = (n) => calc.inr(n === null ? null : Math.round(n), { sign: true });
const signedPct = (x, d = 1) => (x === null ? '–' : `${x > 0 ? '+' : ''}${calc.pct(x, d).replace('-', '−')}`);
const perYear = (x) => (x === null ? '–' : `${signedPct(x)} a year`);   // none for a holding under two months old
const tone = (n) => (n === null || Math.abs(n) < 0.005 ? '' : n > 0 ? 'in' : 'out');
const fyLabel = (fyStart) => `FY${fyStart.slice(2, 4)}-${String(Number(fyStart.slice(0, 4)) + 1).slice(2)}`;

function performanceHero(k, series) {
  const t = k.total;
  return h('section', { class: 'card hero' },
    h('div', { class: 'hero-label' }, `Portfolio · ${calc.monthLabel(k.asOf)}`),
    h('div', { class: 'hero-value num' }, rs(t.value)),
    h('span', { class: `chip ${t.gain >= 0 ? 'chip-good' : 'chip-recheck'}` }, `${signedPct(t.gainPct)} on ${rs(t.invested)} invested`),
    portfolioChart(series),
    h('p', { class: 'muted small' }, 'Invested comes from your dated entries, net of money taken out. Values are what you type at month end.'));
}

function performanceCards(k, budget, advance, asOfLabel) {   // asOfLabel: e.g. 'October 2026'
  const t = k.total, cards = [];
  const line = (label, value, cls = '', hint) => h('div', { class: 'kv kv-perf' }, h('span', null, label, hint ? h('span', { class: 'kv-hint' }, hint) : null), h('span', { class: `num ${cls}` }, value));
  const ml = calc.monthLabelShort;
  const firstMonth = k.classes.map((c) => c.since).filter(Boolean).sort()[0];
  const span = firstMonth ? `${ml(firstMonth)} – ${ml(k.asOf)}` : null;
  // The portfolio gain also holds what sold types made, and what a type made before it was emptied and bought again, so it is not
  // 'unrealized' like the per-type figure.
  const sold = k.classes.filter((c) => c.realised !== null || c.earlier).map((c) => c.cls);
  const budgetSpan = budget ? `${ml(budget.from)} – ${ml(budget.to)}` : null;

  cards.push(h('section', { class: 'card' }, h('h2', null, 'Performance'),
    line('Total invested', rs(t.invested), '', span),
    line('Current value', rs(t.value), '', `as of ${ml(k.asOf)}`),
    line('Total gain', `${signed(t.gain)} (${signedPct(t.gainPct)})`, tone(t.gain), `as of ${ml(k.asOf)}${sold.length ? `, incl. sold ${sold.join(', ')}` : ''}`),
    line('Gain XIRR', perYear(t.xirr), tone(t.xirr), span),
    line('Gain this year', `${signed(t.fy.earned)} (${signedPct(t.fy.pct)})`, tone(t.fy.earned), `${fyLabel(k.fyStart)} · ${ml(k.fyStart)} – ${ml(k.asOf)}`),
    budget ? budgetBar(budget.total, budgetSpan) : null,
    h('p', { class: 'muted small' }, `As of ${asOfLabel}, the latest month you typed values for. Money put in after that is counted once you type the next values.`),
    k.notValued.length ? h('p', { class: 'chip chip-review' }, `No value typed yet for ${k.notValued.join(', ')}`) : null));

  const rdNote = (c) => {
    if (c.cls !== 'RD' || !advance.length) return null;
    const adv = advance.reduce((s, a) => s + a.balance, 0);
    return h('div', { class: 'kpi-sub' }, `Advance set aside (${advance.map((a) => a.name).join(', ')}): ${rs(adv)}. RD/FD including it: ${rs(c.value + adv)} (both as of ${asOfLabel}). The advance counts as invested when each instalment is paid.`);
  };
  const stat = (label, value, cls = '', period = null) => h('div', { class: 'stat' }, h('span', { class: 'stat-l' }, label), h('span', { class: `stat-v ${cls}` }, value),
    period ? h('span', { class: 'stat-p' }, period) : null);
  const earlierNote = (c) => (c.earlier ? h('div', { class: 'kpi-sub' },
    `Earlier holding ${ml(c.earlier.since)} – ${ml(c.earlier.until)}: gain ${signed(c.earlier.gain)} (in the portfolio total, not in this tile)`) : null);
  // A type sold in full is one line: what it made and when. Its money went into the other types, so it needs no tile of its own.
  const soldRow = (c) => h('div', { class: 'kpi-row sold-row' },
    h('div', { class: 'inv-top' }, h('span', null, `${c.cls} · sold`), h('span', { class: `num ${tone(c.realised)}` }, `Gain made ${signed(c.realised)}`)),
    c.since ? h('div', { class: 'kpi-sub' }, `${ml(c.since)} – ${ml(c.until)}${c.xirr === null ? '' : ` · ${signedPct(c.xirr)} a year`}`) : null);
  // A holding started this year had nothing at its start, so its year runs from its first month; counted from April, the money put in
  // late weighs little and the percentage balloons (+600 on 5,000 put in in November read as +163%).
  const thisYear = (c) => (c.since && c.since > k.fyStart
    ? stat('Gain this year', `${signed(c.fy.earned)} (${signedPct(c.gainPct)})`, tone(c.fy.earned), `${ml(c.since)} – ${ml(k.asOf)}`)
    : stat('Gain this year', `${signed(c.fy.earned)} (${signedPct(c.fy.pct)})`, tone(c.fy.earned), `${ml(k.fyStart)} – ${ml(k.asOf)}`));
  const classRow = (c) => {
    if (c.realised !== null) return soldRow(c);
    const span = c.since ? `${ml(c.since)} – ${ml(k.asOf)}` : null;     // a holding runs to the month the values go up to
    const stats = [stat('Total invested', rs(c.invested), '', span), stat('Total unrealized gain', `${signed(c.gain)} (${signedPct(c.gainPct)})`, tone(c.gain), `as of ${ml(k.asOf)}`),
      stat('Gain XIRR', perYear(c.xirr), tone(c.xirr), span), thisYear(c)];
    return h('div', { class: 'kpi-row' },
      h('div', { class: 'inv-top' }, h('span', null, c.cls), h('span', { class: 'num' }, rs(c.value))),
      c.share === null ? null : h('div', { class: 'kpi-sub' }, c.share < 0.005 ? 'Under 1% of portfolio' : `${Math.round(c.share * 100)}% of portfolio`),
      h('div', { class: 'stats' }, ...stats),
      c.carried && c.value > 0 ? h('div', { class: 'kpi-sub' }, `Value is from ${calc.monthLabel(c.valueMonth)} (not typed since)`) : null,
      earlierNote(c),
      rdNote(c),
      budget ? budgetBar(budget.classes[c.cls], budgetSpan) : null);
  };
  cards.push(h('section', { class: 'card' }, h('h2', null, 'By investment'),
    ...[...k.classes].sort((a, b) => (a.realised !== null) - (b.realised !== null) || b.value - a.value).map(classRow)));

  const years = k.byFy.filter((f) => f.ok);
  if (years.length) {
    const max = Math.max(...years.map((f) => Math.abs(f.earned)), 1);
    const skipped = k.byFy.filter((f) => !f.ok && f.reason !== 'no values typed');
    cards.push(h('section', { class: 'card' }, h('h2', null, 'Earnings by financial year'),
      ...years.map((f) => h('div', { class: 'kpi-row' },
        h('div', { class: 'inv-top' }, h('span', null, f.current ? `${f.fy} so far` : f.fy), h('span', { class: `num ${tone(f.earned)}` }, `${signed(f.earned)} (${signedPct(f.pct)})`)),
        h('div', { class: 'bar-track', role: 'img', 'aria-label': `${f.fy} earned ${signed(f.earned)}` },
          h('div', { class: `bar ${f.earned >= 0 ? 'bar-in' : 'bar-out'}`, style: `width:${Math.max(2, Math.round(Math.abs(f.earned) / max * 100))}%` })),
        h('div', { class: 'kpi-sub' }, `Started with ${rs(f.open)}, put in ${rs(f.added)}, ended with ${rs(f.close)}`))),
      skipped.length ? h('p', { class: 'muted small' }, `${skipped.map((f) => f.fy).join(', ')}: not shown (${skipped[0].reason}).`) : null));
  }
  return cards;
}
