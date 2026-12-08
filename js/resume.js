// Notices when the app comes back to the foreground (or the phone regains internet) and calls onResume.
// Pure wiring around events, so it can be tested with fake document and window objects.
export function watchResume({ onResume, minHiddenMs = 20000, doc = document, win = window, now = () => Date.now() }) {
  let hiddenAt = null;

  const onVisibility = () => {
    if (doc.visibilityState === 'hidden') { hiddenAt = now(); return; }
    if (doc.visibilityState !== 'visible') return;
    const away = hiddenAt === null ? 0 : now() - hiddenAt;
    hiddenAt = null;
    if (away >= minHiddenMs) onResume({ reason: 'foreground', away });
  };
  // Restored from the back/forward cache: the page was frozen, its connections are certainly gone.
  const onPageShow = (e) => { if (e && e.persisted) onResume({ reason: 'restored', away: Infinity }); };
  const onOnline = () => onResume({ reason: 'online', away: 0 });

  doc.addEventListener('visibilitychange', onVisibility);
  win.addEventListener('pageshow', onPageShow);
  win.addEventListener('online', onOnline);
  return () => {
    doc.removeEventListener('visibilitychange', onVisibility);
    win.removeEventListener('pageshow', onPageShow);
    win.removeEventListener('online', onOnline);
  };
}
