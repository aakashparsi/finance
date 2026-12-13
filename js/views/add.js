import { h } from '../dom.js';
import * as calc from '../calc.js';
import { buildAdd } from '../form-model.js';
import { loadDraft, saveDraft, clearDraft } from '../draft.js';
import { S, app } from '../state.js';
import * as years from '../years-model.js';
import { opt, field, accountOptions, categoryOptions, openMonthList, busy, attempt, toast } from '../ui.js';

const TYPES = [['expense', 'Expense'], ['income', 'Income'], ['transfer', 'Transfer']];

function newForm() {
  return { type: 'expense', amount: '', date: calc.todayISO(), budget_month: '', category: '', account: S.lastAccount || '',
           from: '', to: '', description: '', tags: '', client_id: calc.newClientId() };
}

export async function viewAdd(el) {
  if (!S.form) {
    // First visit since the app opened: pick up an unsaved entry left by an app restart (see draft.js).
    const draft = loadDraft();
    S.form = draft || newForm();
    if (draft) toast('Restored your unsaved entry');
  }
  const F = S.form;
  const body = h('div', { class: 'card' });
  const error = h('p', { class: 'error', role: 'alert', hidden: true });

  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Entry type' },
    TYPES.map(([key, label]) => h('button', { type: 'button', 'aria-pressed': String(F.type === key), onclick: () => { F.type = key; F.category = ''; saveDraft(F); error.hidden = true; el.replaceChildren(); viewAdd(el); } }, label)));
  el.append(seg, body);
  draw();

  function effectiveMonth() { return F.budget_month || calc.monthOfDate(F.date); }

  function draw() {
    const bind = (node, key, after) => {
      const on = () => { F[key] = node.value; saveDraft(F); if (after) after(); };
      node.addEventListener('input', on); node.addEventListener('change', on);
      return node;
    };
    const preview = h('div', { class: 'hint', 'aria-live': 'polite' });
    const updatePreview = () => {
      const text = F.amount.trim();
      const value = calc.evalExpression(text);
      const isSum = /[+\-*/()]/.test(text.replace(/^-/, ''));
      preview.textContent = !text ? '' : (value === null ? 'Not a valid amount yet' : (isSum ? `= ${calc.inr(value)}` : ''));
    };
    const amount = bind(h('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', placeholder: '0', value: F.amount, 'aria-label': 'Amount' }), 'amount', updatePreview);
    const amountField = h('div', { class: 'field amount' }, h('label', { for: 'amt' }, 'Amount (₹)'), amount, preview);
    amount.id = 'amt';
    updatePreview();

    const monthHint = h('div', { class: 'hint' });
    const choices = openMonthList();
    // a date in a closed year is kept in the list so the form shows what will be refused, instead of silently picking another month
    const shown = choices.includes(effectiveMonth()) || !effectiveMonth() ? choices : choices.concat([effectiveMonth()]);
    const month = h('select', { value: effectiveMonth(), 'aria-label': 'Counts toward' }, shown.map((m) => opt(m, calc.monthLabelShort(m))));
    const refreshMonth = () => {
      const eff = effectiveMonth();
      if (eff && month.value !== eff) month.value = eff;
      const d = calc.monthOfDate(F.date);
      const locked = eff ? years.readOnlyNote(S.boot, eff) : null;
      monthHint.textContent = locked || (F.date && eff && eff !== d ? `Paid on ${calc.dateLabel(F.date)}, counts toward ${calc.monthLabel(eff)}.` : '');
    };
    month.addEventListener('change', () => { F.budget_month = month.value; saveDraft(F); refreshMonth(); });
    const date = bind(h('input', { type: 'date', value: F.date }), 'date', () => { if (!F.budget_month) refreshMonth(); });
    refreshMonth();

    const desc = bind(h('input', { type: 'text', maxLength: 200, placeholder: 'Optional', value: F.description }), 'description');
    const fields = [amountField];

    if (F.type === 'transfer') {
      fields.push(
        h('div', { class: 'row2' },
          field('From', bind(h('select', { value: F.from }, accountOptions({ blank: 'Choose…' })), 'from')),
          field('To', bind(h('select', { value: F.to }, accountOptions({ blank: 'Choose…' })), 'to'))));
    } else {
      const kind = F.type === 'income' ? 'income' : 'spend';
      fields.push(field(F.type === 'income' ? 'Income type' : 'Category',
        bind(h('select', { value: F.category }, categoryOptions({ kind, blank: 'Choose…' })), 'category')));
      fields.push(field(F.type === 'income' ? 'Came into' : 'Paid from',
        bind(h('select', { value: F.account }, accountOptions({ blank: F.type === 'income' ? 'Choose…' : '(no account, budget only)' })), 'account', () => { S.lastAccount = F.account; }),
        F.type === 'expense' ? 'Leave empty for your share of a split bill, or an expense paid by someone else.' : null));
    }
    fields.push(
      h('div', { class: 'row2' }, field('Date', date), field('Counts toward', month, null)),
      monthHint,
      field('Note', desc));

    const save = h('button', { class: 'btn primary', type: 'button', onclick: submit }, 'Save');
    body.replaceChildren(...fields, error, save);

    async function submit() {
      const r = buildAdd(F, { categories: S.boot.categories });
      if (r.error) { error.textContent = r.error; error.hidden = false; return; }
      const locked = years.readOnlyNote(S.boot, effectiveMonth());
      if (locked) { error.textContent = locked; error.hidden = false; return; }
      error.hidden = true;
      const done = await attempt(() => busy(save, () => app.api.call(r.action, r.params)));
      if (done === undefined) return;                                   // failed: the form is kept, retry reuses the same id
      const label = F.type === 'transfer' ? `${F.from} → ${F.to}` : [F.category, F.account].filter(Boolean).join(' · ');
      toast(`Saved ${calc.inr(r.params.amount !== undefined ? r.params.amount : r.params.transaction.amount)} · ${label}`);
      Object.assign(F, { amount: '', description: '', category: F.type === 'transfer' ? '' : '', client_id: calc.newClientId() });
      clearDraft();                                                     // saved: nothing left to restore
      draw();
      const next = body.querySelector('#amt');
      if (next) next.focus();
    }
  }
}
