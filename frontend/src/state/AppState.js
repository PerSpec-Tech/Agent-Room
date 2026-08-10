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
  blocked: [],       // retired agents, frozen where they gave up
  agentCount: 50,
  speed: 4,          // fixed playback rate — no UI control
  alarm: 'voice_auto',   // warning system quality — scales pre-movement

  stats: { elapsed: 0, remaining: 0, evacuated: 0, stranded: 0, timedOut: 0,
           waiting: 0, preMovement: 0, phase: 'responding' },
  totalAgents: 0,
  completionTime: null,
  hoverCell: null,

  // Scenario
  scenarioGroups: null,
  scenarioMeta: null,
  scenarioDescription: '',

  // Undo stack (array of grid snapshots, newest last)
  _undoStack: [],

  setCell(row, col, type) {
    if (row < 0 || row >= GRID_ROWS || col < 0 || col >= GRID_COLS) return;
    this.grid[row][col] = type;
  },

  clearGrid() {
    this.grid           = makeEmptyGrid();
    this.agents         = [];
    this.stats          = { elapsed: 0, remaining: 0, evacuated: 0, stranded: 0, timedOut: 0,
                            waiting: 0, preMovement: 0, phase: 'responding' };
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

  /**
   * Count of enclosed floor cells — the walkable area agents actually spawn in.
   * Mirrors the backend's exterior flood-fill: walls, obstacles and exits are
   * all barriers, so anything reachable from the plan border is "outside".
   */
  enclosedFloorCells() {
    const rows = GRID_ROWS, cols = GRID_COLS;
    const isFloor = (r, c) => this.grid[r][c] === CELL.EMPTY;
    const outside = new Uint8Array(rows * cols);
    const queue = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (r === 0 || r === rows - 1 || c === 0 || c === cols - 1) {
          if (isFloor(r, c) && !outside[r * cols + c]) {
            outside[r * cols + c] = 1;
            queue.push(r, c);
          }
        }
      }
    }
    for (let i = 0; i < queue.length; i += 2) {
      const r = queue[i], c = queue[i + 1];
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        if (outside[nr * cols + nc] || !isFloor(nr, nc)) continue;
        outside[nr * cols + nc] = 1;
        queue.push(nr, nc);
      }
    }

    let n = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (isFloor(r, c) && !outside[r * cols + c]) n++;
      }
    }
    return n;
  },

  toJSON() {
    const base = {
      rows: GRID_ROWS, cols: GRID_COLS, cells: this.grid,
      agentCount: this.agentCount, alarm: this.alarm,
    };
    if (this.scenarioGroups?.length) base.groups = this.scenarioGroups;
    return base;
  },
};
