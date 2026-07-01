import { GROUP_COLORS } from './ControlPanel.js';

let _nextId = 0;

export class SimHistoryPanel {
  #container;
  #onRestore;
  #entries = [];  // [{ id, name, cells, thumb, ts, scenarioMeta, scenarioGroups }] newest first

  constructor(container, onRestore) {
    this.#container = container;
    this.#onRestore = onRestore;
    this.#render();
  }

  addRunCard(name, thumbDataURL, cells, scenarioMeta = null, scenarioGroups = null, runState = null) {
    const now = new Date();
    const ts  = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    this.#entries.unshift({
      id: _nextId++,
      name,
      cells: cells.map(row => [...row]),
      thumb: thumbDataURL,
      ts,
      scenarioMeta,
      scenarioGroups,
      runState,
    });
    this.#render();
  }

  #remove(id) {
    this.#entries = this.#entries.filter(e => e.id !== id);
    this.#render();
  }

  #restore(id) {
    const entry = this.#entries.find(e => e.id === id);
    if (entry) this.#onRestore(entry.cells.map(row => [...row]), entry.runState, entry.scenarioMeta, entry.scenarioGroups);
  }

  #render() {
    let html = `
      <div class="history-header">
        <p class="sidebar-label" style="margin:0">Sim History</p>
      </div>
    `;

    if (this.#entries.length === 0) {
      html += `<p class="history-empty">No runs yet.<br>Complete a simulation to save here.</p>`;
    }

    for (const entry of this.#entries) {
      const hasGroups = entry.scenarioGroups?.length > 0;
      const ctx = entry.scenarioMeta
        ? [entry.scenarioMeta.context, entry.scenarioMeta.event].filter(Boolean).join(' · ')
        : '';

      const groupBar = hasGroups
        ? `<div class="history-group-bar">${
            entry.scenarioGroups.map((g, i) =>
              `<div class="history-group-seg" style="flex:${g.fraction ?? 0};background:${GROUP_COLORS[i % GROUP_COLORS.length]}" title="${this.#esc(g.label)} ${Math.round((g.fraction ?? 0) * 100)}%"></div>`
            ).join('')
          }</div>`
        : '';

      const scenarioLine = ctx
        ? `<div class="history-scenario-ctx">${this.#esc(ctx)}</div>`
        : '';

      html += `
        <div class="history-card history-card--run" data-id="${entry.id}" title="Click to restore layout">
          <span class="history-run-badge">SIM</span>
          <img class="history-thumb" src="${entry.thumb}" draggable="false" alt="" />
          ${groupBar}
          ${scenarioLine}
          <div class="history-card-footer">
            <span class="history-card-name">${this.#esc(entry.name)}</span>
            <span class="history-card-ts">${entry.ts ?? ''}</span>
            <button class="history-delete-btn" data-id="${entry.id}" title="Delete">×</button>
          </div>
        </div>
      `;
    }

    this.#container.innerHTML = html;

    this.#container.querySelectorAll('.history-delete-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.#remove(parseInt(btn.dataset.id, 10));
      });
    });

    this.#container.querySelectorAll('.history-card').forEach(card => {
      card.addEventListener('click', () => this.#restore(parseInt(card.dataset.id, 10)));
    });
  }

  #esc(str) {
    return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}
