import { AppState } from './state/AppState.js';
import { Renderer }    from './canvas/Renderer.js';
import { GridEditor }  from './canvas/GridEditor.js';
import { Toolbar }     from './ui/Toolbar.js';
import { ControlPanel } from './ui/ControlPanel.js';
import { StatsPanel }  from './ui/StatsPanel.js';
import { HistoryPanel } from './ui/HistoryPanel.js';
import { SimSocket }   from './network/SimSocket.js';
import { initLandingAnim } from './ui/LandingAnim.js';
import {
  initCellSize,
  GRID_COLS, GRID_ROWS, CELL_SIZE, CELL, CELL_COLOR,
} from './config.js';

// ── Boot sequence ─────────────────────────────────────────────────────────────
initCellSize();
AppState.clearGrid();

// ── Core objects ──────────────────────────────────────────────────────────────
const canvas    = document.getElementById('sim-canvas');
const canvasArea = document.getElementById('canvas-area');
const renderer  = new Renderer(canvas);
const stats     = new StatsPanel(document.getElementById('header-stats'));
const socket    = new SimSocket(onFrame);
const historyPanel = new HistoryPanel(
  document.getElementById('history-panel'),
  (cells) => restoreLayout(cells),
);
let editor;   // created lazily on first draw stage entry
let toolbar;  // Toolbar pill — created on first draw stage entry
let controls; // ControlPanel — created on first scenario entry

// ── Stage management ──────────────────────────────────────────────────────────
const STAGES = ['landing', 'draw', 'scenario', 'simulate'];
let currentStage = 'landing';

function setStage(stage) {
  currentStage = stage;
  document.body.dataset.stage = stage;
  updateCrumb();
  updateCanvasGlow();

  if (stage === 'draw') {
    enterDraw();
  } else if (stage === 'scenario') {
    enterScenario();
  } else if (stage === 'simulate') {
    enterSimulate();
  }
}

// ── Breadcrumb ────────────────────────────────────────────────────────────────
const CRUMB_STEPS = [
  { key: 'draw',     label: 'Draw' },
  { key: 'scenario', label: 'Scenario' },
  { key: 'simulate', label: 'Simulate' },
];

let _lastCrumbKey = '';
function updateCrumb() {
  const nav = document.getElementById('stage-crumb');
  if (!nav) return;
  const submitted = AppState.totalAgents > 0;
  const simActive = ['running', 'paused', 'done'].includes(AppState.simStatus);
  const key = `${currentStage}-${submitted}-${simActive}`;
  if (key === _lastCrumbKey) return;
  _lastCrumbKey = key;

  const stateOf = (k) => {
    if (k === 'draw')     return submitted ? 'done' : (currentStage === 'draw'     ? 'active' : '');
    if (k === 'scenario') return simActive  ? 'done' : (currentStage === 'scenario' ? 'active' : '');
    if (k === 'simulate') return simActive  ? 'active' : '';
    return '';
  };

  nav.innerHTML = CRUMB_STEPS.map((s, i) => {
    const state = stateOf(s.key);
    const num   = state === 'done' ? '✓' : i + 1;
    return `
      ${i > 0 ? '<span class="crumb-arrow">→</span>' : ''}
      <span class="crumb-step ${state}">
        <span class="crumb-num">${num}</span>
        ${s.label}
      </span>`;
  }).join('');
}

// ── Toast ─────────────────────────────────────────────────────────────────────
let toastTimer;
function showToast(msg, duration = 2500) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}

// ── Redraw ────────────────────────────────────────────────────────────────────
function redraw() {
  renderer.draw();
  stats.render();
  updateCrumb();
  updateCanvasGlow();
  updateContinueBtn();
  updateEmptyState();
  controls?.updateSimState?.();
}

// ── Canvas glow ───────────────────────────────────────────────────────────────
let _lastGlowKey = '';
function updateCanvasGlow() {
  const s = AppState.simStatus;
  const key = `${currentStage}-${s}`;
  if (key === _lastGlowKey) return;
  _lastGlowKey = key;
  canvasArea.classList.remove('sim-running', 'sim-paused', 'sim-done');
  if (s !== 'idle' && currentStage === 'simulate') {
    canvasArea.classList.add(`sim-${s}`);
  }
}

// ── Empty state ───────────────────────────────────────────────────────────────
function hasAnyCell() {
  return AppState.grid.some(row => row.some(c => c !== CELL.EMPTY));
}

function updateEmptyState() {
  if (currentStage !== 'draw') return;
  const el = document.getElementById('empty-state');
  if (!el) return;
  el.classList.toggle('hidden', hasAnyCell());
}

// ── Continue button gating (needs at least one exit) ─────────────────────────
function hasExit() {
  return AppState.grid.some(row => row.some(c => c === CELL.EXIT));
}

function updateContinueBtn() {
  if (currentStage !== 'draw') return;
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

// PNG export
document.getElementById('btn-png').addEventListener('click', () => {
  renderer.exportPNG('simulation.png');
});

// SVG export
document.getElementById('btn-svg').addEventListener('click', () => {
  downloadBlob(buildSVG(), 'simulation.svg', 'image/svg+xml');
});

// ── Speed pills ───────────────────────────────────────────────
const SPEED_PRESETS = [
  { label: '¼×', value: 0.25 },
  { label: '½×', value: 0.5  },
  { label: '1×', value: 1    },
  { label: '2×', value: 2    },
  { label: '4×', value: 4    },
];

function renderSpeedPills() {
  const container = document.getElementById('speed-pills');
  if (!container) return;
  container.innerHTML = SPEED_PRESETS.map(p =>
    `<button class="speed-pill${AppState.speed === p.value ? ' active' : ''}" data-speed="${p.value}">${p.label}</button>`
  ).join('');
  container.querySelectorAll('.speed-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('.speed-pill').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      AppState.speed = parseFloat(btn.dataset.speed);
      post('/api/sim/speed', { value: AppState.speed }).catch(() => {});
    });
  });
}

// ── WebSocket frame handler ───────────────────────────────────
let _completeFired = false;

function onFrame() {
  redraw();
  updatePlayBtn();
  if (AppState.simStatus === 'done' && !_completeFired) {
    _completeFired = true;
    onSimComplete();
  }
}

function onSimComplete() {
  // Flash the elapsed time stat
  document.querySelectorAll('.stat-value').forEach(el => {
    el.classList.remove('pop');
    void el.offsetWidth; // reflow
    el.classList.add('pop');
  });
  // Auto-save sim card to history
  autoSaveSimCard();
}

function autoSaveSimCard() {
  const meta = AppState.scenarioMeta;
  const name = meta
    ? `${meta.context ?? ''} ${meta.event ?? ''}`.trim() || 'Run'
    : 'Run';
  const label = `${name} · ${AppState.totalAgents} agents`;
  const thumb = renderer.getHeatmapThumbnail?.() ?? null;
  historyPanel.addSimCard(label, AppState.grid.map(r => [...r]), thumb);
}

function restoreLayout(cells) {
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

// ══════════════════════════════════════════════════════════════
//  KEYBOARD SHORTCUTS
// ══════════════════════════════════════════════════════════════
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (currentStage !== 'simulate') return;

  if (e.code === 'Space') {
    e.preventDefault();
    document.getElementById('btn-playpause')?.click();
  }
  if (e.key === 'r' || e.key === 'R') {
    document.getElementById('btn-reset')?.click();
  }
});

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
  _completeFired          = false;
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

// ══════════════════════════════════════════════════════════════
//  RESPONSIVE RESIZE
// ══════════════════════════════════════════════════════════════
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
