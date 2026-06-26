import { AppState } from './state/AppState.js';
import { Renderer } from './canvas/Renderer.js';
import { GridEditor } from './canvas/GridEditor.js';
import { Toolbar } from './ui/Toolbar.js';
import { ControlPanel } from './ui/ControlPanel.js';
import { StatsPanel } from './ui/StatsPanel.js';

const canvas  = document.getElementById('sim-canvas');
const renderer = new Renderer(canvas);
const stats    = new StatsPanel(document.getElementById('stats-panel'));

function redraw() { renderer.draw(); }

new Toolbar(document.getElementById('toolbar'), () => {});

const controls = new ControlPanel(document.getElementById('controls'), {
  onPlay() {
    AppState.simStatus = 'running';
    stats.render();
  },
  onPause() {
    AppState.simStatus = 'paused';
    stats.render();
  },
  onReset() {
    AppState.simStatus = 'idle';
    AppState.agents = [];
    AppState.stats  = { elapsed: 0, remaining: 0, evacuated: 0 };
    stats.render();
    redraw();
  },
  onClear() {
    AppState.clearGrid();
    stats.render();
    redraw();
  },
  async onSubmit() {
    // Phase 4: POST grid to backend
    console.log('Grid payload:', JSON.stringify(AppState.toJSON()));
  },
});

controls.attachSpaceKey(() => {
  if (AppState.simStatus === 'running') {
    AppState.simStatus = 'paused';
  } else {
    AppState.simStatus = 'running';
  }
  stats.render();
});

new GridEditor(canvas, redraw);

redraw();
