// Turns what the user typed into API calls, and checks it first. Pure and unit-tested.
import { evalExpression, monthOfDate, newClientId } from './calc.js';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function common(v) {
  const amount = evalExpression(String(v.amount || ''));
  if (amount === null) return { error: 'Enter an amount, for example 250 or 1500+200.' };
  if (!(amount > 0)) return { error: 'The amount must be more than zero.' };
  const date = v.date || '';
  if (date && !DATE_RE.test(date)) return { error: 'The date is not valid.' };
  const budget_month = v.budget_month || monthOfDate(date);
  if (!MONTH_RE.test(budget_month)) return { error: 'Pick the month this counts toward.' };
  return { amount, date, budget_month };
}

/** v: {type, amount, date, budget_month, category, account, from, to, description, tags, client_id} */
export function buildAdd(v, ctx) {
  const c = common(v);
  if (c.error) return c;
  const description = (v.description || '').trim();
  const clientId = v.client_id || newClientId();
  if (v.type === 'transfer') {
    if (!v.from || !v.to) return { error: 'Choose both accounts.' };
    if (v.from === v.to) return { error: 'The two accounts must be different.' };
    return { action: 'addTransfer', params: { date: c.date, budget_month: c.budget_month, amount: c.amount,
             from_account: v.from, to_account: v.to, description, client_id: clientId } };
  }
  const cat = ctx.categories.find((x) => x.name === v.category);
  if (v.type === 'income') {
    if (!cat || cat.kind !== 'income') return { error: 'Choose an income type, for example Salary.' };
    if (!v.account) return { error: 'Choose the account the money came into.' };
    return { action: 'addTransaction', params: { transaction: { id: clientId, date: c.date, budget_month: c.budget_month,
             amount: c.amount, direction: 'Credit', account: v.account, category: v.category, description, tags: v.tags || '' } } };
  }
  if (!cat || cat.kind !== 'spend') return { error: 'Choose a category.' };
  return { action: 'addTransaction', params: { transaction: { id: clientId, date: c.date, budget_month: c.budget_month,
           amount: c.amount, direction: v.account ? 'Debit' : '', account: v.account || '', category: v.category,
           description, tags: v.tags || '' } } };
}

/** Edit form: only fields that changed are sent. original is the stored row. */
export function buildEdit(original, v) {
  const c = common(v);
  if (c.error) return c;
  const next = {
    date: c.date, budget_month: c.budget_month, amount: c.amount, direction: v.direction || '', account: v.account || '',
    category: v.category || '', description: (v.description || '').trim(), tags: (v.tags || '').trim(), status: v.status || original.status
  };
  if ((next.direction === '') !== (next.account === '')) return { error: 'Direction and account go together: set both or neither.' };
  if (!next.account && !next.category) return { error: 'Choose an account or a category.' };
  const changes = {};
  Object.keys(next).forEach((k) => { if (next[k] !== original[k]) changes[k] = next[k]; });
  return { action: 'updateTransaction', params: { id: original.id, budget_month: original.budget_month, expected_updated_at: original.updated_at, changes },
           changed: Object.keys(changes).length > 0 };
}

/** Budget grid: returns only the categories whose amount changed. */
export function buildBudgets(month, current, typed) {
  const items = [];
  for (const [category, text] of Object.entries(typed)) {
    const amount = text === '' ? 0 : evalExpression(String(text));
    if (amount === null || amount < 0) return { error: `"${text}" is not a valid budget for ${category}.` };
    if (Math.abs(amount - (current[category] || 0)) > 0.004) items.push({ category, amount });
  }
  return { action: 'upsertBudgets', params: { budget_month: month, items }, changed: items.length };
}

/** Month-end investment values: returns one setInvestmentValue call per changed class. */
export function buildInvestmentValues(month, currentByClass, typed) {
  const calls = [];
  for (const [cls, text] of Object.entries(typed)) {
    if (text === '' || text === undefined) continue;
    const value = evalExpression(String(text));
    if (value === null || value < 0) return { error: `"${text}" is not a valid value for ${cls}.` };
    if (currentByClass[cls] === undefined || Math.abs(value - currentByClass[cls]) > 0.004) {
      const components = /[+\-*/]/.test(String(text).replace(/^-/, '')) ? String(text).replace(/\s+/g, '') : '';
      calls.push({ action: 'setInvestmentValue', params: { budget_month: month, class: cls, current_value: value, components } });
    }
  }
  return { calls };
}

/**
 * A new category from the Settings form. v: {name, type: 'spend'|'income', group}. categories: the existing list.
 * Refuses a name that already exists (the server would silently overwrite that category).
 */
export function buildCategory(v, categories) {
  const name = String(v.name || '').replace(/\s+/g, ' ').trim();
  if (!name) return { error: 'Enter a name.' };
  if (categories.some((c) => String(c.name).toLowerCase() === name.toLowerCase())) return { error: `"${name}" already exists.` };
  if (v.type === 'income') {
    const sort = Math.max(100, ...categories.filter((c) => c.kind === 'income').map((c) => c.sort_order)) + 1;
    return { params: { name, group: 'Income', kind: 'income', sort_order: sort } };
  }
  if (!v.group) return { error: 'Choose a group.' };
  const sort = Math.max(0, ...categories.filter((c) => c.kind === 'spend').map((c) => c.sort_order)) + 1;
  return { params: { name, group: v.group, kind: 'spend', sort_order: sort } };
}
