// What the server last said, kept in MEMORY only (open item 11). Every request costs about 2 seconds before the server does any
// work, so a screen you have already seen is shown at once from here while a fresh copy is fetched quietly.
// Nothing here is written to the phone: closing the app forgets it all.
//
// Freshness rules, kept simple on purpose:
//  - any write (anything that is not a known read) clears everything when it finishes;
//  - a reply that was requested before a clear is never stored, so a slow read cannot bring old numbers back;
//  - identical requests in flight at the same time share one round trip.

export const READ_ACTIONS = ['ping', 'bootstrap', 'listTransactions', 'getTransaction', 'getSummary', 'getBudgets', 'suggestMisc', 'listInvestmentValues', 'getBackupStatus'];

/** Budget and Settings are forms: they use the copy of the account and category lists up to this age instead of re-fetching it. */
export const FORM_MAX_AGE_MS = 5 * 60 * 1000;

const sortKeys = (_k, v) => (v && typeof v === 'object' && !Array.isArray(v)
  ? Object.keys(v).sort().reduce((o, k) => { o[k] = v[k]; return o; }, {}) : v);
const keyOf = (action, params) => `${action}|${JSON.stringify(params || {}, sortKeys)}`;
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

export const sameData = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function createStore(callFn, { now = Date.now, reads = READ_ACTIONS } = {}) {
  const cache = new Map();            // key -> { value, at }
  const inflight = new Map();         // key -> Promise of the raw reply
  let generation = 0;

  function clear() {
    generation += 1;
    cache.clear();
    inflight.clear();
  }

  /** The stored copy and when it was stored (ms), or null. The value is a private copy: change it freely. */
  function peek(action, params) {
    const e = cache.get(keyOf(action, params));
    return e ? { value: clone(e.value), at: e.at, age: now() - e.at } : null;
  }

  /** Always asks the server (sharing a request already on its way) and remembers the answer. */
  function fetch(action, params) {
    const key = keyOf(action, params);
    let p = inflight.get(key);
    if (!p) {
      const mine = generation;
      p = Promise.resolve(callFn(action, params || {})).then((value) => {
        if (generation === mine) cache.set(key, { value, at: now() });
        return value;
      });
      inflight.set(key, p);
      const done = () => { if (inflight.get(key) === p) inflight.delete(key); };
      p.then(done, done);
    }
    return p.then(clone);
  }

  /** The stored copy if it is younger than maxAge (ms), otherwise a fresh fetch. */
  async function get(action, params, { maxAge = 0 } = {}) {
    const hit = peek(action, params);
    if (hit && maxAge > 0 && hit.age <= maxAge) return hit.value;
    return fetch(action, params);
  }

  /** Drop-in for api.call: a read goes straight through (never from memory); anything else clears the store once it finishes. */
  async function call(action, params) {
    if (reads.includes(action)) return callFn(action, params);
    try {
      return await callFn(action, params);
    } finally {
      clear();
    }
  }

  return { peek, fetch, get, call, clear, size: () => cache.size };
}
