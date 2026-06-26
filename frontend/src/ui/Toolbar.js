import { AppState } from '../state/AppState.js';

const TOOLS = [
  { id: 'wall',     label: 'Wall',      key: '1', color: '#2a2a2a' },
  { id: 'exit',     label: 'Exit',      key: '2', color: '#16a34a' },
  { id: 'obstacle', label: 'Obstacle',  key: '3', color: '#ea580c' },
  { id: 'agent',    label: 'Spawn',     key: '4', color: '#3b82f6' },
  { id: 'eraser',   label: 'Eraser',    key: '5', color: '#555' },
];

export class Toolbar {
  #container;
  #buttons = {};
  #onChange;

  constructor(container, onChange) {
    this.#container = container;
    this.#onChange = onChange;
    this.#render();
    this.#attachKeyboard();
  }

  #render() {
    const header = document.createElement('p');
    header.className = 'sidebar-label';
    header.textContent = 'Tools';
    this.#container.appendChild(header);

    for (const tool of TOOLS) {
      const btn = document.createElement('button');
      btn.className = 'tool-btn';
      btn.dataset.tool = tool.id;
      btn.innerHTML = `<span class="tool-swatch" style="background:${tool.color}"></span>${tool.label}<kbd>${tool.key}</kbd>`;
      btn.addEventListener('click', () => this.#select(tool.id));
      this.#container.appendChild(btn);
      this.#buttons[tool.id] = btn;
    }
    this.#highlight(AppState.activeTool);
  }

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

  #attachKeyboard() {
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      const map = { '1': 'wall', '2': 'exit', '3': 'obstacle', '4': 'agent', '5': 'eraser' };
      if (map[e.key]) this.#select(map[e.key]);
    });
  }
}
