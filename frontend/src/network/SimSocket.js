import { AppState } from '../state/AppState.js';

const WS_PATH = '/ws/sim';
const RECONNECT_DELAY = 2000;

export class SimSocket {
  #ws = null;
  #onFrame;
  #dead = false;

  constructor(onFrame) {
    this.#onFrame = onFrame;
  }

  connect() {
    if (this.#dead) return;
    // Already have an open or connecting socket — don't create another
    if (this.#ws && (this.#ws.readyState === WebSocket.OPEN || this.#ws.readyState === WebSocket.CONNECTING)) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.#ws = new WebSocket(`${proto}//${location.host}${WS_PATH}`);

    this.#ws.addEventListener('message', (e) => {
      const snap = JSON.parse(e.data);
      AppState.agents          = snap.agents;
      AppState.stats.elapsed   = snap.elapsed;
      AppState.stats.remaining = snap.remaining;
      AppState.stats.evacuated = snap.evacuated;
      AppState.stats.stranded  = snap.stranded ?? 0;
      AppState.stats.timedOut  = snap.timedOut ?? 0;
      AppState.blocked         = snap.blocked ?? [];
      AppState.stats.waiting     = snap.waiting ?? 0;
      AppState.stats.preMovement = snap.preMovement ?? 0;
      AppState.stats.phase       = snap.phase ?? 'evacuating';

      if (snap.done && AppState.simStatus === 'running') {
        AppState.simStatus      = 'done';
        AppState.completionTime = snap.elapsed;
      }

      this.#onFrame();
    });

    this.#ws.addEventListener('close', () => {
      if (!this.#dead) setTimeout(() => this.connect(), RECONNECT_DELAY);
    });

    this.#ws.addEventListener('error', () => this.#ws.close());
  }

  disconnect() {
    this.#dead = true;
    this.#ws?.close();
  }
}
