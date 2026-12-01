// Pure pro forma model for the social housing calculator.
// No DOM access. Implements drafts/14_calculator_spec.md sections 3 and 6b.
// All money values are unrounded; round only for display.

export const UNIT_TYPES = ['studio', 'one_br', 'two_br'];
export const TIERS = ['deep', 'low', 'mod', 'mkt'];
export const TIER_LABEL = { deep: 'Deep', low: 'Low', mod: 'Moderate', mkt: 'Market' };
export const TIER_AMI_OPTIONS = { deep: [30, 40, 50], low: [60, 70, 80], mod: [90, 100, 110, 120] };
export const TIER_METHOD = { deep: 'tcac', low: 'tcac', mod: 'hs', mkt: 'market' };
export const LABOR_HIGH_PER_UNIT = 83000;
export const REGIONS = [
  'san_francisco', 'san_mateo', 'santa_clara', 'alameda',
  'sacramento', 'los_angeles', 'san_diego', 'fresno'
];

const TIER_FROM_JSON = { Deep: 'deep', Low: 'low', Moderate: 'mod', Market: 'mkt' };

/**
 * Build the flat input object for a region preset.
 * Flat keys keep diffing, URL hashes and CSV export simple.
 * Percentages are stored as fractions (0.055 for 5.5%).
 */
export function presetInputs(data, region, mode = 'build') {
  const c = data.common_defaults;
  const p = data.presets[region];
  if (!p) throw new Error(`Unknown region preset: ${region}`);
  const acq = data.acquisition_mode;
  const ap = acq.presets[region] || {};
  const v = (o) => (o && typeof o === 'object' && 'value' in o ? o.value : o);

  const inp = {
    mode,
    region,
    base: region,
    units: v(c.units),
    tdc: v(p.tdc_per_unit_incl_land),
    land: v(p.land_per_unit),
    public_land: v(c.public_land) === true,
    labor_psf: v(c.labor_standards_per_gross_sf),
    labor_high: false,
    gross_sf: v(c.gross_sf_per_unit),
    other_capital: v(c.other_upfront_capital_per_unit),
    price: v(ap.price_per_unit),
    closing_pct: v(acq.common.closing_soft_pct_of_price),
    rehab: v(acq.common.rehab_per_unit_incl_labor),
    rent_basis: v(c.rent_basis) === 'fmr' ? 'fmr' : 'new_construction',
    rent_psf: v(p.market_rent_psf),
    rent_cap: v(c.restricted_rent_cap_pct_of_market),
    vac_r: v(c.vacancy_restricted),
    vac_m: v(c.vacancy_market),
    opex: v(p.opex_per_unit_yr),
    reserves: v(c.replacement_reserve_per_unit_yr),
    ptax_rate: v(c.property_tax_rate),
    tax_status: v(c.ownership_tax_status),
    perm_rate: v(c.permanent_rate),
    amort: v(c.amortization_years),
    dscr: v(c.dscr_target),
    rev_share: v(c.revolving_fund_share_of_cost),
    rev_rate: v(c.revolving_fund_rate),
    rev_term: v(c.revolving_fund_term_years),
    cap_rate: v(p.cap_rate)
  };
  for (const u of UNIT_TYPES) {
    inp[`mix_${u}`] = v(c.unit_mix)[u];
    inp[`size_${u}`] = v(c.unit_size_sf)[u];
    inp[`ua_${u}`] = v(c.utility_allowance_monthly)[u];
    const fmr = v(p.fmr_monthly)[u];
    inp[`fmr_${u}`] = fmr == null ? null : fmr;
    const afmr = ap.fmr_monthly ? v(ap.fmr_monthly)[u] : null;
    inp[`afmr_${u}`] = afmr == null ? null : afmr;
  }
  for (const hh of ['1', '2', '3']) {
    inp[`med_${hh}`] = v(p.median_income_by_hh)[hh];
    inp[`vli_${hh}`] = v(p.vli_by_hh)[hh];
  }
  for (const row of p.income_mix) {
    const t = TIER_FROM_JSON[row.tier];
    inp[`share_${t}`] = row.share;
    if (t !== 'mkt') inp[`ami_${t}`] = row.ami_pct;
  }
  return inp;
}

/** Annual payment per $1 of loan. */
export function debtConstant(rate, years) {
  const n = years * 12;
  const i = rate / 12;
  if (n <= 0) return Infinity;
  if (i === 0) return 12 / n;
  return (12 * i) / (1 - Math.pow(1 + i, -n));
}

/** Largest-remainder rounding so integer parts sum to the rounded total. */
export function largestRemainder(values, total) {
  const floors = values.map(Math.floor);
  let rem = Math.round(total) - floors.reduce((a, b) => a + b, 0);
  const order = values
    .map((x, i) => ({ i, r: x - Math.floor(x) }))
    .sort((a, b) => b.r - a.r);
  const out = floors.slice();
  for (let k = 0; k < order.length && rem > 0; k++, rem--) out[order[k].i] += 1;
  return out;
}

const sum = (arr) => arr.reduce((a, b) => a + b, 0);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/** Validation per spec section 5. Returns a list of { field, message }. */
export function validate(inp) {
  const errs = [];
  const pct = (x) => Math.round(x * 1000) / 10;
  const tierSum = sum(TIERS.map((t) => Number(inp[`share_${t}`]) || 0));
  if (Math.abs(tierSum - 1) > 0.0005) {
    const diff = pct(1 - tierSum);
    errs.push({
      field: 'share_deep',
      group: 'tiers',
      message: `Income tier shares add to ${pct(tierSum)}%. ${diff > 0 ? `Add ${diff}` : `Remove ${-diff}`} points to reach 100%.`
    });
  }
  const mixSum = sum(UNIT_TYPES.map((u) => Number(inp[`mix_${u}`]) || 0));
  if (Math.abs(mixSum - 1) > 0.0005) {
    const diff = pct(1 - mixSum);
    errs.push({
      field: 'mix_studio',
      group: 'mix',
      message: `Unit mix adds to ${pct(mixSum)}%. ${diff > 0 ? `Add ${diff}` : `Remove ${-diff}`} points to reach 100%.`
    });
  }
  const range = (field, lo, hi, label, fmt) => {
    const x = inp[field];
    if (x == null || !Number.isFinite(x) || x < lo || x > hi) {
      errs.push({ field, message: `${label} must be between ${fmt(lo)} and ${fmt(hi)}.` });
    }
  };
  const $ = (x) => '$' + Math.round(x).toLocaleString('en-US');
  const p = (x) => `${Math.round(x * 10000) / 100}%`;
  const n = (x) => String(x);
  range('units', 20, 1000, 'Number of homes', n);
  range('perm_rate', 0.02, 0.10, 'Permanent loan rate', p);
  range('amort', 20, 50, 'Amortization', (x) => `${x} years`);
  range('opex', 3000, 20000, 'Operating cost', $);
  range('dscr', 1.10, 1.40, 'Required DSCR', (x) => x.toFixed(2));
  if (inp.mode === 'buy') {
    range('price', 50000, 1500000, 'Purchase price per home', $);
    range('rehab', 0, 500000, 'Rehab per home', $);
    range('closing_pct', 0, 0.2, 'Closing and soft costs', p);
  } else {
    range('tdc', 200000, 1500000, 'Development cost per home', $);
    if (Number.isFinite(inp.land) && Number.isFinite(inp.tdc) && inp.land > inp.tdc) {
      errs.push({ field: 'land', message: 'Land cost per home can’t be more than the development cost that includes it.' });
    }
    range('land', 0, 1500000, 'Land cost per home', $);
    range('gross_sf', 300, 3000, 'Gross building area per home', (x) => `${x.toLocaleString('en-US')} sq ft`);
    if (!inp.labor_high) range('labor_psf', 0, 300, 'Labor standards allowance', (x) => `$${x}`);
  }
  for (const u of UNIT_TYPES) range(`size_${u}`, 250, 1500, 'Unit size', (x) => `${x.toLocaleString('en-US')} sq ft`);
  range('cap_rate', 0.02, 0.12, 'Cap rate', p);
  range('rev_term', 1, 30, 'Revolving fund term', (x) => `${x} years`);
  range('rev_share', 0, 1, 'Revolving fund share', p);
  range('rent_psf', 0.5, 15, 'Market rent per sq ft', (x) => `$${x.toFixed(2)}`);
  range('rent_cap', 0.5, 1, 'Restricted rent cap', p);
  range('vac_r', 0, 0.5, 'Vacancy, restricted', p);
  range('vac_m', 0, 0.5, 'Vacancy, market', p);
  range('ptax_rate', 0, 0.05, 'Property tax rate', p);
  range('other_capital', 0, 1500000, 'Other up-front capital', $);
  range('reserves', 0, 5000, 'Replacement reserves', $);
  for (const hh of ['1', '2', '3']) {
    range(`med_${hh}`, 10000, 1000000, 'Median income', $);
    range(`vli_${hh}`, 5000, 1000000, 'Very low income limit', $);
  }
  for (const u of UNIT_TYPES) range(`ua_${u}`, 0, 1000, 'Utility allowance', $);
  return errs;
}

/** Market rent per unit type, with fallback flags (spec 3.3, 6b). */
export function marketRents(inp) {
  const out = {};
  const fallback = {};
  for (const u of UNIT_TYPES) {
    const nc = inp.rent_psf * inp[`size_${u}`];
    if (inp.mode === 'buy') {
      const f = inp[`afmr_${u}`];
      out[u] = f == null || !Number.isFinite(f) ? nc : f;
      fallback[u] = f == null || !Number.isFinite(f);
    } else if (inp.rent_basis === 'fmr') {
      const f = inp[`fmr_${u}`];
      out[u] = f == null || !Number.isFinite(f) ? nc : f;
      fallback[u] = f == null || !Number.isFinite(f);
    } else {
      out[u] = nc;
      fallback[u] = false;
    }
  }
  return { rent: out, fallback };
}

function grossRestricted(inp, tier, u) {
  const ami = inp[`ami_${tier}`];
  if (TIER_METHOD[tier] === 'hs') {
    const hh = { studio: '1', one_br: '2', two_br: '3' }[u];
    return (ami / 100) * inp[`med_${hh}`] * 0.30 / 12;
  }
  let vli;
  if (u === 'studio') vli = inp.vli_1;
  else if (u === 'one_br') vli = (inp.vli_1 + inp.vli_2) / 2;
  else vli = inp.vli_3;
  return vli * (ami / 50) * 0.30 / 12;
}

/** Run the full stabilized-year model. */
export function compute(inp) {
  const N = inp.units;
  const errors = validate(inp);
  const { rent: market, fallback: fmrFallback } = marketRents(inp);

  // Rents (3.1–3.4)
  const rents = {};
  for (const t of TIERS) {
    rents[t] = {};
    for (const u of UNIT_TYPES) {
      if (t === 'mkt') {
        rents[t][u] = { gross: null, net: market[u], market: market[u], capped: false, pctMarket: 1 };
      } else {
        const gross = grossRestricted(inp, t, u);
        const legal = gross - inp[`ua_${u}`];
        const cap = inp.rent_cap * market[u];
        const net = Math.max(0, Math.min(legal, cap));
        rents[t][u] = {
          gross,
          legal,
          net,
          market: market[u],
          capped: cap <= legal,
          pctMarket: market[u] > 0 ? net / market[u] : 0
        };
      }
    }
  }
  const cappedTiers = TIERS.filter((t) => t !== 'mkt' && (inp[`share_${t}`] > 0) &&
    UNIT_TYPES.some((u) => inp[`mix_${u}`] > 0 && rents[t][u].capped));

  // Units (3.5)
  const unitsByTier = {};
  for (const t of TIERS) unitsByTier[t] = N * inp[`share_${t}`];
  const tierCounts = largestRemainder(TIERS.map((t) => unitsByTier[t]), N);
  const unitsDisplay = Object.fromEntries(TIERS.map((t, i) => [t, tierCounts[i]]));

  // Income (3.6)
  let gpr = 0;
  let egi = 0;
  const incomeByTier = {};
  for (const t of TIERS) {
    const vac = t === 'mkt' ? inp.vac_m : inp.vac_r;
    let g = 0;
    for (const u of UNIT_TYPES) g += N * inp[`share_${t}`] * inp[`mix_${u}`] * rents[t][u].net * 12;
    incomeByTier[t] = { gpr: g, egi: g * (1 - vac) };
    gpr += g;
    egi += g * (1 - vac);
  }
  const vacancyLoss = gpr - egi;

  // Costs (3.7, 6b)
  let tdcPerUnit, laborAllowance = 0, nonland = 0, landSavedPerUnit = 0, closing = 0;
  if (inp.mode === 'buy') {
    closing = inp.price * inp.closing_pct;
    tdcPerUnit = inp.price + closing + inp.rehab;
  } else {
    nonland = inp.tdc - inp.land;
    laborAllowance = inp.labor_high ? LABOR_HIGH_PER_UNIT : inp.labor_psf * inp.gross_sf;
    landSavedPerUnit = inp.public_land ? inp.land : 0;
    tdcPerUnit = nonland + laborAllowance + (inp.public_land ? 0 : inp.land);
  }
  const tdcTotal = N * tdcPerUnit;
  const opexAnnual = N * (inp.opex + inp.reserves);

  // Property tax (3.8)
  let taxableUnits;
  if (inp.tax_status === 'public_direct') taxableUnits = 0;
  else if (inp.tax_status === 'fully_taxable') taxableUnits = N;
  else {
    taxableUnits = 0;
    for (const t of TIERS) {
      if (t === 'mkt' || inp[`ami_${t}`] > 80) taxableUnits += unitsByTier[t];
    }
  }
  const ptaxAnnual = inp.ptax_rate * tdcPerUnit * taxableUnits;

  // NOI (3.9)
  const noi = egi - opexAnnual - ptaxAnnual;
  const noiPositive = noi > 0;

  const otherTotal = inp.other_capital * N;
  const out = {
    valid: errors.length === 0,
    errors,
    N,
    market,
    fmrFallback,
    rents,
    cappedTiers,
    unitsByTier,
    unitsDisplay,
    incomeByTier,
    gpr,
    vacancyLoss,
    egi,
    opexAnnual,
    ptaxAnnual,
    taxableUnits,
    noi,
    noiPositive,
    tdcPerUnit,
    tdcTotal,
    nonland,
    laborAllowance,
    landSavedPerUnit,
    landSavedTotal: landSavedPerUnit * N,
    closing,
    otherTotal,
    roc: tdcTotal > 0 ? noi / tdcTotal : 0,
    debtConstant: debtConstant(inp.perm_rate, inp.amort),
    stabilizedValue: inp.cap_rate > 0 ? noi / inp.cap_rate : null,
    valueVsCost: inp.cap_rate > 0 ? noi / inp.cap_rate - tdcTotal : null,
    velocityTurns: inp.rev_term > 0 ? Math.floor(30 / inp.rev_term) : 0
  };

  // Capital stack inputs that do not depend on NOI
  const revAmount = inp.rev_share * tdcTotal;
  const seniorLoan = tdcTotal - revAmount - otherTotal;
  out.revAmount = revAmount;
  out.seniorLoan = seniorLoan;

  if (!noiPositive) {
    Object.assign(out, {
      maxDebtService: 0, loan: 0, publicCapital: null, surplus: null,
      dscrFull: null, selfFinancing: false, ltc: 0, recovery: null,
      breakevenPerUnit: null, deepen: null
    });
    return out;
  }

  // Debt sizing (3.10)
  const dc = out.debtConstant;
  const maxDebtService = noi / inp.dscr;
  const loan = maxDebtService / dc;

  // Capital stack and tests (3.11)
  const publicCapital = tdcTotal - loan - otherTotal;
  const surplus = noi - maxDebtService;
  const financed = tdcTotal - otherTotal;
  const dscrFull = financed > 0 ? noi / (financed * dc) : Infinity;
  const selfFinancing = dscrFull >= inp.dscr;
  let recovery;
  if (revAmount > 0) recovery = clamp((loan - seniorLoan) / revAmount, 0, 1);
  else recovery = loan >= seniorLoan ? 1 : 0;

  // Deeper affordability (3.13)
  let costToDeepen = 0;
  for (const u of UNIT_TYPES) {
    costToDeepen += inp[`mix_${u}`] * (rents.low[u].net - rents.deep[u].net) * 12 * (1 - inp.vac_r);
  }
  const lowUnits = unitsByTier.low;
  const affUnits = unitsByTier.deep + unitsByTier.low;
  const deepen = {
    costPerHome: costToDeepen,
    homes: costToDeepen > 0 ? Math.min(lowUnits, surplus / costToDeepen) : null,
    lowUnits,
    rentCut: affUnits > 0 ? surplus / (12 * affUnits) : null
  };

  Object.assign(out, {
    maxDebtService,
    loan,
    publicCapital,
    surplus,
    dscrFull,
    selfFinancing,
    ltc: tdcTotal > 0 ? loan / tdcTotal : 0,
    recovery,
    recoveredAmount: recovery * revAmount,
    unrecoveredAmount: (1 - recovery) * revAmount,
    breakevenPerUnit: loan / N + inp.other_capital,
    deepen
  });
  return out;
}

/** Per-home view of the headline numbers (used by tests and CSV). */
export function perHome(r) {
  const N = r.N;
  const d = (x) => (x == null ? null : x / N);
  return {
    tdc: r.tdcPerUnit,
    egi: d(r.egi),
    opex: d(r.opexAnnual),
    ptax: d(r.ptaxAnnual),
    noi: d(r.noi),
    loan: d(r.loan),
    pub: d(r.publicCapital),
    surp: d(r.surplus)
  };
}
