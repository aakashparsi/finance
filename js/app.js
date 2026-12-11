import { h, $, clear } from './dom.js';
import { createAuth } from './auth.js';
import { createApi } from './api.js';
import { createProgress } from './progress.js';
import { createStore } from './store.js';
import { watchResume } from './resume.js';
import { S, app } from './state.js';
import { errorCard } from './ui.js';
import { viewSummary } from './views/summary.js';
import { viewEntries } from './views/entries.js';
import { viewAdd } from './views/add.js';
import { viewBudget } from './views/budget.js';
import { viewInvest } from './views/invest.js';
import { viewSettings } from './views/settings.js';

const cfg = window.FINANCE_CONFIG || {};
const ROUTES = {
  summary: ['Summary', viewSummary], entries: ['Entries', viewEntries], add: ['Add entry', viewAdd],
  budget: ['Budget', viewBudget], invest: ['Investments', viewInvest], settings: ['Settings', viewSettings]
};

const routeOf = () => (location.hash.replace(/^#\/?/, '') || 'summary').split(/[?/]/)[0];
const DEFAULT_FILTERS = () => ({ filter: 'all', category: '', account: '', search: '' });

async function render() {
  const route = routeOf();
  const [title, view] = ROUTES[route] || ROUTES.summary;
  const mine = ++S.renderId;
  $('#title').textContent = title;
  document.title = `${title} · Finance`;
  document.querySelectorAll('.tabbar a').forEach((a) => {
    if (a.getAttribute('data-tab') === route) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const el = $('#view');
  clear(el);
  try {
    await view(el, () => mine === S.renderId);
  } catch (e) {
    if (mine !== S.renderId) return;
    clear(el);
    el.append(errorCard(e, render));
  }
}

function showSetupProblem(text) {
  $('#signin-text').textContent = text;
  $('#signin-button').replaceChildren();
  $('#signin').hidden = false;
}

async function start() {
  if (!cfg.API_URL || (!cfg.DEV_MODE && !cfg.GOOGLE_CLIENT_ID)) {
    showSetupProblem('Not configured yet. Copy js/config.example.js to config.js and fill in your API address and Google client id.');
    return;
  }
  // After a Google sign-in the app asks for its own 7-day pass (js/auth.js); app.api is set a few lines below.
  const auth = createAuth({ clientId: cfg.GOOGLE_CLIENT_ID, dev: !!cfg.DEV_MODE, exchange: () => app.api.call('startSession') });
  const api = createApi({ url: cfg.API_URL, getToken: () => auth.getToken(), onUnauthorized: () => auth.requestSignIn() });
  // One thin bar on top whenever any request is in flight; it appears after a short delay so quick requests do not flicker.
  const bar = $('#progress');
  let barTimer;
  const progress = createProgress((active) => {
    clearTimeout(barTimer);
    if (active) barTimer = setTimeout(() => bar.classList.add('on'), 120); else bar.classList.remove('on');
  });
  api.call = progress.track(api.call);
  // Screens already seen are shown from memory while a fresh copy loads; any write through api.call clears that memory (js/store.js).
  const store = createStore(api.call);
  api.call = store.call;
  Object.assign(app, { api, auth, store, render, go: (route) => {
    if (location.hash === '#/' + route) { render(); S.keepFilters = false; } else location.hash = '#/' + route;
  } });

  if (cfg.DEV_MODE) window.__finance = { S, app };                         // local test mode only: lets ui-check.mjs inspect state

  let mounted = false;
  auth.onNeedSignIn(() => {
    $('#signin').hidden = false;
    if (!mounted) { mounted = true; auth.mountButton($('#signin-button')); }
  });
  auth.onSignedIn(() => { $('#signin').hidden = true; $('#signin-error').hidden = true; });
  auth.onError((msg) => { const e = $('#signin-error'); e.textContent = msg; e.hidden = false; });

  if (!auth.start()) await auth.getToken();                                // shows the sign-in screen and waits

  $('#app').hidden = false;
  $('#settings-btn').addEventListener('click', () => app.go('settings'));
  // Back from another app (or internet is back): quietly open a fresh connection so the next Save does not hit a dead one.
  let lastWarm = 0;
  watchResume({ onResume: () => { const t = Date.now(); if (t - lastWarm < 5000) return; lastWarm = t; api.warm(); } });
  let lastRoute = routeOf();
  window.addEventListener('hashchange', () => {
    const route = routeOf();
    // Opening Entries from the tab bar starts clean; arriving from a Summary link keeps the requested filter.
    if (route === 'entries' && lastRoute !== 'entries' && !S.keepFilters) S.filters = DEFAULT_FILTERS();
    S.keepFilters = false;
    lastRoute = route;
    render();
  });
  // Every request costs about 2 s before the server works, so the lists and the first screen are asked for together, not one after the other.
  if (routeOf() === 'summary') store.fetch('getSummary', { budget_month: S.month }).catch(() => {});   // the Summary view joins this request
  try {
    S.boot = await store.fetch('bootstrap');
  } catch (e) {
    clear($('#view'));
    $('#view').append(errorCard(e, () => location.reload()));
    return;
  }
  render();
}

start();
