// Pure helpers for the Portfolio chart (open item 26): no DOM here, so they are tested in node.

/** Short rupees for an axis: ₹28.2L, ₹1.25Cr, ₹50K, ₹0 (Indian lakh and crore). */
export function inrShort(n) {
  const a = Math.abs(n), sign = n < 0 ? '−' : '';
  const trim = (x, d) => String(Number(x.toFixed(d)));
  if (a >= 1e7) return `${sign}₹${trim(a / 1e7, 2)}Cr`;
  if (a >= 1e5) return `${sign}₹${trim(a / 1e5, 1)}L`;
  if (a >= 1e3) return `${sign}₹${trim(a / 1e3, 0)}K`;
  return `${sign}₹${Math.round(a)}`;
}

/** Three round axis values (low, middle, high) that cover lo..hi: steps of 1, 2, 2.5 or 5 times a power of ten. */
export function niceTicks(lo, hi) {
  if (!(hi > lo)) { const pad = Math.max(Math.abs(hi) * 0.05, 1); lo -= pad; hi += pad; }
  const raw = (hi - lo) / 2;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= raw);
  const start = Math.floor(lo / step) * step;
  const ticks = [start, start + step, start + 2 * step];
  if (ticks[2] < hi) ticks.push(start + 3 * step);           // rounding down the start can leave the top uncovered
  return ticks;
}

/** Which points get a month label: at most `max`, always the last one, evenly stepped back from it. */
export function labelIndexes(n, max = 6) {
  if (n <= max) return [...Array(n).keys()];
  const step = Math.ceil(n / max);
  const out = [];
  for (let i = n - 1; i >= 0; i -= step) out.unshift(i);
  return out;
}
