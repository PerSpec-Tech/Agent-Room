import { CELL_SIZE, RULER_SIZE, CELL_METERS, GRID_ROWS, GRID_COLS, TOOL_TO_CELL } from '../config.js';
import { AppState } from '../state/AppState.js';

export class GridEditor {
  #canvas;
  #onPaint;
  #painting   = false;
  #paintStart = null;   // { row, col } at mousedown
  #shiftLine  = null;   // { row, col, axis: 'h'|'v' } or null when shift painting
  #tooltip;

  constructor(canvas, onPaint) {
    this.#canvas  = canvas;
    this.#onPaint = onPaint;

    this.#tooltip = document.createElement('div');
    this.#tooltip.id = 'grid-tooltip';
    this.#tooltip.hidden = true;
    document.body.appendChild(this.#tooltip);

    this.#attach();
    this.#attachUndo();
  }

  // ── Coordinate helpers ────────────────────────────────────────────────────

  #pixelToCell(e) {
    const rect  = this.#canvas.getBoundingClientRect();
    const scaleX = this.#canvas.width  / rect.width;
    const scaleY = this.#canvas.height / rect.height;
    const px = (e.clientX - rect.left) * scaleX;
    const py = (e.clientY - rect.top)  * scaleY;
    const col = Math.floor((px - RULER_SIZE) / CELL_SIZE);
    const row = Math.floor((py - RULER_SIZE) / CELL_SIZE);
    return { row, col };
  }

  #inGrid(row, col) {
    return row >= 0 && row < GRID_ROWS && col >= 0 && col < GRID_COLS;
  }

  // ── Painting ──────────────────────────────────────────────────────────────

  #cellType(e) {
    return e.buttons === 2 ? 0 : (TOOL_TO_CELL[AppState.activeTool] ?? 0);
  }

  #paintCell(row, col, type) {
    if (!this.#inGrid(row, col)) return;
    AppState.setCell(row, col, type);
  }

  #paint(e) {
    const { row, col } = this.#pixelToCell(e);
    const type = this.#cellType(e);

    if (e.shiftKey && this.#paintStart) {
      // Straight-line mode: lock to dominant axis from start point
      const dr = Math.abs(row - this.#paintStart.row);
      const dc = Math.abs(col - this.#paintStart.col);
      const axis = dr >= dc ? 'v' : 'h';
      this.#shiftLine = { row, col, axis };

      if (axis === 'h') {
        // Horizontal — paint across the start row
        const minC = Math.min(col, this.#paintStart.col);
        const maxC = Math.max(col, this.#paintStart.col);
        for (let c = minC; c <= maxC; c++) this.#paintCell(this.#paintStart.row, c, type);
      } else {
        // Vertical — paint down the start col
        const minR = Math.min(row, this.#paintStart.row);
        const maxR = Math.max(row, this.#paintStart.row);
        for (let r = minR; r <= maxR; r++) this.#paintCell(r, this.#paintStart.col, type);
      }
    } else {
      this.#shiftLine = null;
      this.#paintCell(row, col, type);
    }

    this.#onPaint();
  }

  // ── Tooltip ───────────────────────────────────────────────────────────────

  #showTooltip(e, text) {
    this.#tooltip.textContent = text;
    this.#tooltip.style.left  = `${e.clientX + 14}px`;
    this.#tooltip.style.top   = `${e.clientY - 30}px`;
    this.#tooltip.hidden = false;
  }

  #hideTooltip() { this.#tooltip.hidden = true; }

  #updateTooltip(e, row, col) {
    if (!this.#inGrid(row, col)) { this.#hideTooltip(); return; }

    if (this.#painting && this.#paintStart) {
      if (e.shiftKey) {
        const dr = Math.abs(row - this.#paintStart.row);
        const dc = Math.abs(col - this.#paintStart.col);
        const axis = dr >= dc ? 'v' : 'h';
        const len  = (axis === 'h' ? (dc + 1) : (dr + 1)) * CELL_METERS;
        const dir  = axis === 'h' ? '→' : '↕';
        this.#showTooltip(e, `${dir} ${len.toFixed(1)} m  [straight line]`);
      } else {
        const dw = (Math.abs(col - this.#paintStart.col) + 1) * CELL_METERS;
        const dh = (Math.abs(row - this.#paintStart.row) + 1) * CELL_METERS;
        this.#showTooltip(e, `${dw.toFixed(1)} × ${dh.toFixed(1)} m`);
      }
    } else {
      const mx = (col * CELL_METERS).toFixed(1);
      const my = (row * CELL_METERS).toFixed(1);
      const shiftHint = e.shiftKey ? '  [hold Shift = straight line]' : '';
      this.#showTooltip(e, `${mx} m, ${my} m${shiftHint}`);
    }
  }

  // ── Event attachment ──────────────────────────────────────────────────────

  #attach() {
    this.#canvas.addEventListener('mousedown', (e) => {
      if (document.body.dataset.stage !== 'draw') return;
      e.preventDefault();
      this.#painting = true;
      const { row, col } = this.#pixelToCell(e);
      this.#paintStart = { row, col };
      // Save undo snapshot at start of each stroke
      AppState.pushUndo();
      this.#paint(e);
    });

    this.#canvas.addEventListener('mousemove', (e) => {
      if (document.body.dataset.stage !== 'draw') return;
      const { row, col } = this.#pixelToCell(e);
      this.#updateTooltip(e, row, col);

      if (this.#painting) {
        this.#paint(e);
      }

      // Hover preview
      if (this.#inGrid(row, col)) {
        const ct   = TOOL_TO_CELL[AppState.activeTool] ?? 0;
        const prev = AppState.hoverCell;
        if (!prev || prev.row !== row || prev.col !== col || prev.cellType !== ct) {
          AppState.hoverCell = { row, col, cellType: ct };
          if (!this.#painting) this.#onPaint();
        }
      } else if (AppState.hoverCell) {
        AppState.hoverCell = null;
        if (!this.#painting) this.#onPaint();
      }
    });

    this.#canvas.addEventListener('mouseup', () => {
      this.#painting   = false;
      this.#paintStart = null;
      this.#shiftLine  = null;
    });

    this.#canvas.addEventListener('mouseleave', () => {
      this.#painting   = false;
      this.#paintStart = null;
      this.#shiftLine  = null;
      this.#hideTooltip();
      if (AppState.hoverCell) {
        AppState.hoverCell = null;
        this.#onPaint();
      }
    });

    this.#canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ── Undo via Ctrl+Z ───────────────────────────────────────────────────────

  #attachUndo() {
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (document.body.dataset.stage !== 'draw') return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        if (AppState.popUndo()) this.#onPaint();
      }
    });
  }
}
