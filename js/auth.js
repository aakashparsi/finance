// Google sign-in (Google Identity Services). Google's ID token is good for about an hour, so right after a Google sign-in the app
// swaps it for its own pass (backend startSession): valid 7 days from that sign-in, kept in localStorage so it survives the
// iPhone closing the app, and sent instead of the Google token. When the pass is missing, expired or refused, the Google sign-in
// screen is shown again. The Google token itself stays in memory and sessionStorage as before.
// In dev mode (local server only) sign-in is skipped.
export const DEV_TOKEN = 'dev-token-000000000000';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

export function decodeJwt(t) {
  try {
    const part = String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(part + '='.repeat((4 - (part.length % 4)) % 4));
    return JSON.parse(decodeURIComponent(Array.from(bin, (c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join('')));
  } catch (e) {
    return null;
  }
}

const PASS_KEY = 'fp';
const PASS_RE = /^s1\.\d{10}\.[0-9a-f]{64}$/;

export function createAuth({ clientId, dev, storage, persist, now = Date.now, exchange }) {
  const store = storage !== undefined ? storage : (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
  const keep = persist !== undefined ? persist : (() => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; } })();
  let token = null, exp = 0, email = '', gis = null, started = false;
  let pass = null;                                                       // { t, exp (seconds), email }
  const waiters = [];
  const hooks = { needSignIn: () => {}, signedIn: () => {}, error: () => {} };

  const fresh = () => token && exp * 1000 > now() + 60000;
  const passFresh = () => pass && pass.exp * 1000 > now() + 60000;
  /** What to send to the server: the pass while it is valid, otherwise a still-valid Google token, otherwise nothing. */
  const bearer = () => (passFresh() ? pass.t : fresh() ? token : null);

  function forgetPass() {
    pass = null;
    try { if (keep) keep.removeItem(PASS_KEY); } catch (e) { /* ignore */ }
  }

  function setPass(reply) {
    if (!reply || typeof reply.session !== 'string' || !PASS_RE.test(reply.session) || !Number.isFinite(reply.expires_at)) return false;
    pass = { t: reply.session, exp: reply.expires_at, email };
    try { if (keep) keep.setItem(PASS_KEY, JSON.stringify(pass)); } catch (e) { /* storage blocked: the pass lasts until the app closes */ }
    return true;
  }

  function accept(t) {
    const p = decodeJwt(t);
    if (!p || !p.exp) return false;
    token = t; exp = p.exp; email = p.email || '';
    try { if (store) store.setItem('ft', t); } catch (e) { /* storage blocked: stay in memory */ }
    waiters.splice(0).forEach((resolve) => resolve(t));
    hooks.signedIn(email);
    // Swap the hour-long Google token for the 7-day pass in the background. If this fails (offline, an older backend), nothing is lost:
    // the Google token keeps working and the pass is tried again at the next Google sign-in.
    if (exchange && !dev) Promise.resolve().then(() => exchange(t)).then(setPass).catch(() => {});
    return true;
  }

  function restorePass() {
    try {
      const raw = keep && keep.getItem(PASS_KEY);
      if (!raw) return false;
      const p = JSON.parse(raw);
      if (p && typeof p.t === 'string' && PASS_RE.test(p.t) && Number.isFinite(p.exp) && p.exp * 1000 > now() + 60000) {
        pass = { t: p.t, exp: p.exp, email: typeof p.email === 'string' ? p.email : '' };
        email = pass.email;
        return true;
      }
      forgetPass();                                                      // expired or damaged: drop it
    } catch (e) { /* ignore */ }
    return false;
  }

  function restore() {
    if (restorePass()) { hooks.signedIn(email); return; }
    try {
      const t = store && store.getItem('ft');
      if (t) { const p = decodeJwt(t); if (p && p.exp * 1000 > Date.now() + 60000) accept(t); }
    } catch (e) { /* ignore */ }
  }

  function loadGis() {
    if (gis) return gis;
    gis = new Promise((resolve, reject) => {
      if (window.google && window.google.accounts) return resolve();
      const s = document.createElement('script');
      s.src = GIS_SRC; s.async = true; s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Could not load Google sign-in. Check your connection.'));
      document.head.append(s);
    });
    return gis;
  }

  async function mountButton(container) {
    try {
      await loadGis();
      window.google.accounts.id.initialize({
        client_id: clientId, auto_select: true, itp_support: true, cancel_on_tap_outside: false,
        callback: (resp) => { if (!accept(resp.credential)) hooks.error('Sign-in failed. Please try again.'); }
      });
      container.replaceChildren();
      window.google.accounts.id.renderButton(container, { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', width: 280 });
      window.google.accounts.id.prompt();
    } catch (e) {
      hooks.error(e.message);
    }
  }

  return {
    get email() { return dev ? 'dev mode' : email; },
    dev: !!dev,
    onNeedSignIn(fn) { hooks.needSignIn = fn; },
    onSignedIn(fn) { hooks.signedIn = fn; },
    onError(fn) { hooks.error = fn; },
    mountButton,
    /** The Google sign-in button's callback; also how the tests hand in a Google token. */
    onCredential: accept,
    /** When this device's pass runs out (ms since 1970), or null when there is none. */
    get passUntil() { return passFresh() ? pass.exp * 1000 : null; },
    start() { if (!started) { started = true; if (!dev) restore(); } return dev || !!bearer(); },
    isSignedIn: () => !!dev || !!bearer(),
    /** Resolves with a usable token, asking the user to sign in again if the old one expired. */
    getToken() {
      if (dev) return Promise.resolve(DEV_TOKEN);
      const b = bearer();
      if (b) return Promise.resolve(b);
      return new Promise((resolve) => { waiters.push(resolve); hooks.needSignIn(); });
    },
    /** Called when the server rejected our token or pass: forget both and ask again. */
    requestSignIn() {
      token = null; exp = 0;
      forgetPass();
      try { if (store) store.removeItem('ft'); } catch (e) { /* ignore */ }
      return new Promise((resolve) => { waiters.push(resolve); hooks.needSignIn(); });
    },
    signOut() {
      token = null; exp = 0; email = '';
      forgetPass();
      try { if (store) store.removeItem('ft'); } catch (e) { /* ignore */ }
      try { if (window.google && window.google.accounts) window.google.accounts.id.disableAutoSelect(); } catch (e) { /* ignore */ }
    }
  };
}
