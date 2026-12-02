// Light / Dark / System. A plain script (not a module) loaded in <head> so the saved choice is applied before the first paint.
// "system" removes the attribute and lets the phone's setting decide through CSS. Storage can be blocked (private mode): never throw.
(function (root) {
  var KEY = 'finance.theme';
  var MODES = ['light', 'dark', 'system'];

  function read() {
    try {
      var v = root.localStorage.getItem(KEY);
      return MODES.indexOf(v) !== -1 ? v : 'system';
    } catch (e) { return 'system'; }
  }

  function syncMeta() {
    // The browser/phone bar takes the colour of our top bar, whichever theme is showing.
    try {
      var meta = root.document.querySelector('meta[name="theme-color"]');
      var color = root.getComputedStyle(root.document.documentElement).getPropertyValue('--topbar-bg').trim();
      if (meta && color) meta.setAttribute('content', color);
    } catch (e) { /* cosmetic only */ }
  }

  function apply(mode) {
    var el = root.document.documentElement;
    if (mode === 'light' || mode === 'dark') el.setAttribute('data-theme', mode); else el.removeAttribute('data-theme');
    syncMeta();
  }

  var api = {
    modes: MODES,
    get: read,
    set: function (mode) {
      if (MODES.indexOf(mode) === -1) return read();
      try { root.localStorage.setItem(KEY, mode); } catch (e) { /* not saved this time; still applied */ }
      apply(mode);
      return mode;
    },
    sync: syncMeta
  };
  root.FinanceTheme = api;

  apply(read());
  root.document.addEventListener('DOMContentLoaded', syncMeta);
  try {
    root.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { if (read() === 'system') syncMeta(); });
  } catch (e) { /* older browsers */ }
})(window);
