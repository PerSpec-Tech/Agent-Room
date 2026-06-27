import { AppState } from '../state/AppState.js';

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
      <p class="sidebar-label">Simulation</p>
      <div class="btn-row">
        <button id="btn-play"  class="ctrl-btn" title="Play (Space)">&#9654;</button>
        <button id="btn-pause" class="ctrl-btn" title="Pause (Space)">&#9646;&#9646;</button>
        <button id="btn-reset" class="ctrl-btn" title="Reset (R)">&#8635;</button>
      </div>
      <label class="ctrl-label">Speed
        <input id="speed-slider" type="range" min="0.25" max="4" step="0.25" value="1" />
        <span id="speed-val">1×</span>
      </label>
      <label class="ctrl-label">Agents
        <input id="agent-count" type="number" min="1" max="500" value="${AppState.agentCount}" />
      </label>
      <hr class="ctrl-divider" />
      <button id="btn-submit" class="ctrl-btn primary">Submit Scenario</button>
      <button id="btn-clear"  class="ctrl-btn danger">Clear</button>
      <hr class="ctrl-divider" />
      <p class="sidebar-label">Export</p>
      <div class="btn-row">
        <button id="btn-png" class="ctrl-btn" title="Download canvas as PNG">&#8659; PNG</button>
        <button id="btn-svg" class="ctrl-btn" title="Download heatmap as SVG">&#8659; SVG</button>
      </div>
    `;

    document.getElementById('btn-play').addEventListener('click',  () => this.#cb.onPlay?.());
    document.getElementById('btn-pause').addEventListener('click', () => this.#cb.onPause?.());
    document.getElementById('btn-reset').addEventListener('click', () => this.#cb.onReset?.());
    document.getElementById('btn-submit').addEventListener('click',() => this.#cb.onSubmit?.());
    document.getElementById('btn-clear').addEventListener('click', () => this.#cb.onClear?.());
    document.getElementById('btn-png').addEventListener('click',   () => this.#cb.onDownloadPNG?.());
    document.getElementById('btn-svg').addEventListener('click',   () => this.#cb.onDownloadSVG?.());

    const slider   = document.getElementById('speed-slider');
    const speedVal = document.getElementById('speed-val');
    slider.addEventListener('input', () => {
      speedVal.textContent = `${slider.value}×`;
      AppState.speed = parseFloat(slider.value);
      this.#cb.onSpeedChange?.(AppState.speed);
    });

    document.getElementById('agent-count').addEventListener('change', (e) => {
      AppState.agentCount = Math.max(1, parseInt(e.target.value, 10) || 50);
      this.#cb.onAgentCountChange?.(AppState.agentCount);
    });
  }

  attachSpaceKey(onToggle) {
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.code === 'Space') { e.preventDefault(); onToggle(); }
      if (e.key === 'r' || e.key === 'R') this.#cb.onReset?.();
    });
  }
}
