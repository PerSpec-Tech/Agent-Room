import { AppState } from './state/AppState.js';
import { Renderer } from './canvas/Renderer.js';
import { GridEditor } from './canvas/GridEditor.js';
import { Toolbar } from './ui/Toolbar.js';
import { ControlPanel } from './ui/ControlPanel.js';
import { StatsPanel } from './ui/StatsPanel.js';
import { HistoryPanel } from './ui/HistoryPanel.js';
import { SimHistoryPanel } from './ui/SimHistoryPanel.js';
import { SimSocket } from './network/SimSocket.js';
import { initCellSize, GRID_COLS, GRID_ROWS, CELL_SIZE, CELL, CELL_COLOR } from './config.js';

// Compute CELL_SIZE and GRID_COLS to fill the available canvas area.
// clearGrid() must follow so AppState.grid has the correct column count.
initCellSize();
AppState.clearGrid();

const canvas   = document.getElementById('sim-canvas');
const canvasArea = document.getElementById('canvas-area');
const renderer = new Renderer(canvas);
const stats    = new StatsPanel(document.getElementById('stats-panel'));

// Declare controls early so redraw() can reference it safely (WS may fire before assignment)
let controls;
let _prevSimStatus = 'idle';

// ── Redraw ────────────────────────────────────────────────────────────────────
function redraw() {
  renderer.draw();
  stats.render();
  controls?.updateSimState();
  updateCanvasGlow();
  updateWorkflow();

  // Auto-save a run card the moment simulation completes
  if (AppState.simStatus === 'done' && _prevSimStatus !== 'done') {
    _autoSaveRun();
  }
  _prevSimStatus = AppState.simStatus;
}

function _autoSaveRun() {
  const meta  = AppState.scenarioMeta;
  const parts = meta
    ? [meta.context, meta.event].filter(Boolean)
    : [];
  const label = parts.length
    ? `${parts.join(' ')} · ${AppState.totalAgents} agents`
    : `Run · ${AppState.totalAgents} agents`;
  const thumb = renderer.getHeatmapThumbnail();
  const runState = {
    heatmapState:   renderer.getHeatmapState(),
    completionTime: AppState.completionTime,
    stats:          { ...AppState.stats },
    totalAgents:    AppState.totalAgents,
  };
  simHistoryPanel.addRunCard(label, thumb, AppState.grid, meta, AppState.scenarioGroups, runState);
}

// ── Canvas glow ───────────────────────────────────────────────────────────────
function updateCanvasGlow() {
  canvasArea.classList.remove('sim-running', 'sim-paused', 'sim-done');
  const s = AppState.simStatus;
  if (s !== 'idle') canvasArea.classList.add(`sim-${s}`);
}

// ── Workflow indicator ────────────────────────────────────────────────────────
function updateWorkflow() {
  const s1 = document.getElementById('wf-step-1');
  const s2 = document.getElementById('wf-step-2');
  const s3 = document.getElementById('wf-step-3');
  if (!s1) return;
  const submitted = AppState.totalAgents > 0;
  const simActive = ['running', 'paused', 'done'].includes(AppState.simStatus);
  s1.className = `wf-step ${submitted ? 'done' : 'active'}`;
  s2.className = `wf-step ${simActive ? 'done' : submitted ? 'active' : ''}`;
  s3.className = `wf-step ${simActive ? 'active' : ''}`;
}

// ── History panels (right column) ────────────────────────────────────────────
function restoreGrid(cells) {
  renderer.clearHeatmapData();
  resetLocalState();
  AppState.clearGrid();
  for (let r = 0; r < GRID_ROWS && r < cells.length; r++) {
    for (let c = 0; c < GRID_COLS && c < (cells[r]?.length ?? 0); c++) {
      AppState.grid[r][c] = cells[r][c] ?? CELL.EMPTY;
    }
  }
  redraw();
}

const historyPanel = new HistoryPanel(
  document.getElementById('layout-panel'),
  restoreGrid,
);

const simHistoryPanel = new SimHistoryPanel(
  document.getElementById('sim-panel'),
  (cells, runState, scenarioMeta, scenarioGroups) => {
    // Restore heatmap buffers before touching AppState
    renderer.restoreHeatmapData(runState?.heatmapState ?? null);
    // Reset grid cells (use clearGrid for fresh grid array, then fill)
    AppState.clearGrid();
    for (let r = 0; r < GRID_ROWS && r < cells.length; r++) {
      for (let c = 0; c < GRID_COLS && c < (cells[r]?.length ?? 0); c++) {
        AppState.grid[r][c] = cells[r][c] ?? CELL.EMPTY;
      }
    }
    // Reinstate the done state so the completion banner and heatmap render
    AppState.simStatus      = 'done';
    AppState.agents         = [];
    AppState.completionTime = runState?.completionTime ?? null;
    AppState.stats          = runState?.stats ? { ...runState.stats } : { elapsed: 0, remaining: 0, evacuated: 0 };
    AppState.totalAgents    = runState?.totalAgents ?? 0;
    AppState.scenarioMeta   = scenarioMeta ?? null;
    AppState.scenarioGroups = scenarioGroups ?? null;
    _prevSimStatus          = 'done';   // prevent re-triggering auto-save
    redraw();
  },
);

document.getElementById('layout-panel').addEventListener('history:save-request', () => {
  historyPanel.beginSave(AppState.grid, AppState.scenarioMeta, AppState.scenarioGroups);
});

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
  _prevSimStatus          = 'idle';
}

// ── SVG builder ───────────────────────────────────────────────────────────────
function buildSVG() {
  const S  = CELL_SIZE;
  const W  = GRID_COLS * S;
  const H  = GRID_ROWS * S;
  const accumData = renderer.getAccumData();

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
    `<rect width="${W}" height="${H}" fill="${CELL_COLOR[CELL.EMPTY]}"/>`,
  ];

  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const type = AppState.grid[r][c];
      if (type === CELL.EMPTY) continue;
      const fill = CELL_COLOR[type] ?? CELL_COLOR[CELL.EMPTY];
      parts.push(`<rect x="${c * S}" y="${r * S}" width="${S}" height="${S}" fill="${fill}"/>`);
    }
  }

  if (accumData && accumData.max > 0) {
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const idx = r * GRID_COLS + c;
        const d   = accumData.buf[idx];
        if (d === 0) continue;
        const t     = Math.sqrt(d / accumData.max);
        const hue   = Math.round(55 * (1 - t));
        const alpha = (0.22 + t * 0.68).toFixed(2);
        parts.push(`<rect x="${c * S}" y="${r * S}" width="${S}" height="${S}" fill="hsl(${hue},100%,48%)" opacity="${alpha}"/>`);
        // Speed-based choke-point border: high density AND slow average speed
        if (accumData.speedBuf && t > 0.35) {
          const avgSpeed = accumData.speedBuf[idx] / d;
          if (avgSpeed < 0.4) {
            const intensity = Math.min(1, (0.4 - avgSpeed) / 0.4);
            const ba = (0.4 + intensity * 0.55).toFixed(2);
            parts.push(`<rect x="${c * S + 0.75}" y="${r * S + 0.75}" width="${S - 1.5}" height="${S - 1.5}" fill="none" stroke="rgba(200,10,10,${ba})" stroke-width="1.5"/>`);
          }
        }
      }
    }
  }

  const { elapsed, evacuated } = AppState.stats;
  const rate  = elapsed > 0 ? (evacuated / elapsed).toFixed(1) : '—';
  const label = `${evacuated} agents · ${elapsed.toFixed(1)} s · ${rate}/s`;
  parts.push(`<rect x="4" y="4" width="${label.length * 6.5 + 20}" height="20" rx="3" fill="rgba(22,163,74,0.9)"/>`);
  parts.push(`<text x="14" y="17.5" font-family="system-ui,sans-serif" font-size="11" fill="white">${label}</text>`);

  parts.push('</svg>');
  return parts.join('\n');
}

function downloadBlob(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ── Control panel ─────────────────────────────────────────────────────────────
controls = new ControlPanel(document.getElementById('controls'), {
  async onPlay() {
    try {
      await post('/api/sim/start');
      AppState.simStatus = 'running';
      redraw();
    } catch (_) {}
  },

  async onPause() {
    try {
      await post('/api/sim/pause');
      AppState.simStatus = 'paused';
      redraw();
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

  async onReplay() {
    try {
      await post('/api/sim/reset');
      renderer.clearHeatmapData();
      resetLocalState();
      redraw();
      await post('/api/sim/start');
      AppState.simStatus = 'running';
      redraw();
    } catch (_) {}
  },

  onClear() {
    renderer.clearHeatmapData();
    AppState.clearGrid();
    redraw();
  },

  async onAnalyse(description) {
    try {
      const data = await post('/api/scenario/parse', { description });
      AppState.scenarioGroups = data.groups;
      AppState.scenarioMeta   = {
        context:        data.context,
        event:          data.event,
        panic_level:    data.panic_level,
        interpretation: data.interpretation,
      };
      if (typeof data.suggested_agents === 'number') {
        AppState.agentCount = data.suggested_agents;
      }
      if (typeof data.suggested_speed === 'number') {
        AppState.speed = data.suggested_speed;
        post('/api/sim/speed', { value: data.suggested_speed }).catch(() => {});
      }
      controls.updateScenario();
    } catch (_) {}
  },

  async onSubmit() {
    try {
      renderer.clearHeatmapData();
      const payload = AppState.toJSON();
      if (AppState.scenarioGroups?.length) payload.groups = AppState.scenarioGroups;
      const data = await post('/api/grid', payload);
      AppState.totalAgents  = data.agents;
      AppState.simStatus    = 'idle';
      AppState.completionTime = null;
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

  onDownloadPNG() {
    renderer.exportPNG('simulation.png');
  },

  onDownloadSVG() {
    downloadBlob(buildSVG(), 'simulation.svg', 'image/svg+xml');
  },
});

controls.attachSpaceKey(() => {
  if (AppState.simStatus === 'running') {
    post('/api/sim/pause').then(() => {
      AppState.simStatus = 'paused';
      redraw();
    }).catch(() => {});
  } else {
    post('/api/sim/start').then(() => {
      AppState.simStatus = 'running';
      redraw();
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
