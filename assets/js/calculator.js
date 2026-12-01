// Social housing pro forma calculator: entry module.
// Mounts into <div id="calculator" data-presets="/assets/data/calculator_presets.json">.
// Plain ES module, no framework, no build step. All math runs in the browser.
import { presetInputs, compute, validate, REGIONS, UNIT_TYPES, TIERS, TIER_LABEL, TIER_AMI_OPTIONS, LABOR_HIGH_PER_UNIT } from './calc/model.js';
import { FIELDS, PANELS, UNIT_LABEL, keysOf, statusOf, shortSource, defaultTickLabel } from './calc/fields.js';
import { buildNotes } from './calc/notes.js';
import { resultsBody, verdict, summaryCells, DISCLAIMER } from './calc/results.js';
import { esc, money, pct, num, parseTyped, ICON, STATUS_LABEL } from './calc/format.js';

const BAY = ['san_francisco', 'san_mateo', 'santa_clara', 'alameda'];
const ELSEWHERE = ['sacramento', 'los_angeles', 'san_diego', 'fresno'];
const TICK_QUALIFIER = {
  san_mateo: 'Terner 2023, Bay Area proxy',
  santa_clara: 'Terner 2023, South Bay',
  alameda: 'Terner 2023, East Bay',
  sacramento: 'Terner 2023, Sacramento',
  los_angeles: 'Terner 2023, LA Westside',
  san_francisco: 'SF Controller 2026',
  san_diego: 'SDHC and BAE 2025, tax-credit proxy',
  fresno: 'research placeholder'
};
const SLIDER = {
  build: { key: 'tdc', min: 300000, max: 1200000, step: 10000, typedMin: 200000, typedMax: 1500000 },
  buy: { key: 'price', min: 100000, max: 900000, step: 10000, typedMin: 50000, typedMax: 1500000 }
};
const META_KEYS = new Set(['mode', 'region', 'base']);
const HASH_PREFIX = '#calc?';
const LABOR_HELP = 'Social housing is built with prevailing wage and community workforce agreements. This allowance is always included. Terner Center’s market-rate prototype excludes prevailing wage and estimates it adds about $30 per square foot (about $31,000 per home). Its 2024 study of tax-credit projects found a larger gap, about $83,000–94,000 per home.';
const TIER_NOTE = 'Owner guidance: 20–30% of homes at 50–60% AMI, a moderate tier, and the rest at market.';

/* ------------------------------------------------------------------ */
/* Mount, fetch and error state                                        */
/* ------------------------------------------------------------------ */

export function mount(root) {
  if (!root || root.dataset.calcMounted) return;
  root.dataset.calcMounted = '1';
  root.classList.add('calc');
  // Fallback resolves next to this script, so it also works under a GitHub Pages path prefix.
  const url = root.dataset.presets || new URL('../data/calculator_presets.json', import.meta.url).href;
  const load = () => {
    root.setAttribute('aria-busy', 'true');
    root.innerHTML = `<div class="calc-state"><span class="calc-state__pulse" aria-hidden="true"></span><p>Loading regional presets…</p></div>`;
    fetch(url, { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (!data || !data.presets || !data.common_defaults) throw new Error('Unexpected file format');
        root.removeAttribute('aria-busy');
        new Calculator(root, data);
      })
      .catch((err) => {
        root.removeAttribute('aria-busy');
        root.innerHTML = `<div class="calc-state calc-state--error" role="alert">
          ${ICON.info}
          <div><h2>The calculator couldn’t load its regional data</h2>
          <p>The preset file (${esc(url)}) didn’t load: ${esc(err.message)}. Check your connection, then try again. The rest of this page still works.</p>
          <button type="button" class="calc-pill calc-pill--primary" data-action="retry">Try again</button></div></div>`;
        root.querySelector('[data-action="retry"]').addEventListener('click', load);
      });
  };
  load();
}

/* ------------------------------------------------------------------ */
/* Calculator                                                          */
/* ------------------------------------------------------------------ */

class Calculator {
  constructor(root, data) {
    this.root = root;
    this.data = data;
    this.playbookHref = root.dataset.playbookHref || '/playbook/#step-4';
    this.parseErrors = new Map();
    this.uid = 'calc';
    const restored = this.readHash();
    if (restored) {
      this.s = restored.s;
      this.baseline = restored.baseline;
    } else {
      this.s = presetInputs(data, 'san_mateo', 'build');
      this.baseline = { ...this.s };
    }
    this.renderShell();
    this.renderPanels();
    this.bind();
    this.update();
  }

  get ctx() { return { data: this.data, base: this.s.base }; }

  regionLabel() {
    return this.s.region === 'custom'
      ? `Custom (started from ${this.data.presets[this.s.base].label})`
      : this.data.presets[this.s.region].label;
  }

  tickDefault() {
    const d = defaultTickLabel(this.data, this.s.base, this.s.mode);
    if (this.s.mode !== 'buy') d.source = TICK_QUALIFIER[this.s.base] || d.source;
    return d;
  }

  /* ---------------- shell ---------------- */

  renderShell() {
    const opt = (k) => `<option value="${k}">${esc(this.data.presets[k].label)}</option>`;
    this.root.innerHTML = `
      <div class="calc-grid">
        <div class="calc-inputs" aria-labelledby="calc-inputs-h">
          <div class="calc-inputs__head">
            <h2 id="calc-inputs-h">Inputs</h2>
            <button type="button" class="calc-linkbtn" data-action="reset-all" hidden>${ICON.reset}Reset all to preset</button>
          </div>
          <div class="calc-setup">
            <fieldset class="calc-mode">
              <legend>Project</legend>
              <label><input type="radio" name="calc-mode" value="build"><span>Build new</span></label>
              <label><input type="radio" name="calc-mode" value="buy"><span>Buy existing</span></label>
            </fieldset>
            <div class="calc-region">
              <label for="calc-region">Region preset</label>
              <select id="calc-region" data-meta="region">
                <optgroup label="Bay Area">${BAY.map(opt).join('')}</optgroup>
                <optgroup label="Elsewhere in California">${ELSEWHERE.map(opt).join('')}</optgroup>
                <optgroup label="Your own numbers"><option value="custom">Custom (start from current values)</option></optgroup>
              </select>
            </div>
          </div>
          <div class="calc-panels" data-slot="panels"></div>
        </div>

        <section class="calc-results" id="calc-results" aria-labelledby="calc-results-h">
          <header class="calc-results__head">
            <div class="calc-results__title">
              <h2 id="calc-results-h">Results</h2>
              <p class="calc-stamp">${ICON.info}Illustrative, not underwriting</p>
            </div>
            <div class="calc-actions">
              <button type="button" class="calc-pill calc-pill--primary" data-action="csv">${ICON.download}Download results (CSV)</button>
              <button type="button" class="calc-pill calc-pill--quiet" data-action="copy-link">${ICON.link}Copy link</button>
              <span class="calc-status" role="status" data-slot="status"></span>
            </div>
          </header>
          <div class="calc-verdict">
            <p class="calc-verdict__meta" data-slot="meta"></p>
            <p class="calc-verdict__text" data-slot="verdict"></p>
            <dl class="calc-summary" data-slot="summary"></dl>
          </div>
          <p class="sr-only" aria-live="polite" aria-atomic="true" data-slot="announce"></p>
          <div class="calc-body" data-slot="body"></div>
          <footer class="calc-disclaimer"><p>${esc(DISCLAIMER)}</p></footer>
        </section>
      </div>
      <div class="calc-dock" data-slot="dock" aria-hidden="true">
        <p data-slot="dock-text"></p>
        <a href="#calc-results" class="calc-pill calc-pill--primary" tabindex="-1">${ICON.arrowDown}Results</a>
      </div>`;
    this.slot = (n) => this.root.querySelector(`[data-slot="${n}"]`);
  }

  /* ---------------- input panels ---------------- */

  badge(st, id) {
    if (!st) return '';
    const label = STATUS_LABEL[st.status] || st.status;
    const src = st.sourceTitle
      ? (/^https?:/.test(st.sourceUrl) ? `<a href="${esc(st.sourceUrl)}" target="_blank" rel="noopener">${esc(st.sourceTitle)}</a>` : esc(st.sourceTitle))
      : '';
    return `<button type="button" class="calc-badge calc-badge--${st.status}" aria-expanded="false" aria-controls="${id}-src" data-action="badge">${ICON[st.status] || ''}<span>${label}</span></button>
      <div class="calc-src" id="${id}-src" hidden><p>${src ? `<strong>Source:</strong> ${src}. ` : ''}${esc(st.note || '')}</p></div>`;
  }

  display(kind, v) {
    if (v == null || (typeof v === 'number' && !Number.isFinite(v))) return '';
    switch (kind) {
      case 'pct': return String(Number((v * 100).toFixed(4)));
      case 'money2': return v.toFixed(2);
      case 'dec': return v.toFixed(2);
      default: return num(v, 0);
    }
  }

  inputBox(key, kind, aria, opts = {}) {
    const pre = kind === 'money' || kind === 'money2' ? '<span class="calc-affix">$</span>' : '';
    const post = kind === 'pct' ? '<span class="calc-affix">%</span>' : (opts.suffix ? `<span class="calc-affix">${opts.suffix}</span>` : '');
    const mode = kind === 'int' ? 'numeric' : 'decimal';
    return `<span class="calc-input${opts.sm ? ' calc-input--sm' : ''}">${pre}<input type="text" id="calc-${key}" data-key="${key}" data-kind="${kind}" inputmode="${mode}" autocomplete="off" spellcheck="false" value="${esc(this.display(kind, this.s[key]))}"${aria ? ` aria-label="${esc(aria)}"` : ''}${opts.disabled ? ' disabled' : ''} aria-describedby="calc-${opts.errId || key}-err">${post}</span>`;
  }

  fieldHTML(f) {
    const id = `f-${f.key || f.group}`;
    const st = statusOf(f, this.ctx);
    const keys = keysOf(f);
    const statusAttr = st ? ` data-status="${st.status}"` : '';
    const errId = `calc-${keys[0]}-err`;
    const chrome = `<p class="calc-mod" data-mod hidden><span>Modified from preset</span><button type="button" class="calc-linkbtn" data-action="reset-field">Reset<span class="sr-only"> ${esc(f.label)}</span></button></p>
      <p class="calc-err" id="${errId}" data-err hidden></p>`;

    if (f.kind === 'slider') return this.sliderHTML(f, st, id);
    if (f.kind === 'labor') return this.laborHTML(f, st, id);

    if (f.kind === 'toggle') {
      return `<div class="calc-field calc-field--toggle" data-field="${id}" data-keys="${keys.join(' ')}">
        <label class="calc-switch"><input type="checkbox" role="switch" data-key="${f.key}" id="calc-${f.key}" ${this.s[f.key] ? 'checked' : ''}><span class="calc-switch__ui" aria-hidden="true"></span><span>${esc(f.label)}</span></label>
        ${f.help ? `<p class="calc-help">${esc(f.help)}</p>` : ''}${chrome}</div>`;
    }
    if (f.kind === 'select') {
      const opts = f.options.map(([v, l]) => `<option value="${v}"${String(this.s[f.key]) === v ? ' selected' : ''}>${esc(l)}</option>`).join('');
      return `<div class="calc-field" data-field="${id}" data-keys="${keys.join(' ')}"${statusAttr}>
        <div class="calc-field__head"><label for="calc-${f.key}">${esc(f.label)}</label>${this.badge(st, id)}</div>
        <span class="calc-select"><select id="calc-${f.key}" data-key="${f.key}">${opts}</select>${ICON.chevron}</span>
        ${f.help ? `<p class="calc-help">${esc(f.help)}</p>` : ''}${chrome}</div>`;
    }
    if (f.group) {
      const subs = f.sub || UNIT_TYPES.map((u) => UNIT_LABEL[u]);
      const cells = keys.map((k, i) => `<label class="calc-sub"><span class="calc-sub__label">${esc(subs[i])}</span>${this.inputBox(k, f.kind, `${f.label}, ${subs[i]}`, { errId: keys[0] })}</label>`).join('');
      return `<div class="calc-field calc-field--group" data-field="${id}" data-keys="${keys.join(' ')}"${statusAttr} role="group" aria-labelledby="${id}-l">
        <div class="calc-field__head"><span class="calc-label" id="${id}-l">${esc(f.label)}</span>${this.badge(st, id)}</div>
        <div class="calc-subs">${cells}</div>
        ${f.help ? `<p class="calc-help">${esc(f.help)}</p>` : ''}${chrome}</div>`;
    }
    return `<div class="calc-field" data-field="${id}" data-keys="${keys.join(' ')}"${statusAttr}>
      <div class="calc-field__head"><label for="calc-${f.key}">${esc(f.label)}</label>${this.badge(st, id)}</div>
      ${this.inputBox(f.key, f.kind)}
      ${f.help ? `<p class="calc-help">${esc(f.help)}</p>` : ''}${chrome}</div>`;
  }

  sliderHTML(f, st, id) {
    const cfg = SLIDER[this.s.mode === 'buy' ? 'buy' : 'build'];
    const v = this.s[cfg.key];
    const frac = (x) => Math.min(1, Math.max(0, (x - cfg.min) / (cfg.max - cfg.min)));
    const def = this.tickDefault();
    const refs = this.s.mode === 'buy' ? [] : (this.data.presets[this.s.base].tdc_reference_points || []);
    const ticks = [`<span class="calc-tick calc-tick--default" style="--f:${frac(def.value)}" title="Default ${esc(money(def.value))} · ${esc(def.source)}" data-action="set-cost" data-value="${def.value}"></span>`]
      .concat(refs.map((p) => `<span class="calc-tick" style="--f:${frac(p.value)}" title="${esc(p.label)} · ${esc(this.data.sources[p.source]?.title || '')}" data-action="set-cost" data-value="${p.value}"></span>`)).join('');
    const legend = [`<li><button type="button" class="calc-refbtn calc-refbtn--default" data-action="set-cost" data-value="${def.value}"><span class="calc-refmark" aria-hidden="true"></span><span><b>${money(def.value)}</b> default · ${esc(def.source)}</span></button></li>`]
      .concat(refs.map((p) => `<li><button type="button" class="calc-refbtn" data-action="set-cost" data-value="${p.value}" title="${esc(this.data.sources[p.source]?.title || '')}"><span class="calc-refmark calc-refmark--ref" aria-hidden="true"></span><span><b>${money(p.value)}</b> ${esc(p.label)} · ${esc(shortSource(this.data, p.source))}</span></button></li>`)).join('');
    const short = (x) => (x >= 1e6 ? `$${(x / 1e6).toFixed(x % 1e6 ? 1 : 0)}M` : `$${x / 1000}k`);
    const help = this.s.mode === 'buy'
      ? 'Recent sale prices per home for apartment buildings in the region. Closing costs and rehab are added below.'
      : (this.data.common_defaults.tdc_slider?.help_text || 'Costs change with market conditions; adjust to what you’re seeing locally.');
    return `<div class="calc-field calc-field--slider" data-field="${id}" data-keys="${cfg.key}"${st ? ` data-status="${st.status}"` : ''}>
      <div class="calc-field__head"><label for="calc-${cfg.key}">${esc(f.label)}</label>${this.badge(st, id)}</div>
      <div class="calc-slider">
        <div class="calc-slider__value">${this.inputBox(cfg.key, 'money', null, { suffix: 'per home' })}</div>
        <div class="calc-slider__rail">
          <input type="range" id="calc-${cfg.key}-range" data-range="${cfg.key}" min="${cfg.min}" max="${cfg.max}" step="${cfg.step}" value="${Math.min(cfg.max, Math.max(cfg.min, v || cfg.min))}" aria-label="${esc(f.label)}, slider" aria-valuetext="${esc(money(v))}">
          <div class="calc-slider__ticks">${ticks}</div>
        </div>
        <div class="calc-slider__scale" aria-hidden="true"><span>${short(cfg.min)}</span><span>${short(cfg.max)}</span></div>
        <ul class="calc-slider__refs" aria-label="Reference costs">${legend}</ul>
      </div>
      <p class="calc-help">${esc(help)}</p>
      <p class="calc-mod" data-mod hidden><span>Modified from preset</span><button type="button" class="calc-linkbtn" data-action="reset-field">Reset<span class="sr-only"> ${esc(f.label)}</span></button></p>
      <p class="calc-err" id="calc-${cfg.key}-err" data-err hidden></p>
    </div>`;
  }

  laborHTML(f, st, id) {
    const high = this.s.labor_high;
    return `<div class="calc-field calc-field--labor" data-field="${id}" data-keys="labor_psf labor_high"${st ? ` data-status="${st.status}"` : ''}>
      <div class="calc-field__head"><label for="calc-labor_psf">${esc(f.label)}</label>${this.badge(st, id)}</div>
      <div class="calc-labor">
        ${this.inputBox('labor_psf', 'money', null, { suffix: 'per gross sq ft', disabled: high })}
        <p class="calc-labor__total" data-slot="labor-total"></p>
        <button type="button" class="calc-pill calc-pill--quiet calc-pill--sm" data-action="labor-high" aria-pressed="${high}">Higher estimate: $83,000 per home</button>
      </div>
      <p class="calc-help">${esc(LABOR_HELP)}</p>
      <p class="calc-mod" data-mod hidden><span>Modified from preset</span><button type="button" class="calc-linkbtn" data-action="reset-field">Reset<span class="sr-only"> ${esc(f.label)}</span></button></p>
      <p class="calc-err" id="calc-labor_psf-err" data-err hidden></p>
    </div>`;
  }

  tierEditorHTML() {
    const st = { status: 'design', note: TIER_NOTE };
    const rows = TIERS.map((t) => {
      const ami = t === 'mkt' ? '<span class="calc-muted">Market rent</span>'
        : `<span class="calc-select calc-select--sm"><select data-key="ami_${t}" id="calc-ami_${t}" aria-label="${TIER_LABEL[t]} tier income level">${TIER_AMI_OPTIONS[t].map((a) => `<option value="${a}"${this.s[`ami_${t}`] === a ? ' selected' : ''}>${a}% AMI</option>`).join('')}</select>${ICON.chevron}</span>`;
      const method = t === 'mkt' ? 'Market' : (t === 'mod' ? 'H&S 50053' : 'TCAC');
      return `<tr><th scope="row"><span class="calc-tierdot calc-tier--${t}" aria-hidden="true"></span>${TIER_LABEL[t]}</th>
        <td>${this.inputBox(`share_${t}`, 'pct', `${TIER_LABEL[t]} tier share of homes`, { sm: true, errId: 'share_deep' })}</td>
        <td>${ami}</td><td class="calc-tiertable__method">${method}</td></tr>`;
    }).join('');
    return `<div class="calc-field calc-field--tiers" data-field="f-tiers" data-keys="${TIERS.map((t) => `share_${t}`).concat(['ami_deep', 'ami_low', 'ami_mod']).join(' ')}" data-status="design">
      <div class="calc-field__head"><span class="calc-label" id="f-tiers-l">Share of homes by income tier</span>${this.badge(st, 'f-tiers')}</div>
      <div class="calc-mixbar" data-slot="mixbar" role="img"></div>
      <table class="calc-tiertable" aria-labelledby="f-tiers-l">
        <thead><tr><th scope="col">Tier</th><th scope="col">Share</th><th scope="col">Income level</th><th scope="col" class="calc-tiertable__method">Rent method</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><th scope="row">Total</th><td data-slot="tier-total"></td><td colspan="2"><button type="button" class="calc-linkbtn" data-action="balance" hidden></button></td></tr></tfoot>
      </table>
      <p class="calc-help">AMI is area median income. Deep and Low rents follow tax-credit (TCAC) limits; Moderate rents follow the state formula in H&S Code 50053. Shares must add to 100%.</p>
      <p class="calc-mod" data-mod hidden><span>Modified from preset</span><button type="button" class="calc-linkbtn" data-action="reset-field">Reset<span class="sr-only"> ${esc('income mix')}</span></button></p>
      <p class="calc-err" id="calc-share_deep-err" data-err hidden></p>
    </div>`;
  }

  renderPanels() {
    const active = document.activeElement && this.root.contains(document.activeElement) ? document.activeElement.id : null;
    const openState = {};
    this.root.querySelectorAll('.calc-panel').forEach((d) => { openState[d.dataset.panel] = d.open; });
    const visible = FIELDS.filter((f) => !f.show || f.show(this.s));
    const byPanel = (p) => visible.filter((f) => f.panel === p).map((f) => this.fieldHTML(f)).join('');
    const html = PANELS.map((p) => {
      let inner;
      if (p.id === 'income') {
        inner = this.tierEditorHTML() + `<details class="calc-sub-details" data-panel="limits"><summary>2026 income limits behind these rents</summary>${byPanel('limits')}</details>`;
      } else inner = byPanel(p.id);
      const open = openState[p.id] ?? true;
      return `<details class="calc-panel" data-panel="${p.id}"${open ? ' open' : ''}><summary><h3>${p.title}</h3>${ICON.chevron}</summary><div class="calc-panel__body">${inner}</div></details>`;
    }).join('');
    this.slot('panels').innerHTML = html;
    // Setup controls
    this.root.querySelectorAll('input[name="calc-mode"]').forEach((r) => { r.checked = r.value === this.s.mode; });
    this.root.querySelector('#calc-region').value = this.s.region;
    if (active) {
      const el = this.root.querySelector(`#${CSS.escape(active)}`);
      if (el) el.focus({ preventScroll: true });
    }
  }

  /* ---------------- events ---------------- */

  bind() {
    const root = this.root;
    root.addEventListener('input', (e) => {
      const el = e.target;
      if (el.dataset.range) return this.onRange(el);
      if (el.dataset.key && el.type === 'text') return this.onTyped(el);
    });
    root.addEventListener('change', (e) => {
      const el = e.target;
      if (el.name === 'calc-mode') return this.setMode(el.value);
      if (el.dataset.meta === 'region') return this.setRegion(el.value);
      if (el.dataset.key && el.tagName === 'SELECT') {
        const k = el.dataset.key;
        this.s[k] = k.startsWith('ami_') ? Number(el.value) : el.value;
        if (k === 'rent_basis') this.renderPanels();
        return this.update();
      }
      if (el.dataset.key && el.type === 'checkbox') {
        this.s[el.dataset.key] = el.checked;
        return this.update();
      }
    });
    root.addEventListener('focusout', (e) => {
      const el = e.target;
      if (el.dataset && el.dataset.key && el.type === 'text' && !this.parseErrors.has(el.dataset.key)) {
        el.value = this.display(el.dataset.kind, this.s[el.dataset.key]);
      }
    });
    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action], [data-focus]');
      if (!btn || !root.contains(btn)) return;
      if (btn.dataset.focus) return this.focusField(btn.dataset.focus);
      const a = btn.dataset.action;
      if (a === 'badge') {
        const panel = root.querySelector(`#${CSS.escape(btn.getAttribute('aria-controls'))}`);
        const open = btn.getAttribute('aria-expanded') !== 'true';
        btn.setAttribute('aria-expanded', String(open));
        panel.hidden = !open;
      } else if (a === 'set-cost') {
        const key = this.s.mode === 'buy' ? 'price' : 'tdc';
        this.setValue(key, Number(btn.dataset.value));
      } else if (a === 'labor-high') {
        this.s.labor_high = !this.s.labor_high;
        this.renderPanels();
        root.querySelector('[data-action="labor-high"]')?.focus();
        this.update();
      } else if (a === 'reset-field') {
        const field = btn.closest('[data-keys]');
        field.dataset.keys.split(' ').forEach((k) => { this.s[k] = this.baseline[k]; this.parseErrors.delete(k); });
        if (field.dataset.keys.includes('labor_psf')) this.s.labor_high = this.baseline.labor_high;
        this.renderPanels();
        this.update();
      } else if (a === 'reset-all') {
        const { mode, region, base } = this.s;
        this.s = { ...this.baseline, mode, region, base };
        this.parseErrors.clear();
        this.renderPanels();
        this.update();
        this.status('All inputs reset to the preset.');
      } else if (a === 'balance') {
        const others = this.s.share_deep + this.s.share_low + this.s.share_mod;
        this.setValue('share_mkt', Math.max(0, Number((1 - others).toFixed(6))));
      } else if (a === 'csv') this.downloadCSV();
      else if (a === 'copy-link') this.copyLink();
      else if (a === 'show-placeholders') this.showPlaceholders();
    });
    // Mobile dock: hide while the results are on screen.
    if ('IntersectionObserver' in window) {
      const dock = this.slot('dock');
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => dock.classList.toggle('is-hidden', en.isIntersecting));
      }, { threshold: 0.05 });
      io.observe(this.root.querySelector('.calc-results'));
    }
  }

  onTyped(el) {
    const k = el.dataset.key;
    const kind = el.dataset.kind;
    const n = parseTyped(el.value);
    const nullable = /^(fmr_|afmr_)/.test(k);
    if (n === null && nullable) {
      this.s[k] = null;
      this.parseErrors.delete(k);
    } else if (n === null || Number.isNaN(n)) {
      this.parseErrors.set(k, n === null ? 'Enter a value.' : 'Enter a number, like 1250 or 5.5.');
    } else {
      this.parseErrors.delete(k);
      this.s[k] = kind === 'pct' ? Number((n / 100).toFixed(8)) : n;
    }
    const range = this.root.querySelector(`[data-range="${k}"]`);
    if (range && Number.isFinite(this.s[k])) {
      range.value = String(this.s[k]);
      range.setAttribute('aria-valuetext', money(this.s[k]));
    }
    this.update();
  }

  onRange(el) {
    const k = el.dataset.range;
    this.s[k] = Number(el.value);
    this.parseErrors.delete(k);
    el.setAttribute('aria-valuetext', money(this.s[k]));
    const box = this.root.querySelector(`#calc-${k}`);
    if (box) box.value = this.display('money', this.s[k]);
    this.update();
  }

  setValue(k, v) {
    this.s[k] = v;
    this.parseErrors.delete(k);
    const box = this.root.querySelector(`#calc-${CSS.escape(k)}`);
    if (box && box.type === 'text') box.value = this.display(box.dataset.kind, v);
    const range = this.root.querySelector(`[data-range="${k}"]`);
    if (range) { range.value = String(v); range.setAttribute('aria-valuetext', money(v)); }
    this.update();
  }

  setMode(mode) {
    this.s.mode = mode;
    this.parseErrors.clear();
    this.renderPanels();
    this.update();
  }

  setRegion(region) {
    if (region === 'custom') {
      this.s.region = 'custom';
      this.baseline = { ...this.s };
    } else {
      const mode = this.s.mode;
      this.s = presetInputs(this.data, region, mode);
      this.baseline = { ...this.s };
    }
    this.parseErrors.clear();
    this.renderPanels();
    this.update();
    this.status(`Loaded ${this.regionLabel()}.`);
  }

  focusField(key) {
    const el = this.root.querySelector(`#calc-${CSS.escape(key)}`);
    if (!el) return;
    const d = el.closest('details');
    if (d) d.open = true;
    const p = el.closest('.calc-panel');
    if (p) p.open = true;
    el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    el.focus({ preventScroll: true });
  }

  /* ---------------- update ---------------- */

  allErrors() {
    const errs = validate(this.s).filter((e) => !this.parseErrors.has(e.field));
    for (const [field, message] of this.parseErrors) errs.push({ field, message: `${this.labelFor(field)}: ${message}` });
    return errs;
  }

  labelFor(key) {
    if (key.startsWith('share_')) return `${TIER_LABEL[key.slice(6)]} tier share`;
    const f = FIELDS.find((x) => keysOf(x).includes(key));
    if (!f) return key;
    if (f.group) {
      const i = f.keys.indexOf(key);
      return `${f.label}, ${(f.sub || UNIT_TYPES.map((u) => UNIT_LABEL[u]))[i]}`;
    }
    return f.label;
  }

  update() {
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => this.render());
  }

  render() {
    const s = this.s;
    const errs = this.allErrors();
    const r = compute(s);
    r.errors = errs;
    r.valid = errs.length === 0;
    this.last = r;

    this.updateChrome(errs);

    const notes = buildNotes(s, r, { baseline: this.baseline, tickDefault: this.tickDefault(), playbookHref: this.playbookHref });
    this.lastNotes = notes;
    const counts = this.countInputs();
    const regionalNotes = s.region === 'custom' ? [] : (this.data.presets[s.region].regional_notes || []);
    const extras = { regionalNotes, regionLabel: this.regionLabel(), placeholderCount: counts.placeholder, inputCount: counts.total };
    this.lastExtras = extras;

    // Verdict
    const v = verdict(s, r);
    this.slot('meta').textContent = `${s.mode === 'buy' ? 'Buy existing' : 'Build new'} · ${this.regionLabel()} · ${num(s.units)} homes · stabilized year`;
    this.slot('verdict').innerHTML = v.html;
    this.slot('summary').innerHTML = summaryCells(s, r).map((c) => `<div><dt>${esc(c.label)}</dt><dd>${esc(c.value)}</dd></div>`).join('');
    this.root.querySelector('.calc-verdict').classList.toggle('is-paused', !r.valid);
    clearTimeout(this.announceT);
    this.announceT = setTimeout(() => { this.slot('announce').textContent = v.text; }, 900);

    this.slot('body').innerHTML = resultsBody(s, r, notes, extras);
    this.slot('dock-text').textContent = !r.valid ? 'Results paused: check inputs'
      : (!r.noiPositive ? 'Rents don’t cover operating costs'
        : `Loan covers ${pct(Math.min(1, r.ltc), 0)} of cost · public capital ${money(Math.max(0, r.publicCapital / r.N))} per home`);
  }

  updateChrome(errs) {
    const s = this.s;
    const errBy = new Map();
    errs.forEach((e) => { if (!errBy.has(e.field)) errBy.set(e.field, e.message); });
    let anyMod = false;
    this.root.querySelectorAll('.calc-panels [data-keys]').forEach((field) => {
      const keys = field.dataset.keys.split(' ');
      const mod = keys.some((k) => !same(s[k], this.baseline[k]));
      if (mod) anyMod = true;
      const chip = field.querySelector(':scope > [data-mod]');
      if (chip) chip.hidden = !mod;
      field.classList.toggle('is-modified', mod);
      const msg = keys.map((k) => errBy.get(k)).find(Boolean);
      const errEl = field.querySelector(':scope > [data-err]');
      if (errEl) { errEl.hidden = !msg; errEl.textContent = msg ? msg.replace(/^.*?: (?=Enter)/, '') : ''; }
      field.classList.toggle('is-invalid', !!msg);
      keys.forEach((k) => {
        const inp = field.querySelector(`[data-key="${k}"]`);
        if (inp) inp.setAttribute('aria-invalid', String(!!errBy.get(k)));
      });
    });
    this.root.querySelector('[data-action="reset-all"]').hidden = !anyMod;

    // Labor total
    const lt = this.slot('labor-total');
    if (lt) {
      lt.innerHTML = s.labor_high
        ? `Using <strong>${money(LABOR_HIGH_PER_UNIT)}</strong> per home (Terner 2024 tax-credit study)`
        : `About <strong>${money(s.labor_psf * s.gross_sf)}</strong> per home at ${num(s.gross_sf)} gross sq ft`;
    }

    // Tier bar and total
    const total = TIERS.reduce((a, t) => a + (Number(s[`share_${t}`]) || 0), 0);
    const scale = Math.max(1, total);
    const bar = this.slot('mixbar');
    if (bar) {
      const segs = TIERS.map((t) => {
        const x = Math.max(0, Number(s[`share_${t}`]) || 0);
        if (x <= 0) return '';
        const w = (x / scale) * 100;
        return `<span class="calc-mixseg calc-tier--${t}" style="flex-basis:${w.toFixed(3)}%">${w >= 11 ? `<span>${TIER_LABEL[t]} ${pct(x, 0)}</span>` : ''}</span>`;
      }).join('');
      const gap = 1 - total;
      const ghost = gap > 0.0005 ? `<span class="calc-mixseg calc-mixseg--ghost" style="flex-basis:${(gap * 100).toFixed(3)}%"><span>${pct(gap, 0)} unassigned</span></span>` : '';
      bar.innerHTML = segs + ghost;
      bar.classList.toggle('is-over', total > 1.0005);
      bar.setAttribute('aria-label', `Income mix: ${TIERS.map((t) => `${TIER_LABEL[t]} ${pct(s[`share_${t}`] || 0, 0)}`).join(', ')}. Total ${pct(total, 1)}.`);
      const tt = this.slot('tier-total');
      const ok = Math.abs(total - 1) <= 0.0005;
      tt.innerHTML = `<span class="calc-total${ok ? ' is-ok' : ' is-off'}">${ok ? ICON.check : ICON.info}${pct(total, 1).replace('.0%', '%')}</span>`;
      const bal = this.root.querySelector('[data-action="balance"]');
      const need = 1 - (s.share_deep + s.share_low + s.share_mod);
      bal.hidden = ok || need < 0;
      bal.textContent = `Set Market to ${pct(Math.max(0, need), 0)}`;
    }
  }

  countInputs() {
    const fields = [...this.root.querySelectorAll('.calc-panels [data-key]')];
    const total = fields.length;
    const placeholder = fields.filter((el) => el.closest('[data-status]')?.dataset.status === 'placeholder').length;
    return { total, placeholder };
  }

  showPlaceholders() {
    const fields = [...this.root.querySelectorAll('.calc-panels [data-status="placeholder"]')];
    if (!fields.length) return;
    fields.forEach((f) => {
      f.classList.remove('is-flagged');
      void f.offsetWidth; // restart the highlight
      f.classList.add('is-flagged');
      const d = f.closest('details');
      if (d) d.open = true;
      const p = f.closest('.calc-panel');
      if (p) p.open = true;
    });
    clearTimeout(this.flagT);
    this.flagT = setTimeout(() => fields.forEach((f) => f.classList.remove('is-flagged')), 8000);
    const first = fields[0];
    first.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const inp = first.querySelector('input, select');
    if (inp) inp.focus({ preventScroll: true });
    this.status(`${fields.length} placeholder input${fields.length === 1 ? '' : 's'} highlighted.`);
  }

  status(msg) {
    const el = this.slot('status');
    el.textContent = msg;
    clearTimeout(this.statusT);
    this.statusT = setTimeout(() => { el.textContent = ''; }, 4000);
  }

  /* ---------------- URL hash ---------------- */

  hashString() {
    const p = new URLSearchParams();
    p.set('region', this.s.region);
    if (this.s.region === 'custom') p.set('base', this.s.base);
    p.set('mode', this.s.mode);
    const ref = presetInputs(this.data, this.s.base, this.s.mode);
    for (const k of Object.keys(this.s)) {
      if (META_KEYS.has(k)) continue;
      const v = this.s[k];
      if (same(v, ref[k])) continue;
      p.set(k, v === null ? '' : typeof v === 'boolean' ? (v ? '1' : '0') : typeof v === 'number' ? String(Number(v.toFixed(6))) : String(v));
    }
    return HASH_PREFIX + p.toString();
  }

  readHash() {
    const h = location.hash;
    if (!h.startsWith(HASH_PREFIX)) return null;
    try {
      const p = new URLSearchParams(h.slice(HASH_PREFIX.length));
      const region = p.get('region');
      const base = region === 'custom' ? p.get('base') : region;
      if (!REGIONS.includes(base)) return null;
      const mode = p.get('mode') === 'buy' ? 'buy' : 'build';
      const ref = presetInputs(this.data, base, mode);
      const s = { ...ref };
      for (const [k, raw] of p) {
        if (META_KEYS.has(k) || !(k in ref)) continue;
        const t = typeof ref[k];
        if (t === 'boolean') s[k] = raw === '1';
        else if (raw === '' && /^(fmr_|afmr_)/.test(k)) s[k] = null;
        else if (t === 'number' || ref[k] === null) { const n = Number(raw); if (Number.isFinite(n)) s[k] = n; }
        else if (['rent_basis', 'tax_status'].includes(k)) s[k] = raw;
      }
      s.region = region === 'custom' ? 'custom' : base;
      s.base = base;
      return { s, baseline: { ...ref, region: s.region } };
    } catch {
      return null;
    }
  }

  copyLink() {
    const url = location.href.split('#')[0] + this.hashString();
    try { history.replaceState(null, '', url); } catch { /* file:// or sandboxed */ }
    const done = () => this.status('Link copied. It holds these inputs only, no personal data.');
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(url).then(done, () => this.copyFallback(url));
    } else this.copyFallback(url);
  }

  copyFallback(url) {
    const ta = document.createElement('textarea');
    ta.value = url;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    this.status(ok ? 'Link copied. It holds these inputs only, no personal data.' : 'Copy didn’t work here. The link is now in the address bar.');
  }

  /* ---------------- CSV ---------------- */

  downloadCSV() {
    const s = this.s;
    const r = this.last;
    const rows = [[DISCLAIMER], []];
    rows.push(['Generated', new Date().toISOString().slice(0, 10)]);
    rows.push(['Project', s.mode === 'buy' ? 'Buy existing' : 'Build new']);
    rows.push(['Region preset', this.regionLabel()]);
    rows.push([]);
    rows.push(['INPUTS']);
    rows.push(['Input id', 'Label', 'Value', 'Status', 'Source']);
    const fmtVal = (kind, v) => (v == null ? 'blank' : kind === 'pct' ? `${Number((v * 100).toFixed(4))}%` : typeof v === 'boolean' ? (v ? 'On' : 'Off') : String(v));
    for (const f of FIELDS.filter((x) => !x.show || x.show(s))) {
      const st = statusOf(f, this.ctx);
      const status = st ? STATUS_LABEL[st.status] : 'n/a';
      const src = st?.sourceTitle || st?.note || '';
      if (f.kind === 'labor') {
        rows.push(['labor_psf', f.label, s.labor_high ? `Higher estimate: $${LABOR_HIGH_PER_UNIT} per home` : `$${s.labor_psf} per gross sq ft`, status, src]);
        continue;
      }
      if (f.kind === 'slider') {
        const k = s.mode === 'buy' ? 'price' : 'tdc';
        rows.push([k, f.label, s[k], status, src]);
        continue;
      }
      keysOf(f).forEach((k) => rows.push([k, this.labelFor(k), f.kind === 'select' ? (f.options.find(([v]) => v === s[k])?.[1] || s[k]) : fmtVal(f.kind, s[k]), status, src]));
    }
    TIERS.forEach((t) => {
      rows.push([`share_${t}`, `${TIER_LABEL[t]} tier share of homes`, fmtVal('pct', s[`share_${t}`]), STATUS_LABEL.design, TIER_NOTE]);
      if (t !== 'mkt') rows.push([`ami_${t}`, `${TIER_LABEL[t]} tier income level (% AMI)`, s[`ami_${t}`], STATUS_LABEL.design, TIER_NOTE]);
    });
    rows.push([]);
    rows.push(['OUTPUTS']);
    rows.push(['Output id', 'Output', 'Building', 'Per home']);
    if (!r.valid) {
      rows.push(['O1', 'Headline', 'Results paused: ' + r.errors.map((e) => e.message).join(' ')]);
    } else {
      const N = r.N;
      const R = (x) => (x == null || !Number.isFinite(x) ? '' : Math.round(x));
      rows.push(['O1', 'Headline verdict', verdict(s, r).text]);
      UNIT_TYPES.forEach((u) => TIERS.forEach((t) => {
        const c = r.rents[t][u];
        rows.push(['O2', `Net monthly rent, ${TIER_LABEL[t]}, ${UNIT_LABEL[u]}`, R(c.net), `${(c.pctMarket * 100).toFixed(1)}% of market${c.capped ? ' (at market cap)' : ''}`]);
      }));
      rows.push(['O3', 'Gross rent, all homes leased (annual)', R(r.gpr), R(r.gpr / N)]);
      rows.push(['O3', 'Vacancy (annual)', R(-r.vacancyLoss), R(-r.vacancyLoss / N)]);
      rows.push(['O3', 'Operating costs and reserves (annual)', R(-r.opexAnnual), R(-r.opexAnnual / N)]);
      rows.push(['O3', 'Property tax (annual)', R(-r.ptaxAnnual), R(-r.ptaxAnnual / N)]);
      rows.push(['O3', 'Net operating income (annual)', R(r.noi), R(r.noi / N)]);
      rows.push(['O4', 'Total cost', R(r.tdcTotal), R(r.tdcPerUnit)]);
      if (r.noiPositive) {
        rows.push(['O4', 'Senior construction loan', R(r.seniorLoan), R(r.seniorLoan / N)]);
        rows.push(['O4', 'Revolving construction fund', R(r.revAmount), R(r.revAmount / N)]);
        rows.push(['O4', 'Other up-front capital', R(r.otherTotal), R(r.otherTotal / N)]);
        rows.push(['O4', 'Supportable permanent loan', R(r.loan), R(r.loan / N)]);
        rows.push(['O4', 'Public capital remaining', R(r.publicCapital), R(r.publicCapital / N)]);
        if (s.mode !== 'buy' && s.public_land) rows.push(['O4', 'Land saved by public land', R(r.landSavedTotal), R(r.landSavedPerUnit)]);
        rows.push(['O5', 'Return on cost', `${(r.roc * 100).toFixed(2)}%`]);
        rows.push(['O5', 'Debt constant', `${(r.debtConstant * 100).toFixed(2)}%`]);
        rows.push(['O5', 'Cap rate', `${(s.cap_rate * 100).toFixed(2)}%`]);
        rows.push(['O5', 'DSCR if fully debt-financed', Number.isFinite(r.dscrFull) ? r.dscrFull.toFixed(2) : 'n/a']);
        rows.push(['O5', 'Loan as share of cost', `${(r.ltc * 100).toFixed(1)}%`]);
        rows.push(['O6', 'Annual surplus after debt service', R(r.surplus), R(r.surplus / N)]);
        rows.push(['O7', 'Revolving fund recovered at refinance', `${(r.recovery * 100).toFixed(1)}%`, R(r.recoveredAmount)]);
        rows.push(['O8', 'Low-tier homes the surplus could deepen to Deep', r.deepen.homes == null ? 'n/a' : r.deepen.homes.toFixed(1)]);
        rows.push(['O8', 'Monthly rent cut on every affordable home', r.deepen.rentCut == null ? 'n/a' : R(r.deepen.rentCut)]);
        rows.push(['O9', 'Velocity (illustrative): relends per dollar in 30 years', r.velocityTurns]);
        rows.push(['O10', 'Estimated value at cap rate', R(r.stabilizedValue), R(r.stabilizedValue / N)]);
        rows.push(['O10', 'Value minus cost', R(r.valueVsCost), R(r.valueVsCost / N)]);
      }
    }
    (this.lastExtras.regionalNotes || []).forEach((t) => rows.push(['O11', 'Regional note', t]));
    rows.push(['O12', 'Placeholder inputs', `${this.lastExtras.placeholderCount} of ${this.lastExtras.inputCount}`]);
    (this.lastNotes || []).forEach((n) => rows.push([n.id, 'Note', n.html.replace(/<[^>]+>/g, '')]));
    rows.push([]);
    rows.push([DISCLAIMER]);

    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `social-housing-pro-forma-${s.region}-${s.mode}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    this.status('CSV downloaded.');
  }
}

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function same(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9;
  return a === b;
}

/* Auto-mount */
function boot() {
  document.querySelectorAll('#calculator, [data-calculator]').forEach(mount);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
