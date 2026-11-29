import { h } from '../dom.js';
import * as calc from '../calc.js';
import { buildInvestmentValues } from '../form-model.js';
import { S, app } from '../state.js';
import { loading, opt, field, openSheet, busy, attempt, toast } from '../ui.js';

export async function viewInvest(el, alive) {
  const holder = h('div', { class: 'stack' }, loading());
  el.append(holder);
  const [boot, all] = await Promise.all([app.api.call('bootstrap'), app.api.call('listTransactions', { limit: 5000 })]);
  if (!alive()) return;
  S.boot = boot;

  const start = boot.settings.fy_start || '2026-04';
  const last = all.transactions.reduce((m, t) => (t.budget_month > m ? t.budget_month : m), calc.currentMonth());
  const months = [];
  for (let m = start; m <= last && months.length < 24; m = calc.shiftMonth(m, 1)) months.push(m);
  const rows = calc.investmentRows(all.transactions, boot.investment_values, boot.settings, months);
  const latest = [...rows].reverse().find((r) => r.hasValues) || rows[rows.length - 1];

  const out = [];
  out.push(h('section', { class: 'card hero' },
    h('div', { class: 'hero-label' }, `Portfolio · ${calc.monthLabel(latest.month)}`),
    h('div', { class: 'hero-value num' }, latest.valueTotal === null ? '–' : calc.inr(latest.valueTotal)),
    latest.gain === null ? h('span', { class: 'chip chip-info' }, 'Enter month-end values to see gain')
      : h('span', { class: `chip ${latest.gain >= 0 ? 'chip-good' : 'chip-recheck'}` }, `${latest.gain >= 0 ? '+' : ''}${calc.pct(latest.gain)} on ${calc.inr(latest.cumulativeInvested)} invested`),
    h('p', { class: 'muted small' }, 'Invested comes from your entries. Values are what you type at month end.')));
  out.push(h('button', { class: 'btn primary', type: 'button', onclick: () => openValues(boot, rows) }, 'Update month-end values'));

  [...rows].reverse().forEach((r) => {
    out.push(h('section', { class: 'card inv-month' },
      h('div', { class: 'inv-top' }, h('span', null, calc.monthLabel(r.month)),
        r.gain === null ? h('span', { class: 'muted small' }, 'no values yet') : h('span', { class: r.gain >= 0 ? 'in' : 'out' }, `${r.gain >= 0 ? '+' : ''}${calc.pct(r.gain)}`)),
      h('div', { class: 'kv small' }, h('span', { class: 'muted' }, 'Put in this month'), h('span', { class: 'num' }, calc.inr(r.investedTotal))),
      h('div', { class: 'kv small' }, h('span', { class: 'muted' }, 'Total invested'), h('span', { class: 'num' }, calc.inr(r.cumulativeInvested))),
      h('div', { class: 'kv small' }, h('span', { class: 'muted' }, 'Total value'), h('span', { class: 'num' }, r.valueTotal === null ? '–' : calc.inr(r.valueTotal))),
      h('div', { class: 'inv-classes' }, calc.INVEST_CLASSES.map((c) =>
        h('div', null, c, h('b', null, calc.inr(r.invested[c])), h('span', { class: 'muted' }, r.values[c] === null ? 'no value' : `${r.carried[c] ? 'carried ' : ''}${calc.inr(r.values[c])}`))))));
  });
  holder.replaceChildren(...out);
}

function openValues(boot, rows) {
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
      grid.replaceChildren(...calc.INVEST_CLASSES.map((c) => {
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
