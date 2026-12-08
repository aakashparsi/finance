// Shared mutable state and the few app-wide services. Filled in by app.js at start-up.
import { currentMonth } from './calc.js';

export const S = {
  boot: null,                       // accounts, categories, budgets, investment values, settings
  month: currentMonth(),            // the budget month shown on Summary / Entries / Budget
  filters: { filter: 'all', category: '', account: '', search: '' },
  form: null,                       // the Add form, kept while you switch tabs
  lastAccount: '',
  open: {},                         // which folded Summary sections are open: kept while you change months
  renderId: 0
};

export const app = {
  api: null,
  auth: null,
  store: null,                      // in-memory copy of server replies (js/store.js)
  render: () => {},
  go: (route) => { location.hash = '#/' + route; }
};
