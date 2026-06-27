# Agent-Room

Browser-based pedestrian evacuation simulator. Sketch a grid layout, place exits and obstacles, and watch agents auto-spawned inside the room evacuate in real time using the Social Force Model.

## Status

Phases 1–6 complete + post-MVP additions in progress.

| Phase | Description | Status |
|-------|-------------|--------|
| 1 | Project scaffold, venv, Vite, .env | ✅ Done |
| 2 | Grid editor (click/drag, tools, colours) | ✅ Done |
| 3 | Simulation engine (grid, flow field, SFM) | ✅ Done |
| 4 | FastAPI REST + WebSocket integration | ✅ Done |
| 5 | Visualisation — density heatmap, agent glow, completion banner, stats | ✅ Done |
| 6 | Polish — auto-spawn, bilinear wall physics, heatmap persistence, responsive grid | ✅ Done |
| 7 | Post-MVP additions — save/export, history panel, always-on heatmap, stuck fix, colour scheme | ✅ Done |
| 8 | UI redesign — workflow indicator, icon toolbar, play button, canvas glow, typography | 🔜 Planned (`ui_design.md`) |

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

1. Select a tool from the sidebar (or press `1`–`4`)
2. Click/drag on the canvas to paint cells — draw walls around a room, place obstacles inside, add at least one exit
3. Set agent count in the sidebar
4. Click **Submit Scenario** — backend computes flow fields, auto-detects the enclosed room, and places agents inside; they appear immediately
5. Click **▶ Play** (or press Space) — simulation starts streaming via WebSocket
6. Press **↺ Reset** (or R) to re-run the same layout; **Clear** wipes the canvas
7. After completion the heatmap stays visible — yellow→orange→red shows traffic intensity; red-bordered cells are choke points
8. Click **+ Save** in the right panel to name and save the current layout as a thumbnail card; click any card to restore it
9. Use **⬇ PNG** or **⬇ SVG** in the Export section to download the current canvas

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
│   │   ├── config.js         # GRID_COLS (dynamic), GRID_ROWS, CELL_SIZE, CELL, CELL_COLOR
│   │   ├── state/
│   │   │   └── AppState.js   # Single source of truth: grid, tool, agents, stats
│   │   ├── canvas/
│   │   │   ├── GridEditor.js # Mousedown/move painting; right-click = erase
│   │   │   └── Renderer.js   # Cells → heatmap (live+accumulated) → agents → banner
│   │   ├── ui/
│   │   │   ├── Toolbar.js       # Tool buttons with SVG-icon swatches and keyboard shortcuts
│   │   │   ├── ControlPanel.js  # Play/Pause/Reset, speed pills, agent count, export buttons
│   │   │   ├── StatsPanel.js    # Live: time, remaining/total, evacuated, rate
│   │   │   └── HistoryPanel.js  # Session layout history: save, thumbnail, restore, delete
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
├── dev_plan.md               # Original phase breakdown
└── ui_design.md              # UI redesign proposal (Phase 8)
```

---

## Cell types

| Value | Name     | Canvas colour | Passable |
|-------|----------|---------------|---------|
| 0 | Empty    | off-white `#f0ede8` | ✅ |
| 1 | Wall     | charcoal `#2a2a2a`  | ❌ |
| 2 | Exit     | floor colour + dark charcoal lines `#4a4a52` | ✅ (evacuation target) |
| 3 | Obstacle | medium grey `#6b7280` | ❌ |

> The Spawn cell type (4) still exists in `grid.py` for API compatibility but is no longer exposed in the UI. Agents auto-spawn in the enclosed room area instead.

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
| Wall repulsion | `A_wall * exp((r_agent − d_boundary) / B_wall) * grad_wall` |

Key implementation details:
- **Flow fields** — multi-source BFS from all exit cells; O(1) desired direction per agent per tick
- **Wall distance** — precomputed via `scipy.ndimage.distance_transform_edt`; gradient cached as unit vectors
- **Bilinear wall sampling** — wall distance and gradient bilinearly interpolated at each agent's fractional position; 0.5 subtracted to convert cell-centre distance to physical boundary distance; prevents agents overlapping walls at cell edges
- **Pairwise forces** — NumPy-vectorised over all agents simultaneously
- **Euler integration** — dt = 0.05 s; velocity capped at 3.0 cells/s
- **Hard radius constraint** — after integration, agents within `AGENT_RADIUS` of any wall boundary are pushed clear and wall-ward velocity cancelled
- **Exit detection** — agent removed when within 1.2 cells of any exit cell centre
- **Auto-spawn** — border flood-fill from all exterior empty cells identifies the enclosed room interior; agents spawn only inside (exits act as flood-fill barriers)
- **Stuck detection** — per-agent `stuck_counter`; if speed < 0.08 cells/s for 20 consecutive ticks (~1 s), a flow-field-aligned kick (60% toward exit + 40% sideways) of 1.5 cells/s is applied; resets counter; prevents force-balance deadlocks at corners
- **Speed scale** — controlled via `/api/sim/speed`; multiplies steps-per-frame in the WS loop
- **Heatmap normalization** — post-completion density is scaled against `max(actualMax, avgPerCell × 4)` so light-traffic runs don't falsely saturate to red; choke-point detection requires BOTH above-median density (t > 0.35) AND low average speed (< 0.4 cells/s); border intensity scales with how slow agents were; this distinguishes true bottlenecks from fast-moving high-throughput corridors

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

1. **Ruler** — metre-scale ruler strips on top and left edges
2. **Cell fill** — colour per cell type; exits rendered as opening with dark gradient + threshold lines
3. **Grid lines** — subtle 0.5 px lines
4. **Density heatmap** — always on; live (yellow→red, low opacity) during simulation; post-completion switches to high-contrast traffic-light scale (yellow→orange→red, sqrt-scaled, opacity 0.22–0.90); choke-point red borders drawn in a second pass via speed-based detection (see below)
5. **Agents** — HSL circles (blue=slow → red=fast), glow shadow, white direction arrow
6. **Completion banner** — compact non-blocking green bar at top of canvas

---

## Key bindings

| Key | Action |
|-----|--------|
| `1` | Wall tool |
| `2` | Exit tool |
| `3` | Obstacle tool |
| `4` | Eraser |
| `Space` | Play / Pause |
| `R` | Reset simulation |
| Right-click on canvas | Erase cell |

---

## REST API

| Method | Path | Body | Response |
|--------|------|------|----------|
| POST | `/api/grid` | `{rows, cols, cells[][], agentCount}` | `{status, agents, snapshot}` |
| POST | `/api/sim/start` | — | `{status}` |
| POST | `/api/sim/pause` | — | `{status}` |
| POST | `/api/sim/reset` | — | `{status}` |
| POST | `/api/sim/speed` | `{value: 0.25–8}` | `{speed}` |
| WS | `/ws/sim` | — | frame JSON at ~30 fps |

`/api/grid` returns `snapshot` (initial agent positions) so the frontend can render agents immediately before Play is pressed.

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

> `GRID_COLS` in `.env` is a fallback default. The frontend computes `GRID_COLS` dynamically on first load (height-constrained cell size, then columns filled to canvas width) so the grid always fills the available area.

---

## Rules

- **Never commit or push to git.**
- All config in `.env` — never hardcode.
- `backend/venv/` — not committed; recreate with `pip install -r requirements.txt`.
- `frontend/node_modules/` — not committed; recreate with `npm install`.
