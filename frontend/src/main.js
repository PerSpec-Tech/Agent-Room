import { AppState } from './state/AppState.js';
import { Renderer }    from './canvas/Renderer.js';
import { GridEditor }  from './canvas/GridEditor.js';
import { Toolbar }     from './ui/Toolbar.js';
import { ControlPanel } from './ui/ControlPanel.js';
import { StatsPanel }  from './ui/StatsPanel.js';
import { HistoryPanel } from './ui/HistoryPanel.js';
import { SimSocket } from './network/SimSocket.js';
import { initCellSize, GRID_COLS, GRID_ROWS, CELL_SIZE, CELL, CELL_COLOR } from './config.js';

// ── Boot sequence ─────────────────────────────────────────────────────────────
initCellSize();
AppState.clearGrid();

// ── Core objects ──────────────────────────────────────────────────────────────
const canvas    = document.getElementById('sim-canvas');
const canvasArea = document.getElementById('canvas-area');
const renderer = new Renderer(canvas);
const stats    = new StatsPanel(document.getElementById('stats-panel'));

// Declare controls early so redraw() can reference it safely (WS may fire before assignment)
let controls;

// ── Redraw ────────────────────────────────────────────────────────────────────
function redraw() {
  renderer.draw();
  stats.render();
  updateCrumb();
  updateCanvasGlow();
  updateWorkflow();
}

// ── Canvas glow ───────────────────────────────────────────────────────────────
function updateCanvasGlow() {
  canvasArea.classList.remove('sim-running', 'sim-paused', 'sim-done');
  const s = AppState.simStatus;
  if (s !== 'idle' && currentStage === 'simulate') {
    canvasArea.classList.add(`sim-${s}`);
  }
}

// ── Empty state ───────────────────────────────────────────────────────────────
function hasAnyCell() {
  return AppState.grid.some(row => row.some(c => c !== CELL.EMPTY));
}

function updateEmptyState() {
  const el = document.getElementById('empty-state');
  if (!el) return;
  el.classList.toggle('hidden', hasAnyCell());
}

// ── Continue button gating (needs at least one exit) ─────────────────────────
function hasExit() {
  return AppState.grid.some(row => row.some(c => c === CELL.EXIT));
}

function updateContinueBtn() {
  const btn = document.getElementById('btn-continue');
  if (!btn) return;
  const ok = hasExit();
  btn.disabled = !ok;
  btn.title = ok ? '' : 'Place at least one exit (key 2) to continue';
}

// ══════════════════════════════════════════════════════════════
//  STAGE: LANDING
// ══════════════════════════════════════════════════════════════
const landingAnim = initLandingAnim(document.getElementById('landing-canvas'));

document.getElementById('btn-begin').addEventListener('click', () => {
  const el = document.getElementById('landing');
  el.classList.add('hiding');
  setTimeout(() => { el.style.display = 'none'; setStage('draw'); }, 480);
  landingAnim.stop();
});

document.getElementById('btn-landing-dxf').addEventListener('click', () => {
  showToast('DXF import coming soon');
});

// ══════════════════════════════════════════════════════════════
//  STAGE: DRAW
// ══════════════════════════════════════════════════════════════
function enterDraw() {
  // Lazily create GridEditor and Toolbar (canvas must be visible first)
  if (!editor) {
    editor = new GridEditor(canvas, redraw);
  }
  if (!toolbar) {
    toolbar = new Toolbar(document.getElementById('draw-toolbar'), redraw);
  }
  // Resize canvas for current grid dimensions
  initCellSize();
  renderer.resize();
  redraw();

  // Speed pills (reused across stages)
  renderSpeedPills();
}

// Back button: draw ← scenario
document.getElementById('btn-back').addEventListener('click', () => {
  if (currentStage === 'scenario') setStage('draw');
  else if (currentStage === 'simulate') setStage('draw');
});

// Save layout
document.getElementById('btn-save-layout').addEventListener('click', () => {
  historyPanel.beginSave(AppState.grid.map(row => [...row]));
  // Panel is only visible in simulate; open a mini inline save in draw
  showToast('Go to Simulate view to save layouts in the history panel');
});

// Continue → scenario
document.getElementById('btn-continue').addEventListener('click', () => {
  if (!hasExit()) return;
  setStage('scenario');
});

// Compare variants (stub — Phase 2 backend work)
document.getElementById('btn-goto-compare').addEventListener('click', () => {
  showToast('Compare mode coming soon — finish Phase 2 backend slot routing first');
});

// ══════════════════════════════════════════════════════════════
//  STAGE: SCENARIO
// ══════════════════════════════════════════════════════════════
function enterScenario() {
  // Snapshot canvas as static preview is handled by CSS filter — no extra work needed.
  if (!controls) {
    controls = new ControlPanel(document.getElementById('scenario-panel'), {
      onSubmit:      submitGrid,
      onAnalyse:     runAnalyse,
      onSpeedChange: (v) => post('/api/sim/speed', { value: v }).catch(() => {}),
    });
  } else {
    controls.refresh();
  }
  redraw();
}

async function runAnalyse(desc) {
  const res = await post('/api/scenario/parse', { description: desc });
  AppState.scenarioGroups = res.groups ?? [];
  AppState.scenarioMeta   = { context: res.context, event: res.event, panic_level: res.panic_level, interpretation: res.interpretation };
  AppState.agentCount     = res.suggested_agents ?? AppState.agentCount;
  AppState.speed          = res.suggested_speed  ?? AppState.speed;
  await post('/api/sim/speed', { value: AppState.speed }).catch(() => {});
  controls.updateScenario();
  redraw();
}

async function submitGrid() {
  try {
    renderer.clearHeatmapData();
    resetLocalState();
    const data = await post('/api/grid', AppState.toJSON());
    AppState.totalAgents    = data.agents;
    AppState.agents         = data.snapshot?.agents ?? [];
    AppState.stats = {
      elapsed:   data.snapshot?.elapsed   ?? 0,
      remaining: data.snapshot?.remaining ?? 0,
      evacuated: data.snapshot?.evacuated ?? 0,
    };
    setStage('simulate');
    redraw();
  } catch (_) {}
}

// ══════════════════════════════════════════════════════════════
//  STAGE: SIMULATE
// ══════════════════════════════════════════════════════════════
function enterSimulate() {
  socket.connect();
  updatePlayBtn();
  renderer.resize();
  redraw();
}

function updatePlayBtn() {
  const btn = document.getElementById('btn-playpause');
  if (!btn) return;
  const LABELS = {
    idle:    '▶ Play',
    paused:  '▶ Resume',
    running: '⏸ Pause',
    done:    '↺ Replay',
  };
  btn.innerHTML = LABELS[AppState.simStatus] ?? LABELS.idle;
  btn.className = `btn-play${AppState.simStatus !== 'idle' ? ' ' + AppState.simStatus : ''}`;
}

// Play / Pause
document.getElementById('btn-playpause').addEventListener('click', async () => {
  const s = AppState.simStatus;
  try {
    if (s === 'running') {
      await post('/api/sim/pause');
      AppState.simStatus = 'paused';
    } else if (s === 'done') {
      await post('/api/sim/reset');
      renderer.clearHeatmapData();
      resetLocalState();
      await post('/api/sim/start');
      AppState.simStatus = 'running';
    } else {
      await post('/api/sim/start');
      AppState.simStatus = 'running';
    }
    redraw();
  } catch (_) {}
});

// Reset
document.getElementById('btn-reset').addEventListener('click', async () => {
  try {
    await post('/api/sim/reset');
    renderer.clearHeatmapData();
    resetLocalState();
    redraw();
  } catch (_) {}
});

// Back to draw from simulate
document.getElementById('btn-back-draw').addEventListener('click', () => {
  setStage('draw');
});

// ── History panel (right column) ──────────────────────────────────────────────
const historyPanel = new HistoryPanel(
  document.getElementById('history-panel'),
  (cells) => {
    renderer.clearHeatmapData();
    resetLocalState();
    AppState.clearGrid();
    for (let r = 0; r < GRID_ROWS && r < cells.length; r++) {
      for (let c = 0; c < GRID_COLS && c < (cells[r]?.length ?? 0); c++) {
        AppState.grid[r][c] = cells[r][c] ?? CELL.EMPTY;
      }
    }
    redraw();
  },
);

document.getElementById('history-panel').addEventListener('history:save-request', () => {
  historyPanel.beginSave(AppState.grid);
});

// ── WebSocket ─────────────────────────────────────────────────────────────────
const socket = new SimSocket(redraw);
socket.connect();

// ── Toolbar ───────────────────────────────────────────────────────────────────
new Toolbar(document.getElementById('toolbar'), () => {});

// ══════════════════════════════════════════════════════════════
//  HELPERS
// ══════════════════════════════════════════════════════════════
async function post(path, body = null) {
  const opts = { method: 'POST' };
  if (body !== null) {
    opts.headers = { 'Content-Type': 'application/json' };
    opts.body    = JSON.stringify(body);
  }
  const res = await fetch(path, opts);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Server error' }));
    const msg = err.detail || 'Request failed';
    showToast(`Error: ${msg}`);
    throw new Error(msg);
  }
  return res.json();
}

function resetLocalState() {
  AppState.simStatus      = 'idle';
  AppState.agents         = [];
  AppState.completionTime = null;
  AppState.stats          = { elapsed: 0, remaining: 0, evacuated: 0 };
}

function buildSVG() {
  const S = CELL_SIZE;
  const W = GRID_COLS * S;
  const H = GRID_ROWS * S;
  const acc = renderer.getAccumData();
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
    `<rect width="${W}" height="${H}" fill="${CELL_COLOR[CELL.EMPTY]}"/>`,
  ];
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const type = AppState.grid[r][c];
      if (type === CELL.EMPTY) continue;
      parts.push(`<rect x="${c*S}" y="${r*S}" width="${S}" height="${S}" fill="${CELL_COLOR[type] ?? CELL_COLOR[CELL.EMPTY]}"/>`);
    }
  }
  if (acc && acc.max > 0) {
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const d = acc.buf[r * GRID_COLS + c];
        if (!d) continue;
        const t     = Math.sqrt(d / acc.max);
        const hue   = Math.round(55 * (1 - t));
        const alpha = (0.22 + t * 0.68).toFixed(2);
        parts.push(`<rect x="${c*S}" y="${r*S}" width="${S}" height="${S}" fill="hsl(${hue},100%,48%)" opacity="${alpha}"/>`);
      }
    }
  }
  parts.push('</svg>');
  return parts.join('\n');
}

function downloadBlob(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = filename; a.click();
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

  async onSubmit() {
    try {
      renderer.clearHeatmapData();
      const data = await post('/api/grid', AppState.toJSON());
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

// ══════════════════════════════════════════════════════════════
//  HISTORY PANEL SAVE HOOK
// ══════════════════════════════════════════════════════════════
document.getElementById('history-panel').addEventListener('history:save-request', () => {
  historyPanel.beginSave(AppState.grid.map(row => [...row]));
});

// ══════════════════════════════════════════════════════════════
//  INITIAL RENDER (landing visible, app transparent — just init)
// ══════════════════════════════════════════════════════════════
renderer.resize();
redraw();
