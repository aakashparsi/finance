// The Portfolio tile's chart (open item 26): month-end value against money put in, the shaded gap being the gain.
// Data: kpi.portfolioSeries. Built with createElementNS and textContent only, like icons.js: no markup from strings.
import { h } from '../dom.js';
import * as calc from '../calc.js';
import * as kpi from '../kpi.js';
import { inrShort, niceTicks, labelIndexes } from '../chart.js';
import { S } from '../state.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs, text) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) el.setAttribute(k, v);
  if (text !== undefined) el.textContent = text;
  return el;
};
const RANGES = [['6m', '6M'], ['1y', '1Y'], ['all', 'All']];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const W = 340, H = 132, PAD_L = 6, PAD_R = 48, PAD_T = 8, PAD_B = 22;
const rs = (n) => calc.inr(Math.round(n));

export function portfolioChart(series) {
  if (series.length < 2) return null;
  const readout = h('div', { class: 'pchart-read', 'aria-live': 'polite' });
  const plot = h('div', { class: 'pchart-plot' });
  const buttons = RANGES.map(([key, label]) => h('button', { type: 'button', dataset: { range: key }, onclick: () => { S.chartRange = key; draw(); } }, label));
  const seg = h('div', { class: 'seg pchart-seg', role: 'group', 'aria-label': 'Period' }, buttons);
  const legend = h('div', { class: 'pchart-legend' },
    h('span', null, h('i', { class: 'sw' }), 'Value'), h('span', null, h('i', { class: 'sw dash' }), 'Money put in'), h('span', null, 'Gap = gain'));
  draw();
  return h('div', { class: 'pchart' }, seg, readout, plot, legend);

  function draw() {
    const range = S.chartRange || '6m';
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.range === range)));
    const pts = kpi.seriesWindow(series, range);
    const n = pts.length;
    const lows = pts.flatMap((p) => [p.value, p.putIn]);
    const ticks = niceTicks(Math.min(...lows), Math.max(...lows));
    const lo = ticks[0], hi = ticks[ticks.length - 1];
    const X = (i) => (n === 1 ? (PAD_L + W - PAD_R) / 2 : PAD_L + (i * (W - PAD_L - PAD_R)) / (n - 1));
    const Y = (v) => PAD_T + (1 - (v - lo) / (hi - lo)) * (H - PAD_T - PAD_B);
    const line = (key) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p[key]).toFixed(1)}`).join(' ');
    const yearly = range !== '6m';
    const monthText = (m) => MON[Number(m.slice(5)) - 1] + (yearly ? ` ${m.slice(2, 4)}` : '');

    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: '0', 'data-points': n,
      'aria-label': `Portfolio value and money put in, ${calc.monthLabelShort(pts[0].month)} to ${calc.monthLabelShort(pts[n - 1].month)}: value ${rs(pts[0].value)} to ${rs(pts[n - 1].value)}. Tap a month for its figures.` });
    ticks.forEach((t) => {
      svg.append(sv('line', { class: 'pc-grid', x1: PAD_L, x2: W - PAD_R + 4, y1: Y(t), y2: Y(t) }),
        sv('text', { class: 'pc-ax', x: W - PAD_R + 8, y: Y(t) + 4 }, inrShort(t)));
    });
    // the gap between the lines: value along the top, money put in back along the bottom
    const back = pts.map((p, i) => [X(i), Y(p.putIn)]).reverse().map(([x, y]) => `L${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    svg.append(sv('path', { class: 'pc-gap', d: `${line('value')} ${back} Z` }),
      sv('path', { class: 'pc-put', d: line('putIn') }),
      sv('path', { class: 'pc-val', d: line('value') }));
    pts.forEach((p, i) => { if (n <= 12 || i === n - 1) svg.append(sv('circle', { class: 'pc-dot', cx: X(i), cy: Y(p.value), r: i === n - 1 ? 4.5 : 3 })); });
    labelIndexes(n, yearly ? 5 : 6).forEach((i) => svg.append(sv('text', { class: 'pc-ax', x: X(i), y: H - 5, 'text-anchor': n === 1 ? 'middle' : i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle' }, monthText(pts[i].month))));
    const hair = sv('line', { class: 'pc-hair', y1: PAD_T, y2: H - PAD_B });
    const ring = sv('circle', { class: 'pc-ring', r: 5.5 });
    svg.append(hair, ring);

    let sel = n - 1;
    const pick = (i) => {
      sel = Math.max(0, Math.min(n - 1, i));
      const p = pts[sel];
      hair.setAttribute('x1', X(sel)); hair.setAttribute('x2', X(sel));
      ring.setAttribute('cx', X(sel)); ring.setAttribute('cy', Y(p.value));
      const latest = sel === n - 1;
      hair.style.display = ring.style.display = latest ? 'none' : '';
      readout.replaceChildren(
        h('div', null, h('b', null, calc.monthLabelShort(p.month)), ` · Value ${rs(p.value)} · Put in ${rs(p.putIn)}`),
        h('div', { class: `num ${p.gain >= 0 ? 'in' : 'out'}` }, `${p.gain >= 0 ? 'Gain' : 'Loss'} ${calc.inr(Math.round(p.gain), { sign: true })}${p.gainPct === null ? '' : ` (${p.gainPct >= 0 ? '+' : ''}${calc.pct(p.gainPct).replace('-', '−')})`}`));
    };
    const fromPointer = (e) => {
      const r = svg.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * W;
      let best = 0;
      pts.forEach((_, i) => { if (Math.abs(X(i) - x) < Math.abs(X(best) - x)) best = i; });
      pick(best);
    };
    svg.addEventListener('pointerdown', fromPointer);
    svg.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) fromPointer(e); });
    svg.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); pick(sel + (e.key === 'ArrowLeft' ? -1 : 1)); }
    });
    plot.replaceChildren(svg);
    pick(n - 1);
  }
}
