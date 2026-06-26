import { GRID_COLS, GRID_ROWS, CELL_SIZE, CELL_COLOR } from '../config.js';
import { AppState } from '../state/AppState.js';

const GRID_LINE = '#ccc9c340';
const AGENT_R = CELL_SIZE * 0.38;

export class Renderer {
  #ctx;

  constructor(canvas) {
    canvas.width  = GRID_COLS * CELL_SIZE;
    canvas.height = GRID_ROWS * CELL_SIZE;
    this.#ctx = canvas.getContext('2d');
  }

  draw() {
    this.#drawCells();
    this.#drawGridLines();
    this.#drawAgents();
  }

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
    ctx.strokeStyle = GRID_LINE;
    ctx.lineWidth = 0.5;
    for (let c = 0; c <= GRID_COLS; c++) {
      ctx.beginPath();
      ctx.moveTo(c * CELL_SIZE, 0);
      ctx.lineTo(c * CELL_SIZE, GRID_ROWS * CELL_SIZE);
      ctx.stroke();
    }
    for (let r = 0; r <= GRID_ROWS; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * CELL_SIZE);
      ctx.lineTo(GRID_COLS * CELL_SIZE, r * CELL_SIZE);
      ctx.stroke();
    }
  }

  #drawAgents() {
    const ctx = this.#ctx;
    for (const ag of AppState.agents) {
      const x = ag.x * CELL_SIZE + CELL_SIZE / 2;
      const y = ag.y * CELL_SIZE + CELL_SIZE / 2;
      const speed = Math.hypot(ag.vx, ag.vy);
      ctx.fillStyle = this.#speedColor(speed);
      ctx.beginPath();
      ctx.arc(x, y, AGENT_R, 0, Math.PI * 2);
      ctx.fill();

      if (speed > 0.05) {
        const nx = ag.vx / speed;
        const ny = ag.vy / speed;
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + nx * AGENT_R, y + ny * AGENT_R);
        ctx.stroke();
      }
    }
  }

  #speedColor(speed) {
    const t = Math.min(speed / 1.5, 1);
    const r = Math.round(30 + t * 190);
    const b = Math.round(200 - t * 170);
    return `rgb(${r},80,${b})`;
  }
}
