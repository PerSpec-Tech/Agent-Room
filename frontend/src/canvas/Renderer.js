import { GRID_COLS, GRID_ROWS, CELL_SIZE, CELL_COLOR, CELL, RULER_SIZE, CELL_METERS } from '../config.js';
import { AppState } from '../state/AppState.js';

export class Renderer {
  #canvas;
  #ctx;
  #densityBuf       = new Float32Array(GRID_ROWS * GRID_COLS);
  #accumBuf         = null;
  #speedSumBuf      = null;
  #totalAgentFrames = 0;

  constructor(canvas) {
    this.#canvas = canvas;
    this.#ctx    = canvas.getContext('2d');
    this.resize();
  }

  /** O is re-read every call so DXF mode (RULER_SIZE=0) takes effect after resize(). */
  get #O() { return RULER_SIZE; }

  /** Call after CELL_SIZE or RULER_SIZE changes. */
  resize() {
    const O = RULER_SIZE;
    this.#canvas.width  = GRID_COLS * CELL_SIZE + this.#O;
    this.#canvas.height = GRID_ROWS * CELL_SIZE + this.#O;
  }

  clearHeatmapData() {
    this.#accumBuf         = null;
    this.#speedSumBuf      = null;
    this.#totalAgentFrames = 0;
  }

  /** Returns a data URL of the current canvas scaled to thumbnail size. */
  getHeatmapThumbnail() {
    return this.#canvas.toDataURL('image/png');
  }

  draw() {
    if (RULER_SIZE > 0) this.#drawRuler();
    this.#drawCells();
    this.#drawGridLines();
    this.#drawHoverPreview();
    if (AppState.agents.length > 0) {
      this.#updateAccum();
      this.#drawDensityHeatmap();   // live: subtle overlay while agents move
      this.#drawAgents();
    } else if (this.#accumBuf) {
      this.#drawAccumHeatmap();     // post-completion: high-contrast choke-point map
    }
    if (AppState.completionTime !== null && AppState.agents.length === 0 && AppState.stats.evacuated > 0) {
      this.#drawCompletionBanner();
    }
  }

  // ── Ruler ──────────────────────────────────────────────────────────────────

  #drawRuler() {
    const O   = this.#O;
    const ctx  = this.#ctx;
    const S    = CELL_SIZE;
    const CW   = GRID_COLS * S + this.#O;
    const CH   = GRID_ROWS * S + this.#O;
    const cpm  = 1 / CELL_METERS;           // cells per metre
    const totW = GRID_COLS * CELL_METERS;   // total metres horizontal
    const totH = GRID_ROWS * CELL_METERS;   // total metres vertical

    // Ruler backgrounds
    ctx.fillStyle = '#1a1d24';
    ctx.fillRect(0, 0, CW, this.#O);   // top strip
    ctx.fillRect(0, 0, O, CH);   // left strip

    // Corner square
    ctx.fillStyle = '#16191f';
    ctx.fillRect(0, 0, O, this.#O);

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
    ctx.moveTo(this.#O,0); ctx.lineTo(this.#O,CH);
    ctx.moveTo(0, this.#O); ctx.lineTo(CW, this.#O);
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
      ctx.moveTo(x, this.#O);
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
      ctx.moveTo(this.#O,y);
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
        const x    = c * S + this.#O;
        const y    = r * S + this.#O;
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
    grad.addColorStop(0, 'rgba(50,50,55,0.30)');
    grad.addColorStop(1, 'rgba(50,50,55,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, S, S);

    // Dark threshold lines on room-facing edges
    ctx.strokeStyle = '#4a4a52';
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
      const x = c * S + this.#O;
      ctx.beginPath(); ctx.moveTo(x, this.#O); ctx.lineTo(x, GRID_ROWS * S + this.#O); ctx.stroke();
    }
    for (let r = 0; r <= GRID_ROWS; r++) {
      const y = r * S + this.#O;
      ctx.beginPath(); ctx.moveTo(this.#O,y); ctx.lineTo(GRID_COLS * S + this.#O, y); ctx.stroke();
    }
  }

  // ── Density heatmap ────────────────────────────────────────────────────────

  /** Add current agent positions into the cumulative buffer. */
  #updateAccum() {
    if (!this.#accumBuf) {
      this.#accumBuf    = new Float32Array(GRID_ROWS * GRID_COLS);
      this.#speedSumBuf = new Float32Array(GRID_ROWS * GRID_COLS);
    }
    this.#totalAgentFrames += AppState.agents.length;
    for (const ag of AppState.agents) {
      const r = Math.floor(ag.y);
      const c = Math.floor(ag.x);
      if (r >= 0 && r < GRID_ROWS && c >= 0 && c < GRID_COLS) {
        const idx = r * GRID_COLS + c;
        this.#accumBuf[idx]++;
        this.#speedSumBuf[idx] += Math.hypot(ag.vx, ag.vy);
      }
    }
  }

  /** Live per-frame density (shown while simulation runs). */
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
    this.#renderHeatBuf(buf, max);
  }

  /** Accumulated density — persists after all agents have evacuated. */
  #drawAccumHeatmap() {
    if (!this.#accumBuf) return;
    let max = 0;
    for (let i = 0; i < this.#accumBuf.length; i++) if (this.#accumBuf[i] > max) max = this.#accumBuf[i];
    if (max === 0) return;
    // Absolute reference: red = 4× average traffic per cell.
    // Prevents low-agent / no-congestion runs from falsely showing red.
    const avgPerCell = this.#totalAgentFrames / (GRID_ROWS * GRID_COLS);
    const ref = Math.max(max, avgPerCell * 4);
    this.#renderHeatBuf(this.#accumBuf, ref, true);
    this.#drawChokePoints(ref);
  }

  /**
   * Speed-based choke-point detector — second render pass over the accum buffer.
   * A cell gets a red border only when BOTH conditions hold:
   *   1. Above-median density (t > 0.35 of absolute ref)
   *   2. Average agent speed < 0.4 cells/s (40 % of preferred speed 1.0)
   * This avoids flagging fast-moving corridors that merely have high throughput.
   */
  #drawChokePoints(ref) {
    if (!this.#accumBuf || !this.#speedSumBuf) return;
    const ctx = this.#ctx;
    const S   = CELL_SIZE;
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const idx = r * GRID_COLS + c;
        const d   = this.#accumBuf[idx];
        if (d === 0) continue;
        const t        = Math.sqrt(d / ref);
        const avgSpeed = this.#speedSumBuf[idx] / d;
        if (t > 0.35 && avgSpeed < 0.4) {
          // Border brightness scales with how slow agents were (slower = brighter red)
          const intensity = Math.min(1, (0.4 - avgSpeed) / 0.4);
          ctx.strokeStyle = `rgba(200,10,10,${(0.4 + intensity * 0.55).toFixed(2)})`;
          ctx.lineWidth   = 1.5;
          ctx.strokeRect(c * S + this.#O + 0.75, r * S + this.#O + 0.75, S - 1.5, S - 1.5);
        }
      }
    }
  }

  /**
   * Shared heat-buffer renderer.
   * final=false  live mode: subtle yellow→red overlay (low opacity, linear scale)
   * final=true   post-completion: traffic-light scale with sqrt contrast + choke borders
   */
  #renderHeatBuf(buf, max, final = false) {
    const ctx = this.#ctx;
    const S   = CELL_SIZE;
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const d = buf[r * GRID_COLS + c];
        if (d === 0) continue;
        if (final) {
          const t = Math.sqrt(d / max);           // sqrt scale — lifts low-traffic cells
          const hue = Math.round(55 * (1 - t));   // 55=yellow at t=0, 0=red at t=1
          const alpha = (0.22 + t * 0.68).toFixed(2);
          ctx.fillStyle = `hsla(${hue},100%,48%,${alpha})`;
          ctx.fillRect(c * S + this.#O, r * S + this.#O, S, S);
          // Choke-point borders drawn separately in #drawChokePoints (speed-based, not density-based)
        } else {
          const t = d / max;
          const g = Math.round(180 - t * 160);
          ctx.fillStyle = `rgba(255,${g},0,${(t * 0.35).toFixed(2)})`;
          ctx.fillRect(c * S + this.#O, r * S + this.#O, S, S);
        }
      }
    }
  }

  /** Return a deep copy of accumulated heatmap buffers so a run card can store them. */
  getHeatmapState() {
    if (!this.#accumBuf) return null;
    return {
      accumBuf:         new Float32Array(this.#accumBuf),
      speedSumBuf:      new Float32Array(this.#speedSumBuf),
      totalAgentFrames: this.#totalAgentFrames,
    };
  }

  /** Restore previously saved heatmap buffers (e.g. when clicking a SIM history card). */
  restoreHeatmapData(state) {
    if (!state) { this.clearHeatmapData(); return; }
    this.#accumBuf         = new Float32Array(state.accumBuf);
    this.#speedSumBuf      = new Float32Array(state.speedSumBuf);
    this.#totalAgentFrames = state.totalAgentFrames;
  }

  /** Expose accumulated heat data for external SVG export. */
  getAccumData() {
    if (!this.#accumBuf) return null;
    let max = 0;
    for (let i = 0; i < this.#accumBuf.length; i++) if (this.#accumBuf[i] > max) max = this.#accumBuf[i];
    const avgPerCell = this.#totalAgentFrames / (GRID_ROWS * GRID_COLS);
    const ref = Math.max(max, avgPerCell * 4);
    return { buf: this.#accumBuf, speedBuf: this.#speedSumBuf, max: ref };
  }

  /** Download the current canvas frame as a PNG. */
  exportPNG(filename = 'simulation.png') {
    const a = document.createElement('a');
    a.download = filename;
    a.href     = this.#canvas.toDataURL('image/png');
    a.click();
  }

  /** Return a scaled-down data URL of the current canvas for use as a run thumbnail. */
  getHeatmapThumbnail() {
    const maxW = 320;
    const W    = this.#canvas.width;
    const H    = this.#canvas.height;
    const scale = Math.min(1, maxW / W);
    const tmp   = document.createElement('canvas');
    tmp.width   = Math.round(W * scale);
    tmp.height  = Math.round(H * scale);
    tmp.getContext('2d').drawImage(this.#canvas, 0, 0, tmp.width, tmp.height);
    return tmp.toDataURL('image/png');
  }

  // ── Agents ─────────────────────────────────────────────────────────────────

  #drawAgents() {
    const ctx       = this.#ctx;
    const S         = CELL_SIZE;
    const hasGroups = (AppState.scenarioGroups?.length ?? 0) > 0;
    ctx.save();
    for (const ag of AppState.agents) {
      const x     = ag.x * S + S / 2 + this.#O;
      const y     = ag.y * S + S / 2 + this.#O;
      const speed = Math.hypot(ag.vx, ag.vy);

      // Scale radius by group's physical size when groups are active
      const groupCfg   = hasGroups
        ? AppState.scenarioGroups.find(g => g.id === ag.group_id) ?? null
        : null;
      const AR         = S * (groupCfg?.radius ?? 0.4);
      const speedColor = this.#speedColor(speed);
      const groupColor = groupCfg ? this.#groupColor(ag.group_id) : null;

      // Fill always shows speed; glow + ring show group identity when groups active
      ctx.shadowColor = groupColor ?? speedColor;
      ctx.shadowBlur  = 6;
      ctx.fillStyle   = speedColor;
      ctx.beginPath();
      ctx.arc(x, y, AR, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Ring: group colour (2 px) when groups active, faint white (1 px) otherwise
      ctx.strokeStyle = groupColor ?? 'rgba(255,255,255,0.45)';
      ctx.lineWidth   = groupColor ? 2 : 1;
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

  // Returns the hex colour assigned to a group by index in AppState.scenarioGroups
  #groupColor(group_id) {
    const GROUP_COLORS = ['#3b82f6', '#f59e0b', '#10b981', '#f43f5e'];
    const idx = (AppState.scenarioGroups ?? []).findIndex(g => g.id === group_id);
    return GROUP_COLORS[Math.max(0, idx) % GROUP_COLORS.length];
  }

  // ── Hover paint preview ───────────────────────────────────────────────────

  #drawHoverPreview() {
    const h = AppState.hoverCell;
    if (!h) return;
    const ctx = this.#ctx;
    const S   = CELL_SIZE;
    const x   = h.col * S + this.#O;
    const y   = h.row * S + this.#O;
    ctx.save();
    if (AppState.activeTool === 'eraser') {
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fillRect(x, y, S, S);
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, S - 1, S - 1);
    } else {
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = CELL_COLOR[h.cellType] ?? '#888';
      ctx.fillRect(x, y, S, S);
    }
    ctx.restore();
  }

  // ── Empty-state guidance overlay ──────────────────────────────────────────

  #drawEmptyState() {
    for (const row of AppState.grid) {
      for (const cell of row) {
        if (cell !== CELL.EMPTY) return;
      }
    }
    const ctx = this.#ctx;
    const S   = CELL_SIZE;
    const cx  = (GRID_COLS * S + this.#O) / 2;
    const cy  = (GRID_ROWS * S + this.#O) / 2;
    const bw  = 240;
    const bh  = 68;

    ctx.save();
    ctx.fillStyle = 'rgba(13,16,23,0.78)';
    ctx.beginPath();
    ctx.roundRect?.(cx - bw / 2, cy - bh / 2, bw, bh, 8) ?? ctx.rect(cx - bw / 2, cy - bh / 2, bw, bh);
    ctx.fill();

    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = 'rgba(221,225,232,0.75)';
    ctx.font      = '600 12px system-ui, sans-serif';
    ctx.fillText('Draw walls to define a room,', cx, cy - 13);

    ctx.fillStyle = 'rgba(221,225,232,0.55)';
    ctx.font      = '11px system-ui, sans-serif';
    ctx.fillText('place at least one exit, then Submit.', cx, cy + 5);

    ctx.fillStyle = 'rgba(107,114,128,0.75)';
    ctx.font      = '10px system-ui, sans-serif';
    ctx.fillText('Keys: 1 Wall · 2 Exit · 3 Obstacle · 4 Erase', cx, cy + 23);
    ctx.restore();
  }

  // ── Completion banner (non-blocking) ──────────────────────────────────────

  #drawCompletionBanner() {
    const O   = this.#O;
    const ctx  = this.#ctx;
    const CW   = GRID_COLS * CELL_SIZE + O;
    const cx   = CW / 2;
    const rate = AppState.completionTime > 0
      ? (AppState.stats.evacuated / AppState.completionTime).toFixed(1)
      : '—';
    const text = `✓  ${AppState.stats.evacuated} agents · ${AppState.completionTime.toFixed(1)} s · ${rate} /s  —  Press R to reset`;

    ctx.save();
    ctx.font = 'bold 12px system-ui, sans-serif';
    const tw  = ctx.measureText(text).width;
    const pad = 14;
    const bw  = tw + pad * 2;
    const bh  = 28;
    const bx  = cx - bw / 2;
    const by  = O + 10;

    ctx.fillStyle = 'rgba(22,163,74,0.93)';
    ctx.beginPath();
    ctx.roundRect?.(bx, by, bw, bh, 5) ?? ctx.rect(bx, by, bw, bh);
    ctx.fill();

    ctx.fillStyle    = '#fff';
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, by + bh / 2);
    ctx.restore();
  }
}
