import { AppState } from '../state/AppState.js';

export class StatsPanel {
  #el;

  constructor(el) {
    this.#el = el;
    this.render();
  }

  render() {
    const { elapsed, remaining, evacuated, stranded, timedOut } = AppState.stats;
    const total  = AppState.totalAgents;
    const status = AppState.simStatus;
    // "Stranded" = body too wide for any exit. "Blocked" = fits, never got out.
    const strandedStat = [
      stranded > 0 ? `<span class="stat" title="Body too wide to fit through any exit"><span class="stat-label">Stranded</span><span class="stat-value status-stranded">${stranded}</span></span>` : '',
      timedOut > 0 ? `<span class="stat" title="Made no headway for a long stretch and the run ended before they got out. A simulation limit, not a physical outcome — check the plan around them."><span class="stat-label">Unresolved</span><span class="stat-value status-stranded">${timedOut}</span></span>` : '',
    ].join('');

    if (AppState.completionTime !== null && remaining === 0 && (evacuated > 0 || stranded > 0 || timedOut > 0)) {
      const rate = AppState.completionTime > 0
        ? (evacuated / AppState.completionTime).toFixed(1)
        : '—';
      const pre = AppState.stats.preMovement ?? 0;
      const preStat = pre > 0
        ? `<span class="stat" title="90th-percentile pre-movement delay — reaction before travel"><span class="stat-label">Pre-move</span><span class="stat-value">${pre.toFixed(0)}s</span></span>`
        : '';
      this.#el.innerHTML = `
        <span class="stat-dot done"></span>
        <span class="stat"><span class="stat-label">Cleared in</span><span class="stat-value status-done">${AppState.completionTime.toFixed(1)}s</span></span>
        ${preStat}
        <span class="stat"><span class="stat-label">Evacuated</span><span class="stat-value">${evacuated}</span></span>
        ${strandedStat}
        <span class="stat"><span class="stat-label">Rate</span><span class="stat-value">${rate}/s</span></span>
        <span class="stat"><span class="stat-label">Status</span><span class="status-done">done &#9733;</span></span>
      `;
      return;
    }

    const remainingLabel = total > 0 ? `${remaining}/${total}` : `${remaining}`;
    const rate = elapsed > 1 && evacuated > 0
      ? `${(evacuated / elapsed).toFixed(1)}/s`
      : '—';

    // Pre-movement phase: while people are still reacting, "nothing happening"
    // is the correct behaviour and needs saying so it doesn't read as a stall.
    const { waiting, phase } = AppState.stats;
    const waitingStat = waiting > 0
      ? `<span class="stat" title="Occupants who have not yet reacted to the alarm"><span class="stat-label">Responding</span><span class="stat-value status-waiting">${waiting}</span></span>`
      : '';
    const phaseChip = status === 'running' || status === 'paused'
      ? `<span class="phase-chip phase-${phase}">${phase}</span>`
      : '';

    this.#el.innerHTML = `
      <span class="stat-dot ${status}"></span>
      ${phaseChip}
      <span class="stat"><span class="stat-label">Time</span><span class="stat-value">${elapsed.toFixed(1)}s</span></span>
      ${waitingStat}
      <span class="stat"><span class="stat-label">Remaining</span><span class="stat-value">${remainingLabel}</span></span>
      <span class="stat"><span class="stat-label">Evacuated</span><span class="stat-value">${evacuated}</span></span>
      ${strandedStat}
      <span class="stat"><span class="stat-label">Rate</span><span class="stat-value">${rate}</span></span>
      <span class="stat"><span class="stat-label">Status</span><span class="status-${status}">${status}</span></span>
    `;
  }
}
