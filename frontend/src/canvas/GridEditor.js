import { CELL_SIZE, RULER_SIZE, CELL_METERS, GRID_ROWS, GRID_COLS, TOOL_TO_CELL } from '../config.js';
import { AppState } from '../state/AppState.js';

export class GridEditor {
  #canvas;
  #onPaint;
  #painting    = false;
  #paintStart  = null;   // { row, col } at mousedown — used for dimension readout
  #tooltip;

  constructor(canvas, onPaint) {
    this.#canvas  = canvas;
    this.#onPaint = onPaint;

    // Floating dimension tooltip
    this.#tooltip = document.createElement('div');
    this.#tooltip.id = 'grid-tooltip';
    this.#tooltip.hidden = true;
    document.body.appendChild(this.#tooltip);

    this.#attach();
  }

  // ── Pixel → cell coordinate ────────────────────────────────────────────────

  #pixelToCell(e) {
    const rect = this.#canvas.getBoundingClientRect();
    // Account for CSS scaling (if canvas CSS size ≠ canvas pixel size)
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

  // ── Painting ───────────────────────────────────────────────────────────────

  #paint(e) {
    const { row, col } = this.#pixelToCell(e);
    if (!this.#inGrid(row, col)) return;
    const cellType = e.buttons === 2 ? 0 : TOOL_TO_CELL[AppState.activeTool];
    AppState.setCell(row, col, cellType);
    this.#onPaint();
  }

  // ── Tooltip ────────────────────────────────────────────────────────────────

  #showTooltip(e, text) {
    this.#tooltip.textContent = text;
    this.#tooltip.style.left  = `${e.clientX + 14}px`;
    this.#tooltip.style.top   = `${e.clientY - 28}px`;
    this.#tooltip.hidden      = false;
  }

  #hideTooltip() {
    this.#tooltip.hidden = true;
  }

  #updateTooltip(e, row, col) {
    if (!this.#inGrid(row, col)) {
      this.#hideTooltip();
      return;
    }
    if (this.#painting && this.#paintStart) {
      // Show bounding-box dimensions of the current stroke
      const dw = (Math.abs(col - this.#paintStart.col) + 1) * CELL_METERS;
      const dh = (Math.abs(row - this.#paintStart.row) + 1) * CELL_METERS;
      this.#showTooltip(e, `${dw.toFixed(1)} × ${dh.toFixed(1)} m`);
    } else {
      // Show cursor position in metres from origin
      const mx = (col * CELL_METERS).toFixed(1);
      const my = (row * CELL_METERS).toFixed(1);
      this.#showTooltip(e, `${mx} m,  ${my} m`);
    }
  }

  // ── Event attachment ───────────────────────────────────────────────────────

  #attach() {
    this.#canvas.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.#painting = true;
      const { row, col } = this.#pixelToCell(e);
      this.#paintStart = { row, col };
      this.#paint(e);
    });

    this.#canvas.addEventListener('mousemove', (e) => {
      const { row, col } = this.#pixelToCell(e);
      this.#updateTooltip(e, row, col);
      if (this.#painting) {
        this.#paint(e);
      }
      // Update hover preview cell (triggers redraw only when cell changes)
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
    });

    this.#canvas.addEventListener('mouseleave', () => {
      this.#painting   = false;
      this.#paintStart = null;
      this.#hideTooltip();
      if (AppState.hoverCell) {
        AppState.hoverCell = null;
        this.#onPaint();
      }
    });

    this.#canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}
