import { AppState } from '../state/AppState.js';
import { CELL_METERS } from '../config.js';

// Disc packing: random close packing of equal circles saturates near 64%, and a
// real crowd is in crush territory well before that. Thresholds are on floor
// *coverage* rather than persons/m² because coverage accounts for body size —
// 100 wheelchairs and 100 children are not the same occupancy.
// Warning system quality scales everyone's pre-movement together. Values match
// profiles.ALARM_FACTORS on the backend.
const ALARM_OPTIONS = [
  { id: 'voice_directive', label: 'Live directive voice', mult: '0.6×' },
  { id: 'voice_auto',      label: 'Automatic voice message', mult: '1.0×' },
  { id: 'bell',            label: 'Bell / siren only', mult: '1.6×' },
  { id: 'poor',            label: 'Unfamiliar occupants', mult: '2.0×' },
];

const DENSITY_BANDS = [
  { max: 0.25, cls: 'ok',    note: 'comfortable' },
  { max: 0.40, cls: 'busy',  note: 'dense but free-flowing' },
  { max: 0.55, cls: 'tight', note: 'very dense — queuing at exits' },
  { max: Infinity, cls: 'over', note: 'beyond close packing — they cannot all fit' },
];

export const GROUP_COLORS = ['#3b82f6', '#f59e0b', '#10b981', '#f43f5e'];

export class ControlPanel {
  #container;
  #cb;
  #presets = [];   // curated scenarios from GET /api/scenarios

  constructor(container, callbacks) {
    this.#container = container;
    this.#cb = callbacks;
    this.#render();
    this.#loadPresets();
  }

  refresh() { this.#render(); }

  /**
   * Floor area of the enclosure and how densely the requested crowd packs into
   * it. This is the sanity check on "can that many people really be in there".
   */
  #occupancy() {
    const cells = AppState.enclosedFloorCells();
    const area  = cells * CELL_METERS * CELL_METERS;
    if (area <= 0) return null;

    // Mean body area, weighted by each group's share of the crowd.
    const groups = AppState.scenarioGroups ?? [];
    let bodyArea;
    if (groups.length) {
      const total = groups.reduce((s, g) => s + (g.fraction ?? 0), 0) || 1;
      bodyArea = groups.reduce((s, g) => {
        const rm = (g.radius ?? 0.5) * CELL_METERS;
        return s + ((g.fraction ?? 0) / total) * Math.PI * rm * rm;
      }, 0);
    } else {
      const rm = 0.5 * CELL_METERS;
      bodyArea = Math.PI * rm * rm;
    }

    const n = AppState.agentCount;
    const coverage = (n * bodyArea) / area;
    return {
      area,
      perM2: n / area,
      coverage,
      band: DENSITY_BANDS.find(b => coverage <= b.max),
    };
  }

  #occupancyHTML() {
    const o = this.#occupancy();
    if (!o) return '';
    return `
      <div class="occupancy occ-${o.band.cls}">
        <span class="occ-figure">${o.area.toFixed(0)} m² floor</span>
        <span class="occ-sep">·</span>
        <span class="occ-figure">${o.perM2.toFixed(1)} /m²</span>
        <span class="occ-sep">·</span>
        <span class="occ-figure">${Math.round(o.coverage * 100)}% covered</span>
        <span class="occ-note">${o.band.note}</span>
      </div>`;
  }

  #alarmHTML() {
    return `
      <label class="alarm-row" title="Alarm system and building management shift every occupant's reaction time together">
        <span class="alarm-label">Warning system</span>
        <select id="alarm-select" class="alarm-select">
          ${ALARM_OPTIONS.map(o =>
            `<option value="${o.id}"${AppState.alarm === o.id ? ' selected' : ''}>${o.label} · ${o.mult}</option>`
          ).join('')}
        </select>
      </label>`;
  }

  #attachAlarm() {
    const sel = this.#container.querySelector('#alarm-select');
    sel?.addEventListener('change', (e) => { AppState.alarm = e.target.value; });
  }

  #refreshOccupancy() {
    const el = this.#container.querySelector('.occupancy');
    if (el) el.outerHTML = this.#occupancyHTML();
  }

  /** Curated presets need no LLM, so they stay available without an API key. */
  async #loadPresets() {
    try {
      const res = await fetch('/api/scenarios');
      if (!res.ok) return;
      const data = await res.json();
      this.#presets = data.scenarios ?? [];
      this.#render();
    } catch (_) { /* presets are optional — the custom path still works */ }
  }

  // ── Main render ─────────────────────────────────────────────────────────────

  #render() {
    const hasScenario = AppState.scenarioGroups?.length > 0;

    this.#container.innerHTML = `
      <div class="ai-label">
        <span class="ai-spark">✦</span> Scenario AI
      </div>

      <div class="preset-label">Curated scenarios<span class="preset-hint">instant · no AI call</span></div>
      <div class="preset-chips">
        ${this.#presets.map((p, i) =>
          `<button class="preset-chip" data-preset="${i}" title="${this.#esc(p.description)}">${this.#esc(p.icon)} ${this.#esc(p.label)}</button>`
        ).join('')}
      </div>

      <div class="preset-label">Or describe your own</div>
      <textarea id="scenario-desc" class="scenario-textarea"
        placeholder="Describe the emergency… e.g. hospital fire, 80 staff and patients"
        rows="4">${this.#esc(AppState.scenarioDescription ?? '')}</textarea>

      <button id="btn-analyse" class="scenario-analyse-btn">✦ Analyse</button>

      <div id="scenario-card"></div>

      ${!hasScenario ? `
        <hr class="ctrl-divider">
        <label class="agent-count-manual">
          <span>Agents</span>
          <input id="agent-count" type="number" min="1" max="500" value="${AppState.agentCount}" />
        </label>
        ${this.#occupancyHTML()}
        ${this.#alarmHTML()}
        <button id="btn-submit" class="submit-btn">→ Run Simulation</button>
      ` : ''}
    `;

    this.#attachEvents();
    this.#renderScenarioCard();
    this.#attachAlarm();
  }

  // ── Scenario card ───────────────────────────────────────────────────────────

  #renderScenarioCard() {
    const card = this.#container.querySelector('#scenario-card');
    if (!card) return;
    if (!AppState.scenarioGroups?.length) { card.innerHTML = ''; return; }

    const meta    = AppState.scenarioMeta ?? {};
    const heading = [meta.context, meta.event].filter(Boolean).join(' · ');
    const panic   = meta.panic_level && meta.panic_level !== 'none'
      ? `<span class="scenario-panic panic-${meta.panic_level}">${this.#esc(meta.panic_level)}</span>`
      : '';

    const rows = AppState.scenarioGroups.map((g, i) => {
      const pct   = Math.round((g.fraction ?? 0) * 100);
      const mps   = ((g.desired_speed ?? 1.2) * 0.5).toFixed(1);
      const color = GROUP_COLORS[i % GROUP_COLORS.length];
      // Hover shows the profile these numbers came from and its citation.
      const cite = [g.profile_label, ...(g.sources ?? [])].filter(Boolean).join('\n\n');
      return `<tr${cite ? ` title="${this.#esc(cite)}"` : ''}>
        <td><span class="group-dot" style="background:${color}"></span></td>
        <td class="group-table-label">${this.#esc(g.label)}${g.sources?.length ? '<span class="cite-mark">†</span>' : ''}</td>
        <td class="group-table-num">${pct}%</td>
        <td class="group-table-num">${mps} m/s</td>
      </tr>`;
    }).join('');

    card.innerHTML = `
      <div class="scenario-card">
        <div class="scenario-card-head">
          <span class="scenario-context">${this.#esc(heading)}</span>
          ${panic}
        </div>
        <table class="group-table">
          <thead><tr><th></th><th>Type</th><th>%</th><th>Speed</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        ${AppState.scenarioGroups.some(g => g.sources?.length)
          ? '<div class="cite-note">† hover a group for its research source</div>' : ''}
        <div class="scenario-actions">
          <div class="agent-stepper">
            <button class="stepper-btn" id="btn-agent-dec">−</button>
            <input id="agent-count" class="stepper-input" type="number" min="1" max="500" value="${AppState.agentCount}" />
            <button class="stepper-btn" id="btn-agent-inc">+</button>
            <span class="stepper-unit">agents</span>
          </div>
          ${this.#occupancyHTML()}
          ${this.#alarmHTML()}
          <div class="scenario-card-actions-row">
            <button class="scenario-clear-btn" id="btn-clear-scenario">✕ Clear</button>
            <button class="scenario-submit-btn" id="btn-submit">→ Run Simulation</button>
          </div>
        </div>
      </div>
    `;

    const inp = card.querySelector('#agent-count');
    card.querySelector('#btn-agent-dec').addEventListener('click', () => {
      AppState.agentCount = Math.max(1, AppState.agentCount - 5);
      if (inp) inp.value = AppState.agentCount;
      this.#refreshOccupancy();
    });
    card.querySelector('#btn-agent-inc').addEventListener('click', () => {
      AppState.agentCount = Math.min(500, AppState.agentCount + 5);
      if (inp) inp.value = AppState.agentCount;
      this.#refreshOccupancy();
    });
    inp?.addEventListener('change', (e) => {
      AppState.agentCount = Math.max(1, Math.min(500, parseInt(e.target.value, 10) || 50));
      inp.value = AppState.agentCount;
      this.#refreshOccupancy();
    });
    card.querySelector('#btn-clear-scenario').addEventListener('click', () => {
      AppState.scenarioGroups = null;
      AppState.scenarioMeta   = null;
      AppState.scenarioDescription = '';
      this.#render();
    });
    card.querySelector('#btn-submit').addEventListener('click', () => this.#cb.onSubmit?.());
  }

  // ── Events ──────────────────────────────────────────────────────────────────

  #attachEvents() {
    // Scenario textarea + presets
    this.#container.querySelector('#scenario-desc')?.addEventListener('input', (e) => {
      AppState.scenarioDescription = e.target.value;
    });
    // Presets apply their curated groups directly — no LLM call, no latency,
    // and the same preset always produces the same mix.
    this.#container.querySelectorAll('.preset-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const p = this.#presets[Number(chip.dataset.preset)];
        if (!p) return;
        AppState.scenarioGroups      = p.groups;
        AppState.scenarioDescription = p.description;
        AppState.scenarioMeta        = {
          context: p.label,
          event:   'curated preset',
          interpretation: p.description,
          preset:  true,
        };
        AppState.agentCount = p.suggested_agents ?? AppState.agentCount;
        this.#render();
        this.#cb.onScenarioChange?.();
      });
    });
    this.#container.querySelector('#btn-analyse')?.addEventListener('click', async () => {
      const desc = (AppState.scenarioDescription ?? '').trim();
      if (desc) await this.#analyse(desc);
    });

    // Manual path
    this.#container.querySelector('#btn-submit')?.addEventListener('click', () => this.#cb.onSubmit?.());
    this.#container.querySelector('#agent-count')?.addEventListener('change', (e) => {
      AppState.agentCount = Math.max(1, Math.min(500, parseInt(e.target.value, 10) || 50));
      this.#refreshOccupancy();
    });
  }

  async #analyse(desc) {
    const btn = this.#container.querySelector('#btn-analyse');
    if (btn) { btn.disabled = true; btn.textContent = 'Analysing…'; }
    try { await this.#cb.onAnalyse?.(desc); }
    finally { if (btn) { btn.disabled = false; btn.textContent = '✦ Analyse'; } }
  }

  // ── Public ───────────────────────────────────────────────────────────────────

  updateScenario() { this.#render(); }
  updateSimState() { /* sim controls live in bottom bar, not here */ }

  attachSpaceKey() { /* no-op — keyboard handling in main.js */ }

  #esc(str) {
    return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}
