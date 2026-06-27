import { GRID_COLS, GRID_ROWS, CELL } from '../config.js';

function makeEmptyGrid() {
  return Array.from({ length: GRID_ROWS }, () => new Array(GRID_COLS).fill(CELL.EMPTY));
}

export const AppState = {
  grid: makeEmptyGrid(),
  activeTool: 'wall',
  simStatus: 'idle',
  agents: [],
  agentCount: 50,
  speed: 1,
  stats: { elapsed: 0, remaining: 0, evacuated: 0 },
  totalAgents: 0,       // set when grid is submitted
  completionTime: null, // set (seconds) when all agents evacuate
  hoverCell: null,      // { row, col, cellType } or null — set by GridEditor for paint preview
  scenarioDescription: '',   // textarea content, preserved across redraws
  scenarioGroups: null,      // resolved LLM groups array or null (null = homogeneous)
  scenarioMeta: null,        // { context, event, panic_level, interpretation }

  setCell(row, col, type) {
    if (row < 0 || row >= GRID_ROWS || col < 0 || col >= GRID_COLS) return;
    this.grid[row][col] = type;
  },

  clearGrid() {
    this.grid           = makeEmptyGrid();
    this.agents         = [];
    this.stats          = { elapsed: 0, remaining: 0, evacuated: 0 };
    this.simStatus      = 'idle';
    this.totalAgents    = 0;
    this.completionTime = null;
  },

  toJSON() {
    return { rows: GRID_ROWS, cols: GRID_COLS, cells: this.grid, agentCount: this.agentCount };
  },
};
