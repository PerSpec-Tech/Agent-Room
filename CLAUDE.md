# Agent-Room

Browser-based pedestrian evacuation simulator. Sketch a grid layout, place exits, obstacles and spawn zones, drop agents, and watch them evacuate in real time using the Social Force Model.

## Status

Phases 1–5 complete and verified. Phase 6 (polish) pending.

| Phase | Description | Status |
|-------|-------------|--------|
| 1 | Project scaffold, venv, Vite, .env | ✅ Done |
| 2 | Grid editor (click/drag, tools, colours) | ✅ Done |
| 3 | Simulation engine (grid, flow field, SFM) | ✅ Done |
| 4 | FastAPI REST + WebSocket integration | ✅ Done |
| 5 | Visualisation — density heatmap, agent glow, completion overlay, stats | ✅ Done |
| 6 | Polish — keyboard shortcuts, validation, error handling, responsive | 🔲 Pending |

---

## How to run

Two terminals required.

```bash
# Terminal 1 — backend (FastAPI + simulation engine)
cd backend
venv/Scripts/activate          # Windows PowerShell
uvicorn main:app --reload      # runs on http://127.0.0.1:8000

# Terminal 2 — frontend (Vite dev server)
cd frontend
npm run dev                    # runs on http://localhost:5173
```

Open **http://localhost:5173** in the browser.

---

## User workflow

1. Select a tool from the sidebar (or press 1–5)
2. Click/drag on the canvas to paint cells
3. Set agent count in the sidebar
4. Click **Submit Grid** — backend computes flow fields and spawns agents
5. Click **▶ Play** (or press Space) — simulation starts streaming via WebSocket
6. Press **↺ Reset** (or R) to re-run the same layout; **Clear** wipes the canvas

---

## Project structure

```
Agent-Room/
├── backend/
│   ├── simulation/
│   │   ├── grid.py           # Grid dataclass, cell-type constants, passable mask
│   │   ├── flow_field.py     # Multi-source BFS → per-cell direction vectors
│   │   └── social_force.py   # SFM physics loop (NumPy vectorised), Simulation class
│   ├── api/
│   │   ├── routes.py         # POST /api/grid  /sim/start  /sim/pause  /sim/reset  /sim/speed
│   │   └── websocket.py      # Background asyncio task + /ws/sim broadcast at ~30 fps
│   ├── state.py              # SimState singleton shared by routes and websocket
│   ├── main.py               # FastAPI app, CORS, lifespan (starts sim loop task)
│   └── requirements.txt
│
├── frontend/
│   ├── src/
│   │   ├── config.js         # GRID_COLS/ROWS, CELL_SIZE, CELL, CELL_COLOR, TOOL_TO_CELL
│   │   ├── state/
│   │   │   └── AppState.js   # Single source of truth: grid, tool, agents, stats, completionTime
│   │   ├── canvas/
│   │   │   ├── GridEditor.js # Mousedown/move painting; right-click = erase
│   │   │   └── Renderer.js   # Cells → density heatmap → agents (glow+arrow) → completion overlay
│   │   ├── ui/
│   │   │   ├── Toolbar.js    # Tool buttons with colour swatches and keyboard shortcuts
│   │   │   ├── ControlPanel.js  # Play/Pause/Reset, speed slider, agent count, Submit/Clear
│   │   │   └── StatsPanel.js    # Live: time, remaining/total, evacuated, rate; completion banner
│   │   ├── network/
│   │   │   └── SimSocket.js  # WebSocket client; auto-reconnect; sets AppState on each frame
│   │   └── main.js           # Bootstrap: wires all modules, fetch helpers, keyboard shortcuts
│   ├── index.html
│   ├── vite.config.js        # Dev proxy: /api and /ws → http(s)://127.0.0.1:8000
│   └── package.json
│
├── .env                      # Local config (not committed)
├── .env.example              # Template
├── .gitignore
└── dev_plan.md               # Full development plan with phase breakdown
```

---

## Cell types

| Value | Name     | Canvas colour | Passable |
|-------|----------|---------------|---------|
| 0 | Empty    | off-white `#f0ede8` | ✅ |
| 1 | Wall     | charcoal `#2a2a2a`  | ❌ |
| 2 | Exit     | green `#16a34a`     | ✅ (evacuation target) |
| 3 | Obstacle | orange `#ea580c`    | ❌ |
| 4 | Spawn    | blue `#3b82f6`      | ✅ (agent start zone) |

---

## Simulation model

**Social Force Model** (Helbing et al. 1995 / 2000):

```
F_total = F_drive + Σ F_agent_repulsion + Σ F_wall_repulsion
```

| Component | Formula |
|-----------|---------|
| Driving | `mass * (v_desired − v_actual) / tau` |
| Agent repulsion | `A_soc * exp((r_sum − dist) / B_soc) * unit_vec` |
| Wall repulsion | `A_wall * exp((r_agent − d_wall) / B_wall) * grad_wall` |

Key implementation details:
- **Flow fields** — multi-source BFS from all exit cells; O(1) desired direction per agent per tick
- **Wall distance** — precomputed via `scipy.ndimage.distance_transform_edt`; gradient cached as unit vectors
- **Pairwise forces** — NumPy-vectorised over all agents simultaneously (~1.5 ms/step for 50 agents)
- **Euler integration** — dt = 0.05 s; velocity capped at 3.0 cells/s
- **Exit detection** — agent removed when within 1.2 cells of any exit cell centre
- **Speed scale** — controlled via `/api/sim/speed`; multiplies steps-per-frame in the WS loop

### WebSocket data frame (JSON)
```json
{
  "agents":    [{ "id": 0, "x": 5.2, "y": 3.1, "vx": 0.8, "vy": -1.1 }],
  "elapsed":   4.5,
  "remaining": 18,
  "evacuated": 2,
  "done":      false
}
```

---

## Visual layers (Renderer.js draw order)

1. **Cell fill** — colour per cell type
2. **Grid lines** — subtle 0.5 px lines
3. **Density heatmap** — yellow→orange→red overlay proportional to agents/cell; reveals bottlenecks
4. **Agents** — HSL circles (blue=slow → green → red=fast), glow shadow, white direction arrow
5. **Completion overlay** — dark backdrop + green checkmark + stats when all agents evacuate

---

## Key bindings

| Key | Action |
|-----|--------|
| `1` | Wall tool |
| `2` | Exit tool |
| `3` | Obstacle tool |
| `4` | Spawn zone tool |
| `5` | Eraser |
| `Space` | Play / Pause |
| `R` | Reset simulation |
| Right-click on canvas | Erase cell |

---

## REST API

| Method | Path | Body | Response |
|--------|------|------|----------|
| POST | `/api/grid` | `{rows, cols, cells[][], agentCount}` | `{status, agents}` |
| POST | `/api/sim/start` | — | `{status}` |
| POST | `/api/sim/pause` | — | `{status}` |
| POST | `/api/sim/reset` | — | `{status}` |
| POST | `/api/sim/speed` | `{value: 0.25–8}` | `{speed}` |
| WS | `/ws/sim` | — | frame JSON at ~30 fps |

---

## Environment variables (`.env`)

```
BACKEND_HOST=127.0.0.1
BACKEND_PORT=8000
GRID_COLS=40
GRID_ROWS=30
CELL_SIZE=20
ALLOWED_ORIGIN=http://localhost:5173
```

---

## Rules

- **Never commit or push to git.**
- All config in `.env` — never hardcode.
- `backend/venv/` — not committed; recreate with `pip install -r requirements.txt`.
- `frontend/node_modules/` — not committed; recreate with `npm install`.
