import { AppState } from '../state/AppState.js';

export class StatsPanel {
  #el;

  constructor(el) {
    this.#el = el;
    this.render();
  }

  render() {
    const { elapsed, remaining, evacuated } = AppState.stats;
    const total  = AppState.totalAgents;
    const status = AppState.simStatus;

    if (AppState.completionTime !== null && remaining === 0 && evacuated > 0) {
      const rate = AppState.completionTime > 0
        ? (evacuated / AppState.completionTime).toFixed(1)
        : '—';
      this.#el.innerHTML = `
        <span class="stat"><span class="stat-label">Cleared in</span><span class="status-done">${AppState.completionTime.toFixed(1)}s</span></span>
        <span class="stat"><span class="stat-label">Agents</span>${evacuated}</span>
        <span class="stat"><span class="stat-label">Rate</span>${rate}/s</span>
        <span class="stat"><span class="stat-label">Status</span><span class="status-done">done</span></span>
      `;
      return;
    }

    const remainingLabel = total > 0 ? `${remaining}/${total}` : `${remaining}`;
    const rate = elapsed > 1 && evacuated > 0
      ? `${(evacuated / elapsed).toFixed(1)}/s`
      : '—';

    this.#el.innerHTML = `
      <span class="stat"><span class="stat-label">Time</span>${elapsed.toFixed(1)}s</span>
      <span class="stat"><span class="stat-label">Remaining</span>${remainingLabel}</span>
      <span class="stat"><span class="stat-label">Evacuated</span>${evacuated}</span>
      <span class="stat"><span class="stat-label">Rate</span>${rate}</span>
      <span class="stat"><span class="stat-label">Status</span><span class="status-${status}">${status}</span></span>
    `;
  }
}
