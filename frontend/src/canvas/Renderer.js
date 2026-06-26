import { GRID_COLS, GRID_ROWS, CELL_SIZE, CELL_COLOR } from '../config.js';
import { AppState } from '../state/AppState.js';

const W       = GRID_COLS * CELL_SIZE;
const H       = GRID_ROWS * CELL_SIZE;
const AGENT_R = CELL_SIZE * 0.4;
const GRID_LINE_COLOR = 'rgba(0,0,0,0.08)';

export class Renderer {
  #ctx;
  #densityBuf = new Float32Array(GRID_ROWS * GRID_COLS);

  constructor(canvas) {
    canvas.width  = W;
    canvas.height = H;
    this.#ctx = canvas.getContext('2d');
  }

  draw() {
    this.#drawCells();
    this.#drawGridLines();
    if (AppState.agents.length > 0) {
      this.#drawDensityHeatmap();
      this.#drawAgents();
    }
    if (AppState.completionTime !== null && AppState.agents.length === 0 && AppState.stats.evacuated > 0) {
      this.#drawCompletionOverlay();
    }
  }

  // ── Cells ──────────────────────────────────────────────────────────────────

  #drawCells() {
    const ctx = this.#ctx;
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        ctx.fillStyle = CELL_COLOR[AppState.grid[r][c]];
        ctx.fillRect(c * CELL_SIZE, r * CELL_SIZE, CELL_SIZE, CELL_SIZE);
      }
    }
  }

  #drawGridLines() {
    const ctx = this.#ctx;
    ctx.strokeStyle = GRID_LINE_COLOR;
    ctx.lineWidth   = 0.5;
    for (let c = 0; c <= GRID_COLS; c++) {
      ctx.beginPath();
      ctx.moveTo(c * CELL_SIZE, 0);
      ctx.lineTo(c * CELL_SIZE, H);
      ctx.stroke();
    }
    for (let r = 0; r <= GRID_ROWS; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * CELL_SIZE);
      ctx.lineTo(W, r * CELL_SIZE);
      ctx.stroke();
    }
  }

  // ── Density heatmap ────────────────────────────────────────────────────────
  // Shows where agents cluster — reveals bottlenecks as warm-coloured patches.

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
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const d = buf[r * GRID_COLS + c];
        if (d === 0) continue;
        const t = d / max;
        // yellow → orange → red as density rises
        const g = Math.round(180 - t * 160);
        ctx.fillStyle = `rgba(255,${g},0,${(t * 0.38).toFixed(2)})`;
        ctx.fillRect(c * CELL_SIZE, r * CELL_SIZE, CELL_SIZE, CELL_SIZE);
      }
    }
  }

  // ── Agents ─────────────────────────────────────────────────────────────────

  #drawAgents() {
    const ctx = this.#ctx;
    ctx.save();
    for (const ag of AppState.agents) {
      const x     = ag.x * CELL_SIZE + CELL_SIZE / 2;
      const y     = ag.y * CELL_SIZE + CELL_SIZE / 2;
      const speed = Math.hypot(ag.vx, ag.vy);
      const color = this.#speedColor(speed);

      // Soft glow behind circle
      ctx.shadowColor = color;
      ctx.shadowBlur  = 5;
      ctx.fillStyle   = color;
      ctx.beginPath();
      ctx.arc(x, y, AGENT_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Thin white outline for contrast on light cells
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth   = 1;
      ctx.stroke();

      // Direction tick
      if (speed > 0.1) {
        const nx = ag.vx / speed;
        const ny = ag.vy / speed;
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth   = 1.5;
        ctx.lineCap     = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + nx * AGENT_R * 0.85, y + ny * AGENT_R * 0.85);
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
    const cx  = W / 2;
    const cy  = H / 2;

    // Backdrop
    ctx.fillStyle = 'rgba(17,19,24,0.78)';
    ctx.fillRect(0, 0, W, H);

    // Circle + checkmark
    const cr = 26;
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth   = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy - 52, cr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth   = 2.5;
    ctx.lineCap     = 'round';
    ctx.lineJoin    = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 11, cy - 52);
    ctx.lineTo(cx - 3,  cy - 43);
    ctx.lineTo(cx + 13, cy - 63);
    ctx.stroke();

    // Headline
    ctx.fillStyle    = '#e2e5ea';
    ctx.font         = 'bold 20px system-ui, sans-serif';
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('All agents evacuated', cx, cy - 6);

    // Stats line
    ctx.font      = '14px system-ui, sans-serif';
    ctx.fillStyle = '#22c55e';
    const rate = AppState.completionTime > 0
      ? (AppState.stats.evacuated / AppState.completionTime).toFixed(1)
      : '—';
    ctx.fillText(
      `${AppState.stats.evacuated} agents  ·  ${AppState.completionTime.toFixed(1)}s  ·  ${rate} /s`,
      cx, cy + 22,
    );

    // Hint
    ctx.font      = '12px system-ui, sans-serif';
    ctx.fillStyle = '#8a8f99';
    ctx.fillText('Press R or click ↺ to run again', cx, cy + 54);
  }
}
