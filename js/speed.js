// Speed measurement (open item 11). Pure helpers: turn the timing records the API keeps into rows and text.
// A record is { action, ms, attempts, ok, timing } where ms is the browser's round trip and timing is what the server reported
// (see doPost in Code.gs: total_ms is time inside the script; the rest of ms is Apps Script start-up, redirects and the network).

import { INVEST_CATEGORIES } from './kpi.js';

export const ACTION_LABELS = {
  ping: 'Ping (no data)', bootstrap: 'Accounts, categories, budgets', getSummary: 'Summary, one month', listTransactions: 'Entries',
  getBackupStatus: 'Backup status', suggestMisc: 'Suggest Misc', listInvestmentValues: 'Investment values'
};

/** The calls of the speed check. Read-only, so running it never changes your data. */
export function checkCalls(month) {
  return [
    { label: 'Ping (no data)', action: 'ping', params: {} },
    { label: 'Accounts, categories, budgets', action: 'bootstrap', params: {} },
    { label: 'Summary, one month', action: 'getSummary', params: { budget_month: month } },
    { label: 'Entries, one month', action: 'listTransactions', params: { budget_month: month, limit: 1000 } },
    { label: 'Investment entries (what Invest loads)', action: 'listTransactions', params: { categories: INVEST_CATEGORIES, limit: 5000 } }
  ];
}

const whole = (n) => Math.round(n);

/** One display row from a record. `server` is null when an older backend did not report timing. */
export function describe(rec, label) {
  const t = rec.timing || null;
  const total = whole(rec.ms);
  const server = t ? whole(t.total_ms) : null;
  return {
    label: label || ACTION_LABELS[rec.action] || rec.action,
    total,
    server,
    sheet: t ? whole(t.sheet_read_ms) : null,
    other: server === null ? null : Math.max(0, total - server),      // Apps Script start-up, redirect and network
    kb: t ? Math.round((t.bytes / 1024) * 10) / 10 : null,
    cache: t && t.small_cache ? t.small_cache : '',                  // 'hit' | 'miss' | 'off' (server copy of the five small tabs)
    reads: t ? t.sheet_reads : null,
    rows: t ? t.sheet_rows : null,
    attempts: rec.attempts || 1,
    ok: rec.ok !== false
  };
}

const median = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Where the time goes across a set of rows: median total, and the median share spent inside the script. */
export function overview(rows) {
  const timed = rows.filter((r) => r.server !== null && r.total > 0);
  if (!timed.length) return null;
  const total = median(timed.map((r) => r.total));
  const server = median(timed.map((r) => r.server));
  const sheet = median(timed.map((r) => r.sheet));
  return { total: whole(total), server: whole(server), sheet: whole(sheet), serverShare: Math.round((server / total) * 100) };
}

/** Plain text of a check, to paste into a message. */
export function toText(passes, when = new Date()) {
  const lines = [`Speed check ${when.toISOString().slice(0, 16).replace('T', ' ')}`, 'label | total ms | in script ms | sheet read ms | other ms | KB | tab reads | rows | small-tab cache'];
  passes.forEach((rows, i) => {
    lines.push(`-- run ${i + 1}`);
    rows.forEach((r) => lines.push([r.label, r.total, r.server ?? '?', r.sheet ?? '?', r.other ?? '?', r.kb ?? '?', r.reads ?? '?', r.rows ?? '?', r.cache || '-'].join(' | ')));
  });
  return lines.join('\n');
}
