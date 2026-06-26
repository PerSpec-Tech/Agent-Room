// Single source of truth for the application.
// grid: 2D array of cell types (EMPTY=0, WALL=1, EXIT=2, OBSTACLE=3)
// activeTool: 'wall' | 'exit' | 'obstacle' | 'eraser' | 'agent'
// simStatus: 'idle' | 'running' | 'paused'
// agents: array of {id, x, y, vx, vy} received from backend
// stats: {elapsed, remaining, evacuated}

export const AppState = {
  grid: [],
  activeTool: 'wall',
  simStatus: 'idle',
  agents: [],
  stats: { elapsed: 0, remaining: 0, evacuated: 0 },
};
