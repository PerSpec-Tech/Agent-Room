import { AppState } from '../state/AppState.js';

export class StatsPanel {
  #el;

  constructor(el) {
    this.#el = el;
    this.render();
  }

  render() {
    const { elapsed, remaining, evacuated } = AppState.stats;
    const status = AppState.simStatus;
    this.#el.innerHTML = `
      <span class="stat"><span class="stat-label">Time</span>${elapsed.toFixed(1)}s</span>
      <span class="stat"><span class="stat-label">Remaining</span>${remaining}</span>
      <span class="stat"><span class="stat-label">Evacuated</span>${evacuated}</span>
      <span class="stat"><span class="stat-label">Status</span><span class="status-${status}">${status}</span></span>
    `;
  }
}
