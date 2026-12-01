// Input schema: labels, kinds, panels, visibility and where each value's
// source and status come from in calculator_presets.json.

const U3 = ['studio', 'one_br', 'two_br'];
export const UNIT_LABEL = { studio: 'Studio', one_br: '1BR', two_br: '2BR' };

// Status lookups. ctx = { data, base }
const common = (k) => (ctx) => ctx.data.common_defaults[k];
const region = (k) => (ctx) => ctx.data.presets[ctx.base]?.[k];
const acq = (k) => (ctx) => ctx.data.acquisition_mode.presets[ctx.base]?.[k];
const acqCommon = (k) => (ctx) => ctx.data.acquisition_mode.common[k];
const fixed = (status, note) => () => ({ status, note });

const isBuild = (s) => s.mode !== 'buy';
const isBuy = (s) => s.mode === 'buy';

/**
 * kind: money | money2 | pct | int | dec | select | toggle
 * group: several keys sharing one label and one badge (studio / 1BR / 2BR)
 */
export const FIELDS = [
  // Region and building
  { key: 'units', panel: 'building', label: 'Number of homes', kind: 'int', src: common('units') },
  { group: 'mix', keys: U3.map((u) => `mix_${u}`), panel: 'building', label: 'Unit mix (share of homes)', kind: 'pct', src: common('unit_mix'), help: 'The three shares must add to 100%.' },
  { group: 'size', keys: U3.map((u) => `size_${u}`), panel: 'building', label: 'Unit size (sq ft)', kind: 'int', src: common('unit_size_sf'), help: 'Living area per home. Market rent per square foot is applied to these sizes.' },

  // Income mix (tier editor is rendered separately; income limits live here)
  { group: 'med', keys: ['med_1', 'med_2', 'med_3'], sub: ['1 person', '2 people', '3 people'], panel: 'limits', label: 'State median income, by household size', kind: 'money', src: region('median_income_by_hh'), help: 'HCD 2026 “Median” row. Sets Moderate-tier rents (H&S Code 50053).' },
  { group: 'vli', keys: ['vli_1', 'vli_2', 'vli_3'], sub: ['1 person', '2 people', '3 people'], panel: 'limits', label: 'Very low income limit, by household size', kind: 'money', src: region('vli_by_hh'), help: 'HCD 2026 “Very Low” row. Sets Deep- and Low-tier rents (TCAC method).' },

  // Costs, build new
  { key: 'tdc', panel: 'costs', label: 'Development cost per home, including land', kind: 'slider', show: isBuild, src: region('tdc_per_unit_incl_land') },
  { key: 'price', panel: 'costs', label: 'Purchase price per home', kind: 'slider', show: isBuy, src: acq('price_per_unit') },
  { key: 'land', panel: 'costs', label: 'Land cost per home (part of the figure above)', kind: 'money', show: isBuild, src: region('land_per_unit') },
  { key: 'public_land', panel: 'costs', label: 'Public land contributed at $0', kind: 'toggle', show: isBuild, src: null, help: 'When on, the land cost above is removed from the development cost.' },
  { key: 'labor_psf', panel: 'costs', label: 'Labor standards allowance (prevailing wage and community workforce agreement)', kind: 'labor', show: isBuild, src: common('labor_standards_per_gross_sf') },
  { key: 'gross_sf', panel: 'costs', label: 'Gross building area per home (sq ft)', kind: 'int', show: isBuild, src: common('gross_sf_per_unit'), help: 'Includes hallways, lobbies and walls. The labor allowance is applied to this area.' },
  { key: 'closing_pct', panel: 'costs', label: 'Closing and soft costs (share of price)', kind: 'pct', show: isBuy, src: acqCommon('closing_soft_pct_of_price') },
  { key: 'rehab', panel: 'costs', label: 'Rehab per home, including labor standards', kind: 'money', show: isBuy, src: acqCommon('rehab_per_unit_incl_labor'), help: 'Labor standards (prevailing wage) are included in the rehab budget.' },
  { key: 'other_capital', panel: 'costs', label: 'Other up-front capital per home (grants, tax credit equity, fees, soft loans)', kind: 'money', src: fixed('user', 'Enter any committed grants or equity. Default $0.') },

  // Rents and operations
  { key: 'rent_basis', panel: 'rents', label: 'Market rent basis', kind: 'select', show: isBuild, src: null,
    options: [['new_construction', 'New construction ($ per sq ft × unit size)'], ['fmr', 'Fair Market Rent (existing stock)']] },
  { key: 'rent_psf', panel: 'rents', label: 'New-construction market rent, $ per sq ft per month', kind: 'money2', show: isBuild, src: region('market_rent_psf') },
  { group: 'fmr', keys: U3.map((u) => `fmr_${u}`), panel: 'rents', label: 'HUD FY2026 Fair Market Rent, per month', kind: 'money', nullable: true, show: (s) => isBuild(s) && s.rent_basis === 'fmr', src: region('fmr_monthly'), help: 'Blank means no official figure was found; new-construction rent is used instead.' },
  { group: 'afmr', keys: U3.map((u) => `afmr_${u}`), panel: 'rents', label: 'Market rent: HUD Fair Market Rent (existing stock), per month', kind: 'money', nullable: true, show: isBuy, src: acq('fmr_monthly') },
  { group: 'ua', keys: U3.map((u) => `ua_${u}`), panel: 'rents', label: 'Utility allowance per month', kind: 'money', src: common('utility_allowance_monthly'), help: 'Subtracted from the legal maximum rent for restricted homes.' },
  { key: 'rent_cap', panel: 'rents', label: 'Restricted rents capped at this share of market', kind: 'pct', src: common('restricted_rent_cap_pct_of_market'), help: 'CalHFA requires restricted rents to be at least 10% below market.' },
  { key: 'vac_r', panel: 'rents', label: 'Vacancy, restricted homes', kind: 'pct', src: common('vacancy_restricted') },
  { key: 'vac_m', panel: 'rents', label: 'Vacancy, market homes', kind: 'pct', src: common('vacancy_market') },
  { key: 'opex', panel: 'rents', label: 'Operating cost per home per year', kind: 'money', src: region('opex_per_unit_yr'), help: 'Staff, maintenance, insurance and utilities. Excludes property tax and reserves.' },
  { key: 'reserves', panel: 'rents', label: 'Replacement reserves per home per year', kind: 'money', src: common('replacement_reserve_per_unit_yr'), help: 'Set aside each year for roofs, boilers and other big repairs.' },
  { key: 'ptax_rate', panel: 'rents', label: 'Property tax rate', kind: 'pct', src: common('property_tax_rate') },
  { key: 'tax_status', panel: 'rents', label: 'Ownership and tax status', kind: 'select', src: common('ownership_tax_status'),
    options: [
      ['welfare_exemption', 'Nonprofit or partnership owner (welfare exemption on homes at or below 80% AMI)'],
      ['public_direct', 'Public agency owns directly (all homes exempt)'],
      ['fully_taxable', 'Fully taxable (for comparison)']
    ] },

  // Financing
  { key: 'perm_rate', panel: 'finance', label: 'Permanent loan interest rate', kind: 'pct', src: common('permanent_rate'), help: 'Tax-exempt range 5.0–5.75%; taxable agency loans run 6.0–6.5%.' },
  { key: 'amort', panel: 'finance', label: 'Amortization (years)', kind: 'int', src: common('amortization_years'), help: 'Years to pay the loan off. Range 35–40.' },
  { key: 'dscr', panel: 'finance', label: 'Required DSCR', kind: 'dec', src: common('dscr_target'), help: 'Debt service coverage ratio: how many dollars of net operating income the lender wants for each dollar of loan payment. Allowed 1.10–1.40.' },
  { key: 'rev_share', panel: 'finance', label: 'Revolving construction fund share of cost', kind: 'pct', src: common('revolving_fund_share_of_cost'), help: 'A public fund that lends during construction and is repaid at refinance, then lends again.' },
  { key: 'rev_rate', panel: 'finance', label: 'Revolving fund interest rate', kind: 'pct', src: common('revolving_fund_rate'), help: 'Feeds the velocity illustration only.' },
  { key: 'rev_term', panel: 'finance', label: 'Revolving fund loan term (years)', kind: 'int', src: common('revolving_fund_term_years'), help: 'Feeds the velocity illustration only.' },
  { key: 'cap_rate', panel: 'finance', label: 'Cap rate (for estimated value only)', kind: 'pct', src: region('cap_rate'), help: 'The yield investors pay for buildings like this. Used only to estimate value.' }
];

export const PANELS = [
  { id: 'building', title: 'Region and building' },
  { id: 'income', title: 'Income mix' },
  { id: 'costs', title: 'Costs' },
  { id: 'rents', title: 'Rents and operations' },
  { id: 'finance', title: 'Financing' }
];

/** All flat keys of a field entry. */
export const keysOf = (f) => (f.group ? f.keys : [f.key]);

/** Resolve { status, sourceKey, sourceTitle, sourceUrl, note } for a field. */
export function statusOf(field, ctx) {
  if (!field.src) return null;
  const o = field.src(ctx);
  if (!o) return null;
  if (o.status && !o.source && !('value' in o)) return { status: o.status, note: o.note };
  let status = o.status;
  if (!status || status === 'n/a') return null;
  const s = ctx.data.sources[o.source] || {};
  return { status, sourceKey: o.source, sourceTitle: s.title || '', sourceUrl: s.url || '', note: o.note || '' };
}

const SHORT = {
  terner2023: 'Terner 2023', terner2023_mip_text: 'Terner 2023', sf_controller_2026: 'SF Controller 2026',
  sdhc_bae_2025: 'SDHC and BAE 2025', research05: 'research placeholder', bahfa_pipeline_2024: 'BAHFA pipeline 2024',
  sf_bla_2026: 'SF Budget and Legislative Analyst 2026', costar_san_mateo_sale: 'CoStar sale', matthews_sac_3q26: 'Matthews Q3 2026',
  kidder_la_3q26: 'Kidder Mathews 3Q 2026', visintainer_cv_2026: 'Visintainer 2026', matthews_sf_3q26: 'Matthews Q3 2026',
  matthews_sj_3q26: 'Matthews Q3 2026', lee_eastbay_1q26: 'Lee & Associates Q1 2026', matthews_sd_3q26: 'Matthews Q3 2026'
};
export const shortSource = (data, key) =>
  SHORT[key] || (data.sources[key]?.title || key || '').split(/[,(:]/)[0].trim();

/** Short region qualifier for the default tick, e.g. "Terner 2023, Bay Area". */
export function defaultTickLabel(data, base, mode) {
  const ctx = { data, base };
  const o = mode === 'buy' ? acq('price_per_unit')(ctx) : region('tdc_per_unit_incl_land')(ctx);
  return { value: o.value, source: shortSource(data, o.source), status: o.status, note: o.note || '' };
}
