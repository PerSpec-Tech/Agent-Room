# Agent-Room

Browser-based pedestrian evacuation simulator. Sketch a grid layout, place exits and obstacles, and watch agents auto-spawned inside the room evacuate in real time using the Social Force Model. Describe the scenario in plain language and an LLM classifies occupants into behavioural groups with research-backed movement parameters.

## Status

| Phase | Description | Status |
|-------|-------------|--------|
| 1 | Project scaffold, venv, Vite, .env | ✅ Done |
| 2 | Grid editor (click/drag, tools, colours) | ✅ Done |
| 3 | Simulation engine (grid, flow field, SFM) | ✅ Done |
| 4 | FastAPI REST + WebSocket integration | ✅ Done |
| 5 | Visualisation — density heatmap, agent glow, completion banner, stats | ✅ Done |
| 6 | Polish — auto-spawn, bilinear wall physics, heatmap persistence, responsive grid | ✅ Done |
| 7 | Post-MVP additions — save/export, history panel, always-on heatmap, stuck fix, colour scheme | ✅ Done |
| 8 | UI redesign — workflow indicator, icon toolbar, play button, canvas glow, typography | ✅ Done |
| 9 | LLM scenario engine — per-agent groups, research profiles, Claude integration | ✅ Done |
| 10 | UI redesign — Scenario AI panel, preset chips, agent stepper, split history panels, no legend | ✅ Done |

---

## How to run

Two terminals required.

```bash
# Terminal 1 — backend (FastAPI + simulation engine)
cd backend
venv/Scripts/activate          # Windows PowerShell
pip install -r requirements.txt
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
3. *(Optional)* In the **✦ Scenario AI** panel: click a preset chip (🔥 Office / 🏥 Hospital / 🎉 Nightclub) or type a custom description and click **✦ Analyse** — the LLM classifies occupants into behavioural groups, auto-fills agent count and sim speed; a card shows the group table (type / % / m/s) with an accent blue left border
4. Review and adjust the agent count using the `[−] [count] [+]` stepper inside the scenario card (or the plain number input if no scenario is active)
5. Click **Submit** (inside the scenario card) or **Submit Scenario** (manual path) — backend computes flow fields and spawns agents; agents appear immediately
6. Click **▶ Play** (or press Space) — simulation streams via WebSocket; agents show speed via fill colour (blue→red) and group identity via a coloured ring border
7. Press **↺ Reset** (or R) to re-run the same layout; **Clear** wipes the canvas
8. After completion the heatmap stays visible — yellow→orange→red shows traffic intensity; red-bordered cells are choke points; the run is **auto-saved** as a SIM card in the **Sim History** column (right panel, lower half)
9. Click **+ Save** in the **Saved Layouts** column (right panel, upper half) to manually name and save the current grid; click any card to restore the grid (SIM cards restore the full heatmap)
10. Use **⬇ PNG** or **⬇ SVG** in the Export section to download the current canvas

---

## Project structure

```
Agent-Room/
├── backend/
│   ├── simulation/
│   │   ├── grid.py           # Grid dataclass, cell-type constants, passable mask
│   │   ├── flow_field.py     # Multi-source BFS → per-cell direction vectors
│   │   ├── social_force.py   # SFM physics loop (NumPy vectorised); per-agent params
│   │   └── profiles.json     # Research-backed movement profiles + scenario presets
│   ├── api/
│   │   ├── routes.py         # REST endpoints including /scenario/parse and /profiles
│   │   └── websocket.py      # Background asyncio task + /ws/sim broadcast at ~30 fps
│   ├── llm/
│   │   └── scenario_parser.py  # LLM classification → profile lookup → resolved groups
│   ├── state.py              # SimState singleton shared by routes and websocket
│   ├── main.py               # FastAPI app, CORS, lifespan (starts sim loop task)
│   └── requirements.txt
│
├── frontend/
│   ├── src/
│   │   ├── config.js         # GRID_COLS (dynamic), GRID_ROWS, CELL_SIZE, CELL, CELL_COLOR
│   │   ├── state/
│   │   │   └── AppState.js   # Single source of truth: grid, tool, agents, scenario groups
│   │   ├── canvas/
│   │   │   ├── GridEditor.js # Mousedown/move painting; hover preview; right-click = erase
│   │   │   └── Renderer.js   # Cells → heatmap → agents (speed fill + group ring) → banner; getHeatmapThumbnail()
│   │   ├── ui/
│   │   │   ├── Toolbar.js          # Tool buttons with SVG-icon swatches and keyboard shortcuts
│   │   │   ├── ControlPanel.js     # Scenario AI panel (presets, textarea, Analyse, card with stepper+submit); Simulation section; Export
│   │   │   ├── StatsPanel.js       # Live: time, remaining/total, evacuated, rate, status dot
│   │   │   ├── HistoryPanel.js     # Saved Layouts panel (upper right): manual grid saves with minimap thumbnails
│   │   │   └── SimHistoryPanel.js  # Sim History panel (lower right): auto-saved run cards with heatmap thumbnails
│   │   ├── network/
│   │   │   └── SimSocket.js  # WebSocket client; auto-reconnect; sets AppState on each frame
│   │   └── main.js           # Bootstrap: wires all modules, fetch helpers, keyboard shortcuts
│   ├── index.html
│   ├── vite.config.js        # Dev proxy: /api and /ws → http://127.0.0.1:8000
│   └── package.json
│
├── .env                      # Local config (not committed)
├── .env.example              # Template
├── .gitignore
└── README.md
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
- **Pairwise forces** — NumPy-vectorised over all agents simultaneously; per-agent radius matrix `r_sum_mat[i,j] = radius_i + radius_j` used for repulsion and hard-body separation
- **Euler integration** — dt = 0.05 s; velocity capped at 3.0 cells/s
- **Hard radius constraint** — after integration, agents within their individual `radius` of any wall boundary are pushed clear and wall-ward velocity cancelled
- **Exit detection** — agent removed when within 1.2 cells of any exit cell centre
- **Auto-spawn** — border flood-fill from all exterior empty cells identifies the enclosed room interior; agents spawn only inside (exits act as flood-fill barriers); spawn candidate list filtered per group's physical radius
- **Stuck detection** — per-agent `stuck_counter`; if speed < 0.08 cells/s for 20 consecutive ticks (~1 s), a flow-field-aligned kick (60% toward exit + 40% sideways) of 1.5 cells/s is applied; resets counter; prevents force-balance deadlocks at corners
- **Speed scale** — controlled via `/api/sim/speed`; multiplies steps-per-frame in the WS loop
- **Heatmap normalization** — post-completion density is scaled against `max(actualMax, avgPerCell × 4)` so light-traffic runs don't falsely saturate to red; choke-point detection requires BOTH above-median density (t > 0.35) AND low average speed (< 0.4 cells/s); border intensity scales with how slow agents were; this distinguishes true bottlenecks from fast-moving high-throughput corridors

### Per-agent group parameters (Phase 9)

Each agent carries individual SFM parameters assigned at spawn time from a named profile:

| Parameter | Default | Meaning |
|-----------|---------|---------|
| `desired_speed` | 1.2 cells/s | Preferred walking speed (× 0.5 = real m/s) |
| `tau` | 0.5 s | Relaxation time — how fast agent reaches desired velocity |
| `radius` | 0.4 cells | Physical body radius — affects repulsion and visual size |
| `group_id` | `'default'` | Group membership string — used for canvas colouring |

Available profiles in `profiles.json` (all sourced from published research):

| Profile key | Label | Speed (cells/s) | τ | Sources |
|-------------|-------|-----------------|---|---------|
| `ambulatory_normal` | General Adult | 1.2 | 0.50 | Helbing 2000; SFPE Table 3-14 |
| `ambulatory_fast` | Fit Adult / Staff | 1.6 | 0.45 | SFPE Table 3-14; Purser & Bensilum 2001 |
| `ambulatory_slow` | Elderly / Cautious | 0.72 | 0.65 | Predtechenskii & Milinskii 1978; SFPE |
| `mobility_impaired` | Mobility Impaired | 0.36 | 0.90 | P&M 1978; UK Building Regs Part M |
| `child` | Child (5–12 yr) | 0.88 | 0.50 | SFPE; Daamen & Hoogendoorn 2003 |
| `panic_moderate` | Moderate Panic | 2.0 | 0.35 | Helbing et al. 2000 |
| `panic_high` | High Panic / Running | 2.4 | 0.25 | Helbing et al. 2000 |
| `staff_trained` | Trained Staff | 1.8 | 0.40 | Purser & Bensilum 2001; SFPE |

`profiles.json` also contains 7 `scenario_presets` (office fire, hospital fire, hospital earthquake, school drill, nightclub fire, shopping centre, stadium) used as few-shot examples in the LLM prompt.

### LLM scenario engine

`POST /api/scenario/parse` accepts a plain-text description and returns resolved groups:

1. LLM receives a system prompt embedding profile labels + descriptions (no numeric values) and 3 preset examples
2. LLM outputs structured JSON: `context`, `event`, `panic_level`, `interpretation`, `suggested_agents`, `suggested_speed`, `groups[]` with profile names
3. Backend resolves each profile name → `desired_speed`, `tau`, `radius` from `profiles.json`
4. Fractions normalised to sum to 1.0; unknown profile names fall back to `ambulatory_normal`
5. `suggested_agents` (5–500) and `suggested_speed` (0.5/1/2/4) are validated and snapped server-side
6. Frontend auto-fills the agent count input and activates the matching speed pill; `/api/sim/speed` called immediately
7. Groups stored in `AppState.scenarioGroups`; passed to `POST /api/grid` on Submit

The LLM never generates raw SFM numbers — it classifies only. All numeric SFM parameters come from the research-backed `profiles.json` lookup. Agent count and playback speed are the only values the LLM produces directly (both clamped/snapped server-side).

### WebSocket data frame (JSON)
```json
{
  "agents":    [{ "id": 0, "x": 5.2, "y": 3.1, "vx": 0.8, "vy": -1.1, "group_id": "staff" }],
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
4. **Hover preview** — ghost cell under cursor in tool colour while in draw mode
5. **Density heatmap** — always on; live (yellow→red, low opacity) during simulation; post-completion switches to high-contrast traffic-light scale (yellow→orange→red, sqrt-scaled, opacity 0.22–0.90); choke-point red borders drawn in a second pass via speed-based detection
6. **Agents** — dual encoding: **fill colour always shows speed** (HSL blue=slow → red=fast); **ring stroke shows group** (blue/amber/emerald/rose, 2 px) when a scenario is active, thin white ring otherwise; visual radius scaled by group's physical radius; glow colour follows group (or speed when no groups); white direction arrow in all modes
7. **Empty-state overlay** — guidance text when canvas is blank
8. **Completion banner** — compact non-blocking green bar at top of canvas

---

## History panel (right column)

Two card types coexist in the same 170 px right panel, newest first:

| Type | How created | Thumbnail | Name |
|------|-------------|-----------|------|
| **Layout** | User clicks **+ Save**, types a name | 2 px/cell grid minimap (cell colours only) | User-defined |
| **SIM** | Auto-saved when all agents evacuate | Scaled screenshot of canvas at completion (grid + heatmap + choke-point borders) | Auto-generated from scenario (`"Hospital Earthquake · 150 agents"` or `"Run · 50 agents"`) |

Both card types show the group fraction bar and scenario context line when a scenario was active. Clicking either card restores the grid layout. SIM cards have a blue-tinted border and a `SIM` badge. History is session-only — cards are lost on page refresh.

---

## Key bindings

| Key | Action |
|-----|--------|
| `1` | Wall tool |
| `2` | Exit tool |
| `3` | Obstacle tool |
| `4` | Eraser |
| `Space` | Play / Pause (disabled while typing in textarea) |
| `R` | Reset simulation (disabled while typing in textarea) |
| Right-click on canvas | Erase cell |

---

## REST API

| Method | Path | Body | Response |
|--------|------|------|----------|
| POST | `/api/grid` | `{rows, cols, cells[][], agentCount, groups?[]}` | `{status, agents, snapshot}` |
| POST | `/api/sim/start` | — | `{status}` |
| POST | `/api/sim/pause` | — | `{status}` |
| POST | `/api/sim/reset` | — | `{status}` |
| POST | `/api/sim/speed` | `{value: 0.25–8}` | `{speed}` |
| POST | `/api/scenario/parse` | `{description: string}` | `{context, event, panic_level, interpretation, suggested_agents, suggested_speed, groups[]}` |
| GET | `/api/profiles` | — | Full profiles database + scenario presets |
| GET | `/api/profiles/{id}` | — | Single profile by key |
| WS | `/ws/sim` | — | frame JSON at ~30 fps |

`/api/grid` returns `snapshot` (initial agent positions) so the frontend can render agents immediately before Play is pressed.

`/api/grid groups[]` format: `[{ id, fraction, label, desired_speed, tau, radius }]` — `groups` is optional; omitting it produces homogeneous agents using global defaults.

---

## Environment variables (`.env`)

```
BACKEND_HOST=127.0.0.1
BACKEND_PORT=8000
GRID_COLS=40
GRID_ROWS=30
CELL_SIZE=20
ALLOWED_ORIGIN=http://localhost:5173

# LLM Scenario Engine (Phase 9)
LLM_API_KEY=          # Anthropic API key
LLM_MODEL=claude-haiku-4-5-20251001
```

> `GRID_COLS` in `.env` is a fallback default. The frontend computes `GRID_COLS` dynamically on first load.
> `LLM_API_KEY` is read fresh on every `/api/scenario/parse` call — no restart needed after changing it.

---

## Rules

- **Never commit or push to git.**
- All config in `.env` — never hardcode.
- `backend/venv/` — not committed; recreate with `pip install -r requirements.txt`.
- `frontend/node_modules/` — not committed; recreate with `npm install`.
