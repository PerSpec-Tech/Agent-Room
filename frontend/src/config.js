export const GRID_COLS = 40;
export const GRID_ROWS = 30;
export const CELL_SIZE = 20;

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
