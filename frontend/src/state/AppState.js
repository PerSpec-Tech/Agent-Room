import { GRID_COLS, GRID_ROWS, CELL } from '../config.js';

function makeEmptyGrid() {
  return Array.from({ length: GRID_ROWS }, () => new Array(GRID_COLS).fill(CELL.EMPTY));
}

const MAX_UNDO = 25;

export const AppState = {
  grid: makeEmptyGrid(),
  activeTool: 'wall',
  simStatus: 'idle',
  agents: [],
  agentCount: 50,
  speed: 1,
  stats: { elapsed: 0, remaining: 0, evacuated: 0 },
  totalAgents: 0,
  completionTime: null,
  hoverCell: null,

  // Scenario
  scenarioGroups: null,
  scenarioMeta: null,
  scenarioDescription: '',

  // DXF
  dxfMeta: null,

  // Undo stack (array of grid snapshots, newest last)
  _undoStack: [],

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
    this._undoStack     = [];
  },

  /** Save current grid to undo stack (call before a destructive edit). */
  pushUndo() {
    this._undoStack.push(this.grid.map(row => [...row]));
    if (this._undoStack.length > MAX_UNDO) this._undoStack.shift();
  },

  /** Restore previous grid from undo stack. Returns true if successful. */
  popUndo() {
    if (!this._undoStack.length) return false;
    this.grid = this._undoStack.pop();
    return true;
  },

  toJSON() {
    const base = { rows: GRID_ROWS, cols: GRID_COLS, cells: this.grid, agentCount: this.agentCount };
    if (this.scenarioGroups?.length) base.groups = this.scenarioGroups;
    return base;
  },
};
