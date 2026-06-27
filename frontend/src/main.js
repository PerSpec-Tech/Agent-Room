import { AppState } from './state/AppState.js';
import { Renderer } from './canvas/Renderer.js';
import { GridEditor } from './canvas/GridEditor.js';
import { Toolbar } from './ui/Toolbar.js';
import { ControlPanel } from './ui/ControlPanel.js';
import { StatsPanel } from './ui/StatsPanel.js';
import { SimSocket } from './network/SimSocket.js';
import { initCellSize } from './config.js';

// Compute CELL_SIZE and GRID_COLS to fill the available canvas area.
// clearGrid() must follow so AppState.grid has the correct column count.
initCellSize();
AppState.clearGrid();

const canvas   = document.getElementById('sim-canvas');
const renderer = new Renderer(canvas);
const stats    = new StatsPanel(document.getElementById('stats-panel'));

function redraw() {
  renderer.draw();
  stats.render();
}

// ── WebSocket ─────────────────────────────────────────────────────────────────
const socket = new SimSocket(redraw);
socket.connect();

// ── Toolbar ───────────────────────────────────────────────────────────────────
new Toolbar(document.getElementById('toolbar'), () => {});

// ── Helpers ───────────────────────────────────────────────────────────────────
async function post(path, body = null) {
  const opts = { method: 'POST' };
  if (body !== null) {
    opts.headers = { 'Content-Type': 'application/json' };
    opts.body    = JSON.stringify(body);
  }
  const res = await fetch(path, opts);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Server error' }));
    alert(err.detail || 'Request failed');
    throw new Error(err.detail);
  }
  return res.json();
}

function resetLocalState() {
  AppState.simStatus      = 'idle';
  AppState.agents         = [];
  AppState.completionTime = null;
  AppState.stats          = { elapsed: 0, remaining: 0, evacuated: 0 };
}

// ── Control panel ─────────────────────────────────────────────────────────────
const controls = new ControlPanel(document.getElementById('controls'), {
  async onPlay() {
    try {
      await post('/api/sim/start');
      AppState.simStatus = 'running';
      stats.render();
    } catch (_) {}
  },

  async onPause() {
    try {
      await post('/api/sim/pause');
      AppState.simStatus = 'paused';
      stats.render();
    } catch (_) {}
  },

  async onReset() {
    try {
      await post('/api/sim/reset');
      renderer.clearHeatmapData();
      resetLocalState();
      redraw();
    } catch (_) {}
  },

  onClear() {
    renderer.clearHeatmapData();
    AppState.clearGrid();
    redraw();
  },

  async onSubmit() {
    try {
      renderer.clearHeatmapData();
      const data = await post('/api/grid', AppState.toJSON());
      AppState.totalAgents  = data.agents;
      AppState.simStatus    = 'idle';
      AppState.completionTime = null;
      // Show agents at their initial positions without starting the sim.
      AppState.agents = data.snapshot?.agents ?? [];
      AppState.stats  = {
        elapsed:   data.snapshot?.elapsed   ?? 0,
        remaining: data.snapshot?.remaining ?? 0,
        evacuated: data.snapshot?.evacuated ?? 0,
      };
      redraw();
    } catch (_) {}
  },

  onSpeedChange(value) {
    post('/api/sim/speed', { value }).catch(() => {});
  },

  onRedraw() {
    redraw();
  },
});

controls.attachSpaceKey(() => {
  if (AppState.simStatus === 'running') {
    post('/api/sim/pause').then(() => {
      AppState.simStatus = 'paused';
      stats.render();
    }).catch(() => {});
  } else {
    post('/api/sim/start').then(() => {
      AppState.simStatus = 'running';
      stats.render();
    }).catch(() => {});
  }
});

// ── Grid editor ───────────────────────────────────────────────────────────────
new GridEditor(canvas, redraw);

// ── Responsive resize ─────────────────────────────────────────────────────────
window.addEventListener('resize', () => {
  initCellSize();
  renderer.resize();
  redraw();
});

redraw();
