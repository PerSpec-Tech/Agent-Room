import { AppState } from '../state/AppState.js';

const SPEED_PRESETS = [
  { label: '¼×', value: 0.25 },
  { label: '½×', value: 0.5  },
  { label: '1×', value: 1    },
  { label: '2×', value: 2    },
  { label: '4×', value: 4    },
];

export class ControlPanel {
  #container;
  #cb;

  constructor(container, callbacks) {
    this.#container = container;
    this.#cb = callbacks;
    this.#render();
  }

  #render() {
    this.#container.innerHTML = `
      <p class="sidebar-label">Scenario</p>
      <label class="ctrl-label">
        <span>Agents</span>
        <input id="agent-count" type="number" min="1" max="500" value="${AppState.agentCount}" />
      </label>
      <button id="btn-submit" class="ctrl-btn submit-btn">Submit Scenario</button>

      <hr class="ctrl-divider" />
      <p class="sidebar-label">Simulation</p>
      <button id="btn-playpause" class="play-btn" data-state="idle">&#9654;&#160; Play</button>
      <div class="btn-row" style="margin-top:6px">
        <button id="btn-reset" class="ctrl-btn" title="Reset (R)">&#8635; Reset</button>
        <button id="btn-clear" class="ctrl-btn" title="Clear canvas">&#10005; Clear</button>
      </div>
      <div class="ctrl-label speed-label">Speed</div>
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

    document.getElementById('btn-playpause').addEventListener('click', () => {
      const s = AppState.simStatus;
      if (s === 'running')     this.#cb.onPause?.();
      else if (s === 'done')   this.#cb.onReplay?.();
      else                     this.#cb.onPlay?.();
    });

    document.getElementById('btn-reset').addEventListener('click',  () => this.#cb.onReset?.());
    document.getElementById('btn-submit').addEventListener('click', () => this.#cb.onSubmit?.());
    document.getElementById('btn-clear').addEventListener('click',  () => this.#cb.onClear?.());
    document.getElementById('btn-png').addEventListener('click',    () => this.#cb.onDownloadPNG?.());
    document.getElementById('btn-svg').addEventListener('click',    () => this.#cb.onDownloadSVG?.());

    this.#container.querySelectorAll('.speed-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        this.#container.querySelectorAll('.speed-pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        AppState.speed = parseFloat(pill.dataset.speed);
        this.#cb.onSpeedChange?.(AppState.speed);
      });
    });

    document.getElementById('agent-count').addEventListener('change', (e) => {
      AppState.agentCount = Math.max(1, parseInt(e.target.value, 10) || 50);
      this.#cb.onAgentCountChange?.(AppState.agentCount);
    });
  }

  /** Sync Play/Pause/Replay button label and style with current sim state. Call from redraw(). */
  updateSimState() {
    const btn = this.#container.querySelector('#btn-playpause');
    if (!btn) return;
    const status = AppState.simStatus;
    const LABELS = {
      idle:    '&#9654;&#160; Play',
      paused:  '&#9654;&#160; Resume',
      running: '&#9646;&#9646;&#160; Pause',
      done:    '&#8635;&#160; Replay',
    };
    btn.innerHTML = LABELS[status] ?? LABELS.idle;
    btn.className = `play-btn${status !== 'idle' ? ' ' + status : ''}`;
  }

  attachSpaceKey(onToggle) {
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.code === 'Space') { e.preventDefault(); onToggle(); }
      if (e.key === 'r' || e.key === 'R') this.#cb.onReset?.();
    });
  }
}
