export const GRID_COLS   = 40;
export const GRID_ROWS   = 30;
export let   CELL_SIZE   = 20;     // recomputed on load and resize via initCellSize()
export const CELL_METERS = 0.5;    // real-world size of one cell (metres)
export const RULER_SIZE  = 24;     // px — ruler strip on top and left edges

/** Compute CELL_SIZE so the grid fills the canvas area exactly. */
export function initCellSize() {
  const sw = document.getElementById('sidebar')?.offsetWidth  ?? 180;
  const hh = document.getElementById('header')?.offsetHeight  ?? 48;
  const availW = window.innerWidth  - sw;
  const availH = window.innerHeight - hh;
  CELL_SIZE = Math.max(12, Math.floor(Math.min(
    (availW - RULER_SIZE) / GRID_COLS,
    (availH - RULER_SIZE) / GRID_ROWS,
  )));
}

export const CELL = Object.freeze({ EMPTY: 0, WALL: 1, EXIT: 2, OBSTACLE: 3, SPAWN: 4 });

export const CELL_COLOR = Object.freeze({
  0: '#f0ede8',
  1: '#2a2a2a',
  2: '#16a34a',
  3: '#ea580c',
  4: '#3b82f6',
});

export const TOOL_TO_CELL = Object.freeze({
  wall:     1,
  exit:     2,
  obstacle: 3,
  agent:    4,
  eraser:   0,
});
