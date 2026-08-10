import { AppState } from './state/AppState.js';
import { Renderer }    from './canvas/Renderer.js';
import { GridEditor }  from './canvas/GridEditor.js';
import { Toolbar }     from './ui/Toolbar.js';
import { ControlPanel, GROUP_COLORS } from './ui/ControlPanel.js';
import { StatsPanel }  from './ui/StatsPanel.js';
import { HistoryPanel } from './ui/HistoryPanel.js';
import { ResultsPanel } from './ui/ResultsPanel.js';
import { SimSocket }   from './network/SimSocket.js';
import { initLandingAnim } from './ui/LandingAnim.js';
import {
  initCellSize,
  GRID_COLS, GRID_ROWS, CELL_SIZE, CELL, CELL_COLOR,
} from './config.js';

// Playback speed is fixed — the simulation always runs at 4×.
const SIM_SPEED = 4;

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
let results;  // ResultsPanel — created on first results entry

// ── Stage management ──────────────────────────────────────────────────────────
const STAGES = ['landing', 'draw', 'scenario', 'simulate', 'results'];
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
  } else if (stage === 'results') {
    enterResults();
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
      onSubmit:          submitGrid,
      onAnalyse:         runAnalyse,
      onScenarioChange:  redraw,   // preset applied — no LLM round trip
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
  // Playback rate is locked to SIM_SPEED; the response carries no speed field.
  // Group kinematics (desired_speed / tau / radius) ride along in res.groups
  // and are passed straight through to /api/grid.
  controls.updateScenario();
  redraw();
}

async function submitGrid() {
  try {
    renderer.clearRunData();
    resetLocalState();
    const data = await post('/api/grid', AppState.toJSON());
    await post('/api/sim/speed', { value: SIM_SPEED }).catch(() => {});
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
      renderer.clearRunData();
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
    renderer.clearRunData();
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
  const rb = document.getElementById('btn-results');
  if (rb) rb.hidden = false;
}

function autoSaveSimCard() {
  const meta = AppState.scenarioMeta;
  const name = meta
    ? `${meta.context ?? ''} ${meta.event ?? ''}`.trim() || 'Run'
    : 'Run';
  const label = `${name} · ${AppState.totalAgents} agents`;
  const thumb = renderer.getCanvasThumbnail?.() ?? null;
  historyPanel.addSimCard(label, AppState.grid.map(r => [...r]), thumb);
}

function restoreLayout(cells) {
  renderer.clearRunData();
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
//  STAGE: RESULTS
// ══════════════════════════════════════════════════════════════
function enterResults() {
  if (!results) {
    results = new ResultsPanel(document.getElementById('results-panel'), {
      onPins:   () => { renderer.setPins(results.pins); redraw(); },
      onExport: (data, basis, target) => exportReport(data, basis, target),
    });
  }
  initCellSize();
  renderer.resize();
  results.load();
  redraw();
}

document.getElementById('btn-results').addEventListener('click', () => setStage('results'));
document.getElementById('btn-back-sim').addEventListener('click', () => setStage('simulate'));
document.getElementById('btn-results-edit').addEventListener('click', () => {
  renderer.setPins([]);
  setStage('draw');
});

/** One-page findings summary, citing the code tables the criteria came from. */
function exportReport(data) {
  const s = data.summary;
  const c = data.code;
  const yn = (b) => (b ? 'PASS' : 'FAIL');
  const lines = [
    'AGENT-ROOM \u2014 EVACUATION SUMMARY',
    '',
    `Occupancy           ${c.occupancy.label} (Group ${c.occupancy.group})`,
    `Enclosed floor      ${c.occupancy.areaM2} m\u00b2`,
    `Code occupant load  ${c.occupancy.occupants}  (${c.occupancy.areaM2} \u00f7 ${c.occupancy.factorM2} m\u00b2/person, ${c.occupancy.basis} area)`,
    `Simulated occupants ${s.total}`,
    `Sprinklered         ${c.limits.sprinklered ? 'yes' : 'no'}`,
    '',
    'CODE COMPLIANCE  \u2014 NBCS 2026 Part F (Fire and Life Safety)',
    `  Travel distance   ${c.travelCheck.actualM} m vs limit ${c.travelCheck.limitM} m   ${yn(c.travelCheck.pass)}`,
    `                    Table 4. Common path of travel limit ${c.limits.commonPathLimitM} m (Note 1: 50% of travel distance).`,
    `                    Dead-end corridor limit ${c.limits.deadEndLimitM} m (clause 4.4.2.2(c)).`,
    `  Exit width        ${c.widthCheck.actualMm} mm vs required ${c.widthCheck.requiredMm} mm   ${yn(c.widthCheck.pass)}`,
    `                    Table 3: ${c.widthCheck.mmPerPerson} mm per person \u00d7 ${c.widthCheck.forOccupants} occupants.`,
    '',
    'EVACUATION TIME',
    `  Simulated         ${c.simulatedS} s`,
    `  Hand calculation  ${c.rset.rsetS} s  = pre-movement ${c.rset.preMovementS}s + max(walk ${c.rset.walkingS}s, flow ${c.rset.flowS}s)`,
    `                    Flow = N \u00f7 (${c.rset.specificFlow} persons/m/s \u00d7 ${c.rset.exitWidthM} m effective width).`,
    `                    Method: CFPA-E Guideline No 19:2023 F clause 5.3; Togawa (1955) flow relation.`,
    `  Pre-movement p90  ${(s.preMovement ?? 0).toFixed(1)} s`,
    `  Evacuated         ${s.evacuated}`,
    `  Could not fit     ${s.stranded}`,
    `  Unresolved        ${s.timedOut}`,
    `  Flow rate         ${s.rate.toFixed(2)} /s`,
    '',
    'PROBLEMS',
    ...(data.findings.length
      ? data.findings.map((f, i) => `  ${i + 1}. [${f.severity}] ${f.where} \u2014 ${f.facts.join(' \u00b7 ')}`)
      : ['  none found']),
    '',
    'RECOMMENDATIONS',
    ...(data.recommendations.length
      ? data.recommendations.map(r => `  \u00b7 ${r.detail} (${r.where})`)
      : ['  none']),
    '',
    'LIMITATIONS',
    '  This model covers occupant movement only. It does not model smoke, heat,',
    '  toxicity, crush or injury, stairs or multiple floors, or wayfinding error.',
    '  NBCS 2026 prescribes travel distance, occupant load and exit width; it sets',
    '  no maximum evacuation time. The time figures above are a calculation, not a',
    '  compliance criterion \u2014 judging them requires an ASET analysis, which this',
    '  tool does not perform. Results are for design comparison, not certification.',
  ];
  downloadBlob(lines.join('\n'), 'evacuation-summary.txt', 'text/plain');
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
  AppState.blocked        = [];
  renderer.setPins?.([]);
  const _rb = document.getElementById('btn-results');
  if (_rb) _rb.hidden = true;
  AppState.completionTime = null;
  AppState.stats          = { elapsed: 0, remaining: 0, evacuated: 0, stranded: 0 };
  _completeFired          = false;
}

function buildSVG() {
  const S = CELL_SIZE;
  const W = GRID_COLS * S;
  const H = GRID_ROWS * S;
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
  const data = renderer.getTrailData();
  if (data) {
    const lw = Math.max(1, S * 0.085).toFixed(2);
    parts.push(`<g fill="none" stroke-width="${lw}" stroke-linecap="round" stroke-linejoin="round" opacity="${data.alpha.toFixed(2)}">`);
    for (const t of data.trails) {
      if (t.pts.length < 4) continue;
      const pts = [];
      for (let i = 0; i < t.pts.length; i += 2) {
        pts.push(`${(t.pts[i] * S + S / 2).toFixed(1)},${(t.pts[i+1] * S + S / 2).toFixed(1)}`);
      }
      const color = GROUP_COLORS[(t.g ?? 0) % GROUP_COLORS.length];
      parts.push(`<polyline points="${pts.join(' ')}" stroke="${color}"/>`);
    }
    parts.push('</g>');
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
