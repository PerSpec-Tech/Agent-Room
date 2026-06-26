import { CELL_SIZE, TOOL_TO_CELL } from '../config.js';
import { AppState } from '../state/AppState.js';

export class GridEditor {
  #canvas;
  #onPaint;
  #painting = false;

  constructor(canvas, onPaint) {
    this.#canvas = canvas;
    this.#onPaint = onPaint;
    this.#attach();
  }

  #pixelToCell(e) {
    const rect = this.#canvas.getBoundingClientRect();
    const col = Math.floor((e.clientX - rect.left) / CELL_SIZE);
    const row = Math.floor((e.clientY - rect.top) / CELL_SIZE);
    return { row, col };
  }

  #paint(e) {
    const { row, col } = this.#pixelToCell(e);
    const cellType = e.buttons === 2 ? 0 : TOOL_TO_CELL[AppState.activeTool];
    AppState.setCell(row, col, cellType);
    this.#onPaint();
  }

  #attach() {
    this.#canvas.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.#painting = true;
      this.#paint(e);
    });
    this.#canvas.addEventListener('mousemove', (e) => {
      if (!this.#painting) return;
      this.#paint(e);
    });
    this.#canvas.addEventListener('mouseup', () => { this.#painting = false; });
    this.#canvas.addEventListener('mouseleave', () => { this.#painting = false; });
    this.#canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}
