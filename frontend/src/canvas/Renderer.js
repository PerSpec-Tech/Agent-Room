import { GRID_COLS, GRID_ROWS, CELL_SIZE, CELL_COLOR, CELL, RULER_SIZE, CELL_METERS } from '../config.js';
import { AppState } from '../state/AppState.js';

const O = RULER_SIZE;  // pixel offset — fixed regardless of CELL_SIZE

export class Renderer {
  #canvas;
  #ctx;
  #densityBuf = new Float32Array(GRID_ROWS * GRID_COLS);

  constructor(canvas) {
    this.#canvas = canvas;
    this.#ctx    = canvas.getContext('2d');
    this.resize();
  }

  /** Call after CELL_SIZE changes (window resize). */
  resize() {
    this.#canvas.width  = GRID_COLS * CELL_SIZE + O;
    this.#canvas.height = GRID_ROWS * CELL_SIZE + O;
  }

  draw() {
    this.#drawRuler();
    this.#drawCells();
    this.#drawGridLines();
    if (AppState.agents.length > 0) {
      if (AppState.showHeatmap) this.#drawDensityHeatmap();
      this.#drawAgents();
    }
    if (AppState.completionTime !== null && AppState.agents.length === 0 && AppState.stats.evacuated > 0) {
      this.#drawCompletionOverlay();
    }
  }

  // ── Ruler ──────────────────────────────────────────────────────────────────

  #drawRuler() {
    const ctx  = this.#ctx;
    const S    = CELL_SIZE;
    const CW   = GRID_COLS * S + O;
    const CH   = GRID_ROWS * S + O;
    const cpm  = 1 / CELL_METERS;           // cells per metre
    const totW = GRID_COLS * CELL_METERS;   // total metres horizontal
    const totH = GRID_ROWS * CELL_METERS;   // total metres vertical

    // Ruler backgrounds
    ctx.fillStyle = '#1a1d24';
    ctx.fillRect(0, 0, CW, O);   // top strip
    ctx.fillRect(0, 0, O, CH);   // left strip

    // Corner square
    ctx.fillStyle = '#16191f';
    ctx.fillRect(0, 0, O, O);

    // Unit label in corner
    ctx.font = '7px system-ui, sans-serif';
    ctx.fillStyle = '#4f566b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('m', O / 2, O / 2);

    // Separator lines
    ctx.strokeStyle = '#2e323a';
    ctx.lineWidth   = 1;
    ctx.beginPath();
    ctx.moveTo(O, 0); ctx.lineTo(O, CH);
    ctx.moveTo(0, O); ctx.lineTo(CW, O);
    ctx.stroke();

    // ─ Horizontal ruler ───────────────────────────────────────────────────
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    for (let m = 0; m <= totW; m++) {
      const x       = O + m * cpm * S;
      const isMajor = m % 5 === 0;
      ctx.strokeStyle = isMajor ? '#6b7280' : '#3d4350';
      ctx.lineWidth   = 0.5;
      ctx.beginPath();
      ctx.moveTo(x, O);
      ctx.lineTo(x, O - (isMajor ? 7 : 4));
      ctx.stroke();
      if (isMajor) {
        ctx.font      = '8px system-ui, sans-serif';
        ctx.fillStyle = '#6b7280';
        ctx.fillText(String(m), x, O / 2);
      }
    }

    // ─ Vertical ruler ─────────────────────────────────────────────────────
    for (let m = 0; m <= totH; m++) {
      const y       = O + m * cpm * S;
      const isMajor = m % 5 === 0;
      ctx.strokeStyle = isMajor ? '#6b7280' : '#3d4350';
      ctx.lineWidth   = 0.5;
      ctx.beginPath();
      ctx.moveTo(O, y);
      ctx.lineTo(O - (isMajor ? 7 : 4), y);
      ctx.stroke();
      if (isMajor) {
        ctx.save();
        ctx.translate(O / 2, y);
        ctx.rotate(-Math.PI / 2);
        ctx.font          = '8px system-ui, sans-serif';
        ctx.fillStyle     = '#6b7280';
        ctx.textAlign     = 'center';
        ctx.textBaseline  = 'middle';
        ctx.fillText(String(m), 0, 0);
        ctx.restore();
      }
    }
  }

  // ── Cells ──────────────────────────────────────────────────────────────────

  #drawCells() {
    const ctx  = this.#ctx;
    const S    = CELL_SIZE;
    const grid = AppState.grid;
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const type = grid[r][c];
        const x    = c * S + O;
        const y    = r * S + O;
        if (type === CELL.EXIT) {
          this.#drawExitCell(ctx, r, c, x, y, S);
        } else {
          ctx.fillStyle = CELL_COLOR[type];
          ctx.fillRect(x, y, S, S);
        }
      }
    }
  }

  // Exit rendered as an opening: floor colour + inward green glow + threshold line.
  #drawExitCell(ctx, r, c, x, y, S) {
    const grid     = AppState.grid;
    const passable = (row, col) =>
      row >= 0 && row < GRID_ROWS && col >= 0 && col < GRID_COLS
        ? grid[row][col] !== CELL.WALL && grid[row][col] !== CELL.OBSTACLE
        : false;

    ctx.fillStyle = CELL_COLOR[CELL.EMPTY];
    ctx.fillRect(x, y, S, S);

    // Inside-facing (room side) neighbours
    const ins = {
      top:    passable(r - 1, c),
      bottom: passable(r + 1, c),
      left:   passable(r, c - 1),
      right:  passable(r, c + 1),
    };

    // Green gradient from inside toward opening
    let gs = { x: x + S / 2, y: y + S / 2 };
    let ge = { x: x + S / 2, y: y + S / 2 };
    if      (ins.bottom && !ins.top)    { gs = { x: x + S / 2, y: y + S };   ge = { x: x + S / 2, y: y }; }
    else if (ins.top    && !ins.bottom) { gs = { x: x + S / 2, y: y };       ge = { x: x + S / 2, y: y + S }; }
    else if (ins.right  && !ins.left)   { gs = { x: x + S,     y: y + S / 2 }; ge = { x: x,         y: y + S / 2 }; }
    else if (ins.left   && !ins.right)  { gs = { x: x,         y: y + S / 2 }; ge = { x: x + S,     y: y + S / 2 }; }

    const grad = ctx.createLinearGradient(gs.x, gs.y, ge.x, ge.y);
    grad.addColorStop(0, 'rgba(34,197,94,0.40)');
    grad.addColorStop(1, 'rgba(34,197,94,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, S, S);

    // Bright green threshold lines on room-facing edges
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth   = 2;
    ctx.lineCap     = 'square';
    ctx.beginPath();
    if (ins.top)    { ctx.moveTo(x,       y + 1);     ctx.lineTo(x + S, y + 1); }
    if (ins.bottom) { ctx.moveTo(x,       y + S - 1); ctx.lineTo(x + S, y + S - 1); }
    if (ins.left)   { ctx.moveTo(x + 1,   y);         ctx.lineTo(x + 1, y + S); }
    if (ins.right)  { ctx.moveTo(x + S - 1, y);       ctx.lineTo(x + S - 1, y + S); }
    ctx.stroke();
  }

  // ── Grid lines ─────────────────────────────────────────────────────────────

  #drawGridLines() {
    const ctx = this.#ctx;
    const S   = CELL_SIZE;
    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    ctx.lineWidth   = 0.5;
    for (let c = 0; c <= GRID_COLS; c++) {
      const x = c * S + O;
      ctx.beginPath(); ctx.moveTo(x, O); ctx.lineTo(x, GRID_ROWS * S + O); ctx.stroke();
    }
    for (let r = 0; r <= GRID_ROWS; r++) {
      const y = r * S + O;
      ctx.beginPath(); ctx.moveTo(O, y); ctx.lineTo(GRID_COLS * S + O, y); ctx.stroke();
    }
  }

  // ── Density heatmap ────────────────────────────────────────────────────────

  #drawDensityHeatmap() {
    const buf = this.#densityBuf;
    buf.fill(0);
    let max = 0;
    for (const ag of AppState.agents) {
      const r = Math.floor(ag.y);
      const c = Math.floor(ag.x);
      if (r >= 0 && r < GRID_ROWS && c >= 0 && c < GRID_COLS) {
        const idx = r * GRID_COLS + c;
        if (++buf[idx] > max) max = buf[idx];
      }
    }
    if (max === 0) return;

    const ctx = this.#ctx;
    const S   = CELL_SIZE;
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const d = buf[r * GRID_COLS + c];
        if (d === 0) continue;
        const t = d / max;
        const g = Math.round(180 - t * 160);
        ctx.fillStyle = `rgba(255,${g},0,${(t * 0.38).toFixed(2)})`;
        ctx.fillRect(c * S + O, r * S + O, S, S);
      }
    }
  }

  // ── Agents ─────────────────────────────────────────────────────────────────

  #drawAgents() {
    const ctx = this.#ctx;
    const S   = CELL_SIZE;
    const AR  = S * 0.4;  // visual radius matches physics AGENT_RADIUS (0.4 cells)
    ctx.save();
    for (const ag of AppState.agents) {
      const x     = ag.x * S + S / 2 + O;
      const y     = ag.y * S + S / 2 + O;
      const speed = Math.hypot(ag.vx, ag.vy);
      const color = this.#speedColor(speed);

      ctx.shadowColor = color;
      ctx.shadowBlur  = 5;
      ctx.fillStyle   = color;
      ctx.beginPath();
      ctx.arc(x, y, AR, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth   = 1;
      ctx.stroke();

      if (speed > 0.1) {
        const nx = ag.vx / speed;
        const ny = ag.vy / speed;
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth   = 1.5;
        ctx.lineCap     = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + nx * AR * 0.85, y + ny * AR * 0.85);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // blue (slow) → green → yellow → red (fast)
  #speedColor(speed) {
    const t   = Math.min(speed / 1.5, 1);
    const hue = Math.round(220 - t * 220);
    return `hsl(${hue},85%,58%)`;
  }

  // ── Completion overlay ─────────────────────────────────────────────────────

  #drawCompletionOverlay() {
    const ctx = this.#ctx;
    const CW  = GRID_COLS * CELL_SIZE + O;
    const CH  = GRID_ROWS * CELL_SIZE + O;
    const cx  = CW / 2;
    const cy  = CH / 2;

    ctx.fillStyle = 'rgba(17,19,24,0.78)';
    ctx.fillRect(0, 0, CW, CH);

    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth   = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy - 52, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineCap  = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 11, cy - 52);
    ctx.lineTo(cx - 3,  cy - 43);
    ctx.lineTo(cx + 13, cy - 63);
    ctx.stroke();

    ctx.fillStyle    = '#e2e5ea';
    ctx.font         = 'bold 20px system-ui, sans-serif';
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('All agents evacuated', cx, cy - 6);

    ctx.font      = '14px system-ui, sans-serif';
    ctx.fillStyle = '#22c55e';
    const rate = AppState.completionTime > 0
      ? (AppState.stats.evacuated / AppState.completionTime).toFixed(1)
      : '—';
    ctx.fillText(
      `${AppState.stats.evacuated} agents  ·  ${AppState.completionTime.toFixed(1)}s  ·  ${rate} /s`,
      cx, cy + 22,
    );

    ctx.font      = '12px system-ui, sans-serif';
    ctx.fillStyle = '#8a8f99';
    ctx.fillText('Press R or click ↺ to run again', cx, cy + 54);
  }
}
