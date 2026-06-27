# Agent-Room — Development Plan

## Project Summary

A browser-based pedestrian flow and evacuation simulator for architects. The user sketches a grid-based room layout (walls, exits, obstacles), drops agents, and watches them evacuate in real time using the Social Force Model. The feedback loop is instant — change the geometry, restart the sim, see different behaviour.

---

## Architecture Overview

```
Browser (Vite + Vanilla JS)
    │
    │  HTTP (REST) — load/save grid, start/pause/reset sim
    │  WebSocket   — streams agent positions at ~30fps
    ▼
FastAPI (Python backend)
    │
    ├── Grid model (2D array of cell types)
    ├── Flow field pathfinding (BFS per exit → desired direction maps)
    └── Social Force Model (numpy-vectorised physics loop)
```

**Why this split:**  
The Social Force Model with 100+ agents and numpy vectorisation runs far faster in Python than in JS, and pushing positions over WebSocket avoids blocking the browser's render thread.

---

## Technology Stack

| Layer | Choice | Reason |
|-------|--------|--------|
| Frontend | Vite + Vanilla JS | No framework overhead; canvas-heavy UI bypasses React's DOM anyway |
| Rendering | HTML5 Canvas (2D) | Grid editor + simulation on the same surface |
| Backend | FastAPI + Uvicorn | Async, WebSocket-native, fast to iterate |
| Simulation math | NumPy | Vectorised agent forces — order-of-magnitude faster than loops |
| Pathfinding | BFS floor fields | Pre-computed per exit; O(1) direction lookup per agent per tick |
| Real-time comms | WebSocket | Low-latency bidirectional; avoids polling |

---

## Folder Structure

```
Agent-Room/
├── backend/
│   ├── simulation/
│   │   ├── __init__.py
│   │   ├── grid.py             # Grid data model + cell types
│   │   ├── flow_field.py       # BFS floor field computation per exit
│   │   └── social_force.py     # Social Force Model physics loop
│   ├── api/
│   │   ├── __init__.py
│   │   ├── routes.py           # REST: /grid, /sim/start, /sim/pause, /sim/reset
│   │   └── websocket.py        # WebSocket: streams agent positions
│   ├── main.py                 # FastAPI app entry + CORS + lifespan
│   └── requirements.txt
│
├── frontend/
│   ├── src/
│   │   ├── canvas/
│   │   │   ├── GridEditor.js   # Click/drag to paint walls, exits, obstacles
│   │   │   └── Renderer.js     # Draws grid + animated agents each frame
│   │   ├── ui/
│   │   │   ├── Toolbar.js      # Tool selector: Wall | Exit | Obstacle | Agent | Eraser
│   │   │   ├── ControlPanel.js # Play / Pause / Reset, speed slider, agent count
│   │   │   └── StatsPanel.js   # Live: time elapsed, agents remaining, evacuated
│   │   ├── network/
│   │   │   └── SimSocket.js    # WebSocket client, parses position frames
│   │   ├── state/
│   │   │   └── AppState.js     # Single source of truth: grid, tool, sim status
│   │   └── main.js             # Bootstrap: wires canvas, UI, socket together
│   ├── index.html
│   ├── vite.config.js          # Proxy /api and /ws to backend in dev
│   └── package.json
│
├── .env                        # PORT, HOST, GRID_SIZE (not committed)
├── .env.example                # Template with all keys, empty values
└── .gitignore
```

---

## Core Concepts

### Cell Types (Grid)
| Value | Meaning |
|-------|---------|
| 0 | Empty (walkable) |
| 1 | Wall (impassable) |
| 2 | Exit (destination) |
| 3 | Obstacle (impassable, visually distinct) |

### Flow Field Pathfinding
For each exit cell, a BFS expands outward across walkable cells, recording the distance-to-exit at each cell. The gradient of this distance field gives every agent the locally optimal direction toward that exit. Agents head toward their nearest exit by default. This runs once after grid submission and is cached until the grid changes.

### Social Force Model (Helbing et al., 1995)
Each agent `i` experiences three forces each tick:

1. **Driving force** — pulls agent toward desired velocity (from flow field direction × preferred speed)
2. **Agent–agent repulsion** — exponential repulsion from nearby agents, creates personal space
3. **Wall repulsion** — exponential repulsion from the nearest wall, prevents clipping

`F_total = F_drive + Σ F_agent + Σ F_wall`

Positions are integrated with a simple Euler step (`Δt ≈ 0.05s`). When an agent reaches an exit cell it is removed. NumPy vectorises the pairwise force calculations across all agents simultaneously.

---

## Development Phases

### Phase 1 — Project Scaffold
- [ ] Create Python virtual environment (`backend/venv`)
- [ ] Write `backend/requirements.txt` (fastapi, uvicorn, numpy, python-dotenv, websockets)
- [ ] Install backend dependencies
- [ ] Initialise Vite project in `frontend/` (`npm create vite@latest`)
- [ ] Install frontend dependencies (no external sim libraries — all custom)
- [ ] Create `.env`, `.env.example`, `.gitignore`
- [ ] Create folder skeleton (all dirs and empty `__init__.py` files)

### Phase 2 — Grid Editor (Frontend)
- [ ] Canvas sized to a configurable grid (default 40×30 cells)
- [ ] `GridEditor.js`: mousedown + mousemove to paint/erase cells
- [ ] Tool switching via `Toolbar.js` (Wall, Exit, Obstacle, Agent spawn zone, Eraser)
- [ ] Visual colour scheme: walls dark grey, exits green, obstacles orange, empty white
- [ ] Grid serialised to JSON for sending to backend
- [ ] "Submit Grid" triggers REST POST to `/api/grid`

### Phase 3 — Backend Simulation Engine
- [ ] `grid.py`: Grid class, cell-type constants, JSON serialisation/deserialisation
- [ ] `flow_field.py`: BFS per exit, returns per-cell direction vectors; handles multiple exits (agents go to nearest)
- [ ] `social_force.py`: Agent dataclass (position, velocity, mass, radius); vectorised force loop; Euler integration; exit detection + removal
- [ ] Unit-testable in isolation (no FastAPI needed)

### Phase 4 — API + WebSocket
- [ ] `routes.py`: `POST /api/grid` (store grid, compute flow fields), `POST /api/sim/start`, `POST /api/sim/pause`, `POST /api/sim/reset`
- [ ] `websocket.py`: `/ws/sim` — on connect, run simulation loop, broadcast agent positions as JSON frames `{agents: [{id, x, y, vx, vy},...], t, evacuated}` at 30fps
- [ ] `main.py`: FastAPI app, CORS (allow localhost:5173 in dev), mount routes and websocket
- [ ] Frontend `SimSocket.js`: connect to WS, parse frames, push to `AppState`

### Phase 5 — Simulation Rendering & UI
- [ ] `Renderer.js`: `requestAnimationFrame` loop; draws grid cells then agents as circles with direction arrow
- [ ] Colour agents by speed (blue=slow → red=fast) to visualise pressure and bottlenecks
- [ ] `ControlPanel.js`: Play/Pause button, Reset, speed multiplier (0.25×–4×), initial agent count input
- [ ] `StatsPanel.js`: Live counters — elapsed time, agents remaining, evacuated count
- [ ] Spawn agents randomly in empty cells on sim start (or let user paint a spawn zone)

### Phase 6 — Polish & Robustness
- [x] Validation: warn if no exits placed before starting sim
- [x] Handle disconnected WebSocket (auto-reconnect with exponential back-off)
- [x] Keyboard shortcuts: `Space` = play/pause, `R` = reset, `1–4` = tool select
- [x] Grid clear button
- [x] Responsive layout that scales the canvas to the viewport
- [x] CORS locked to env-configured origin for any non-local deployment

### Phase 7 — Post-MVP Additions
- [x] In-app history panel (right column) with thumbnail cards and user-typed names
- [x] PNG and SVG export of canvas + heatmap
- [x] Always-on heatmap; post-completion traffic-light scale (sqrt-contrast) + choke-point red borders
- [x] Stuck-agent fix: flow-field-aware kick (60% exit direction + 40% perpendicular) after 20 consecutive low-speed ticks
- [x] Obstacle colour → grey (#6b7280); exit threshold lines → dark charcoal (#4a4a52)
- [x] Density ruler overlay on canvas edges (metres scale)
- [x] Bilinear wall-distance sampling for smoother wall physics

### Phase 8 — UI Redesign + Analysis Improvements
- [x] **A** CSS design tokens update + typography scale (monospace stat values, type scale)
- [x] **B** Workflow step indicator (Draw → Submit → Simulate) centered in header
- [x] **C** Dominant Play/Pause toggle button; speed control as 5 discrete pills (¼× ½× 1× 2× 4×); canvas border glow by sim state
- [x] **D** SVG icons for tool buttons; left accent bar for active tool
- [x] **E** Empty-state guidance overlay on blank canvas
- [x] **F** Pulsing status dot in header (blue running, amber paused, gold done)
- [x] **G** History card improvements (timestamp, slide-in animation, hover lift)
- [x] **H** Cursor paint preview — ghost cell under cursor while in draw mode
- [x] **Heatmap absolute normalization** — `ref = max(actualMax, avgPerCell × 4)`; prevents light-traffic runs falsely saturating to red
- [x] **Speed-based choke-point detection** — red border only when density t > 0.35 AND average agent speed < 0.4 cells/s; distinguishes fast corridors from true bottlenecks; border brightness scales with slowness; SVG export matches

---

## Environment Variables (`.env`)

```
BACKEND_HOST=127.0.0.1
BACKEND_PORT=8000
GRID_COLS=40
GRID_ROWS=30
CELL_SIZE=20
ALLOWED_ORIGIN=http://localhost:5173
```

---

## Key Design Constraints

- **No commits, no pushes** — git is for local history only during development.
- **All secrets / config in `.env`** — never hardcoded.
- **`venv` is local** — not committed, recreatable from `requirements.txt`.
- **`node_modules` not committed** — recreatable from `package.json`.
- **No global state on the frontend beyond `AppState.js`** — single source of truth.

---

## Running the Project (once built)

```bash
# Terminal 1 — backend
cd backend
venv/Scripts/activate        # Windows
pip install -r requirements.txt
uvicorn main:app --reload

# Terminal 2 — frontend
cd frontend
npm install
npm run dev
# Open http://localhost:5173
```
