// Results rendering (outputs O1–O12). Pure string builders: state + result in, HTML out.
// Every chart is either a real table with decorative bars, or is followed by one.
import { esc, money, bigMoney, pct, num, ICON } from './format.js';
import { UNIT_TYPES, TIERS, TIER_LABEL } from './model.js';
import { UNIT_LABEL } from './fields.js';

export const DISCLAIMER = 'Illustrative, not underwriting. Results use 2026 public data and placeholder values where no source exists. Real projects need a full feasibility study, local costs and a lender’s review.';

const live = (s) => `<span class="calc-live">${s}</span>`;

export function noteHTML(n) {
  return `<div class="calc-note" data-note="${n.id}" role="note">${ICON.info}<p>${n.html}</p></div>`;
}
const notesAt = (notes, at) => notes.filter((n) => n.at === at).map(noteHTML).join('');

/** O1: headline verdict sentence. Returns { html, text }. */
export function verdict(s, r) {
  if (!r.valid) {
    const t = 'Results are paused until the flagged inputs are fixed.';
    return { html: esc(t), text: t };
  }
  if (!r.noiPositive) {
    const t = 'This building does not cover its operating costs at these inputs.';
    return { html: esc(t), text: t };
  }
  if (r.selfFinancing) {
    const x = bigMoney(r.surplus);
    return {
      html: `At these inputs, rents cover operating costs and fully repay the development cost, with a surplus of ${live(x)} a year.`,
      text: `At these inputs, rents cover operating costs and fully repay the development cost, with a surplus of ${x} a year.`
    };
  }
  const X = bigMoney(r.loan);
  const Y = bigMoney(r.publicCapital);
  const Z = pct(r.publicCapital / r.tdcTotal, 0);
  return {
    html: `At these inputs, rents cover operating costs and a ${live(X)} permanent loan. The remaining ${live(Y)} (${live(Z)} of cost) is up-front public capital that stays in the building as public equity.`,
    text: `At these inputs, rents cover operating costs and a ${X} permanent loan. The remaining ${Y} (${Z} of cost) is up-front public capital that stays in the building as public equity.`
  };
}

export function summaryCells(s, r) {
  if (!r.valid) return [];
  const cells = [{ label: 'Cost per home', value: money(r.tdcPerUnit) }];
  if (r.noiPositive) {
    cells.push({ label: 'Loan covers', value: pct(Math.min(r.ltc, 1), 0) + ' of cost' });
    cells.push({ label: 'Public capital per home', value: money(Math.max(0, r.publicCapital / r.N)) });
    cells.push({ label: 'Surplus per home, per year', value: money(r.surplus / r.N) });
  } else {
    cells.push({ label: 'Net operating income per home', value: money(r.noi / r.N) });
  }
  return cells;
}

/* ---------- O2: rents ---------- */
function rentTable(s, r) {
  const head = UNIT_TYPES.map((u) => `<th scope="col" class="num">${UNIT_LABEL[u]}</th>`).join('');
  const rows = TIERS.map((t) => {
    const share = s[`share_${t}`];
    const amiTxt = t === 'mkt' ? 'Market rent' : `${s[`ami_${t}`]}% AMI · ${t === 'mod' ? 'H&S 50053' : 'TCAC'}`;
    const cells = UNIT_TYPES.map((u) => {
      const c = r.rents[t][u];
      const tag = c.capped
        ? `<span class="calc-captag">${ICON.cap}at market cap</span>` : '';
      const sub = t === 'mkt' ? (r.fmrFallback[u] ? 'new-construction fallback' : (s.mode === 'buy' || s.rent_basis === 'fmr' ? 'Fair Market Rent' : 'new construction'))
        : `${pct(c.pctMarket, 0)} of market`;
      return `<td class="num${c.capped ? ' is-capped' : ''}"><span class="calc-rent">${money(c.net)}</span><span class="calc-rent__sub">${sub}</span>${tag}</td>`;
    }).join('');
    return `<tr${share === 0 ? ' class="is-empty"' : ''}><th scope="row"><span class="calc-tierdot calc-tier--${t}" aria-hidden="true"></span>${TIER_LABEL[t]}<span class="calc-rent__sub">${amiTxt} · ${r.unitsDisplay[t]} homes</span></th>${cells}</tr>`;
  }).join('');
  return `<div class="calc-tablewrap"><table class="calc-ledger calc-rents">
    <caption class="sr-only">Net monthly rent by income tier and unit type, with each rent as a share of market rent</caption>
    <thead><tr><th scope="col">Tier</th>${head}</tr></thead><tbody>${rows}</tbody></table></div>
    <p class="calc-fine">Net rent per month, after the utility allowance. AMI is area median income.</p>`;
}

/* ---------- O3: NOI waterfall (table with floating bars) ---------- */
function waterfall(s, r) {
  const N = r.N;
  const lo = Math.min(0, r.noi);
  const hi = Math.max(r.gpr, 1);
  const span = hi - lo;
  const pos = (x) => ((x - lo) / span) * 100;
  let run = r.gpr;
  const rows = [
    { label: 'Gross rent, all homes leased', a: 0, b: r.gpr, amt: r.gpr, kind: 'total' },
    { label: 'Minus vacancy', a: run - r.vacancyLoss, b: run, amt: -r.vacancyLoss, kind: 'minus' }
  ];
  run -= r.vacancyLoss;
  rows.push({ label: 'Minus operating costs and reserves', a: run - r.opexAnnual, b: run, amt: -r.opexAnnual, kind: 'minus' });
  run -= r.opexAnnual;
  rows.push({ label: `Minus property tax${s.tax_status === 'public_direct' ? ' (exempt)' : ''}`, a: run - r.ptaxAnnual, b: run, amt: -r.ptaxAnnual, kind: 'minus' });
  rows.push({ label: 'Net operating income (NOI)', a: Math.min(0, r.noi), b: Math.max(0, r.noi), amt: r.noi, kind: 'result' });
  const body = rows.map((row) => {
    const left = pos(Math.min(row.a, row.b));
    const width = Math.max(0.4, pos(Math.max(row.a, row.b)) - left);
    return `<tr class="calc-wf--${row.kind}">
      <th scope="row"><span class="calc-wf__label">${row.label}</span>
        <span class="calc-wf__track" aria-hidden="true"><span class="calc-wf__bar" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%"></span></span></th>
      <td class="num">${money(row.amt / N)}</td><td class="num">${money(row.amt)}</td></tr>`;
  }).join('');
  return `<div class="calc-tablewrap"><table class="calc-ledger calc-wf">
    <caption class="sr-only">From gross rent to net operating income, per home and for the building, per year</caption>
    <thead><tr><th scope="col">Stabilized year</th><th scope="col" class="num">Per home</th><th scope="col" class="num">Building</th></tr></thead>
    <tbody>${body}</tbody></table></div>
    <p class="calc-fine">Net operating income is what’s left of rent after vacancy, operating costs, reserves and property tax. ${num(r.taxableUnits, 1)} of ${num(r.N)} homes are taxed at these inputs.</p>`;
}

/* ---------- O4: capital stack with traced flows ---------- */
function capitalStack(s, r) {
  const T = r.tdcTotal;
  const N = r.N;
  const O = Math.min(r.otherTotal, T);
  const S = Math.max(0, r.seniorLoan);
  const R = Math.max(0, r.revAmount);
  const needed = Math.max(0, T - O);
  const L = Math.min(r.loan, needed);
  const P = Math.max(0, T - L - O);
  const w = (x) => (T > 0 ? (x / T) * 100 : 0);
  const seg = (cls, x, label) => (x > 0.5
    ? `<span class="calc-seg ${cls}" style="flex-basis:${w(x).toFixed(3)}%">${w(x) >= 13 ? `<span>${label}<b>${pct(x / T, 0)}</b></span>` : ''}</span>` : '');

  // Flows, in "position" order along the shared cost axis.
  const flows = [];
  const repaySenior = Math.min(L, S);
  if (repaySenior > 0) flows.push({ cls: 'f-loan', x: repaySenior, label: 'Permanent loan repays the senior construction loan' });
  if (L < S) flows.push({ cls: 'f-public', x: S - L, label: 'Public capital retires the rest of the senior loan' });
  const recovered = Math.max(0, Math.min(L - S, R));
  if (recovered > 0) flows.push({ cls: 'f-loan', x: recovered, label: 'Permanent loan repays the revolving fund' });
  const stays = R - recovered;
  if (stays > 0.5) flows.push({ cls: 'f-public', x: stays, label: 'Revolving fund money stays in as public equity' });
  if (O > 0.5) flows.push({ cls: 'f-other', x: O, label: 'Other capital stays in the building' });

  const flowRow = flows.map((f) => `<span class="calc-flow ${f.cls}" style="flex-basis:${w(f.x).toFixed(3)}%"></span>`).join('');
  const excess = r.loan - needed;

  const tbl = (title, rows) => `<tbody><tr class="calc-group"><th scope="rowgroup" colspan="3">${title}</th></tr>${rows.map(([k, v, cls]) =>
    `<tr><th scope="row">${cls ? `<span class="calc-swatch ${cls}" aria-hidden="true"></span>` : ''}${k}</th><td class="num">${money(v)}</td><td class="num">${money(v / N)}</td></tr>`).join('')}</tbody>`;

  const callout = s.mode !== 'buy' && s.public_land && r.landSavedTotal > 0
    ? `<p class="calc-callout">${ICON.check}<span>Public land saves ${live(bigMoney(r.landSavedTotal))} (${money(r.landSavedPerUnit)} per home). It is already left out of the cost above.</span></p>` : '';

  return `<div class="calc-stack" role="img" aria-label="Capital stack. Building it: senior construction loan ${pct(S / T, 0)}, revolving fund ${pct(R / T, 0)}, other capital ${pct(O / T, 0)}. After refinance: permanent loan ${pct(L / T, 0)}, public capital remaining ${pct(P / T, 0)}, other capital ${pct(O / T, 0)}. Details in the table below.">
      <p class="calc-stack__label">Building it</p>
      <div class="calc-stack__bar">${seg('s-senior', S, 'Senior loan')}${seg('s-rev', R, 'Revolving fund')}${seg('s-other', O, 'Other')}</div>
      <div class="calc-stack__flows">${flowRow}</div>
      <div class="calc-stack__bar">${seg('s-perm', L, 'Permanent loan')}${seg('s-public', P, 'Public capital')}${seg('s-other', O, 'Other')}</div>
      <p class="calc-stack__label">After refinance</p>
    </div>
    ${callout}
    <div class="calc-tablewrap"><table class="calc-ledger calc-flowtable">
      <caption class="sr-only">Capital sources while building, how the permanent loan repays them at refinance, and what stays in the building</caption>
      <thead><tr><th scope="col">Where every dollar comes from and goes</th><th scope="col" class="num">Building</th><th scope="col" class="num">Per home</th></tr></thead>
      ${tbl('Building it', [['Senior construction loan', S, 's-senior'], ['Revolving construction fund', R, 's-rev'], ['Other up-front capital', O, 's-other'], ['Total cost', T]])}
      ${tbl('At refinance', flows.map((f) => [f.label, f.x, f.cls]))}
      ${tbl('After refinance', [['Permanent loan', L, 's-perm'], ['Public capital remaining', P, 's-public'], ['Other up-front capital', O, 's-other'], ['Total cost', T]])}
    </table></div>
    ${excess > 0.5 ? `<p class="calc-fine">The building could carry ${money(excess)} more permanent debt than it needs at the required DSCR.</p>` : ''}`;
}

/* ---------- O5: ratios ---------- */
function ratios(s, r) {
  const max = Math.max(r.roc, r.debtConstant, s.cap_rate) * 1.1 || 1;
  const bar = (x, cls) => `<span class="calc-ratio__track" aria-hidden="true"><span class="calc-ratio__bar ${cls}" style="width:${Math.max(0, (x / max) * 100).toFixed(2)}%"></span></span>`;
  const comp = r.roc < r.debtConstant
    ? `Return on cost (${pct(r.roc)}) is below the debt constant (${pct(r.debtConstant)}), so a loan for the full cost would cost more each year than the building earns.`
    : `Return on cost (${pct(r.roc)}) is at or above the debt constant (${pct(r.debtConstant)}), so the building can carry a loan close to its full cost.`;
  return `<div class="calc-tablewrap"><table class="calc-ledger calc-ratios">
    <caption class="sr-only">Key ratios</caption>
    <tbody>
      <tr><th scope="row">Return on cost<span class="calc-rent__sub">NOI ÷ total cost</span>${bar(r.roc, 'r-roc')}</th><td class="num">${pct(r.roc, 2)}</td></tr>
      <tr><th scope="row">Debt constant<span class="calc-rent__sub">Annual payment per $1 of loan at ${pct(s.perm_rate, 2)}, ${s.amort} years</span>${bar(r.debtConstant, 'r-dc')}</th><td class="num">${pct(r.debtConstant, 2)}</td></tr>
      <tr><th scope="row">Cap rate<span class="calc-rent__sub">Market yield on similar buildings</span>${bar(s.cap_rate, 'r-cap')}</th><td class="num">${pct(s.cap_rate, 2)}</td></tr>
      <tr><th scope="row">DSCR if fully debt-financed<span class="calc-rent__sub">Required: ${num(s.dscr, 2)}</span></th><td class="num">${Number.isFinite(r.dscrFull) ? num(r.dscrFull, 2) : '—'}</td></tr>
      <tr><th scope="row">Loan as share of cost</th><td class="num">${pct(r.ltc, 1)}</td></tr>
    </tbody></table></div>
    <p class="calc-fine">${comp}</p>`;
}

/* ---------- O7: recovery gauge ---------- */
function recovery(s, r) {
  const v = Math.round(r.recovery * 100);
  const ticks = [0, 25, 50, 75, 100].map((t) => `<span style="left:${t}%">${t}%</span>`).join('');
  return `<div class="calc-gauge">
      <div class="calc-gauge__track" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}" aria-valuetext="${v}% of the revolving fund repaid at refinance" aria-label="Revolving fund recovery">
        <span class="calc-gauge__fill" style="width:${(r.recovery * 100).toFixed(2)}%"></span>
      </div>
      <div class="calc-gauge__scale" aria-hidden="true">${ticks}</div>
    </div>
    <p class="calc-big">${live(pct(r.recovery, 0))} <span>of the ${bigMoney(r.revAmount)} fund loan comes back at refinance${r.recovery > 0 ? ` (${bigMoney(r.recoveredAmount)})` : ''}.</span></p>
    ${r.recovery < 1 ? `<p class="calc-fine">${bigMoney(r.unrecoveredAmount)} stays in the building as permanent public capital, and the fund can’t relend it.</p>` : ''}`;
}

/* ---------- O8 deeper affordability ---------- */
function deeper(s, r) {
  const d = r.deepen;
  let line;
  const affUnits = r.unitsByTier.deep + r.unitsByTier.low;
  if (affUnits <= 0) line = 'This income mix has no Deep or Low tier homes to deepen.';
  else {
    const parts = [];
    if (d.homes != null && d.lowUnits > 0) {
      const h = Math.floor(d.homes + 1e-9);
      parts.push(d.homes >= d.lowUnits - 1e-9
        ? `Surplus could deepen all ${live(num(Math.round(d.lowUnits)))} Low-tier homes to the Deep tier`
        : `Surplus could deepen up to ${live(num(h))} Low-tier home${h === 1 ? '' : 's'} to the Deep tier`);
    }
    if (d.rentCut != null) parts.push(`${parts.length ? 'or' : 'Surplus could'} cut rents on every affordable home by ${live(money(d.rentCut))} a month`);
    line = parts.join(', ') + '.';
  }
  return `<p>${line}</p><p class="calc-fine">Spending surplus on deeper affordability lowers NOI. A lender would size a smaller loan, so this shows the most the surplus could do, not a free extra.</p>`;
}

/** Full results body. */
export function resultsBody(s, r, notes, extras) {
  const top = notesAt(notes, 'top');
  if (!r.valid) {
    const list = r.errors.map((e) => `<li><button type="button" class="calc-linkbtn" data-focus="${esc(e.field)}">${esc(e.message)}</button></li>`).join('');
    return `${top}<section class="calc-paused" aria-labelledby="calc-paused-h">
      <h3 id="calc-paused-h">Results paused</h3>
      <p>Fix these inputs and the results will update:</p><ul>${list}</ul></section>`;
  }
  const sec = (id, title, inner, cls = '') =>
    `<section class="calc-sec ${cls}" aria-labelledby="calc-h-${id}"><h3 id="calc-h-${id}">${title}</h3>${inner}</section>`;

  let html = top;
  html += sec('rents', 'Rent by tier, compared with market', rentTable(s, r) + notesAt(notes, 'rents'));
  html += sec('noi', 'From rent to net operating income', waterfall(s, r) + notesAt(notes, 'noi'));
  if (!r.noiPositive) {
    return html + regional(extras) + placeholderLine(extras);
  }
  html += sec('stack', 'Capital stack', capitalStack(s, r) + notesAt(notes, 'stack'));
  html += sec('ratios', 'Key ratios', ratios(s, r) + notesAt(notes, 'ratios'));

  const small = [
    sec('surplus', 'Annual surplus', `<p class="calc-big">${live(bigMoney(r.surplus))} <span>a year, or ${money(r.surplus / r.N)} per home, after debt service.</span></p>`, 'calc-sec--small'),
    sec('recovery', 'Revolving fund recovery', recovery(s, r) + notesAt(notes, 'recovery'), 'calc-sec--small'),
    sec('deeper', 'Deeper affordability', deeper(s, r), 'calc-sec--small'),
    sec('velocity', 'Fund velocity <span class="calc-tag">Illustrative</span>',
      `<p>A fund lending ${num(s.rev_term)}-year loans could relend each dollar about ${live(num(r.velocityTurns))} time${r.velocityTurns === 1 ? '' : 's'} in 30 years, if repaid on time. This building returns ${live(pct(r.recovery, 0))} of its loan.</p><p class="calc-fine">Assumes every loan is repaid on schedule at ${pct(s.rev_rate, 1)}. Not a forecast.</p>`, 'calc-sec--small'),
    sec('value', 'Estimated value',
      `<p>At a ${pct(s.cap_rate, 2)} cap rate the finished building would be worth about ${live(bigMoney(r.stabilizedValue))} (${money(r.stabilizedValue / r.N)} per home).</p><p class="calc-fine">Value minus cost: ${bigMoney(r.valueVsCost)}. For information only; the building is not for sale.</p>`, 'calc-sec--small')
  ];
  html += `<div class="calc-smallgrid">${small.join('')}</div>`;
  html += regional(extras) + placeholderLine(extras);
  return html;
}

function regional(x) {
  const items = x.regionalNotes.length
    ? `<ul>${x.regionalNotes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`
    : '<p>Custom inputs. No regional notes apply; check every value against local sources.</p>';
  return `<section class="calc-sec calc-regional" aria-labelledby="calc-h-regional"><h3 id="calc-h-regional">Regional notes: ${esc(x.regionLabel)}</h3>${items}</section>`;
}

function placeholderLine(x) {
  return `<p class="calc-phcount">${ICON.placeholder}<span>${live(num(x.placeholderCount))} of the ${num(x.inputCount)} inputs on this screen are placeholders.</span>
    <button type="button" class="calc-linkbtn" data-action="show-placeholders">Show them</button></p>`;
}
