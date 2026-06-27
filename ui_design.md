# Agent-Room — UI Design Proposal

## 1. Current State Assessment

### What works
- Dark theme is appropriate for the tool type
- Three-column layout (sidebar / canvas / history) gives clear zones
- Stats panel in header keeps key numbers always visible
- Ruler on canvas adds professional credibility
- History panel concept is strong

### What's lacking
| Area | Problem |
|------|---------|
| **Visual hierarchy** | Everything has similar visual weight — nothing screams "primary action" |
| **Workflow clarity** | Users don't know the 3-step flow (Draw → Submit → Play) until they stumble through it |
| **Tool toolbar** | Coloured square + text label is weak; no real icons, no tactile active state |
| **Play controls** | Three equal-weight tiny buttons for the most-used action in the app |
| **Simulation status** | A text word ("running") hidden at the right of the header — no ambient feedback |
| **Stats** | Numbers are there but lifeless; no sense of motion or urgency |
| **Empty state** | Blank grid with no hints about what to do |
| **Animations** | Zero transitions or motion; everything is instant and flat |
| **Typography** | No clear type scale; labels and values blend together |
| **Speed control** | A range slider for 6 discrete speed presets is imprecise |

---

## 2. Design Principles

**Technical precision** — This is a simulation tool for spatial analysis. The aesthetic should feel like professional CAD or GIS software: clean, exact, information-dense without being cluttered. No rounded corners for everything; right angles where they create tension, rounded only where it aids grouping.

**Ambient feedback** — The simulation state should be readable at a glance without looking at a label. Color, motion, and glow should communicate running / paused / done passively.

**Obvious primary actions** — At any point in the workflow, one button should be visually dominant. That button changes as the workflow advances.

**Zero-learning onboarding** — A new user opens the app and knows what to do in 5 seconds without reading any documentation.

**Functional animation** — Motion only where it communicates state change or draws attention to new information. No decorative transitions.

---

## 3. Proposed Changes

### P1 — Core interaction quality (implement first)

#### 3.1 Workflow step indicator
A thin horizontal bar beneath the header showing the 3 phases. The current active step is highlighted; completed steps show a check.

```
[ ① DRAW ROOM ]  ──────▶  [ ② SUBMIT ]  ──────▶  [ ③ SIMULATE ]
   (active/highlight)          (muted)                 (muted)
```

- Clicking a completed step doesn't do anything, but it orients the user mentally.
- Steps advance automatically: after Submit → step 2 lights up; after Play starts → step 3 lights up.
- Sits between the header and the main content in a 28px strip, full width.

#### 3.2 Play/Pause as the dominant control
Replace the three equal-weight buttons with a clear hierarchy:

```
[ ▶ / ⏸  PLAY / PAUSE ]    [ ↺ ]
  (large, full-width blue)   (small, ghost)
```

- Play/Pause is one toggling button, full width, accent-colored, with an icon + label
- Reset is small, outlined, beside it
- When simulation is running, the Play button pulses (CSS animation on border/glow)
- When done, it greens out and says "Replay"

#### 3.3 Sim-state canvas border glow
The `#canvas-area` gets a 2px inset colored shadow that changes with sim state:

| State | Border glow |
|-------|-------------|
| Idle | None |
| Running | `rgba(79,142,247,0.5)` blue pulse animation |
| Paused | `rgba(245,158,11,0.4)` amber static |
| Done | `rgba(34,197,94,0.5)` green static |

This gives ambient feedback without taking up any space.

#### 3.4 Tool buttons with proper icons
Replace colored swatches with SVG icon + label. Tools feel more like a real design tool.

| Tool | Icon idea |
|------|-----------|
| Wall | Thick horizontal line or filled rectangle |
| Exit | Open arch / doorway with arrow |
| Obstacle | Filled square with dashed border |
| Eraser | Classic eraser wedge |

Active tool: stronger background, left-side accent bar (2px vertical line in accent color), no border.

#### 3.5 Speed control as discrete pills
Replace the range slider with 5 pill buttons in a row:

```
[ ¼× ]  [ ½× ]  [ 1× ]  [ 2× ]  [ 4× ]
                  ^^^^
               (active pill)
```

Clearer, no ambiguity, faster to switch with a single click.

#### 3.6 Empty state guidance overlay
When the canvas has no cells drawn (all empty), show a centered instructional overlay:

```
        ┌────────────────────────────┐
        │  Draw walls to define a    │
        │  room, place at least one  │
        │  exit (─), then Submit.    │
        └────────────────────────────┘
```

- Fades away the moment the user starts drawing
- Not a modal — floats above the canvas grid, no interaction required

#### 3.7 Header brand + status redesign
Current: `AGENT-ROOM  ···stats···`
Proposed:

```
[ ▣ AGENT-ROOM ]   [ ① DRAW → ② SUBMIT → ③ SIMULATE ]   [ 12.3s   18/20   4 /s   ● RUNNING ]
```

- Logo + brand on left
- Workflow indicator in center
- Stats on right with a leading colored status dot (●) that pulses when running
- Stats use tabular-nums and monospace for values (numbers feel live, not static)

---

### P2 — Refinement (implement second)

#### 3.8 Canvas cursor paint preview
When hovering the canvas in draw mode, show a ghost highlight of the cell under the cursor in the tool's color (30% opacity). Right now there's no visual connection between cursor and intended paint.

#### 3.9 Typography system
Introduce a strict type scale:

| Use | Size | Weight | Color |
|-----|------|--------|-------|
| Section labels | 9px | 700 | `--muted` |
| Button labels | 11px | 500 | `--text` |
| Control labels | 11px | 400 | `--muted` |
| Stat values | 15px | 600 | `--text` |
| Stat labels | 9px | 600 | `--muted` |
| Brand | 13px | 700 | `--text` |

Stat values in the header use a monospace stack so numbers don't jitter as they change.

#### 3.10 History card improvements
- Show agent count + completion time (if available) as a subtitle under the name
- Timestamp ("14:32") as a muted label on the top-right of the card
- Smooth slide-in animation when a card is added (`@keyframes slideDown`)
- Hover state: lift with subtle `box-shadow` instead of just border color change

#### 3.11 Sidebar section grouping with micro-dividers
Group the sidebar into clearly labelled panels:

```
  TOOLS         ← section header
  Wall  [1]
  Exit  [2]
  Obstacle [3]
  Eraser [4]
  ─────────────
  SIMULATION    ← section header
  [▶ PLAY / ⏸ PAUSE]
  [↺] Reset
  Speed  [¼][½][1×][2×][4×]
  Agents [──────●──] 50
  ─────────────
  EXPORT
  [⬇ PNG]  [⬇ SVG]
  ─────────────
  LEGEND        ← collapsed by default
```

#### 3.12 Agent count slider
Replace the number input with a horizontal range slider + numeric readout. Range: 1–300.
Beneath the slider, show a dot density preview (tiny dots filling a bar proportionally) so users viscerally understand the crowd size before submitting.

#### 3.13 Completion state in header
When simulation ends, the stats section briefly flashes (CSS animation) and the status dot changes to a gold star ★ before settling to the done color. The completion time gets a slight size bump for one second.

---

### P3 — Polish (nice to have, implement last)

#### 3.14 Animated agent dot-density preview
After clicking Submit, before pressing Play, show a subtle "breathing" animation on the agent dots to indicate they're ready and waiting.

#### 3.15 Canvas zoom + pan
Mouse wheel to zoom, middle-click or alt+drag to pan. The ruler scales with zoom. This is the biggest single UX improvement for large layouts.

#### 3.16 Sidebar collapse
A toggle button at the bottom of the left sidebar collapses it to icon-only mode (40px wide), giving the canvas more space.

#### 3.17 Keyboard shortcut overlay
Press `?` to show a full-screen shortcut reference that fades away on any key/click.

#### 3.18 Dark/light theme toggle
In the header, a small sun/moon icon toggles between the current dark theme and a light architectural-drawing theme (cream paper, charcoal lines, like a blueprint).

---

## 4. Visual tokens (proposed changes to `:root`)

```css
:root {
  /* Backgrounds — layered depth */
  --bg:          #0d1017;   /* slightly deeper than current #111318 */
  --sidebar-bg:  #161921;   /* slightly cooler */
  --header-bg:   #13161d;

  /* Borders */
  --border:      #252930;   /* slightly tighter */
  --border-hi:   #3a3f4a;   /* for active/hover states */

  /* Text */
  --text:        #dde1e8;
  --muted:       #6b7280;   /* more contrast against bg */
  --subtle:      #3d4350;   /* section dividers, placeholders */

  /* Accent — shift to a crisper blue */
  --accent:      #3b82f6;   /* Tailwind blue-500, more saturated than current */
  --accent-glow: rgba(59,130,246,0.25);

  /* Semantic */
  --success:     #22c55e;
  --success-glow: rgba(34,197,94,0.20);
  --warning:     #f59e0b;
  --danger:      #ef4444;
  --done:        #eab308;   /* gold for completion — distinct from running-green */
}
```

---

## 5. Implementation Order

| Step | Changes | Est. scope |
|------|---------|-----------|
| **A** | CSS tokens, typography scale, button hierarchy styles | CSS only |
| **B** | Workflow step indicator (HTML + JS state watcher) | New component |
| **C** | Play/Pause redesign, speed pills, canvas glow | ControlPanel.js + CSS |
| **D** | Tool icons (inline SVG), active state bar | Toolbar.js + CSS |
| **E** | Empty state overlay on canvas | Renderer.js |
| **F** | Header status dot + monospace stat values | StatsPanel.js + CSS |
| **G** | History card improvements (timestamp, slide-in) | HistoryPanel.js + CSS |
| **H** | Cursor paint preview on canvas hover | GridEditor.js |
| **I** | Canvas zoom + pan (P3) | GridEditor.js + Renderer.js |
| **J** | Sidebar collapse (P3) | CSS + main.js |

Steps A–F are the core of the redesign. G–H are the polish layer. I–J are future extensions.

---

## 6. What we are NOT doing

- No framework migration (stays Vanilla JS + CSS)
- No new dependencies (no icon libraries, fonts loaded from CDN at risk)
- No breaking changes to the backend API or simulation logic
- No full SPA routing or state management library
- Mobile layout is out of scope (canvas tool is desktop-only by nature)
