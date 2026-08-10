import { GRID_COLS, GRID_ROWS, CELL_SIZE, CELL_COLOR, CELL, RULER_SIZE, CELL_METERS } from '../config.js';
import { AppState } from '../state/AppState.js';
import { GROUP_COLORS } from '../ui/ControlPanel.js';

// ── Trail tuning ─────────────────────────────────────────────────────────────
const PT_MIN_D2  = 0.30 * 0.30;  // min squared cell-distance between recorded points
const MAX_PTS    = 900;          // hard cap on points per agent (flat array = 2× this)
const LIVE_TAIL  = 45;           // points shown behind each agent while running
const FIELD_SC   = 0.28;         // density-field resolution vs canvas px
const FIELD_GAMMA = 0.55;        // <1 lifts low-traffic regions

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * The wash is bivariate: two independent variables on two visual channels.
 *
 *   hue     = how slowed people were  (yellow free-flowing → red crawling)
 *   opacity = how many people passed  (faint → solid)
 *
 * All four combinations stay readable: solid red is the real bottleneck,
 * solid yellow a working corridor, faint red an awkward corner nobody used.
 * Folding both onto a single hue ramp instead would map "busy and fast" and
 * "empty and slow" to the same colour, which is exactly the distinction the
 * speed channel is being added to make.
 */
const SPEED_RAMP = [   // keyed on slowness = 1 - speed/preferred
  [0.00, [250, 214,  78]],   // moving freely
  [0.45, [244, 141,  38]],
  [1.00, [201,  30,  24]],   // barely moving
];

function rampColor(ramp, t) {
  for (let i = 1; i < ramp.length; i++) {
    const [t1, c1] = ramp[i];
    if (t > t1 && i < ramp.length - 1) continue;
    const [t0, c0] = ramp[i - 1];
    const k = t1 === t0 ? 0 : clamp((t - t0) / (t1 - t0), 0, 1);
    return [
      c0[0] + (c1[0] - c0[0]) * k,
      c0[1] + (c1[1] - c0[1]) * k,
      c0[2] + (c1[2] - c0[2]) * k,
    ];
  }
  return ramp[0][1];
}

const _rgbCache = new Map();
/** '#3b82f6' → [59,130,246] */
function hexRGB(hex) {
  let v = _rgbCache.get(hex);
  if (!v) {
    const n = parseInt(hex.slice(1), 16);
    v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    _rgbCache.set(hex, v);
  }
  return v;
}

export class Renderer {
  #canvas;
  #ctx;
  /** id → { g: groupIndex, pts: [x0,y0,x1,y1,…] in cell coords } */
  #trails = new Map();
  #field  = null;   // cached offscreen canvas of the blurred density field
  #pathLayer = null; // cached offscreen canvas of the final path lines
  #pins = [];        // numbered problem markers from the results panel

  constructor(canvas) {
    this.#canvas = canvas;
    this.#ctx    = canvas.getContext('2d');
    this.resize();
  }

  /** Ruler offset, re-read every call so a resize takes effect immediately. */
  get #O() { return RULER_SIZE; }

  /** Call after CELL_SIZE or RULER_SIZE changes. */
  resize() {
    const O = RULER_SIZE;
    this.#canvas.width  = GRID_COLS * CELL_SIZE + this.#O;
    this.#canvas.height = GRID_ROWS * CELL_SIZE + this.#O;
    this.#invalidateLayers();   // both layers are rendered at canvas scale
  }

  /** Numbered problem markers, shown alongside the finished plot. */
  setPins(pins) { this.#pins = pins ?? []; }

  /** Drop all recorded paths (call on reset / new run). */
  clearRunData() {
    this.#trails.clear();
    this.#invalidateLayers();
  }

  #invalidateLayers() {
    this.#field     = null;
    this.#pathLayer = null;
  }

  /** Returns a data URL of the current canvas (used for history thumbnails). */
  getCanvasThumbnail() {
    return this.#canvas.toDataURL('image/png');
  }

  draw() {
    if (RULER_SIZE > 0) this.#drawRuler();
    this.#drawCells();
    // Runs before `finished` is read — the last agents to leave close their
    // paths on the same frame the plot first appears.
    if (AppState.agents.length > 0 || this.#trails.size > 0) this.#updateTrails();
    // Stage guard: the finished plot belongs to Simulate, not on top of a plan
    // being re-edited in Draw.
    const stage = document.body.dataset.stage;
    const finished = AppState.agents.length === 0 && this.#trails.size > 0
      && (stage === 'simulate' || stage === 'results');
    if (finished) this.#drawTrailField();   // soft, non-gridded density wash
    this.#drawGridLines();
    this.#drawHoverPreview();
    if (AppState.agents.length > 0) {
      this.#drawLiveTails();
      this.#drawAgents();
    } else if (finished) {
      this.#drawPaths();
      this.#drawPathLegend();
    }
    // Drawn last so the people left behind are never hidden under a path line.
    if (finished || AppState.agents.length > 0) this.#drawBlocked();
    if (finished) this.#drawPins();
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

  // ── Agent trails ───────────────────────────────────────────────────────────

  /**
   * Append the current position of every live agent to its path. Points are
   * distance-thresholded so the polyline stays light regardless of frame rate.
   * Evacuated agents keep their trail — the Map is never pruned.
   *
   * Nothing is synthesised at the end: the simulation walks agents through the
   * doorway and out before removing them, so the recorded points already run
   * clear of the building.
   */
  #updateTrails() {
    for (const ag of AppState.agents) {
      let t = this.#trails.get(ag.id);
      if (!t) {
        // `us` runs parallel to `pts` at half its length — one normalised
        // speed sample per recorded point.
        t = { g: ag.group ?? 0, pts: [], us: [] };
        this.#trails.set(ag.id, t);
      }
      const n = t.pts.length;
      if (n >= MAX_PTS * 2) continue;
      if (n >= 2) {
        const dx = ag.x - t.pts[n - 2];
        const dy = ag.y - t.pts[n - 1];
        if (dx * dx + dy * dy < PT_MIN_D2) continue;
      }
      t.pts.push(ag.x, ag.y);
      t.us.push(ag.u ?? 1);
      this.#invalidateLayers();
    }
  }

  /** Stroke a flat [x,y,…] point list in cell coords. */
  #strokePts(ctx, pts, from = 0) {
    const S = CELL_SIZE;
    const O = this.#O;
    ctx.beginPath();
    ctx.moveTo(pts[from] * S + S / 2 + O, pts[from + 1] * S + S / 2 + O);
    for (let i = from + 2; i < pts.length; i += 2) {
      ctx.lineTo(pts[i] * S + S / 2 + O, pts[i + 1] * S + S / 2 + O);
    }
    ctx.stroke();
  }

  /** Short tail behind each moving agent (live view only). */
  #drawLiveTails() {
    const ctx = this.#ctx;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap  = 'round';
    ctx.lineWidth = Math.max(1, CELL_SIZE * 0.07);
    for (const t of this.#trails.values()) {
      if (t.pts.length < 4) continue;
      const from = Math.max(0, t.pts.length - LIVE_TAIL * 2) & ~1;
      ctx.strokeStyle = this.#groupRGBA(t.g, 0.28);
      this.#strokePts(ctx, t.pts, from);
    }
    ctx.restore();
  }

  /** Full evacuation paths, coloured by behavioural group (cached offscreen). */
  #drawPaths() {
    if (!this.#pathLayer) this.#pathLayer = this.#buildPathLayer();
    if (this.#pathLayer) this.#ctx.drawImage(this.#pathLayer, 0, 0);
  }

  #buildPathLayer() {
    if (!this.#trails.size) return null;
    const cv  = document.createElement('canvas');
    cv.width  = this.#canvas.width;
    cv.height = this.#canvas.height;
    const ctx = cv.getContext('2d');
    // Fewer agents → bolder lines; dense runs stay readable through overlap.
    const alpha = Math.max(0.10, Math.min(0.45, 18 / this.#trails.size));
    ctx.lineJoin  = 'round';
    ctx.lineCap   = 'round';
    ctx.lineWidth = Math.max(1, CELL_SIZE * 0.085);
    for (const t of this.#trails.values()) {
      if (t.pts.length < 4) continue;
      ctx.strokeStyle = this.#groupRGBA(t.g, alpha);
      this.#strokePts(ctx, t.pts);
    }
    return cv;
  }

  // ── Soft density field ─────────────────────────────────────────────────────

  /** Draw the cached (lazily built) blurred field, upscaled to canvas size. */
  #drawTrailField() {
    if (!this.#field) this.#field = this.#buildField();
    if (!this.#field) return;
    const ctx = this.#ctx;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.#field, this.#O, this.#O, GRID_COLS * CELL_SIZE, GRID_ROWS * CELL_SIZE);
    ctx.restore();
  }

  /**
   * Rasterise every path into a low-resolution intensity field, blur it, and
   * colour-map it through the white→yellow→red ramp. Rendered once per run,
   * then cached — the upscale + blur is what removes any trace of the cell grid.
   */
  #buildField() {
    const W  = GRID_COLS * CELL_SIZE;
    const H  = GRID_ROWS * CELL_SIZE;
    const fw = Math.max(4, Math.round(W * FIELD_SC));
    const fh = Math.max(4, Math.round(H * FIELD_SC));
    const fVol = new Float32Array(fw * fh);   // how many passed through
    const fSpd = new Float32Array(fw * fh);   // volume-weighted normalised speed
    const sx = CELL_SIZE * FIELD_SC;   // field pixels per grid cell

    let any = false;
    for (const t of this.#trails.values()) {
      const p = t.pts;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const j  = i >> 1;
        const uA = t.us[j] ?? 1;
        const uB = t.us[j + 1] ?? uA;
        const x0 = (p[i]     + 0.5) * sx, y0 = (p[i + 1] + 0.5) * sx;
        const x1 = (p[i + 2] + 0.5) * sx, y1 = (p[i + 3] + 0.5) * sx;
        // One unit of intensity per field pixel travelled — overlapping paths add up.
        const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
        for (let s = 0; s < steps; s++) {
          const q = s / steps;
          const px = x0 + (x1 - x0) * q;
          const py = y0 + (y1 - y0) * q;
          this.#splat(fVol, fw, fh, px, py, 1);
          this.#splat(fSpd, fw, fh, px, py, uA + (uB - uA) * q);
          any = true;
        }
      }
    }
    if (!any) return null;

    // Both channels get the same blur, so fSpd/fVol stays a correctly weighted
    // local mean of speed rather than drifting against the volume field.
    const blurR = Math.max(2, Math.round(CELL_SIZE * FIELD_SC * 1.1));
    this.#boxBlur(fVol, fw, fh, blurR);
    this.#boxBlur(fSpd, fw, fh, blurR);
    const f = fVol;

    // Confine the wash to walkable space so the blur doesn't bleed through
    // walls. The cut lands exactly on drawn geometry, and the bilinear upscale
    // feathers it — so it reads as an edge of the room, not an edge of the grid.
    const grid = AppState.grid;
    for (let y = 0; y < fh; y++) {
      const row = Math.min(GRID_ROWS - 1, Math.floor(y / sx));
      for (let x = 0; x < fw; x++) {
        const cell = grid[row][Math.min(GRID_COLS - 1, Math.floor(x / sx))];
        if (cell === CELL.WALL || cell === CELL.OBSTACLE) {
          fVol[y * fw + x] = 0;
          fSpd[y * fw + x] = 0;
        }
      }
    }

    // Reference = peak intensity, so the ramp is always fully used.
    let ref = 0;
    for (let i = 0; i < f.length; i++) if (f[i] > ref) ref = f[i];
    if (ref <= 0) return null;

    const off  = document.createElement('canvas');
    off.width  = fw;
    off.height = fh;
    const octx = off.getContext('2d');
    const img  = octx.createImageData(fw, fh);
    const d    = img.data;

    for (let i = 0; i < f.length; i++) {
      const vol = fVol[i];
      if (vol <= 1e-3) continue;
      // Hue channel: mean speed here as a fraction of preferred, inverted so
      // 1 = barely moving = red.
      const meanU = clamp(fSpd[i] / vol, 0, 1);
      const [r, g, b] = rampColor(SPEED_RAMP, 1 - meanU);
      // Opacity channel: how much traffic passed through.
      const t = Math.min(1, Math.pow(vol / ref, FIELD_GAMMA));
      const o = i * 4;
      d[o]     = r;
      d[o + 1] = g;
      d[o + 2] = b;
      // Quadratic ease so the quiet end fades out instead of stepping to zero.
      d[o + 3] = Math.min(1, t * (0.35 + 0.65 * t)) * 235;
    }
    octx.putImageData(img, 0, 0);
    return off;
  }

  /** Bilinear point deposit of `amount` into a float field. */
  #splat(f, fw, fh, x, y, amount) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    if (xi < 0 || yi < 0 || xi + 1 >= fw || yi + 1 >= fh) return;
    const fx = x - xi;
    const fy = y - yi;
    const i  = yi * fw + xi;
    f[i]          += amount * (1 - fx) * (1 - fy);
    f[i + 1]      += amount * fx * (1 - fy);
    f[i + fw]     += amount * (1 - fx) * fy;
    f[i + fw + 1] += amount * fx * fy;
  }

  /** Separable box blur, 3 passes ≈ Gaussian. O(1) per pixel via running sums. */
  #boxBlur(f, w, h, r, passes = 3) {
    const tmp = new Float32Array(f.length);
    const win = r * 2 + 1;
    for (let p = 0; p < passes; p++) {
      // horizontal → tmp
      for (let y = 0; y < h; y++) {
        const row = y * w;
        let sum = 0;
        for (let x = -r; x <= r; x++) sum += f[row + clamp(x, 0, w - 1)];
        for (let x = 0; x < w; x++) {
          tmp[row + x] = sum / win;
          sum += f[row + clamp(x + r + 1, 0, w - 1)] - f[row + clamp(x - r, 0, w - 1)];
        }
      }
      // vertical → f
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let y = -r; y <= r; y++) sum += tmp[clamp(y, 0, h - 1) * w + x];
        for (let y = 0; y < h; y++) {
          f[y * w + x] = sum / win;
          sum += tmp[clamp(y + r + 1, 0, h - 1) * w + x] - tmp[clamp(y - r, 0, h - 1) * w + x];
        }
      }
    }
  }

  /** Colour key for the finished path plot — one row per behavioural group. */
  #drawPathLegend() {
    const groups = AppState.scenarioGroups?.length
      ? AppState.scenarioGroups.map(g => g.label ?? 'Group')
      : ['Occupants'];
    const ctx  = this.#ctx;
    const O    = this.#O;
    const left = [
      AppState.stats.stranded > 0 ? { c: '#ef4444', t: `${AppState.stats.stranded} too wide for any exit` } : null,
      AppState.stats.timedOut > 0 ? { c: '#f59e0b', t: `${AppState.stats.timedOut} unresolved (sim limit)` } : null,
    ].filter(Boolean);

    const pad  = 9;
    const rowH = 15;
    const bh   = (groups.length + left.length) * rowH + pad * 2 + 14 + 40;

    ctx.save();
    ctx.font = '10px system-ui, sans-serif';
    let tw = Math.max(96, ctx.measureText('EVACUATION PATHS').width);
    for (const l of groups) tw = Math.max(tw, ctx.measureText(l).width + 24);
    for (const l of left)   tw = Math.max(tw, ctx.measureText(l.t).width + 24);
    const bw = tw + pad * 2;
    const bx = O + 10;
    const by = GRID_ROWS * CELL_SIZE + O - bh - 10;

    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect?.(bx, by, bw, bh, 6) ?? ctx.rect(bx, by, bw, bh);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign    = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle    = 'rgba(0,0,0,0.45)';
    ctx.font         = '600 9px system-ui, sans-serif';
    ctx.fillText('EVACUATION PATHS', bx + pad, by + pad + 4);

    ctx.font = '10px system-ui, sans-serif';
    groups.forEach((label, i) => {
      const y = by + pad + 18 + i * rowH;
      ctx.strokeStyle = this.#groupRGBA(i, 0.95);
      ctx.lineWidth   = 2.5;
      ctx.lineCap     = 'round';
      ctx.beginPath();
      ctx.moveTo(bx + pad, y);
      ctx.lineTo(bx + pad + 16, y);
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillText(label, bx + pad + 22, y);
    });

    // Occupants left behind — circled and crossed out on the plan
    left.forEach((item, i) => {
      const y = by + pad + 18 + (groups.length + i) * rowH;
      ctx.strokeStyle = item.c;
      ctx.lineWidth   = 1.6;
      ctx.beginPath();
      ctx.arc(bx + pad + 8, y, 5, 0, Math.PI * 2);
      ctx.moveTo(bx + pad + 5, y - 3); ctx.lineTo(bx + pad + 11, y + 3);
      ctx.moveTo(bx + pad + 11, y - 3); ctx.lineTo(bx + pad + 5, y + 3);
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillText(item.t, bx + pad + 22, y);
    });

    // Bivariate key: hue = speed, opacity = volume
    const gy = by + pad + 18 + (groups.length + left.length) * rowH + 2;
    const gw = bw - pad * 2;
    const grad = ctx.createLinearGradient(bx + pad, 0, bx + pad + gw, 0);
    for (const [stop, c] of SPEED_RAMP) grad.addColorStop(stop, `rgb(${c[0]},${c[1]},${c[2]})`);
    ctx.fillStyle = grad;
    ctx.fillRect(bx + pad, gy, gw, 7);
    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx + pad + 0.5, gy + 0.5, gw - 1, 6);

    ctx.font      = '8px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillText('free-flowing', bx + pad, gy + 15);
    ctx.textAlign = 'right';
    ctx.fillText('crawling', bx + pad + gw, gy + 15);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillText('stronger colour = more people', bx + pad, gy + 25);
    ctx.restore();
  }

  #groupRGBA(g, alpha) {
    const [r, gg, b] = hexRGB(GROUP_COLORS[(g ?? 0) % GROUP_COLORS.length]);
    return `rgba(${r},${gg},${b},${alpha})`;
  }

  /** Expose recorded paths for external SVG export. */
  getTrailData() {
    if (!this.#trails.size) return null;
    return {
      trails: [...this.#trails.values()],
      alpha: Math.max(0.10, Math.min(0.45, 18 / this.#trails.size)),
    };
  }

  /** Download the current canvas frame as a PNG. */
  exportPNG(filename = 'simulation.png') {
    const a = document.createElement('a');
    a.download = filename;
    a.href     = this.#canvas.toDataURL('image/png');
    a.click();
  }

  // ── Agents ─────────────────────────────────────────────────────────────────

  #drawAgents() {
    const ctx        = this.#ctx;
    const S          = CELL_SIZE;
    const hasGroups  = AppState.scenarioGroups?.length > 0;
    ctx.save();
    for (const ag of AppState.agents) {
      // True body size: radius is in cells, so r = 0.5 spans one whole square.
      const AR    = (ag.r ?? 0.4) * S;
      const x     = ag.x * S + S / 2 + this.#O;
      const y     = ag.y * S + S / 2 + this.#O;
      const speed = Math.hypot(ag.vx, ag.vy);

      // Still in pre-movement: present and taking up space, but not yet going
      // anywhere. Drawn hollow so the first minute reads as "not started"
      // rather than as a stalled simulation.
      if (ag.w) {
        const ring = hasGroups
          ? GROUP_COLORS[(ag.group ?? 0) % GROUP_COLORS.length]
          : 'rgba(120,130,145,0.9)';
        ctx.fillStyle = 'rgba(150,160,175,0.13)';
        ctx.beginPath();
        ctx.arc(x, y, AR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = ring;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth   = Math.max(1, S * 0.06);
        ctx.stroke();
        ctx.globalAlpha = 1;
        continue;
      }
      const fill  = this.#speedColor(speed);
      const ring  = hasGroups
        ? GROUP_COLORS[(ag.group ?? 0) % GROUP_COLORS.length]
        : 'rgba(255,255,255,0.5)';

      ctx.shadowColor = fill;
      ctx.shadowBlur  = 5;
      ctx.fillStyle   = fill;
      ctx.beginPath();
      ctx.arc(x, y, AR, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = ring;
      ctx.lineWidth   = hasGroups ? 2 : 1;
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

  /**
   * Occupants who never got out, frozen where they gave up. Hollow rather than
   * filled so they read as "still here" against the moving crowd, at true body
   * size — for a stranded agent the body size *is* the reason it is stuck.
   */
  #drawBlocked() {
    const list = AppState.blocked;
    if (!list?.length) return;
    const ctx = this.#ctx;
    const S   = CELL_SIZE;
    ctx.save();
    for (const b of list) {
      const AR = (b.r ?? 0.5) * S;
      const x  = b.x * S + S / 2 + this.#O;
      const y  = b.y * S + S / 2 + this.#O;
      // Red = body too wide for any exit; amber = fits, never got through.
      const col = b.reason === 'stranded' ? '#ef4444' : '#f59e0b';

      ctx.fillStyle = b.reason === 'stranded'
        ? 'rgba(239,68,68,0.20)' : 'rgba(245,158,11,0.20)';
      ctx.beginPath();
      ctx.arc(x, y, AR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = col;
      ctx.lineWidth   = Math.max(1.5, S * 0.09);
      ctx.stroke();

      // Cross-out, sized to the body
      const k = AR * 0.5;
      ctx.lineWidth = Math.max(1.2, S * 0.07);
      ctx.lineCap   = 'round';
      ctx.beginPath();
      ctx.moveTo(x - k, y - k); ctx.lineTo(x + k, y + k);
      ctx.moveTo(x + k, y - k); ctx.lineTo(x - k, y + k);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Numbered pins locating each finding on the plan. The map *is* the graphic —
   * a spatial problem is best stated spatially, and the number ties it to its
   * row in the results panel.
   */
  #drawPins() {
    if (!this.#pins.length) return;
    const ctx = this.#ctx;
    const S   = CELL_SIZE;
    const R   = Math.max(9, S * 0.55);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of this.#pins) {
      if (!p.cell) continue;
      const x = p.cell[1] * S + S / 2 + this.#O;
      const y = p.cell[0] * S + S / 2 + this.#O;
      const col = p.sev === 'critical' ? '#ef4444' : '#f59e0b';

      ctx.beginPath();
      ctx.arc(x, y, R * 1.9, 0, Math.PI * 2);
      ctx.fillStyle = p.sev === 'critical' ? 'rgba(239,68,68,0.14)' : 'rgba(245,158,11,0.14)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(x, y, R, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#fff';
      ctx.font = `700 ${Math.round(R * 1.15)}px system-ui, sans-serif`;
      ctx.fillText(String(p.n), x, y + 0.5);
    }
    ctx.restore();
  }

  // blue (slow) → green → yellow → red (fast)
  #speedColor(speed) {
    const t   = Math.min(speed / 1.5, 1);
    const hue = Math.round(220 - t * 220);
    return `hsl(${hue},85%,58%)`;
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
    const nStranded = AppState.stats.stranded ?? 0;
    const nBlocked  = AppState.stats.timedOut ?? 0;
    const reasons = [
      nStranded > 0 ? `${nStranded} too wide for any exit` : '',
      nBlocked  > 0 ? `${nBlocked} unresolved`             : '',
    ].filter(Boolean).join(' · ');
    const text = reasons
      ? `⚠  ${AppState.stats.evacuated} evacuated · ${reasons} · ${AppState.completionTime.toFixed(1)} s`
      : `✓  ${AppState.stats.evacuated} agents · ${AppState.completionTime.toFixed(1)} s · ${rate} /s  —  Press R to reset`;

    ctx.save();
    ctx.font = 'bold 12px system-ui, sans-serif';
    const tw  = ctx.measureText(text).width;
    const pad = 14;
    const bw  = tw + pad * 2;
    const bh  = 28;
    const bx  = cx - bw / 2;
    const by  = O + 10;

    ctx.fillStyle = reasons ? 'rgba(180,83,9,0.94)' : 'rgba(22,163,74,0.93)';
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
