// Google sign-in (Google Identity Services). The ID token lives in memory and in sessionStorage
// (cleared when the tab or app closes). In dev mode (local server only) sign-in is skipped.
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

export function createAuth({ clientId, dev, storage }) {
  const store = storage !== undefined ? storage : (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
  let token = null, exp = 0, email = '', gis = null, started = false;
  const waiters = [];
  const hooks = { needSignIn: () => {}, signedIn: () => {}, error: () => {} };

  const fresh = () => token && exp * 1000 > Date.now() + 60000;

  function accept(t) {
    const p = decodeJwt(t);
    if (!p || !p.exp) return false;
    token = t; exp = p.exp; email = p.email || '';
    try { if (store) store.setItem('ft', t); } catch (e) { /* storage blocked: stay in memory */ }
    waiters.splice(0).forEach((resolve) => resolve(t));
    hooks.signedIn(email);
    return true;
  }

  function restore() {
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
    start() { if (!started) { started = true; if (!dev) restore(); } return dev || fresh(); },
    isSignedIn: () => !!dev || !!fresh(),
    /** Resolves with a usable token, asking the user to sign in again if the old one expired. */
    getToken() {
      if (dev) return Promise.resolve(DEV_TOKEN);
      if (fresh()) return Promise.resolve(token);
      return new Promise((resolve) => { waiters.push(resolve); hooks.needSignIn(); });
    },
    /** Called when the server rejected our token: forget it and ask again. */
    requestSignIn() {
      token = null; exp = 0;
      try { if (store) store.removeItem('ft'); } catch (e) { /* ignore */ }
      return new Promise((resolve) => { waiters.push(resolve); hooks.needSignIn(); });
    },
    signOut() {
      token = null; exp = 0; email = '';
      try { if (store) store.removeItem('ft'); } catch (e) { /* ignore */ }
      try { if (window.google && window.google.accounts) window.google.accounts.id.disableAutoSelect(); } catch (e) { /* ignore */ }
    }
  };
}
