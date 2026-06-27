import { AppState } from '../state/AppState.js';

const TOOLS = [
  {
    id: 'wall', label: 'Wall', key: '1',
    icon: `<svg class="tool-icon" viewBox="0 0 14 14" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
      <rect x="1" y="5" width="12" height="4" rx="0.5"/>
    </svg>`,
  },
  {
    id: 'exit', label: 'Exit', key: '2',
    icon: `<svg class="tool-icon" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">
      <path d="M9 2H3v10h6"/>
      <path d="M11 7H6"/>
      <path d="M9 5l2 2-2 2"/>
    </svg>`,
  },
  {
    id: 'obstacle', label: 'Obstacle', key: '3',
    icon: `<svg class="tool-icon" viewBox="0 0 14 14" xmlns="http://www.w3.org/2000/svg">
      <rect x="2" y="2" width="10" height="10" rx="1" fill="currentColor"/>
      <line x1="5" y1="5" x2="9" y2="9" stroke="rgba(0,0,0,0.5)" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="9" y1="5" x2="5" y2="9" stroke="rgba(0,0,0,0.5)" stroke-width="1.5" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'eraser', label: 'Eraser', key: '4',
    icon: `<svg class="tool-icon" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 3.5L7.5 8l-3 3.5H2V9.5L6.5 5l5.5-1.5z"/>
      <path d="M8.5 5.5l2.5 2"/>
    </svg>`,
  },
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
      btn.innerHTML = `${tool.icon}<span class="tool-label">${tool.label}</span><kbd>${tool.key}</kbd>`;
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
      const map = { '1': 'wall', '2': 'exit', '3': 'obstacle', '4': 'eraser' };
      if (map[e.key]) this.#select(map[e.key]);
    });
  }
}
