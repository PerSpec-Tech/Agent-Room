export let   GRID_COLS   = 40;
export let   GRID_ROWS   = 30;
export let   CELL_SIZE   = 20;
export const CELL_METERS = 0.5;   // real-world size of one cell (metres)
export let   RULER_SIZE  = 24;    // px ruler strip on top/left
export const CANVAS_PAD  = 32;    // px breathing room inside canvas-area

let _dimensionsSet  = false;

/**
 * Compute CELL_SIZE and (on first call) GRID_COLS to fill the draw canvas.
 * Called at boot and on window resize.
 */
export function initCellSize() {
  const headerH = 48;
  const bottomH = document.body.dataset.stage === 'scenario' ? 0 : 52;
  const sideW   = document.body.dataset.stage === 'simulate' ? 224
                : document.body.dataset.stage === 'scenario' ? 400
                : 0;
  const availW  = window.innerWidth  - sideW   - CANVAS_PAD * 2;
  const availH  = window.innerHeight - headerH - bottomH - CANVAS_PAD * 2;

  if (!_dimensionsSet) {
    CELL_SIZE = Math.max(12, Math.floor((availH - RULER_SIZE) / GRID_ROWS));
    GRID_COLS = Math.max(20, Math.floor((availW - RULER_SIZE) / CELL_SIZE));
    _dimensionsSet = true;
  } else {
    CELL_SIZE = Math.max(8, Math.floor(Math.min(
      (availW - RULER_SIZE) / GRID_COLS,
      (availH - RULER_SIZE) / GRID_ROWS,
    )));
  }
}

export const CELL = Object.freeze({ EMPTY: 0, WALL: 1, EXIT: 2, OBSTACLE: 3, SPAWN: 4 });

export const CELL_COLOR = Object.freeze({
  0: '#f0ede8',
  1: '#2a2a2a',
  2: '#16a34a',
  3: '#6b7280',
  4: '#3b82f6',
});

export const TOOL_TO_CELL = Object.freeze({
  wall:     1,
  exit:     2,
  obstacle: 3,
  agent:    4,
  eraser:   0,
});
