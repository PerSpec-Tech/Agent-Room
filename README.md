# Agent-Room

A browser-based pedestrian evacuation simulator. Sketch a room layout on a grid, place exits and obstacles, then watch agents evacuate in real time using the **Social Force Model**.

---

## What it does

- **Draw** walls, exits, and obstacles on a grid canvas
- **Submit** the layout — the backend computes flow fields and auto-spawns agents inside the enclosed room
- **Simulate** — agents evacuate in real time, driven by Helbing's Social Force Model (1995/2000)
- **Analyse** — a density heatmap persists after completion; choke points are highlighted with red borders only where agents were both dense **and** slow

---

## Features

| Feature | Details |
|---------|---------|
| Grid editor | Click/drag to paint walls, exits, obstacles; right-click to erase |
| Auto-spawn | Agents appear only inside the room — no manual placement |
| Social Force Model | Vectorised NumPy physics: driving force + agent repulsion + bilinear wall repulsion |
| Flow fields | Multi-source BFS from exits; O(1) direction lookup per agent per tick |
| Density heatmap | Absolute normalisation (`ref = max(peak, avgPerCell × 4)`) — light-traffic runs stay light |
| Choke detection | Red border = high density **and** low average speed (< 0.4 cells/s) |
| Stuck fix | Flow-field-aligned kick after 20 low-speed ticks; prevents corner deadlocks |
| Speed control | 5 discrete speed pills: ¼× ½× 1× 2× 4× |
| Export | PNG and SVG download (heatmap + choke borders included in SVG) |
| History panel | Save named layout thumbnails; restore any previous scenario |
| Workflow indicator | 3-step header strip (Draw → Submit → Simulate) advances automatically |
| Canvas glow | Blue pulse (running), amber (paused), green (done) |

---

## Quick start

Two terminals required.

```bash
# Terminal 1 — backend
cd backend
python -m venv venv
venv\Scripts\activate          # Windows PowerShell
pip install -r requirements.txt
uvicorn main:app --reload      # http://127.0.0.1:8000

# Terminal 2 — frontend
cd frontend
npm install
npm run dev                    # http://localhost:5173
```

Open **http://localhost:5173**.

---

## Usage

1. Select a tool (`1`–`4`) or click a toolbar button
2. Click/drag on the canvas to paint — draw walls around a room, add obstacles, place at least one exit
3. Set agent count in the sidebar
4. Click **Submit Scenario** — agents appear immediately in the room interior
5. Click **▶ Play** (or `Space`) to start the simulation
6. Press **↺ Reset** (`R`) to re-run the same layout, or **Clear** to wipe the canvas
7. After completion, inspect the heatmap — yellow→orange→red shows traffic intensity; red-bordered cells are choke points
8. Click **+ Save** to store the current layout as a named card in the history panel
9. Use **⬇ PNG** or **⬇ SVG** to export the canvas

### Key bindings

| Key | Action |
|-----|--------|
| `1` | Wall tool |
| `2` | Exit tool |
| `3` | Obstacle tool |
| `4` | Eraser |
| `Space` | Play / Pause |
| `R` | Reset simulation |
| Right-click | Erase cell |

---

## Architecture

```
Browser (Vite + Vanilla JS)
    │
    │  HTTP (REST)  — submit grid, control simulation
    │  WebSocket    — agent positions streamed at ~30 fps
    ▼
FastAPI (Python)
    ├── Grid model         grid.py
    ├── Flow field (BFS)   flow_field.py
    └── Social Force Model social_force.py  (NumPy vectorised)
```

### Simulation model

```
F_total = F_drive + Σ F_agent_repulsion + Σ F_wall_repulsion
```

- **Driving** — `mass × (v_desired − v_actual) / τ`
- **Agent repulsion** — `A_soc × exp((r_sum − dist) / B_soc)`
- **Wall repulsion** — bilinear-interpolated EDT gradient; 0.5 offset converts cell-centre distance to physical boundary distance
- **Integration** — Euler, dt = 0.05 s; velocity capped at 3.0 cells/s
- **Exit detection** — agent removed within 1.2 cells of any exit centre

### REST API

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/grid` | Submit layout; returns initial agent snapshot |
| POST | `/api/sim/start` | Start / resume simulation |
| POST | `/api/sim/pause` | Pause simulation |
| POST | `/api/sim/reset` | Reset to initial agent positions |
| POST | `/api/sim/speed` | Set speed multiplier `{value: 0.25–8}` |
| WS | `/ws/sim` | Stream agent frames at ~30 fps |

---

## Project structure

```
Agent-Room/
├── backend/
│   ├── simulation/
│   │   ├── grid.py           # Grid dataclass, cell-type constants
│   │   ├── flow_field.py     # Multi-source BFS → per-cell direction vectors
│   │   └── social_force.py   # SFM physics loop, Simulation class
│   ├── api/
│   │   ├── routes.py         # REST endpoints
│   │   └── websocket.py      # WS broadcast loop (~30 fps)
│   ├── state.py              # SimState singleton
│   ├── main.py               # FastAPI app + CORS + lifespan
│   └── requirements.txt
│
├── frontend/
│   ├── src/
│   │   ├── config.js         # Grid dimensions, cell types, colours
│   │   ├── state/AppState.js # Single source of truth
│   │   ├── canvas/
│   │   │   ├── GridEditor.js # Paint cells; hover preview
│   │   │   └── Renderer.js   # Draw grid, heatmap, agents, overlays
│   │   ├── ui/
│   │   │   ├── Toolbar.js       # SVG-icon tool buttons
│   │   │   ├── ControlPanel.js  # Play/Pause/Reset, speed pills, export
│   │   │   ├── StatsPanel.js    # Live counters + status dot
│   │   │   └── HistoryPanel.js  # Save/restore named layouts
│   │   ├── network/SimSocket.js # WebSocket client + auto-reconnect
│   │   └── main.js              # Bootstrap, keyboard shortcuts
│   ├── index.html
│   ├── vite.config.js        # Dev proxy /api /ws → backend
│   └── package.json
│
├── .env.example              # Config template
└── .gitignore
```

---

## Configuration

Copy `.env.example` to `.env` and adjust as needed:

```
BACKEND_HOST=127.0.0.1
BACKEND_PORT=8000
GRID_COLS=40
GRID_ROWS=30
CELL_SIZE=20
ALLOWED_ORIGIN=http://localhost:5173
```

`GRID_COLS` in `.env` is a fallback — the frontend computes columns dynamically to fill the available canvas width.

---

## Tech stack

| Layer | Choice |
|-------|--------|
| Frontend | Vite + Vanilla JS (no framework) |
| Rendering | HTML5 Canvas 2D |
| Backend | FastAPI + Uvicorn |
| Simulation | NumPy (vectorised) |
| Pathfinding | BFS floor fields |
| Real-time | WebSocket |
