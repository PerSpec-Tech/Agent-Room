import { AppState } from '../state/AppState.js';
import { CELL, CELL_METERS, GRID_COLS, GRID_ROWS } from '../config.js';

const TOOLS = [
  {
    id: 'wall', label: 'Wall  [1]', key: '1',
    icon: `<svg class="tool-icon" viewBox="0 0 16 16" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
      <rect x="1" y="6" width="14" height="4" rx="0.5"/>
    </svg>`,
  },
  {
    id: 'exit', label: 'Exit  [2]', key: '2',
    icon: `<svg class="tool-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">
      <path d="M10 2H4v12h6"/>
      <path d="M12 8H7"/>
      <path d="M10 6l2 2-2 2"/>
    </svg>`,
  },
  {
    id: 'obstacle', label: 'Obstacle  [3]', key: '3',
    icon: `<svg class="tool-icon" viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg">
      <rect x="2" y="2" width="12" height="12" rx="1.5" fill="currentColor"/>
      <line x1="5.5" y1="5.5" x2="10.5" y2="10.5" stroke="rgba(0,0,0,0.45)" stroke-width="1.8" stroke-linecap="round"/>
      <line x1="10.5" y1="5.5" x2="5.5" y2="10.5" stroke="rgba(0,0,0,0.45)" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'eraser', label: 'Eraser  [4]', key: '4',
    icon: `<svg class="tool-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">
      <path d="M13.5 4L8.5 9l-3.5 4H2v-2.5l5-5 6.5-1.5z"/>
      <path d="M9.5 6.5l3 3"/>
    </svg>`,
  },
];

const ROOM_ICON = `<svg class="tool-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">
  <rect x="2" y="2" width="12" height="12" rx="1"/>
  <line x1="2" y1="6" x2="14" y2="6"/>
  <line x1="8" y1="2" x2="8" y2="14"/>
</svg>`;


export class Toolbar {
  #container;
  #buttons = {};
  #onChange;

  constructor(container, onChange) {
    this.#container = container;
    this.#onChange  = onChange;
    this.#render();
    this.#attachKeyboard();
    this.#attachRoomCreator();
  }

  // ── Render pill ────────────────────────────────────────────────────────────

  #render() {
    this.#container.innerHTML = '';

    for (const tool of TOOLS) {
      const btn = document.createElement('button');
      btn.className = 'tool-pill-btn';
      btn.dataset.tool = tool.id;
      btn.dataset.tip  = tool.label;
      btn.innerHTML    = tool.icon;
      btn.setAttribute('aria-label', tool.label);
      btn.addEventListener('click', () => this.#select(tool.id));
      this.#container.appendChild(btn);
      this.#buttons[tool.id] = btn;
    }

    // Divider
    const div = document.createElement('div');
    div.className = 'tool-pill-divider';
    this.#container.appendChild(div);

    // Room creator
    const roomBtn = document.createElement('button');
    roomBtn.className = 'tool-pill-btn';
    roomBtn.id        = 'btn-room-creator';
    roomBtn.dataset.tip = 'Create Room  [R]';
    roomBtn.innerHTML   = ROOM_ICON;
    roomBtn.setAttribute('aria-label', 'Create Room');
    this.#container.appendChild(roomBtn);

    this.#highlight(AppState.activeTool);
  }

  // ── Tool selection ─────────────────────────────────────────────────────────

  #select(toolId) {
    AppState.activeTool = toolId;
    this.#highlight(toolId);
    this.#onChange();
  }

  #highlight(toolId) {
    for (const [id, btn] of Object.entries(this.#buttons)) {
      btn.classList.toggle('active', id === toolId);
    }
  }

  // ── Keyboard shortcuts ─────────────────────────────────────────────────────

  #attachKeyboard() {
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (document.body.dataset.stage !== 'draw') return;
      const map = { '1': 'wall', '2': 'exit', '3': 'obstacle', '4': 'eraser' };
      if (map[e.key]) this.#select(map[e.key]);
      if (e.key === 'r' || e.key === 'R') {
        document.getElementById('btn-room-creator')?.click();
      }
    });
  }

  // ── Room creator modal ─────────────────────────────────────────────────────

  #attachRoomCreator() {
    const modal  = document.getElementById('room-creator');
    const wInput = document.getElementById('room-w');
    const hInput = document.getElementById('room-h');
    const preview = document.getElementById('room-preview-canvas');
    const sizeLabel = document.getElementById('room-size-label');

    const openModal = () => {
      modal.hidden = false;
      wInput.focus();
      drawPreview();
    };
    const closeModal = () => { modal.hidden = true; };

    document.getElementById('btn-room-creator').addEventListener('click', openModal);
    document.getElementById('btn-room-close').addEventListener('click',   closeModal);
    document.getElementById('btn-room-cancel').addEventListener('click',  closeModal);
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

    document.getElementById('btn-room-create').addEventListener('click', () => {
      const wM = parseFloat(wInput.value)  || 8;
      const hM = parseFloat(hInput.value)  || 6;
      this.#createRoom(wM, hM);
      closeModal();
    });

    // Live preview update
    const drawPreview = () => {
      const wM = parseFloat(wInput.value)  || 8;
      const hM = parseFloat(hInput.value)  || 6;
      const cols = Math.max(3, Math.round(wM / CELL_METERS));
      const rows = Math.max(3, Math.round(hM / CELL_METERS));
      if (sizeLabel) sizeLabel.textContent = `${cols} × ${rows} cells`;
      if (!preview) return;
      const ctx = preview.getContext('2d');
      const PW  = preview.width;
      const PH  = preview.height;
      const S   = Math.min(Math.floor((PW - 16) / cols), Math.floor((PH - 16) / rows));
      const ox  = Math.floor((PW - cols * S) / 2);
      const oy  = Math.floor((PH - rows * S) / 2);
      ctx.clearRect(0, 0, PW, PH);
      // Floor
      ctx.fillStyle = '#f0ede8';
      ctx.fillRect(ox + S, oy + S, (cols - 2) * S, (rows - 2) * S);
      // Walls
      ctx.fillStyle = '#2a2a2a';
      for (let c = 0; c < cols; c++) {
        ctx.fillRect(ox + c * S, oy,                  S, S);  // top
        ctx.fillRect(ox + c * S, oy + (rows - 1) * S, S, S);  // bottom
      }
      for (let r = 1; r < rows - 1; r++) {
        ctx.fillRect(ox,                  oy + r * S, S, S);  // left
        ctx.fillRect(ox + (cols - 1) * S, oy + r * S, S, S);  // right
      }
    };

    wInput?.addEventListener('input', drawPreview);
    hInput?.addEventListener('input', drawPreview);
    wInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') document.getElementById('btn-room-create')?.click(); });
    hInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') document.getElementById('btn-room-create')?.click(); });
    modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  }

  #createRoom(widthM, heightM) {
    const cols = Math.max(3, Math.min(GRID_COLS - 2, Math.round(widthM  / CELL_METERS)));
    const rows = Math.max(3, Math.min(GRID_ROWS - 2, Math.round(heightM / CELL_METERS)));
    const sc   = Math.floor((GRID_COLS - cols) / 2);
    const sr   = Math.floor((GRID_ROWS - rows) / 2);
    const ec   = sc + cols - 1;
    const er   = sr + rows - 1;

    // Save undo snapshot before modifying
    AppState.pushUndo();

    for (let c = sc; c <= ec; c++) {
      AppState.setCell(sr, c, CELL.WALL);
      AppState.setCell(er, c, CELL.WALL);
    }
    for (let r = sr + 1; r < er; r++) {
      AppState.setCell(r, sc, CELL.WALL);
      AppState.setCell(r, ec, CELL.WALL);
    }
    this.#onChange();
  }

}
