// Formatting, escaping and the calculator's drawn icon set.

export const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const MINUS = '−';

export function money(x, opts = {}) {
  if (x == null || !Number.isFinite(x)) return '—';
  const d = opts.decimals ?? 0;
  const abs = Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  return (x < 0 && Math.abs(x) >= 0.5 * Math.pow(10, -d) ? MINUS : '') + '$' + abs;
}

/** Large building totals in prose: "$41.4 million". */
export function bigMoney(x) {
  if (x == null || !Number.isFinite(x)) return '—';
  if (Math.abs(x) >= 1e6) {
    const m = Math.abs(x) / 1e6;
    return (x < 0 ? MINUS : '') + '$' + m.toFixed(m >= 100 ? 0 : 1) + ' million';
  }
  return money(x);
}

export function pct(x, d = 1) {
  if (x == null || !Number.isFinite(x)) return '—';
  const v = (x * 100).toFixed(d);
  return (v.startsWith('-') ? MINUS + v.slice(1) : v) + '%';
}

export function num(x, d = 0) {
  if (x == null || !Number.isFinite(x)) return '—';
  return x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** Parse a typed value: strips $, commas, %, spaces. '' -> null; junk -> NaN. */
export function parseTyped(str) {
  const s = String(str ?? '').replace(/[$,%\s]/g, '').replace(/−/g, '-');
  if (s === '') return null;
  return /^-?\d*\.?\d+$|^-?\d+\.$/.test(s) ? Number(s) : NaN;
}

const svg = (body, cls = '') =>
  `<svg class="calc-ico ${cls}" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ICON = {
  sourced: svg('<path d="M3.5 8.5l3 3 6-7"/>'),
  derived: svg('<circle cx="3.5" cy="8" r="1.6"/><path d="M5.5 8h6.5M9.5 5l3 3-3 3"/>'),
  calibrated: svg('<circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2.4"/><path d="M8 1v2M8 13v2M1 8h2M13 8h2"/>'),
  placeholder: svg('<path d="M8 2l6.5 11.5h-13z"/><path d="M8 6.5v3.2"/><circle cx="8" cy="11.6" r=".5" fill="currentColor"/>'),
  user: svg('<path d="M10.5 2.5l3 3-7.5 7.5H3v-3z"/><path d="M9 4l3 3"/>'),
  design: svg('<path d="M3 4h10M3 8h10M3 12h10"/><circle cx="6" cy="4" r="1.4" fill="currentColor"/><circle cx="10.5" cy="8" r="1.4" fill="currentColor"/><circle cx="5" cy="12" r="1.4" fill="currentColor"/>'),
  info: svg('<circle cx="8" cy="8" r="6.2"/><path d="M8 7.2v4"/><circle cx="8" cy="4.9" r=".5" fill="currentColor"/>'),
  cap: svg('<path d="M3 3h10"/><path d="M8 13V5.5M5 8.5l3-3 3 3"/>'),
  download: svg('<path d="M8 2.5v7.5M4.8 7l3.2 3.2L11.2 7"/><path d="M3 13.5h10"/>'),
  link: svg('<path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2.2-2.2a2.6 2.6 0 0 0-3.7-3.7l-.8.8"/><path d="M9.2 6.8a2.6 2.6 0 0 0-3.7 0L3.3 9a2.6 2.6 0 0 0 3.7 3.7l.8-.8"/>'),
  reset: svg('<path d="M3 8a5 5 0 1 0 1.5-3.6"/><path d="M3 2.5v2.5h2.5"/>'),
  chevron: svg('<path d="M4 6l4 4 4-4"/>'),
  arrowDown: svg('<path d="M8 3v10M4 9l4 4 4-4"/>'),
  check: svg('<path d="M3.5 8.5l3 3 6-7"/>')
};

export const STATUS_LABEL = {
  sourced: 'Sourced',
  derived: 'Derived',
  calibrated: 'Calibrated',
  placeholder: 'Placeholder',
  user: 'User input',
  design: 'Default design'
};
