import { AppState } from '../state/AppState.js';

/**
 * Results view — graphics first.
 *
 * Every finding is a glyph, a location and two numbers. No generated prose and
 * no emoji: the icons below are purpose-drawn line art in the same visual
 * language as the tool pill, so a user can read the outcome from shapes alone.
 */

/**
 * Acceptance criteria come from the code, not from this file.
 *
 * NBCS 2026 Part F regulates **travel distance** (Table 4), **occupant load**
 * (Table 2) and **exit width** (Table 3). It does not prescribe a maximum
 * evacuation *time* — time-based acceptance belongs to performance-based
 * analysis (RSET vs ASET). So the two pass/fail checks below are distance and
 * width, and the time figure is a computed RSET reference with its components
 * shown, never a limit invented here.
 */

const S = 'stroke="currentColor" fill="none" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"';
const svg = (inner) => `<svg viewBox="0 0 32 32" class="glyph" aria-hidden="true">${inner}</svg>`;

// ── Problem glyphs ──────────────────────────────────────────────────────────
const GLYPH = {
  // Arrow bundles converging into a narrow slot between two bars
  bottleneck: svg(`
    <path ${S} d="M3 6h9M3 26h9M20 6h9M20 26h9"/>
    <path ${S} d="M14 6v6M18 6v6M14 26v-6M18 26v-6"/>
    <path ${S} d="M6 12l8 4-8 4M26 12l-8 4 8 4"/>`),
  // Doorway with a width dimension and a body too wide for it
  too_narrow: svg(`
    <path ${S} d="M8 4v24M24 4v24"/>
    <path ${S} d="M8 16h16M10 14l-2 2 2 2M22 14l2 2-2 2"/>
    <circle ${S} cx="16" cy="16" r="9"/>`),
  // Long dashed switchback path
  travel_distance: svg(`
    <path ${S} stroke-dasharray="3 3" d="M4 26h10a4 4 0 0 0 0-8H8a4 4 0 0 1 0-8h12"/>
    <circle ${S} cx="4" cy="26" r="2"/><circle ${S} cx="26" cy="10" r="2"/>
    <path ${S} d="M20 10h4"/>`),
  // Two doorways, one thick flow one hairline
  imbalance: svg(`
    <path ${S} d="M4 5v22M14 5v22M20 5v22M30 5v22"/>
    <path ${S} stroke-width="3" d="M9 11v10"/>
    <path ${S} stroke-dasharray="2 3" d="M25 13v6"/>`),
  // Doorway with a single thin dashed arrow
  unused_exit: svg(`
    <path ${S} d="M10 4v24M22 4v24"/>
    <path ${S} stroke-dasharray="2 3" d="M16 22v-11"/>
    <path ${S} d="M13 14l3-3 3 3"/>`),
  // Corridor stub with an arrow reflecting back
  single_exit: svg(`
    <path ${S} d="M6 4v24M26 4v24"/>
    <path ${S} d="M16 26v-14"/><path ${S} d="M12 16l4-4 4 4"/>
    <path ${S} d="M6 8h20"/>`),
};

// ── Recommendation glyphs ───────────────────────────────────────────────────
const REC_GLYPH = {
  // Wall run with a dashed gap and a plus
  add_exit: svg(`
    <path ${S} d="M3 16h9M20 16h9"/>
    <path ${S} stroke-dasharray="2 2" d="M12 16h8"/>
    <path ${S} d="M16 8v6M13 11h6"/>`),
  // Doorway with outward arrows on both jambs
  widen: svg(`
    <path ${S} d="M11 5v22M21 5v22"/>
    <path ${S} d="M8 16H3M24 16h5M6 13l-3 3 3 3M26 13l3 3-3 3"/>`),
  // Rectangle with a directional move arrow and ghost target
  clear_route: svg(`
    <rect ${S} x="4" y="11" width="10" height="10" rx="1.5"/>
    <rect ${S} stroke-dasharray="2 2" x="19" y="11" width="10" height="10" rx="1.5"/>
    <path ${S} d="M15 16h3M16.5 14l2 2-2 2"/>`),
  // Two doorways with a curved redistributing arrow
  rebalance: svg(`
    <path ${S} d="M5 20v8M13 20v8M19 20v8M27 20v8"/>
    <path ${S} d="M9 17a7 7 0 0 1 14 0"/>
    <path ${S} d="M20 8l3 2-3 2"/>`),
};

const METRIC_GLYPH = {
  time:     svg(`<path ${S} d="M5 9h22M8 16h16M11 23h10"/>`),
  flow:     svg(`<path ${S} d="M4 8h10M4 16h16M4 24h10"/><path ${S} d="M18 4l6 12-6 12"/>`),
  density:  svg(`<circle ${S} cx="11" cy="11" r="4"/><circle ${S} cx="21" cy="11" r="4"/>
                 <circle ${S} cx="11" cy="21" r="4"/><circle ${S} cx="21" cy="21" r="4"/>`),
  left:     svg(`<circle ${S} cx="16" cy="16" r="11"/><path ${S} d="M9 9l14 14"/>`),
};

export class ResultsPanel {
  #el;
  #cb;
  #data = null;
  #occupancies = [];
  #occupancy = 'business';
  #sprinklered = false;

  constructor(el, callbacks = {}) {
    this.#el = el;
    this.#cb = callbacks;
  }

  get pins() {
    return (this.#data?.findings ?? []).map((f, i) => ({ n: i + 1, cell: f.cell, sev: f.severity }));
  }

  async load() {
    this.#el.innerHTML = '<div class="res-loading">Analysing\u2026</div>';
    if (!this.#occupancies.length) {
      try {
        const r = await fetch('/api/codes/occupancies');
        if (r.ok) this.#occupancies = (await r.json()).occupancies ?? [];
      } catch (_) { /* selector degrades to the default occupancy */ }
    }
    await this.#fetchResults();
    this.#cb.onPins?.();
  }

  async #fetchResults() {
    try {
      const q = 'occupancy=' + encodeURIComponent(this.#occupancy) + '&sprinklered=' + this.#sprinklered;
      const res = await fetch('/api/sim/results?' + q);
      if (!res.ok) throw new Error('no results');
      this.#data = await res.json();
    } catch (_) {
      this.#el.innerHTML = '<div class="res-loading">No results available.</div>';
      return;
    }
    this.render();
  }

  render() {
    if (!this.#data) return;
    const s = this.#data.summary;
    const c = this.#data.code;

    this.#el.innerHTML = `
      ${this.#occupancyHTML(c)}
      <div class="res-head">Code compliance <span class="res-src">NBCS 2026 Part F</span></div>
      ${this.#checkHTML('Travel distance', c.travelCheck.actualM, c.travelCheck.limitM, 'm',
                        c.travelCheck.pass, `Table 4 \u00b7 common path ${c.limits.commonPathLimitM} m`)}
      ${this.#checkHTML('Exit width', c.widthCheck.actualMm, c.widthCheck.requiredMm, 'mm',
                        c.widthCheck.pass,
                        `Table 3 \u00b7 ${c.widthCheck.mmPerPerson} mm/person \u00d7 ${c.widthCheck.forOccupants}`)}
      ${this.#rsetHTML(c)}
      ${this.#tilesHTML(s)}
      ${this.#findingsHTML()}
      ${this.#recsHTML()}
      <button id="btn-export-report" class="res-export">\u2193 Export report</button>
    `;
    this.#attach();
  }

  /** Occupancy drives occupant load, travel limit and required exit width. */
  #occupancyHTML(c) {
    const opts = this.#occupancies.length
      ? this.#occupancies
      : [{ id: 'business', label: 'Business / office', factor: 7.1 }];
    return `
      <label class="alarm-row" title="NBCS 2026 Part F Table 2 \u2014 occupant load factor">
        <span class="alarm-label">Occupancy</span>
        <select id="occ-select" class="alarm-select">
          ${opts.map(o => `<option value="${o.id}"${o.id === this.#occupancy ? ' selected' : ''}>${o.label} \u00b7 ${o.factor} m\u00b2/p</option>`).join('')}
        </select>
      </label>
      <label class="res-sprink">
        <input type="checkbox" id="occ-sprink"${this.#sprinklered ? ' checked' : ''} />
        <span>Sprinklered</span>
      </label>
      <div class="res-load">
        <span class="occ-figure">${c.occupancy.areaM2} m\u00b2</span>
        <span class="occ-sep">\u00f7</span>
        <span class="occ-figure">${c.occupancy.factorM2} m\u00b2/person</span>
        <span class="occ-sep">=</span>
        <span class="occ-figure strong">${c.occupancy.occupants} occupants</span>
        <span class="res-src">code minimum \u00b7 ${c.occupancy.basis} area</span>
      </div>`;
  }

  /** One pass/fail bar: actual against the code requirement. */
  #checkHTML(label, actual, limit, unit, pass, note) {
    const span = Math.max(actual, limit) * 1.08 || 1;
    const pc = (v) => `${Math.max(0, Math.min(100, (v / span) * 100)).toFixed(1)}%`;
    // Width is a floor (more is better); distance is a ceiling (less is better).
    const isFloor = unit === 'mm';
    return `
      <div class="check ${pass ? 'ok' : 'fail'}">
        <div class="check-top">
          <span class="check-label">${label}</span>
          <span class="check-verdict">${pass ? 'PASS' : 'FAIL'}</span>
        </div>
        <div class="verdict-bar">
          <div class="${pass ? 'verdict-fill' : 'verdict-over'}" style="width:${pc(actual)}"></div>
          <div class="verdict-tick" style="left:${pc(limit)}"></div>
        </div>
        <div class="verdict-scale">
          <span>${actual} ${unit}</span>
          <span>${isFloor ? 'required' : 'limit'} ${limit} ${unit}</span>
        </div>
        <div class="res-src">${note}</div>
      </div>`;
  }

  /** RSET is a calculation, shown with its parts \u2014 not a code limit. */
  #rsetHTML(c) {
    const r = c.rset;
    if (r.rsetS == null) return '';
    return `
      <div class="res-head">Evacuation time</div>
      <div class="rset">
        <div class="rset-row"><span>simulated</span><b>${c.simulatedS} s</b></div>
        <div class="rset-row"><span>hand calculation (RSET)</span><b>${r.rsetS} s</b></div>
        <div class="rset-parts">pre-movement ${r.preMovementS}s + max(walk ${r.walkingS}s, flow ${r.flowS}s)</div>
        <div class="res-src">CFPA-E 19:2023 \u00a75.3 \u00b7 flow = N \u00f7 (${r.specificFlow} p/m/s \u00d7 ${r.exitWidthM} m).
          NBCS sets no time limit \u2014 compare against an ASET analysis, not this number.</div>
      </div>`;
  }



  #tilesHTML(s) {
    const left = (s.stranded ?? 0) + (s.timedOut ?? 0);
    const t = (glyph, val, unit, label, cls = '') => `
      <div class="res-tile ${cls}">
        ${glyph}
        <div class="tile-val">${val}<span class="tile-unit">${unit}</span></div>
        <div class="tile-label">${label}</div>
      </div>`;
    return `<div class="res-tiles">
      ${t(METRIC_GLYPH.time, s.elapsed.toFixed(0), 's', 'clearance')}
      ${t(METRIC_GLYPH.flow, s.rate.toFixed(1), '/s', 'flow rate')}
      ${t(METRIC_GLYPH.density, (s.preMovement ?? 0).toFixed(0), 's', 'pre-move')}
      ${t(METRIC_GLYPH.left, left, '', 'left behind', left > 0 ? 'bad' : '')}
    </div>`;
  }

  #findingsHTML() {
    const f = this.#data.findings ?? [];
    if (!f.length) {
      return `<div class="res-head">Problems</div>
              <div class="res-clean">${GLYPH.bottleneck}<span>none found</span></div>`;
    }
    return `<div class="res-head">Problems</div>
      ${f.map((x, i) => `
        <div class="res-row sev-${x.severity}" data-pin="${i + 1}">
          <div class="res-glyph">${GLYPH[x.type] ?? GLYPH.bottleneck}</div>
          <div class="res-body">
            <div class="res-where"><span class="res-pin">${i + 1}</span>${x.where}</div>
            <div class="res-facts">${x.facts.join(' · ')}</div>
          </div>
        </div>`).join('')}`;
  }

  #recsHTML() {
    const r = this.#data.recommendations ?? [];
    if (!r.length) return '';
    return `<div class="res-head">Recommendations</div>
      ${r.map(x => `
        <div class="res-row rec">
          <div class="res-glyph">${REC_GLYPH[x.type] ?? REC_GLYPH.add_exit}</div>
          <div class="res-body">
            <div class="res-where">${x.detail}</div>
            <div class="res-facts">${x.where}</div>
          </div>
        </div>`).join('')}`;
  }

  #attach() {
    this.#el.querySelector('#occ-select')?.addEventListener('change', (e) => {
      this.#occupancy = e.target.value;
      this.#fetchResults();          // limits change, so re-analyse server-side
    });
    this.#el.querySelector('#occ-sprink')?.addEventListener('change', (e) => {
      this.#sprinklered = e.target.checked;
      this.#fetchResults();
    });
    this.#el.querySelector('#btn-export-report')?.addEventListener('click', () => {
      this.#cb.onExport?.(this.#data);
    });
  }
}
