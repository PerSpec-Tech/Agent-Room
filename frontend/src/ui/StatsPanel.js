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
        <span class="stat-dot done"></span>
        <span class="stat"><span class="stat-label">Cleared in</span><span class="stat-value status-done">${AppState.completionTime.toFixed(1)}s</span></span>
        <span class="stat"><span class="stat-label">Agents</span><span class="stat-value">${evacuated}</span></span>
        <span class="stat"><span class="stat-label">Rate</span><span class="stat-value">${rate}/s</span></span>
        <span class="stat"><span class="stat-label">Status</span><span class="status-done">done &#9733;</span></span>
      `;
      return;
    }

    const remainingLabel = total > 0 ? `${remaining}/${total}` : `${remaining}`;
    const rate = elapsed > 1 && evacuated > 0
      ? `${(evacuated / elapsed).toFixed(1)}/s`
      : '—';

    this.#el.innerHTML = `
      <span class="stat-dot ${status}"></span>
      <span class="stat"><span class="stat-label">Time</span><span class="stat-value">${elapsed.toFixed(1)}s</span></span>
      <span class="stat"><span class="stat-label">Remaining</span><span class="stat-value">${remainingLabel}</span></span>
      <span class="stat"><span class="stat-label">Evacuated</span><span class="stat-value">${evacuated}</span></span>
      <span class="stat"><span class="stat-label">Rate</span><span class="stat-value">${rate}</span></span>
      <span class="stat"><span class="stat-label">Status</span><span class="status-${status}">${status}</span></span>
    `;
  }
}
