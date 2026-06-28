import { GRID_ROWS } from '../config.js';
import { GROUP_COLORS } from './ControlPanel.js';

// Thumbnail colors must match CELL_COLOR in config.js
const THUMB_COLOR = {
  0: '#f0ede8',
  1: '#2a2a2a',
  2: '#16a34a',
  3: '#6b7280',
  4: '#3b82f6',
};

let _nextId = 0;

export class HistoryPanel {
  #container;
  #entries = [];    // [{ id, name, cells, thumb, ts, scenarioMeta, scenarioGroups }]  newest first
  #onRestore;       // (cells) => void
  #pendingSave = null;   // { cells } while name input is shown

  constructor(container, onRestore) {
    this.#container = container;
    this.#onRestore = onRestore;
    this.#render();
  }

  /**
   * Show the name-input row so the user can label and save the current layout.
   * Call this from main.js with a deep copy of AppState.grid.
   */
  beginSave(cells, scenarioMeta = null, scenarioGroups = null) {
    this.#pendingSave = {
      cells: cells.map(row => [...row]),
      scenarioMeta,
      scenarioGroups,
    };
    this.#render();
    // Auto-focus the name input on next frame (after DOM is written)
    requestAnimationFrame(() => {
      this.#container.querySelector('#history-name-input')?.focus();
    });
  }

  // ── Private ────────────────────────────────────────────────────────────────

  #makeThumbnail(cells) {
    const rows = cells.length;
    const cols = cells[0]?.length ?? 0;
    const S    = 2;   // 2 px per cell keeps the canvas tiny but readable
    const cvs  = document.createElement('canvas');
    cvs.width  = cols * S;
    cvs.height = rows * S;
    const ctx  = cvs.getContext('2d');

    ctx.fillStyle = THUMB_COLOR[0];
    ctx.fillRect(0, 0, cvs.width, cvs.height);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const type = cells[r]?.[c] ?? 0;
        if (type === 0) continue;
        ctx.fillStyle = THUMB_COLOR[type] ?? THUMB_COLOR[0];
        ctx.fillRect(c * S, r * S, S, S);
      }
    }
    return cvs.toDataURL('image/png');
  }

  #commit(name) {
    if (!this.#pendingSave) return;
    const thumb = this.#makeThumbnail(this.#pendingSave.cells);
    const now   = new Date();
    const ts    = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    this.#entries.unshift({
      id:             _nextId++,
      name:           name.trim() || `Layout ${_nextId}`,
      cells:          this.#pendingSave.cells,
      thumb,
      ts,
      scenarioMeta:   this.#pendingSave.scenarioMeta,
      scenarioGroups: this.#pendingSave.scenarioGroups,
    });
    this.#pendingSave = null;
    this.#render();
  }

  #cancelSave() {
    this.#pendingSave = null;
    this.#render();
  }

  #remove(id) {
    this.#entries = this.#entries.filter(e => e.id !== id);
    this.#render();
  }

  #restore(id) {
    const entry = this.#entries.find(e => e.id === id);
    if (entry) this.#onRestore(entry.cells.map(row => [...row]));
  }

  #render() {
    const pending = this.#pendingSave;

    let html = `
      <div class="history-header">
        <p class="sidebar-label" style="margin:0">Saved Layouts</p>
        <button class="history-save-btn-top" id="history-save-top" title="Save current layout">+ Save</button>
      </div>
    `;

    if (pending) {
      html += `
        <div class="history-save-row">
          <input id="history-name-input" class="history-name-input"
                 type="text" placeholder="Name this layout…" maxlength="30" />
          <button class="history-confirm-btn" id="history-confirm" title="Confirm">✓</button>
          <button class="history-cancel-btn"  id="history-cancel"  title="Cancel">✕</button>
        </div>
      `;
    }

    if (this.#entries.length === 0 && !pending) {
      html += `<p class="history-empty">No saved layouts yet.<br>Click <strong>+ Save</strong> to add one.</p>`;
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
        <div class="history-card" data-id="${entry.id}" title="Click to restore layout">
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

    // "+ Save" button
    this.#container.querySelector('#history-save-top')
      ?.addEventListener('click', () => {
        // Dispatch a custom event so main.js can pass the current grid
        this.#container.dispatchEvent(new CustomEvent('history:save-request', { bubbles: true }));
      });

    // Name input row
    if (pending) {
      const input   = this.#container.querySelector('#history-name-input');
      const confirm = this.#container.querySelector('#history-confirm');
      const cancel  = this.#container.querySelector('#history-cancel');

      const doCommit = () => this.#commit(input.value);
      confirm.addEventListener('click', doCommit);
      cancel.addEventListener('click', () => this.#cancelSave());
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter')  { e.preventDefault(); doCommit(); }
        if (e.key === 'Escape') this.#cancelSave();
      });
    }

    // Delete buttons (stop propagation so card click doesn't fire)
    this.#container.querySelectorAll('.history-delete-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.#remove(parseInt(btn.dataset.id, 10));
      });
    });

    // Restore on card click
    this.#container.querySelectorAll('.history-card').forEach(card => {
      card.addEventListener('click', () => this.#restore(parseInt(card.dataset.id, 10)));
    });
  }

  // Minimal HTML-entity escape so names with < > & don't break the markup
  #esc(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}
