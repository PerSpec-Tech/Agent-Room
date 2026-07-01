import { AppState } from '../state/AppState.js';

export const GROUP_COLORS = ['#3b82f6', '#f59e0b', '#10b981', '#f43f5e'];

const SCENARIO_PRESETS = [
  { label: '🔥 Office',    desc: 'Office building, fire alarm, 50 employees' },
  { label: '🏥 Hospital',  desc: 'Hospital, earthquake, 120 staff and patients' },
  { label: '🎉 Nightclub', desc: 'Nightclub fire, 200 patrons, high panic' },
];

export class ControlPanel {
  #container;
  #cb;

  constructor(container, callbacks) {
    this.#container = container;
    this.#cb = callbacks;
    this.#render();
  }

  refresh() { this.#render(); }

  // ── Main render ─────────────────────────────────────────────────────────────

  #render() {
    const hasScenario = AppState.scenarioGroups?.length > 0;

    this.#container.innerHTML = `
      <div class="ai-label">
        <span class="ai-spark">✦</span> Scenario AI
      </div>

      <div class="preset-chips">
        ${SCENARIO_PRESETS.map(p =>
          `<button class="preset-chip" data-desc="${this.#esc(p.desc)}">${p.label}</button>`
        ).join('')}
      </div>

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
        <button id="btn-submit" class="submit-btn">→ Run Simulation</button>
      ` : ''}
    `;

    this.#attachEvents();
    this.#renderScenarioCard();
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
      return `<tr>
        <td><span class="group-dot" style="background:${color}"></span></td>
        <td class="group-table-label">${this.#esc(g.label)}</td>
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
        <div class="scenario-actions">
          <div class="agent-stepper">
            <button class="stepper-btn" id="btn-agent-dec">−</button>
            <input id="agent-count" class="stepper-input" type="number" min="1" max="500" value="${AppState.agentCount}" />
            <button class="stepper-btn" id="btn-agent-inc">+</button>
            <span class="stepper-unit">agents</span>
          </div>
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
    });
    card.querySelector('#btn-agent-inc').addEventListener('click', () => {
      AppState.agentCount = Math.min(500, AppState.agentCount + 5);
      if (inp) inp.value = AppState.agentCount;
    });
    inp?.addEventListener('change', (e) => {
      AppState.agentCount = Math.max(1, Math.min(500, parseInt(e.target.value, 10) || 50));
      inp.value = AppState.agentCount;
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
    this.#container.querySelectorAll('.preset-chip').forEach(chip => {
      chip.addEventListener('click', async () => {
        const desc = chip.dataset.desc;
        AppState.scenarioDescription = desc;
        const ta = this.#container.querySelector('#scenario-desc');
        if (ta) ta.value = desc;
        await this.#analyse(desc);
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
