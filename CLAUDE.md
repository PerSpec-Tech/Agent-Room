# Agent-Room

Browser-based pedestrian evacuation simulator. Sketch a grid layout, place exits and obstacles, drop agents, watch them evacuate using the Social Force Model — all in real time.

## How to run

Two terminals required.

```bash
# Terminal 1 — backend
cd backend
venv/Scripts/activate        # Windows
uvicorn main:app --reload

# Terminal 2 — frontend
cd frontend
npm run dev
# Open http://localhost:5173
```

## Project structure

```
backend/
  simulation/
    grid.py          # Grid model, cell types, JSON serialisation
    flow_field.py    # BFS floor field computation per exit
    social_force.py  # Social Force Model physics loop (NumPy)
  api/
    routes.py        # REST: POST /api/grid, /api/sim/start, /api/sim/pause, /api/sim/reset
    websocket.py     # WebSocket /ws/sim — streams agent positions at ~30 fps
  main.py            # FastAPI app, CORS, mounts routes
  requirements.txt

frontend/
  src/
    config.js        # Grid constants, cell types, color map
    state/AppState.js
    canvas/
      GridEditor.js  # Click/drag grid painting
      Renderer.js    # Canvas draw loop
    ui/
      Toolbar.js     # Tool selector (keys 1–5)
      ControlPanel.js
      StatsPanel.js
    network/SimSocket.js  # WebSocket client
    main.js
  index.html
  vite.config.js     # Proxies /api and /ws to backend:8000
```

## Cell types

| Value | Name     | Color   |
|-------|----------|---------|
| 0     | Empty    | off-white |
| 1     | Wall     | charcoal |
| 2     | Exit     | green  |
| 3     | Obstacle | orange |
| 4     | Spawn    | blue   |

## Simulation model

**Social Force Model** (Helbing et al. 1995):

`F_total = F_drive + Σ F_agent_repulsion + Σ F_wall_repulsion`

- **Flow fields** (BFS per exit) give every agent an O(1) desired direction at each tick.
- **NumPy vectorisation** computes pairwise forces across all agents simultaneously.
- **Euler integration** with dt = 0.05 s.
- Agents are removed when they reach an exit cell.

## Key bindings (frontend)

| Key | Action |
|-----|--------|
| 1   | Wall tool |
| 2   | Exit tool |
| 3   | Obstacle tool |
| 4   | Spawn zone tool |
| 5   | Eraser |
| Space | Play / Pause |
| R   | Reset |

Right-click on canvas = erase.

## Environment

All config lives in `.env` at the project root (not committed).
Copy `.env.example` to `.env` to get started.

```
BACKEND_HOST=127.0.0.1
BACKEND_PORT=8000
GRID_COLS=40
GRID_ROWS=30
CELL_SIZE=20
ALLOWED_ORIGIN=http://localhost:5173
```

## Rules

- Never commit or push to git.
- All secrets and config stay in `.env`.
- `backend/venv/` and `frontend/node_modules/` are local only — recreate from `requirements.txt` / `package.json`.
