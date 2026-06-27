export let   GRID_COLS   = 40;     // recomputed on first load to fill the canvas width
export const GRID_ROWS   = 30;
export let   CELL_SIZE   = 20;     // recomputed on load and resize via initCellSize()
export const CELL_METERS = 0.5;    // real-world size of one cell (metres)
export const RULER_SIZE  = 24;     // px — ruler strip on top and left edges

let _dimensionsSet = false;

/**
 * On first call: derive CELL_SIZE from the available height and GRID_COLS from
 * the available width so the grid fills the entire canvas area.
 * On subsequent calls (window resize): refit CELL_SIZE to the current GRID_COLS
 * without changing column count (so the user's drawing is preserved).
 */
export function initCellSize() {
  const sw = document.getElementById('sidebar')?.offsetWidth  ?? 180;
  const hh = document.getElementById('header')?.offsetHeight  ?? 48;
  const availW = window.innerWidth  - sw;
  const availH = window.innerHeight - hh;

  if (!_dimensionsSet) {
    // Fill height first, then use as many columns as the width allows.
    CELL_SIZE = Math.max(12, Math.floor((availH - RULER_SIZE) / GRID_ROWS));
    GRID_COLS = Math.max(20, Math.floor((availW - RULER_SIZE) / CELL_SIZE));
    _dimensionsSet = true;
  } else {
    // Resize only: keep GRID_COLS fixed, scale CELL_SIZE to still fit both axes.
    CELL_SIZE = Math.max(12, Math.floor(Math.min(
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
  3: '#6b7280',   // grey — distinct from walls and floor, no heatmap clash
  4: '#3b82f6',
});

export const TOOL_TO_CELL = Object.freeze({
  wall:     1,
  exit:     2,
  obstacle: 3,
  agent:    4,
  eraser:   0,
});
