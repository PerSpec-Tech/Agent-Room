import { AppState } from '../state/AppState.js';

const SPEED_PRESETS = [
  { label: '¼×', value: 0.25 },
  { label: '½×', value: 0.5  },
  { label: '1×', value: 1    },
  { label: '2×', value: 2    },
  { label: '4×', value: 4    },
];

const SCENARIO_PRESETS = [
  { label: '🔥 Office',    desc: 'Office building, fire alarm, 50 employees' },
  { label: '🏥 Hospital',  desc: 'Hospital, earthquake, 120 staff and patients' },
  { label: '🎉 Nightclub', desc: 'Nightclub fire, 200 patrons, high panic' },
];

export const GROUP_COLORS = ['#3b82f6', '#f59e0b', '#10b981', '#f43f5e'];

export class ControlPanel {
  #container;
  #cb;

  constructor(container, callbacks) {
    this.#container = container;
    this.#cb = callbacks;
    this.#render();
  }

  #render() {
    const hasScenario = AppState.scenarioGroups?.length > 0;

    this.#container.innerHTML = `
      <p class="sidebar-label scenario-ai-label"><span class="ai-spark">✦</span> Scenario AI</p>

      <div class="preset-chips">
        ${SCENARIO_PRESETS.map(p =>
          `<button class="preset-chip" data-desc="${this.#esc(p.desc)}">${p.label}</button>`
        ).join('')}
      </div>

      <textarea id="scenario-desc" class="scenario-textarea"
        placeholder="Describe the emergency… e.g. hospital earthquake, 80 staff and patients"
        rows="5">${this.#esc(AppState.scenarioDescription)}</textarea>

      <button id="btn-analyse" class="scenario-analyse-btn">✦ Analyse</button>

      <div id="scenario-card"></div>

      ${!hasScenario ? `
        <label class="agent-count-manual">
          <span>Agents</span>
          <input id="agent-count" type="number" min="1" max="500" value="${AppState.agentCount}" />
        </label>
        <button id="btn-submit" class="submit-btn">Submit Scenario</button>
      ` : ''}

      <hr class="ctrl-divider" />
      <p class="sidebar-label">Simulation</p>
      <button id="btn-playpause" class="play-btn">&#9654;&#160; Play</button>
      <div class="btn-row" style="margin-top:6px">
        <button id="btn-reset" class="ctrl-btn" title="Reset (R)">&#8635; Reset</button>
        <button id="btn-clear" class="ctrl-btn" title="Clear canvas">&#10005; Clear</button>
      </div>
      <div class="ctrl-label speed-label">Sim Speed</div>
      <div class="speed-pills">
        ${SPEED_PRESETS.map(p =>
          `<button class="speed-pill${AppState.speed === p.value ? ' active' : ''}" data-speed="${p.value}">${p.label}</button>`
        ).join('')}
      </div>

      <hr class="ctrl-divider" />
      <p class="sidebar-label">Export</p>
      <div class="btn-row">
        <button id="btn-png" class="ctrl-btn" title="Download canvas as PNG">&#8659; PNG</button>
        <button id="btn-svg" class="ctrl-btn" title="Download heatmap as SVG">&#8659; SVG</button>
      </div>
    `;

    // ── Scenario description input ────────────────────────────────────────────
    this.#container.querySelector('#scenario-desc').addEventListener('input', (e) => {
      AppState.scenarioDescription = e.target.value;
    });

    // ── Preset chips ──────────────────────────────────────────────────────────
    this.#container.querySelectorAll('.preset-chip').forEach(chip => {
      chip.addEventListener('click', async () => {
        const desc = chip.dataset.desc;
        AppState.scenarioDescription = desc;
        const ta = this.#container.querySelector('#scenario-desc');
        if (ta) ta.value = desc;
        await this.#runAnalyse(desc);
      });
    });

    // ── Analyse button ────────────────────────────────────────────────────────
    this.#container.querySelector('#btn-analyse').addEventListener('click', async () => {
      const desc = AppState.scenarioDescription.trim();
      if (!desc) return;
      await this.#runAnalyse(desc);
    });

    this.#renderScenarioCard();

    // ── Simulation controls ───────────────────────────────────────────────────
    this.#container.querySelector('#btn-playpause').addEventListener('click', () => {
      const s = AppState.simStatus;
      if (s === 'running')   this.#cb.onPause?.();
      else if (s === 'done') this.#cb.onReplay?.();
      else                   this.#cb.onPlay?.();
    });

    this.#container.querySelector('#btn-reset').addEventListener('click', () => this.#cb.onReset?.());
    this.#container.querySelector('#btn-clear').addEventListener('click', () => this.#cb.onClear?.());
    this.#container.querySelector('#btn-png').addEventListener('click',   () => this.#cb.onDownloadPNG?.());
    this.#container.querySelector('#btn-svg').addEventListener('click',   () => this.#cb.onDownloadSVG?.());

    this.#container.querySelectorAll('.speed-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        this.#container.querySelectorAll('.speed-pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        AppState.speed = parseFloat(pill.dataset.speed);
        this.#cb.onSpeedChange?.(AppState.speed);
      });
    });

    // ── Manual path (no scenario) ─────────────────────────────────────────────
    this.#container.querySelector('#agent-count')?.addEventListener('change', (e) => {
      AppState.agentCount = Math.max(1, Math.min(500, parseInt(e.target.value, 10) || 50));
    });
    this.#container.querySelector('#btn-submit')?.addEventListener('click', () => this.#cb.onSubmit?.());
  }

  // ── Analyse helper ────────────────────────────────────────────────────────────

  async #runAnalyse(desc) {
    const btn = this.#container.querySelector('#btn-analyse');
    if (btn) { btn.disabled = true; btn.textContent = 'Analysing…'; }
    try {
      await this.#cb.onAnalyse?.(desc);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '✦ Analyse'; }
    }
  }

  // ── Scenario result card ──────────────────────────────────────────────────────

  #renderScenarioCard() {
    const card = this.#container.querySelector('#scenario-card');
    if (!card) return;

    if (!AppState.scenarioGroups?.length) {
      card.innerHTML = '';
      return;
    }

    const meta    = AppState.scenarioMeta ?? {};
    const heading = [meta.context, meta.event].filter(Boolean).join(' · ');
    const panic   = meta.panic_level && meta.panic_level !== 'none'
      ? `<span class="scenario-panic panic-${meta.panic_level}">${this.#esc(meta.panic_level)}</span>`
      : '';

    const tableRows = AppState.scenarioGroups.map((g, i) => {
      const pct   = Math.round((g.fraction ?? 0) * 100);
      const mps   = ((g.desired_speed ?? 1.2) * 0.5).toFixed(1);
      const color = GROUP_COLORS[i % GROUP_COLORS.length];
      return `<tr>
        <td><span class="group-dot" style="background:${color}"></span></td>
        <td class="group-table-label">${this.#esc(g.label)}</td>
        <td class="group-table-num">${pct}%</td>
        <td class="group-table-num">${mps}m/s</td>
      </tr>`;
    }).join('');

    card.innerHTML = `
      <div class="scenario-card">
        <div class="scenario-card-head">
          <span class="scenario-context">${this.#esc(heading)}</span>
          ${panic}
        </div>
        <table class="group-table">
          <thead><tr>
            <th></th><th>Type</th><th>%</th><th>Speed</th>
          </tr></thead>
          <tbody>${tableRows}</tbody>
        </table>
        <div class="scenario-actions">
          <div class="agent-stepper">
            <button class="stepper-btn" id="btn-agent-dec">−</button>
            <input id="agent-count" class="stepper-input" type="number"
                   min="1" max="500" value="${AppState.agentCount}" />
            <button class="stepper-btn" id="btn-agent-inc">+</button>
            <span class="stepper-unit">agents</span>
          </div>
          <div class="scenario-card-actions-row">
            <button class="scenario-clear-btn" id="btn-clear-scenario">✕ Clear</button>
            <button class="scenario-submit-btn" id="btn-submit">Submit →</button>
          </div>
        </div>
      </div>
    `;

    // Stepper
    const agentInput = card.querySelector('#agent-count');
    card.querySelector('#btn-agent-dec').addEventListener('click', () => {
      AppState.agentCount = Math.max(1, AppState.agentCount - 5);
      agentInput.value = AppState.agentCount;
    });
    card.querySelector('#btn-agent-inc').addEventListener('click', () => {
      AppState.agentCount = Math.min(500, AppState.agentCount + 5);
      agentInput.value = AppState.agentCount;
    });
    agentInput.addEventListener('change', (e) => {
      AppState.agentCount = Math.max(1, Math.min(500, parseInt(e.target.value, 10) || 50));
      agentInput.value = AppState.agentCount;
    });

    // Clear scenario → full re-render to show manual path
    card.querySelector('#btn-clear-scenario').addEventListener('click', () => {
      AppState.scenarioGroups = null;
      AppState.scenarioMeta   = null;
      this.#render();
    });

    // Submit inside card
    card.querySelector('#btn-submit').addEventListener('click', () => this.#cb.onSubmit?.());
  }

  // ── Public API ────────────────────────────────────────────────────────────────

  /** Called after Analyse succeeds — full re-render so card appears and manual section hides. */
  updateScenario() {
    this.#render();
    // Sync speed pills (re-render rebuilds them, but active state needs syncing)
    this.#container.querySelectorAll('.speed-pill').forEach(p => {
      p.classList.toggle('active', parseFloat(p.dataset.speed) === AppState.speed);
    });
  }

  updateSimState() {
    const btn = this.#container.querySelector('#btn-playpause');
    if (!btn) return;
    const LABELS = {
      idle:    '&#9654;&#160; Play',
      paused:  '&#9654;&#160; Resume',
      running: '&#9646;&#9646;&#160; Pause',
      done:    '&#8635;&#160; Replay',
    };
    btn.innerHTML = LABELS[AppState.simStatus] ?? LABELS.idle;
    btn.className = `play-btn${AppState.simStatus !== 'idle' ? ' ' + AppState.simStatus : ''}`;
  }

  attachSpaceKey(onToggle) {
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.code === 'Space') { e.preventDefault(); onToggle(); }
      if (e.key === 'r' || e.key === 'R') this.#cb.onReset?.();
    });
  }

  #esc(str) {
    return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}
