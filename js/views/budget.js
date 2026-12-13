import { h, append } from '../dom.js';
import * as calc from '../calc.js';
import { buildBudgets } from '../form-model.js';
import { S, app } from '../state.js';
import * as years from '../years-model.js';
import { FORM_MAX_AGE_MS } from '../store.js';
import { monthNav, loading, busy, attempt, toast, uid, readOnlyNote } from '../ui.js';

export async function viewBudget(el, alive) {
  append(el, [monthNav(app.render, { ahead: 1 }), readOnlyNote(S.month)]);      // the next month can be planned      // dom append: skips null (the native one would print "null")
  const holder = h('div', { class: 'stack' }, loading());
  el.append(holder);
  // Recent lists are reused (up to 5 minutes; any save through this app clears them), so the tab opens at once.
  S.boot = await app.store.get('bootstrap', {}, { maxAge: FORM_MAX_AGE_MS });
  if (!alive()) return;

  const month = S.month;
  const cats = S.boot.categories.filter((c) => c.kind === 'spend' && c.active).sort((a, b) => a.sort_order - b.sort_order);
  const current = {};
  // The launch reply carries the budgets of the open years only; an older month's budgets are asked for when it is opened.
  let monthBudgets = S.boot.budgets.filter((b) => b.budget_month === month);
  if (S.boot.budgets_from && month < S.boot.budgets_from) {
    try { monthBudgets = (await app.store.get('getBudgets', { budget_month: month }, { maxAge: FORM_MAX_AGE_MS })).budgets; } catch (e) { monthBudgets = []; }
    if (!alive()) return;
  }
  monthBudgets.forEach((b) => { current[b.category] = b.amount; });
  const inputs = {};
  const totalEl = h('span', { class: 'num' });
  const groupEls = {};
  const note = h('p', { class: 'muted small', role: 'status' });

  const typedAmounts = () => Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()]));
  const valueOf = (text) => (text === '' ? 0 : calc.evalExpression(text));
  function recompute() {
    let total = 0;
    const perGroup = {};
    cats.forEach((c) => {
      const v = valueOf(inputs[c.name].value.trim());
      inputs[c.name].setAttribute('aria-invalid', v === null ? 'true' : 'false');
      if (v !== null) { total += v; perGroup[c.group] = (perGroup[c.group] || 0) + v; }
    });
    totalEl.textContent = calc.inr(total);
    Object.keys(groupEls).forEach((g) => { groupEls[g].textContent = total > 0 ? `${calc.pct((perGroup[g] || 0) / total)} of budget` : ''; });
  }

  const card = h('section', { class: 'card' }, h('h2', null, `Budget for ${calc.monthLabel(month)}`));
  let lastGroup = null;
  cats.forEach((c) => {
    if (c.group !== lastGroup) {
      lastGroup = c.group;
      groupEls[c.group] = h('small', null);
      card.append(h('div', { class: 'group-head' }, h('span', null, c.group), groupEls[c.group]));
    }
    const id = uid('b');
    inputs[c.name] = h('input', { id, type: 'text', inputMode: 'decimal', autocomplete: 'off', value: current[c.name] ? String(current[c.name]) : '', placeholder: '0', oninput: recompute });
    card.append(h('div', { class: 'bgrid' }, h('label', { for: id }, c.name), inputs[c.name]));
  });
  card.append(h('div', { class: 'trow2' }, h('span', null, 'Total budget'), totalEl));

  const save = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
    const r = buildBudgets(month, current, typedAmounts());
    if (r.error) { toast(r.error, { error: true }); return; }
    if (!r.changed) { toast('No changes to save'); return; }
    const ok = await attempt(() => busy(save, () => app.api.call(r.action, r.params)));
    if (ok !== undefined) { toast('Budget saved'); app.render(); }
  } }, 'Save budget');

  const prev = calc.shiftMonth(month, -1);
  const copy = h('button', { class: 'btn', type: 'button', onclick: async () => {
    const res = await attempt(() => busy(copy, () => app.api.call('copyBudgets', { from_month: prev, to_month: month }), 'Copying…'));
    if (res) { toast(res.changed ? `Copied ${res.changed} budgets from ${calc.monthLabel(prev)}` : 'Nothing to copy: every category already has a budget'); app.render(); }
  } }, `Copy from ${calc.monthShort(prev)}`);

  const suggest = h('button', { class: 'btn', type: 'button', onclick: async () => {
    const res = await attempt(() => busy(suggest, () => app.api.call('suggestMisc', { budget_month: month }), '…'));
    if (!res) return;
    if (!res.available) { note.textContent = res.reason + '. Enter this month\'s Salary first.'; return; }
    if (inputs.Misc) { inputs.Misc.value = String(res.misc); recompute(); }
    note.textContent = `Misc = salary ${calc.inr(res.salary)} + NPS ${calc.inr(res.nps)} − all other budgets ${calc.inr(res.other_budgets)} = ${calc.inr(res.misc)}. Press Save to keep it.`;
  } }, 'Suggest Misc');

  holder.replaceChildren(card, note, h('div', { class: 'actions' }, copy, suggest), save);
  recompute();
  if (years.readOnlyNote(S.boot, month)) {                       // a closed year: the budget is shown but cannot be changed
    Object.values(inputs).forEach((i) => { i.disabled = true; });
    [copy, suggest, save].forEach((b) => { b.disabled = true; });
  }
}
