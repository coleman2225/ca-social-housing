// Conditional notes N1–N14 (spec section 5 and 6b). Neutral, informational.
// Each note: { id, at, html } where `at` names the results section it sits in.
import { esc, money } from './format.js';
import { TIER_LABEL } from './model.js';

const REGION_NAME = { los_angeles: 'Los Angeles', san_diego: 'San Diego' };

const joinList = (arr) => (arr.length <= 1 ? arr.join('') :
  arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1]);

/**
 * @param s      current flat inputs
 * @param r      compute() result
 * @param ctx    { baseline, tickDefault, playbookHref }
 */
export function buildNotes(s, r, ctx) {
  const notes = [];
  const add = (id, at, html) => notes.push({ id, at, html });
  const region = s.region;
  const b = ctx.baseline;
  const same = (k) => b && s[k] === b[k];

  if (s.mode === 'buy') {
    add('N12', 'top', 'Buying existing buildings protects current renters and proves public ownership works, but adds no new homes. Solving California’s shortage requires new construction. Compare with Build new.');
  }

  if (r.cappedTiers.length) {
    const names = r.cappedTiers.map((t) => TIER_LABEL[t]);
    add('N1', 'rents', `In this region, the legal maximum rent for the ${esc(joinList(names))} tier${names.length > 1 ? 's' : ''} is at or above market rent, so these homes rent near market. They serve households who need stability, but they can’t bring in extra income to support other homes.`);
  }
  if (region === 'los_angeles' || region === 'san_diego') {
    add('N2', 'rents', `Federal income limits in ${REGION_NAME[region]} sit unusually high relative to the area median, so tax-credit rents here are close to typical market rents.`);
  }
  if (region === 'fresno' && (s.mode === 'buy' ? same('price') || same('cap_rate') :
    same('tdc') || same('land') || same('rent_psf') || same('cap_rate'))) {
    add('N3', 'top', 'Fresno development cost, land cost, market rent and cap rate are placeholders. No published source was found. Treat results as especially rough.');
  }
  if (s.dscr < 1.15 || s.dscr > 1.30) {
    add('N4', 'ratios', 'Most California affordable and agency lenders require a DSCR between 1.15 and 1.30.');
  }
  const usesFmr = s.mode === 'buy' || s.rent_basis === 'fmr';
  if (usesFmr && Object.values(r.fmrFallback).some(Boolean)) {
    add('N5', 'rents', 'No official FY2026 Fair Market Rent was found for this unit type in this county. Using new-construction rent instead.');
  }
  add('N6', 'noi', 'Simplified: assessed value is set equal to development cost. Nonprofit-owned homes at or below 80% AMI qualify for the welfare exemption. Buildings a public agency owns directly are generally exempt, though a private ground lessee may owe possessory interest tax.');
  if (s.mode !== 'buy' && s.public_land) {
    add('N7', 'stack', 'Surplus Land Act: if the public agency keeps the land and operates the housing, disposal rules generally don’t apply. A long ground lease to a private or partnership owner may require an exemption (for example, 100% affordable with at least 75% lower-income, or larger mixed-use projects with 25% lower-income) or a public notice process. Meeting a threshold is a trade-off to weigh, not a requirement of this model.');
  }
  if ((s.share_deep + s.share_low) > 0 && s.tax_status !== 'fully_taxable') {
    add('N8', 'stack', `Article 34: a publicly owned building with homes for households at or below 80% AMI may need local voter authorization unless it uses tax credits or state housing funds. See <a href="${esc(ctx.playbookHref)}">Playbook, Step 4</a>.`);
  }
  if (region === 'sacramento' || region === 'alameda' || region === 'san_francisco') {
    add('N9', 'noi', 'AB 1294 (signed Sept. 29, 2026) creates a pilot partial property tax exemption for new moderate-income rentals in Sacramento, Alameda and San Francisco counties. Not modeled here.');
  }
  if (r.noiPositive && r.recovery < 1) {
    add('N10', 'recovery', 'At these inputs, the permanent loan can’t repay the full revolving fund loan. The rest stays in the building as public equity. Levers that help: public land, lower interest rates, more market or moderate homes (in high-rent regions), other up-front capital, or lower costs.');
  }
  if (!r.noiPositive) {
    add('N11', 'top', 'This building does not cover its operating costs at these inputs.');
  }
  if (region === 'san_diego' && (s.mode === 'buy' ? same('opex') : same('tdc') || same('rent_psf') || same('opex'))) {
    add('N13', 'top', 'San Diego’s development cost is borrowed from tax-credit projects, and its new-construction rent and operating cost are placeholders. Treat results as rough.');
  }
  const costKey = s.mode === 'buy' ? 'price' : 'tdc';
  if (b && s[costKey] !== b[costKey] && ctx.tickDefault) {
    const d = ctx.tickDefault;
    const what = s.mode === 'buy' ? 'the purchase price' : 'development cost';
    add('N14', 'top', `You’ve changed ${what} from the sourced default (${esc(money(d.value))}, ${esc(d.source)}). Results now reflect your estimate.`);
  }
  return notes;
}
