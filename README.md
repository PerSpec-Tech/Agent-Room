# Agent-Room

A browser-based pedestrian evacuation simulator. Sketch a room on a grid, describe the emergency in plain language, and watch research-backed agents evacuate in real time using the **Social Force Model**.

---

## What it does

- **Draw** walls, exits, and obstacles on a grid canvas
- **Describe** the scenario in plain language — an LLM classifies occupants into behavioural groups (children, staff, mobility-impaired, panicking, etc.) with research-backed movement parameters
- **Submit** the layout — backend computes flow fields and auto-spawns agents with per-group physics parameters
- **Simulate** — agents evacuate in real time, driven by Helbing's Social Force Model; speed shown by fill colour, group identity by ring colour
- **Analyse** — a persistent density heatmap highlights choke points (high density + low speed) after completion

---

## Features

| Feature | Details |
|---------|---------|
| Grid editor | Click/drag to paint walls, exits, obstacles; right-click to erase |
| Scenario AI | Plain-language description → LLM classifies groups → research-backed SFM parameters; 3 preset chips for instant examples |
| Agent stepper | `[−] [count] [+]` inside the scenario card; AI pre-fills the suggested count |
| Per-group physics | Each agent carries individual `desired_speed`, `tau`, `radius` from 8 research profiles |
| Dual agent encoding | Fill colour = speed (blue→red); ring colour = group identity |
| Auto-spawn | Agents appear only inside the enclosed room — no manual placement |
| Social Force Model | Vectorised NumPy physics: driving force + agent repulsion + bilinear wall repulsion |
| Flow fields | Multi-source BFS from exits; O(1) direction lookup per agent per tick |
| Density heatmap | Absolute normalisation — light-traffic runs stay light; choke points need both density and low speed |
| Stuck fix | Flow-field kick after 20 low-speed ticks; prevents corner deadlocks |
| Sim History | Completed runs auto-saved with heatmap thumbnail; click to restore full heatmap |
| Saved Layouts | Manual named saves with grid minimap; click to restore layout |
| Speed control | Sim Speed pills: ¼× ½× 1× 2× 4× |
| Export | PNG and SVG (heatmap + choke borders included) |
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

Add your Anthropic API key to `.env` to enable Scenario AI:
```
LLM_API_KEY=sk-ant-...
LLM_MODEL=claude-haiku-4-5-20251001
```

---

## Usage

1. Select a tool (`1`–`4`) or click a toolbar button
2. Click/drag on the canvas to draw walls, place exits, add obstacles
3. *(Optional)* In the **✦ Scenario AI** panel: click a preset chip or type a description, then click **✦ Analyse** — the LLM fills in the group table and agent count
4. Adjust the agent count with the `[−] [count] [+]` stepper (or plain input if no scenario)
5. Click **Submit** — agents appear immediately inside the room
6. Click **▶ Play** (or `Space`) to start the simulation
7. Press **↺ Reset** (`R`) to re-run the same layout, or **Clear** to wipe the canvas
8. After completion, inspect the heatmap in the **Sim History** panel (right, lower half)
9. Click **+ Save** to store the current layout in the **Saved Layouts** panel (right, upper half)
10. Use **⬇ PNG** or **⬇ SVG** to export the canvas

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
    │  HTTP (REST)  — submit grid, control simulation, parse scenario
    │  WebSocket    — agent positions streamed at ~30 fps
    ▼
FastAPI (Python)
    ├── Grid model         grid.py
    ├── Flow field (BFS)   flow_field.py
    ├── Social Force Model social_force.py  (NumPy vectorised)
    └── LLM classifier     scenario_parser.py  (Anthropic API)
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

### LLM scenario engine

`POST /api/scenario/parse` → LLM classifies description into 2–4 named profiles → backend resolves profile names to SFM parameters from `profiles.json`. The LLM never generates raw numeric values.

Available profiles: General Adult, Fit Adult/Staff, Elderly/Cautious, Mobility Impaired, Child, Moderate Panic, High Panic, Trained Staff.

### REST API

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/grid` | Submit layout + groups; returns initial agent snapshot |
| POST | `/api/sim/start` | Start / resume simulation |
| POST | `/api/sim/pause` | Pause simulation |
| POST | `/api/sim/reset` | Reset to initial agent positions |
| POST | `/api/sim/speed` | Set speed multiplier `{value: 0.25–8}` |
| POST | `/api/scenario/parse` | Parse plain-text description → resolved groups |
| GET  | `/api/profiles` | Full profile database + scenario presets |
| WS   | `/ws/sim` | Stream agent frames at ~30 fps |

---

## Project structure

```
Agent-Room/
├── backend/
│   ├── simulation/
│   │   ├── grid.py             # Grid dataclass, cell-type constants
│   │   ├── flow_field.py       # Multi-source BFS → per-cell direction vectors
│   │   ├── social_force.py     # SFM physics loop, per-agent params
│   │   └── profiles.json       # Research-backed movement profiles + scenario presets
│   ├── api/
│   │   ├── routes.py           # REST endpoints
│   │   └── websocket.py        # WS broadcast loop (~30 fps)
│   ├── llm/
│   │   └── scenario_parser.py  # LLM classification → profile lookup → resolved groups
│   ├── state.py                # SimState singleton
│   ├── main.py                 # FastAPI app + CORS + lifespan
│   └── requirements.txt
│
├── frontend/
│   ├── src/
│   │   ├── config.js               # Grid dimensions, cell types, colours
│   │   ├── state/AppState.js       # Single source of truth
│   │   ├── canvas/
│   │   │   ├── GridEditor.js       # Paint cells; hover preview
│   │   │   └── Renderer.js         # Grid, heatmap, agents, overlays; heatmap save/restore
│   │   ├── ui/
│   │   │   ├── Toolbar.js          # SVG-icon tool buttons
│   │   │   ├── ControlPanel.js     # Scenario AI panel, simulation controls, export
│   │   │   ├── StatsPanel.js       # Live counters + status dot
│   │   │   ├── HistoryPanel.js     # Saved Layouts (upper right panel)
│   │   │   └── SimHistoryPanel.js  # Sim History (lower right panel)
│   │   ├── network/SimSocket.js    # WebSocket client + auto-reconnect
│   │   └── main.js                 # Bootstrap, keyboard shortcuts
│   ├── index.html
│   ├── vite.config.js          # Dev proxy /api /ws → backend
│   └── package.json
│
├── .env.example                # Config template
└── .gitignore
```

---

## Configuration

Copy `.env.example` to `.env`:

```
BACKEND_HOST=127.0.0.1
BACKEND_PORT=8000
GRID_COLS=40
GRID_ROWS=30
CELL_SIZE=20
ALLOWED_ORIGIN=http://localhost:5173

# LLM Scenario Engine
LLM_API_KEY=          # Anthropic API key
LLM_MODEL=claude-haiku-4-5-20251001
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
| LLM | Anthropic Claude (Haiku) |
