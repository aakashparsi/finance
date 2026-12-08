// Keeps the half-typed Add form on this phone, so an app restart (iOS closes apps in the background) does not lose it.
// Stored only in this browser's localStorage, never sent anywhere, removed as soon as a save succeeds, and expires.
const KEY = 'finance.draft.v1';
const MAX_AGE_MS = 12 * 60 * 60 * 1000;
const TYPES = ['expense', 'income', 'transfer'];
const FIELDS = ['type', 'amount', 'date', 'budget_month', 'category', 'account', 'from', 'to', 'description', 'tags', 'client_id'];

function defaultStorage() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; }
}

/** True when there is something worth keeping (an amount, a note or a chosen category/account). */
export function hasContent(form) {
  return !!(form && (String(form.amount || '').trim() || String(form.description || '').trim()));
}

export function saveDraft(form, storage = defaultStorage(), now = Date.now()) {
  if (!storage) return false;
  try {
    if (!hasContent(form)) { storage.removeItem(KEY); return false; }
    const slim = { savedAt: now };
    FIELDS.forEach((k) => { slim[k] = typeof form[k] === 'string' ? form[k].slice(0, 300) : ''; });
    storage.setItem(KEY, JSON.stringify(slim));
    return true;
  } catch (e) {
    return false;                                   // storage full or blocked: the in-memory form still works
  }
}

/** Returns a form object, or null when there is no usable draft. Anything odd is ignored, never trusted. */
export function loadDraft(storage = defaultStorage(), now = Date.now()) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || typeof d !== 'object' || typeof d.savedAt !== 'number' || now - d.savedAt > MAX_AGE_MS || d.savedAt > now + 60000) {
      storage.removeItem(KEY);
      return null;
    }
    const form = {};
    FIELDS.forEach((k) => { form[k] = typeof d[k] === 'string' ? d[k] : ''; });
    if (!TYPES.includes(form.type)) form.type = 'expense';
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(form.client_id)) return null;      // the id keeps a retried save from duplicating
    return hasContent(form) ? form : null;
  } catch (e) {
    return null;
  }
}

export function clearDraft(storage = defaultStorage()) {
  try { if (storage) storage.removeItem(KEY); } catch (e) { /* ignore */ }
}
