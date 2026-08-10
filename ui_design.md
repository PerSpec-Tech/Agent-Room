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

## 3. Typography

### Font stack

```css
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap');

:root {
  --font-ui:   'Inter', system-ui, sans-serif;
  --font-mono: 'JetBrains Mono', 'Courier New', monospace;
}

body {
  font-family: var(--font-ui);
  -webkit-font-smoothing: antialiased;
}
```

**Inter** — geometric sans-serif with excellent rendering at 10–14px. Industry standard for tools/dashboards. Used for all UI text, labels, buttons.

**JetBrains Mono** — clean monospace with clear numeral differentiation. Used for live stats, agent counts, elapsed time — anything that updates numerically.

### Type scale

| Role | Size | Weight | Font | Colour |
|------|------|--------|------|--------|
| Landing headline | 40px | 700 | Inter | `--text` |
| Landing subhead | 18px | 400 | Inter | `--text-2` |
| Section label | 10px | 600 | Inter | `--text-3` (uppercase, 0.1em tracking) |
| Button primary | 13px | 600 | Inter | white |
| Button secondary | 12px | 500 | Inter | `--accent` or `--text` |
| Body / labels | 12px | 400 | Inter | `--text-2` |
| Stat value | 15px | 500 | JetBrains Mono | `--text` |
| Stat label | 10px | 500 | Inter | `--text-3` |
| Card title | 12px | 600 | Inter | `--text` |
| Card subtitle | 11px | 400 | Inter | `--text-2` |

---

## 4. Application Layout — Four Views

The `body` is `position: relative; height: 100vh; overflow: hidden`. Views are stacked absolutely and transition via opacity + translateX.

```
body
 ├── #view-landing    (position: absolute, inset: 0)
 ├── #view-draw       (position: absolute, inset: 0)
 ├── #view-scenario   (position: absolute, inset: 0)
 └── #view-simulate   (position: absolute, inset: 0)
```

Only one view has `opacity: 1; pointer-events: auto` at a time. Transitions: `opacity 0.3s ease, transform 0.3s ease`.

---

### View 1 — Landing

**Purpose:** First impression, zero friction entry.

```
┌─────────────────────────────────────────────────────────────┐
│  ▣ Agent·Room                                    (top-left) │
│                                                             │
│                                                             │
│              ╔══════════════════════════════╗               │
│              ║  [ animated grid bg:         ║               │
│              ║    tiny dots moving slowly   ║               │
│              ║    like agents evacuating ]  ║               │
│              ╚══════════════════════════════╝               │
│                                                             │
│          Pedestrian Evacuation Simulator                    │
│     Draw a space · Describe a crowd · Watch it unfold       │
│                                                             │
│               [ →  Begin Designing  ]                       │
│                                                             │
│  ─────────────────────────────────────────────────────────  │
│  Social Force Model  ·  LLM scenario engine  ·  Live heatmap│
└─────────────────────────────────────────────────────────────┘
```

**Layout details:**
- Background: `--surface-0`; full-viewport CSS animated grid pattern (SVG background-image, subtle `#1a2d48` lines)
- Animated hero: a `<canvas>` or pure CSS keyframe dots floating slowly — uses existing SFM aesthetic without running the full simulation
- Brand mark top-left: `▣ Agent·Room` — monospaced dot + name
- Tagline: single bold headline (40px), muted subhead (18px), centered
- Single primary button, centered: filled blue `→ Begin Designing` (180px wide, 44px tall)
- Footer strip: 3 feature chips separated by `·` in `--text-3`
- Entry animation: headline fades in at 0ms, subhead at 100ms, buttons at 200ms, footer at 300ms (CSS `animation-delay`)

---

### View 2 — Draw

**Purpose:** Full-canvas editing, minimal distraction.

```
┌─────────────────────────────────────────────────────────────┐
│ [← Home]  [① Draw] ──▶ [② Scenario] ──▶ [③ Simulate]       │
│                                                             │
│  ┌──┐  ┌──────────────────────────────────────────────────┐ │
│  │ ◦│  │                                                  │ │
│  │ ━│  │                                                  │ │
│  │ □│  │          FULL CANVAS (95% of height)             │ │
│  │ ◈│  │          (white background)                      │ │
│  │  │  │                                                  │ │
│  │──│  │                                                  │ │
│  │⬆ │  │                                                  │ │
│  └──┘  └──────────────────────────────────────────────────┘ │
│                              [+ Save Layout]  [Continue →]  │
└─────────────────────────────────────────────────────────────┘
```

**Layout details:**
- Header strip (40px): back arrow + stage breadcrumb (centered) + nothing right (clean)
- **Floating tool pill** — `position: absolute; left: 12px; top: 50%; transform: translateY(-50%)`: vertical stack of tool buttons in a pill-shaped container
  - Background: `--surface-1` with `--border` border, 8px border-radius, 8px padding
  - Tool buttons: 36×36px, icon-only, tooltip on hover
  - Active: `--accent-dim` background + `--accent` icon colour
- Canvas: fills remaining space with `CANVAS_PAD = 24px` breathing room; white background (`#ffffff`)
- **Bottom action bar** — `position: absolute; bottom: 16px; right: 16px; display: flex; gap: 8px`
  - `+ Save Layout` — secondary outlined button
  - `Continue →` — primary blue filled button; disabled if no exit cells painted (label changes to "Place an exit first")
- Empty-state overlay: centered ghost text inside canvas when grid is all empty ("Draw walls around a room, add an exit →")

**Stage breadcrumb (shared component):**
```
[① Draw] ──▶ [② Scenario] ──▶ [③ Simulate]
```
- Active step: filled blue circle + white text
- Done step: filled emerald circle + white check icon
- Upcoming step: `--border` circle + `--text-3` text
- Arrows: `--text-3`, 10px

---

### View 3 — Scenario

**Purpose:** AI analysis with floor plan visible for context.

```
┌─────────────────────────────────────────────────────────────┐
│ [← Draw]  [✓ Draw] ──▶ [② Scenario] ──▶ [③ Simulate]       │
├───────────────────────────┬─────────────────────────────────┤
│                           │  ✦ Scenario AI                  │
│   Floor plan preview      │  ─────────────────────────────  │
│   (static, dimmed 40%,    │  [🔥 Office] [🏥 Hospital]      │
│    no interaction)        │  [🎉 Nightclub]                 │
│                           │                                 │
│   Greyscale treatment      │  Describe the emergency…        │
│   or reduced opacity      │  ┌───────────────────────────┐  │
│   over a subtle blur      │  │  textarea (4 rows)         │  │
│                           │  └───────────────────────────┘  │
│                           │  [✦ Analyse]                    │
│                           │  ─────────────────────────────  │
│                           │  [Scenario result card]         │
│                           │  [−] 50 agents [+]             │
│                           │  [→ Run Simulation]             │
└───────────────────────────┴─────────────────────────────────┘
```

**Layout details:**
- Split: left 48% floor plan preview, right 52% AI panel (with 1px `--border` divider)
- Left panel: canvas rendered as a static image (screenshot), `filter: grayscale(0.3) opacity(0.6)`, centered in panel
- Right panel: `--surface-1` background, `padding: 24px`, `overflow-y: auto`
- AI panel header: `✦ Scenario AI` in amber (`--amber`), 13px, 600 weight; `✦` glyph in amber
- Preset chips: `background: --surface-2; border: --border; border-radius: 20px; padding: 5px 12px` — amber border and glow on hover
- Textarea: `--surface-0` background, `--border` border, `--text` text; focus: `--accent` border
- Analyse button: full-width amber filled when analysing, outlined when idle:
  ```css
  .analyse-btn { background: var(--amber); color: #000; font-weight: 600; }
  .analyse-btn:hover { opacity: 0.88; }
  .analyse-btn.loading { background: var(--amber-dim); color: var(--amber); }
  ```
- Result card: `--surface-2` background, `--amber` left border (3px), group table inside
- Agent stepper: inline `[−] [input] [+]` row
- Run simulation button: full-width, filled blue, bold — the terminal CTA of this stage

---

### View 4 — Simulate

**Purpose:** Maximum canvas visibility; controls stay out of the way.

```
┌─────────────────────────────────────────────────────────────┐
│ [✓ Draw] → [✓ Scenario] → [③ Simulate]  │ 12.3s  18/20  ●  │
├──────────────────────────────────────┬──────────────────────┤
│                                      │  Sim History         │
│   LIVE CANVAS                        │  ─────────────────── │
│   (agents + heatmap)                 │  [SIM card]          │
│                                      │  [SIM card]          │
│   Canvas glow responds to state      │  ─────────────────── │
│                                      │  Saved Layouts       │
│                                      │  ─────────────────── │
│                                      │  [Layout card]       │
├──────────────────────────────────────┴──────────────────────┤
│  [▶ Play]  [↺ Reset]  [⬇ PNG]  ·  [¼×][½×][1×][2×][4×]    │
└─────────────────────────────────────────────────────────────┘
```

**Layout details:**
- Header: breadcrumb (left) + live stats (right, JetBrains Mono)
  - Stats: `● 12.3 s · 18 / 20 · 4.2 /s · RUNNING`
  - Status dot: pulsing emerald when running, amber when paused, gold when done
- Main area: two columns — canvas (flex:1) + history panel (220px fixed)
- History panel: `--surface-1`, `--border-dim` left border; two sections (Sim History / Saved Layouts) separated by section label
- **Bottom control bar** (48px): `--surface-1`, `--border-dim` top border, `padding: 0 16px`
  - Left cluster: `▶ Play` (blue filled, 120px), `↺ Reset` (ghost), `⬇ PNG` (ghost)
  - Divider dot `·`
  - Right cluster: speed pills `[¼×][½×][1×][2×][4×]`
  - Play button states:
    - Idle: blue filled "▶ Play"
    - Running: amber filled "⏸ Pause" + pulse animation
    - Paused: blue outlined "▶ Resume"
    - Done: emerald filled "↺ Replay"
- Canvas glow (inset box-shadow, no extra space):
  - Idle: none
  - Running: `0 0 0 2px rgba(59,127,255,0.5)` animated pulse
  - Paused: `0 0 0 2px rgba(245,158,11,0.5)` static
  - Done: `0 0 0 2px rgba(16,212,126,0.5)` static

---

## 5. Component Library

### Buttons

```
Primary (filled):
  background: var(--accent)
  color: #fff
  padding: 10px 20px
  border-radius: 6px
  font: 13px/600 Inter
  hover: opacity 0.88
  transition: opacity 0.15s

Secondary (outlined):
  background: transparent
  border: 1px solid var(--accent)
  color: var(--accent)
  padding: 9px 18px
  border-radius: 6px
  hover: background var(--accent-dim)

Ghost:
  background: transparent
  border: 1px solid var(--border)
  color: var(--text-2)
  padding: 8px 14px
  border-radius: 6px
  hover: background var(--surface-2), border-color var(--border-hi)

Danger:
  background: transparent
  border: 1px solid var(--rose)
  color: var(--rose)
  hover: background var(--rose-dim)
```

### Tool pill (Draw mode)

```
Container:
  background: var(--surface-1)
  border: 1px solid var(--border)
  border-radius: 10px
  padding: 6px
  display: flex, flex-direction: column, gap: 4px
  backdrop-filter: blur(8px)

Tool button:
  width: 36px, height: 36px
  border-radius: 8px
  background: transparent
  display: flex, align-items/justify-content: center
  transition: background 0.1s

  icon: SVG 16×16, stroke: var(--text-3)
  
  :hover  → background: var(--surface-2); icon stroke: var(--text)
  .active → background: var(--accent-dim); icon stroke: var(--accent)
             box-shadow: inset 0 0 0 1px var(--accent)

Tooltip:
  position: fixed, appear on hover
  background: var(--surface-3)
  border: 1px solid var(--border-hi)
  padding: 4px 8px
  border-radius: 5px
  font: 11px Inter
  include keyboard shortcut: "Wall  [1]"
```

### Stage breadcrumb

```css
.stage-crumb {
  display: flex;
  align-items: center;
  gap: 6px;
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
}

.crumb-step {
  display: flex;
  align-items: center;
  gap: 5px;
  font: 11px/600 Inter;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-3);
}

.crumb-num {
  width: 18px; height: 18px;
  border-radius: 50%;
  border: 1.5px solid currentColor;
  display: flex; align-items: center; justify-content: center;
  font-size: 9px;
}

.crumb-step.active { color: var(--text); }
.crumb-step.active .crumb-num { background: var(--accent); border-color: var(--accent); color: #fff; }
.crumb-step.done { color: var(--emerald); }
.crumb-step.done .crumb-num { background: var(--emerald); border-color: var(--emerald); color: #fff; }
/* checkmark replaces number in done state */

.crumb-arrow { color: var(--text-3); font-size: 10px; }
```

### Speed pills

```css
.speed-pills { display: flex; gap: 3px; }

.speed-pill {
  padding: 5px 0; min-width: 32px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 4px;
  color: var(--text-2);
  font: 11px/500 Inter;
  text-align: center;
  cursor: pointer;
  transition: all 0.1s;
}

.speed-pill:hover { border-color: var(--border-hi); color: var(--text); }
.speed-pill.active { background: var(--accent); border-color: var(--accent); color: #fff; }
```

### Scenario card

```css
.scenario-card {
  background: var(--surface-2);
  border-left: 3px solid var(--amber);
  border-radius: 0 6px 6px 0;
  padding: 12px;
  margin-top: 12px;
}

.scenario-card-head { margin-bottom: 8px; }
.scenario-context { font: 12px/600 Inter; color: var(--text); }
.scenario-panic {
  display: inline-block;
  padding: 2px 6px;
  border-radius: 3px;
  font: 10px/600 Inter;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  margin-left: 6px;
}
.panic-low    { background: rgba(16,212,126,0.15); color: var(--emerald); }
.panic-moderate { background: rgba(245,158,11,0.15); color: var(--amber); }
.panic-high   { background: rgba(244,63,94,0.15); color: var(--rose); }
```

### History cards

```css
.history-card {
  background: var(--surface-1);
  border: 1px solid var(--border-dim);
  border-radius: 8px;
  overflow: hidden;
  cursor: pointer;
  animation: slideDown 0.2s ease-out;
  transition: border-color 0.15s, box-shadow 0.15s, transform 0.12s;
}

.history-card:hover {
  border-color: var(--border-hi);
  box-shadow: 0 4px 16px rgba(0,0,0,0.4);
  transform: translateY(-2px);
}

/* SIM cards get a blue accent border */
.history-card.sim { border-top: 2px solid var(--accent); }
```

---

## 6. Animation & Motion

### View transitions

```css
.view {
  position: absolute;
  inset: 0;
  opacity: 0;
  pointer-events: none;
  transform: translateX(30px);
  transition: opacity 0.28s ease, transform 0.28s ease;
}

.view.active {
  opacity: 1;
  pointer-events: auto;
  transform: translateX(0);
}

.view.exiting {
  opacity: 0;
  transform: translateX(-30px);
}
```

Controlled by JS: add `exiting` to outgoing view, wait 280ms, then swap `active` class.

### Landing hero animation

Pure CSS — no runtime JS. Grid background uses SVG `background-image` with `background-size: 40px 40px`. Floating dots: `::before` / `::after` pseudo-elements on `.hero-bg` with `@keyframes float`.

```css
@keyframes hero-dot-drift {
  0%   { transform: translate(0, 0);       opacity: 0; }
  15%  { opacity: 0.6; }
  85%  { opacity: 0.6; }
  100% { transform: translate(80px, -60px); opacity: 0; }
}
```

Multiple dots with `animation-delay` offsets create the illusion of agents moving.

### Canvas glow pulse

```css
@keyframes glow-pulse {
  0%, 100% { box-shadow: inset 0 0 0 2px rgba(59,127,255,0.25); }
  50%       { box-shadow: inset 0 0 0 2px rgba(59,127,255,0.7); }
}

#canvas-area.sim-running { animation: glow-pulse 2s ease-in-out infinite; }
#canvas-area.sim-paused  { box-shadow: inset 0 0 0 2px rgba(245,158,11,0.5); }
#canvas-area.sim-done    { box-shadow: inset 0 0 0 2px rgba(16,212,126,0.5); }
```

### Stat flash on completion

When simulation reaches `done`, the elapsed-time stat briefly scales up:

```css
@keyframes stat-pop {
  0%   { transform: scale(1); }
  40%  { transform: scale(1.25); color: var(--gold); }
  100% { transform: scale(1); }
}
.stat-value.pop { animation: stat-pop 0.6s ease-out; }
```

### History card entrance

```css
@keyframes slideDown {
  from { opacity: 0; transform: translateY(-6px); }
  to   { opacity: 1; transform: translateY(0); }
}
```

---

## 7. Landing Page — Detailed Spec

```html
<div id="view-landing" class="view active">
  <div class="landing-brand">▣ Agent·Room</div>
  <div class="landing-hero">
    <canvas id="landing-canvas"></canvas>   <!-- lightweight dot animation -->
  </div>
  <div class="landing-content">
    <h1 class="landing-headline">Pedestrian Evacuation Simulator</h1>
    <p class="landing-sub">Draw a space · Describe a crowd · Watch the evacuation unfold</p>
    <div class="landing-actions">
      <button id="btn-begin" class="btn-primary btn-lg">→ Begin Designing</button>
    </div>
  </div>
  <div class="landing-footer">
    <span>Social Force Model</span>
    <span class="dot">·</span>
    <span>LLM scenario engine</span>
    <span class="dot">·</span>
    <span>Live density heatmap</span>
  </div>
</div>
```

**Landing canvas animation:** Renders 12–20 dots at random positions moving slowly toward a bottom-right "exit point". Each dot wraps around when it exits. Uses `requestAnimationFrame` but only during landing view; paused/cancelled when switching views. Dots are `rgba(59,127,255,0.5)` circles, radius 3px, speed 0.2px/frame.

---

## 9. Keyboard Shortcuts (unchanged)

| Key | Action |
|-----|--------|
| `1` | Wall tool |
| `2` | Exit tool |
| `3` | Obstacle tool |
| `4` | Eraser |
| `Space` | Play / Pause |
| `R` | Reset simulation |
| `Esc` | Go back one stage (with confirmation if progress would be lost) |
| `?` | Shortcut overlay (future) |

---

## 10. Split-Screen Comparison Mode (Views 5–7)

**The comparison feature spans three parallel views (5, 6, 7) that mirror the single-sim flow (Draw → Scenario → Simulate) but run two independent variants side by side.**

---

### Entry point — fork at the end of Draw (View 2)

The single `Continue →` button is replaced by two CTAs at the bottom-right of the Draw canvas:

```
[+ Save Layout]      [→ Single Simulation]   [⇔ Compare Variants]
```

`→ Single Simulation` — existing flow (Views 3 → 4).  
`⇔ Compare Variants` — enters the compare pipeline (Views 5 → 6 → 7).

**Why here:** The building structure is the shared foundation. Variants are conditions *within* that building — different obstacles, extra exits, furniture removed. The user draws the base plan once and then forks it. Choosing at the landing page is too early (nothing drawn yet); choosing from the simulate view is too late (editing requires going back anyway).

---

### View 5 — Compare: Edit Variants

**Purpose:** Both canvases start as identical copies of the base plan. The user independently edits each — add/remove obstacles, change exits, shift walls. If neither is edited, both sides are identical; the comparison becomes pure scenario vs scenario.

```
┌───────────────────────────────────────────────────────────────────┐
│ [← Back]   [① Draw] ──▶ [② Edit Variants] ──▶ [③ Scenarios] ──▶ [④ Compare] │
├──────────────────────────────┬────────────────────────────────────┤
│  ● Variant A                 │  ● Variant B                       │
│  "Base layout"               │  "Base layout"                     │
│                              │                                    │
│  ◦ ┌──────────────────────┐  │  ◦ ┌──────────────────────┐       │
│  ━ │                      │  │  ━ │                      │       │
│  □ │   CANVAS A           │  │  □ │   CANVAS B           │       │
│  ◈ │   (fully editable)   │  │  ◈ │   (fully editable)   │       │
│    └──────────────────────┘  │    └──────────────────────┘       │
│                              │                                    │
│  [Reset to Base]             │  [Reset to Base]                   │
├──────────────────────────────┴────────────────────────────────────┤
│                              [→ Set Scenarios →]                  │
└───────────────────────────────────────────────────────────────────┘
```

**Layout details:**
- 50/50 vertical split with a 1px `--border` divider
- Each side has its own independent floating tool pill (same four tools: wall/exit/obstacle/eraser)
- Each canvas starts as a deep copy of the grid from View 2
- Active tool is shared across both sides by default; a toggle `[ Lock to A | Lock to B | Both ]` lets advanced users paint only one side at a time (defaults to "Both" so beginner gets symmetrical painting)
- **Variant label:** `● Variant A` in blue (`--accent`), `● Variant B` in amber (`--amber`); dot pulses when that side is being edited
- **"Reset to Base"** — small ghost button under each canvas; restores that side to the original base plan (with confirmation toast "Variant A reset to base layout")
- **Edit indicator:** when a variant differs from the base, label changes to `● Variant A  [modified]` in italic muted text
- **"→ Set Scenarios →"** — bottom-right CTA; always enabled (user can skip editing)
- Both canvases have white backgrounds, same `CELL_SIZE` derived from half the available width

---

### View 6 — Compare: Set Scenarios

**Purpose:** Each variant gets its own scenario (or no scenario for a manual agent count).

```
┌───────────────────────────────────────────────────────────────────┐
│ [← Back]   [✓ Draw] ──▶ [✓ Edit Variants] ──▶ [③ Scenarios] ──▶ [④ Compare] │
├──────────────────────────────┬────────────────────────────────────┤
│  ● Variant A                 │  ● Variant B                       │
│  ┌────────────────────────┐  │  ┌────────────────────────┐        │
│  │  floor plan preview    │  │  │  floor plan preview    │        │
│  │  (static, dimmed)      │  │  │  (static, dimmed)      │        │
│  └────────────────────────┘  │  └────────────────────────┘        │
│                              │                                    │
│  ✦ Scenario AI               │  ✦ Scenario AI                     │
│  [🔥 Office][🏥 Hospital]   │  [🔥 Office][🏥 Hospital]          │
│  [🎉 Nightclub]              │  [🎉 Nightclub]                    │
│  [ textarea ]                │  [ textarea ]                      │
│  [✦ Analyse]                 │  [✦ Analyse]                       │
│  [result card / agent input] │  [result card / agent input]       │
├──────────────────────────────┴────────────────────────────────────┤
│                       [▶ Run Both Simulations →]                  │
└───────────────────────────────────────────────────────────────────┘
```

**Layout details:**
- Same 50/50 split; each side is a self-contained scenario panel
- Floor plan previews above each AI panel (same static/dimmed treatment as View 3)
- Each side runs `/api/scenario/parse` independently — can have completely different AI analyses
- **"Copy to B"** button appears on the Analyse result card of Variant A (small ghost: "→ Copy to B") so users who want identical scenarios can skip re-typing
- **"▶ Run Both Simulations →"** — bottom-center primary CTA; enabled once both sides have at least an agent count; calls `/api/grid?slot=a` and `/api/grid?slot=b` with each side's grid + groups

---

### View 7 — Compare: Live Simulation

**Purpose:** Both simulations running simultaneously with live stats and post-completion analysis.

```
┌───────────────────────────────────────────────────────────────────┐
│ [✓ Draw] → [✓ Variants] → [✓ Scenarios] → [④ Compare]            │
│  A: ⏱ 14.2s  ✓ 20/20  ●  │  B: ⏱ 21.5s  ✗ 12/20  ●            │
├──────────────────────────────┬────────────────────────────────────┤
│  ● Variant A                 │  ● Variant B                       │
│  "Office · fire · moderate"  │  "Office · fire · high panic"      │
│                              │                                    │
│   CANVAS A (live)            │   CANVAS B (live)                  │
│   agents + heatmap           │   agents + heatmap                 │
│                              │                                    │
├──────────────────────────────┴────────────────────────────────────┤
│  [▶ Play Both]  [⏸ Pause Both]  [↺ Reset Both]  [¼×][½×][1×][2×] │
│  [← Edit Variants]    [⬇ Export Comparison]    [← Single Sim →]  │
└───────────────────────────────────────────────────────────────────┘
```

**Completion summary bar** (slides in from top when both finish):

```
┌──────────────────────────────────────────────────────────────────┐
│  Variant A completed in 14.2 s  ·  Variant B completed in 21.5 s │
│  A was 34% faster  ·  Shared bottleneck at row 5, col 3  [show]  │
└──────────────────────────────────────────────────────────────────┘
```

**Key design decisions:**

**Independent simulation slots.** Each side runs on its own backend slot (`?slot=a`, `?slot=b`). Each has its own WebSocket connection, its own Renderer, its own heatmap buffer. No shared simulation state.

**Synchronised playback controls.** "Play Both" / "Pause Both" / "Reset Both" send requests to both slots in parallel. Speed applies to both simultaneously. Individual overrides are not exposed (simplicity over power — if needed, this can be added later).

**Canvas glow is independent.** Left glow follows Slot A state; right glow follows Slot B state. When A finishes before B, A glows emerald while B still pulses blue — immediately communicates the winner.

**Shared bottleneck detection.** After both complete, cells flagged as choke points in both heatmaps are highlighted with a pulsing gold border in both canvases. Cells that are choke points in only one are highlighted in that canvas only (standard red border). This lets the user immediately see whether the bottleneck is structural (exists regardless of scenario) or behavioural (only emerges under certain conditions).

**Visual identity:**
- Left panel header strip: subtle blue tint `rgba(59,127,255,0.06)`
- Right panel header strip: subtle amber tint `rgba(245,158,11,0.06)`
- Left canvas glow: `--accent` (blue) when running
- Right canvas glow: `--amber` when running
- Completion: left → emerald, right → gold (asymmetric so faster side is obvious)

**"← Edit Variants" bottom-left** — returns to View 5 with current edits preserved; the user can tweak obstacles and re-run without starting over.

**"⬇ Export Comparison"** — downloads a side-by-side PNG with both post-completion heatmaps and the summary text beneath.

**Canvas sizing.** `CELL_SIZE` in compare mode = `Math.floor((availWidth / 2 - 1) / GRID_COLS)`. Both canvases use the same cell size. Minimum 6px/cell (smaller plans will be fine; very large plans may be tight — acceptable tradeoff for now).

---

### Shared canvas-editing behaviour (View 5)

**"Both" paint mode (default):** When the user draws a wall on Canvas A, the same cell is mirrored on Canvas B. This makes it fast to build a shared base. When the user switches to "Lock to A" or "Lock to B" they can diverge.

**Mode toggle control** (floats above the divider between the two canvases):

```
[ Both ▼ ]    →    dropdown: [ Both | Lock to A | Lock to B ]
```

Once "Lock to A" is selected, Canvas B is dimmed (opacity 0.6) with a "locked" indicator, and only Canvas A responds to drawing. Switching back to "Both" restores normal opacity and mirroring.

**Right-click erases on the hovered canvas only** (regardless of paint mode) — right-click is always single-side.

---

### Implementation notes

**Backend — slot routing:** Add `slot: str = "a"` query param to all sim endpoints. `state.py` changes `sim_state` singleton to `sim_states: dict[str, SimState]` with two pre-created instances keyed `"a"` and `"b"`. All route handlers and the WebSocket handler already receive `slot` and index into the dict. This is the only backend change.

**Frontend — `ComparePane` class:**
```javascript
class ComparePane {
  constructor(canvasEl, slot)  // slot = 'a' | 'b'
  get renderer()               // Renderer instance
  get socket()                 // SimSocket instance (connects to /ws/sim?slot=...)
  loadGrid(cells)              // deep-copy grid from base
  getGrid()                    // return current editable grid
  resetToBase()                // restore from stored base snapshot
  startEditor()                // attach GridEditor to this canvas
  stopEditor()                 // detach GridEditor (View 7)
  submitGrid(groups)           // POST /api/grid?slot=...
  play()                       // POST /api/sim/start?slot=...
  pause()                      // POST /api/sim/pause?slot=...
  reset()                      // POST /api/sim/reset?slot=...
}
```

The Compare views instantiate `paneA = new ComparePane(canvasA, 'a')` and `paneB = new ComparePane(canvasB, 'b')`. The "Both" paint mode is handled by the view layer: on each draw event, apply the same cell change to both panes' grids.

**No shared Renderer state.** Each pane has an independent `Renderer`, `GridEditor`, `SimSocket`, and heatmap buffer. They share only `CELL_SIZE` (same value) and the paint event routing logic.

---

## 11. Implementation Plan

Frontend-only except Step M (one backend change: slot routing).

### Phase 1 — Core redesign (single-sim flow)

| Step | Scope | Files |
|------|-------|-------|
| **A** | CSS token system + Google Fonts import | `style.css`, `index.html` |
| **B** | View scaffolding — 7 `.view` divs + view-transition JS | `index.html`, `main.js`, `style.css` |
| **C** | Landing page — HTML, CSS, animated dot canvas | `index.html`, `style.css`, new `LandingView.js` |
| **D** | Draw view — header strip, floating tool pill, dual CTA (Single / Compare) | `index.html`, `Toolbar.js`, `style.css` |
| **E** | Stage breadcrumb — shared component used by all views | new `StageCrumb.js`, `style.css` |
| **F** | Scenario view (View 3) — split layout, AI panel refactored | `index.html`, `ControlPanel.js`, `style.css` |
| **G** | Simulate view (View 4) — bottom control bar, stats in header | `index.html`, `ControlPanel.js`, `StatsPanel.js`, `style.css` |
| **H** | History panel in simulate view right column | `HistoryPanel.js`, `index.html`, `style.css` |
| **I** | Continue gating — "Single Simulation" disabled without an exit cell | `main.js` |
| **K** | Completion stat flash animation | `StatsPanel.js`, `style.css` |

### Phase 2 — Comparison pipeline

| Step | Scope | Files |
|------|-------|-------|
| **M** | Backend slot routing — `sim_states` dict, `?slot=` on all endpoints | `state.py`, `routes.py`, `websocket.py` |
| **N** | `ComparePane` class — canvas + Renderer + GridEditor + SimSocket per slot | new `ComparePane.js` |
| **O** | View 5 (Edit Variants) — 50/50 split, both-mode paint, reset-to-base | `index.html`, `style.css`, `ComparePane.js` |
| **P** | View 6 (Compare Scenarios) — parallel AI panels, "Copy to B", Run Both | `index.html`, `style.css`, `ControlPanel.js` |
| **Q** | View 7 (Compare Simulate) — synchronised playback, independent glows | `index.html`, `style.css`, `ComparePane.js` |
| **R** | Completion summary bar + shared bottleneck highlight | `ComparePane.js`, `Renderer.js` |
| **S** | "⬇ Export Comparison" — side-by-side PNG download | `ComparePane.js` |

**Phase 1** can ship independently — the "Compare Variants" button is simply hidden/disabled until Phase 2 is complete.  
**Phase 2 Steps M → Q** must be done in order (each depends on the prior). Steps R and S are polish.

Estimated effort: Phase 1 — 8–10 hours. Phase 2 — 5–7 hours. Total: ~15 hours.

---

## 13. Pre-movement Delay

### Why it matters

Real evacuation time is `detection + alarm + pre-movement + travel`. The engine
currently models **only travel**, and in most buildings pre-movement is the
*dominant* term — people finish a sentence, save a file, gather a coat, look for a
colleague. Reporting travel time alone understates clearance substantially, and it
makes the numbers incomparable with any published guidance.

It is also what makes an evacuation *look* real: a room does not empty uniformly.
A few people leave immediately, a wave follows, and stragglers trail out.

### Model

**Log-normal per agent, sampled at spawn.** Log-normal is the standard choice in
the literature and matters because the distribution is asymmetric — a long right
tail of slow responders is exactly what drives the tail of the evacuation.

```
delay_i ~ LogNormal(median = t50, sigma = σ)     seconds
```

**Parameters live on the movement profile**, alongside speed and radius, because
pre-movement is a property of *role and awareness*, not of body size — a
wheelchair user in an office recognises an alarm at the same rate as a colleague;
what differs is travel speed, which is already modelled separately.

| Profile | median t50 | σ | Rationale |
|---|---|---|---|
| `staff_trained` | 10 s | 0.4 | Trained, expects to act, often initiates |
| `ambulatory_fast` | 30 s | 0.6 | Alert adult, responds to a clear alarm |
| `ambulatory_normal` | 45 s | 0.7 | Typical office/retail occupant |
| `ambulatory_slow` | 60 s | 0.7 | Cautious, may seek assistance |
| `mobility_impaired` | 75 s | 0.8 | Often waits for assistance |
| `child` | 25 s | 0.5 | Follows an adult; short but led |
| `panic_moderate` | 8 s | 0.5 | Already alerted |
| `panic_high` | 3 s | 0.3 | Immediate flight |

Indicative starting values in the spirit of PD 7974-6 / SFPE guidance, **not
quoted code figures** — they belong in `profiles.json` with the same `sources[]`
treatment as the movement figures, and must be editable.

**Scenario-level modifier.** Alarm quality and building management shift everyone
together. A single multiplier on the group's `t50` covers this:

| Alarm / management | ×t50 |
|---|---|
| Live directive voice, trained staff | 0.6 |
| Automatic voice message | 1.0 |
| Bell / siren only | 1.6 |
| Unfamiliar occupants, poor management | 2.0 |

Exposed as a small dropdown in the scenario panel, defaulting to *automatic voice*.

### Engine changes

```python
@dataclass
class Agent:
    ...
    delay: float = 0.0      # s before this agent starts moving
```

In `Simulation.step()`, for agents with `self.elapsed < ag.delay`:

1. **Zero the driving force** — no `v_pref` term. They stand still by intent.
2. **Keep every other force.** They still occupy space and still repel and are
   repelled. This is the whole point: a room full of people who have not yet
   started moving is *already congested*, and that congestion is real.
3. **Freeze the progress watchdog.** `window_ticks` must not accumulate while an
   agent is legitimately waiting, or every slow responder is retired as
   `unresolved` before it takes a step. **This is the one change that will break
   things silently if missed.**
4. **Suppress the stuck-kick** for waiting agents — they are not stuck.

Reporting splits into three numbers, all of which the user needs:

```
pre-movement (90th pct)   62 s
travel                   214 s
total clearance          276 s
```

### UI treatment

**Waiting agents must be visually distinct**, or the first minute looks broken.
Render them at true body size but hollow with a thin ring and no direction arrow —
present and occupying space, visibly not yet moving. As each agent's delay
expires it fills in and starts moving, which produces a legible "wave" effect.

**Phase indicator** in the stats bar, replacing nothing else:

```
● RESPONDING   38 waiting · 82 moving · 0 out
● EVACUATING    0 waiting · 74 moving · 46 out
● COMPLETE
```

**Delay distribution preview** in the scenario panel — a 60px-tall sparkline
histogram under the group table showing when people will start, so the user sees
the consequence of the alarm setting before running.

```
  starts
   ▁▃▆█▇▅▃▂▁▁                    ▁
   0        30       60       90     120 s
```

**Playback consideration.** At 4× a 60 s pre-movement is 15 s of watching very
little. Rather than hiding it — it is genuinely informative — add a single ghost
control `↦ Skip to first movement` that fast-steps the engine until the first
agent starts. Iterating on a layout does not require watching people think.

---

## 14. Results View — Graphics First

**Purpose:** answer "is this good?" without prose. The user should be able to read
the outcome from shapes and numbers alone, with text only as a caption.

**Principle:** every finding is **a graphic, a number, and at most six words**. No
paragraphs, no generated prose, no emoji — purpose-drawn SVG line art in the same
visual language as the tool icons (1.5px stroke, `currentColor`, 24–32px).

### View 8 — Results

```
┌──────────────────────────────────────────────────────────────────────┐
│ [✓ Draw] → [✓ Scenario] → [✓ Simulate] → [⑤ Results]                 │
├────────────────────────────────┬─────────────────────────────────────┤
│                                │   CLEARANCE                         │
│                                │                                     │
│                                │        276 s                        │
│    ┌──────────────────────┐    │   ├──────────────┼──────────┤       │
│    │                      │    │   0            150        276       │
│    │   PROBLEM MAP        │    │   target 150 s      +126 s over     │
│    │   plan + pins ①②③   │    │                                     │
│    │                      │    │   ┌─────┐┌─────┐┌─────┐┌─────┐     │
│    │                      │    │   │ ▤   ││  ⇉  ││ ◉   ││  ⊘  │     │
│    └──────────────────────┘    │   │ 276 ││ 1.4 ││ 3.1 ││  4  │     │
│                                │   │  s  ││ /s  ││ p/m²││ left│     │
│    [ paths ][ congestion ]     │   └─────┘└─────┘└─────┘└─────┘     │
│    [ problems ]  ← layer tabs  │                                     │
│                                │   PROBLEMS                          │
│                                │   ┌───┐ ①  east door                │
│                                │   │▚▚▚│    68% of flow · 3.2 min    │
│                                │   └───┘                             │
│                                │   ┌───┐ ②  north door               │
│                                │   │ ◫ │    0.9 m · 4 need 1.1 m     │
│                                │   └───┘                             │
│                                │   ┌───┐ ③  travel distance          │
│                                │   │ ⟿ │    34 m · limit 18 m        │
│                                │   └───┘                             │
│                                │                                     │
│                                │   RECOMMENDATIONS                   │
│                                │   ┌───┐  add exit · west wall       │
│                                │   │ ╫ │  ─────────────────────      │
│                                │   └───┘                             │
│                                │   ┌───┐  widen north door           │
│                                │   │ ↔ │  0.9 m → 1.2 m              │
│                                │   └───┘                             │
│                                │   ┌───┐  shift obstruction left     │
│                                │   │ ⇥ │  2.0 m                      │
│                                │   └───┘                             │
│                                │            [⬇ Export report]        │
└────────────────────────────────┴─────────────────────────────────────┘
```

### A. Verdict bar — the one thing that must be readable at a glance

A single horizontal bar. Fill runs green to the target tick, then red beyond.
Target is a vertical rule with the number beneath; actual is the bar end.

```
      276 s                      ← 32px JetBrains Mono, colour = verdict
 ┌──────────────┬──────────────┐
 │██████████████│░░░░░░░░░░░░░░│  ← green to target, red overshoot
 └──────────────┴──────────────┘
 0            150 s          276 s
   target              +126 s over  ← 10px, --text-3
```

Under target the whole bar is emerald and the caption reads `74 s margin`.
No sentence anywhere.

**Where the target comes from — and honesty about it.** A dropdown of named bases,
each showing its source, rather than a hardcoded number claiming to be "the"
standard:

| Basis | Target |
|---|---|
| Room clearance, assembly | 150 s |
| Building clearance, assembly | 480 s |
| Office / commercial | 300 s |
| Custom | user value |

The chosen basis and its source are printed on the exported report. **This bar is
only honest once §13 lands** — guidance figures describe total evacuation, so
comparing them against travel time alone flatters the result. Until pre-movement
exists, label the bar `travel only` in `--text-3`.

### B. Metric tiles

Four fixed tiles, each `72×72px`: icon 24px, number 18px mono, label 9px.

| Tile | Icon (SVG line art) | Value |
|---|---|---|
| Clearance | stacked horizontal bars draining | `276 s` |
| Flow rate | three arrows converging through a gap | `1.4 /s` |
| Peak density | five dots packed in a square | `3.1 p/m²` |
| Left behind | circle with a diagonal strike | `4` |

Tile border turns amber/red when its value crosses a threshold — colour carries
the judgement so the number does not need a sentence.

### C. Problem map — the primary graphic

The plan thumbnail *is* the graphic. Numbered pins sit at problem locations, and
hovering a pin highlights its row (and vice versa). Three layer tabs beneath swap
what the map shows: **paths**, **congestion**, **problems**.

Pins are numbered circles in the severity colour, with a leader line to the exact
cell when the pin would otherwise overlap geometry.

### D. Problem icons — a fixed visual vocabulary

Seven line-art glyphs, each 32×32, drawn once as inline SVG:

| Problem | Glyph |
|---|---|
| **Bottleneck** | two arrow bundles converging into a narrow slot between two bars |
| **Opening too narrow** | a doorway with a width dimension arrow and a body circle overlapping the jambs |
| **Travel distance** | a long dashed switchback path with an endpoint dot |
| **Obstruction detour** | a rectangle with flow arrows bending around it |
| **Unused exit** | a doorway with a single thin dashed arrow |
| **Exit imbalance** | two doorways, one with a thick arrow, one with a hairline |
| **Dead end** | a corridor stub with an arrow reflecting back |

Caption format is rigid — **location, then the two numbers that prove it**:

```
①  east door        68% of flow · 3.2 min congested
②  north door       0.9 m · 4 occupants need 1.1 m
③  travel distance  34 m · limit 18 m
```

### E. Recommendation icons — show the action, not the problem

| Recommendation | Glyph |
|---|---|
| **Add exit** | a wall run with a dashed gap and a `+` at the opening |
| **Widen opening** | a doorway with outward arrows on both jambs |
| **Move obstruction** | a rectangle with a directional arrow and a ghost outline at the target |
| **Remove obstruction** | a rectangle with a diagonal strike |
| **Rebalance exits** | two doorways with a curved arrow redistributing flow |

Each row optionally expands to a **before/after plan fragment** — two 60×60
thumbnails of just that part of the plan, the change highlighted in accent. That
is the clearest possible way to say "shift the obstruction left" without words.

### F. How findings are derived — deterministic, no LLM

All of these are computable from data the engine already produces:

| Finding | Rule |
|---|---|
| **Bottleneck** | local maxima of `volume × slowness` in the congestion field, above threshold; top 3 |
| **Opening too narrow** | openings where `stranded` agents accumulated; report opening clear width vs the radii present |
| **Travel distance** | max of the interior arrival field `T_in` over spawnable cells, converted to metres |
| **Exit imbalance** | per-exit evacuation counts; flag if `max/min > 3` or any exit carries < 5% |
| **Unused exit** | per-exit count ≈ 0 |
| **Obstruction detour** | ratio of geodesic to straight-line distance; attribute to the nearest obstacle |

Recommendations map mechanically from findings — bottleneck → widen or add exit
on the opposite wall; travel distance → add exit nearest the worst cell;
detour → move or remove the obstruction.

**Location naming** is deterministic: classify a cell into a 3×3 zone of the plan
bounding box (`north-west`, `east`, `centre`…), and if it sits on the envelope,
name the wall (`east wall`). That yields exactly the phrasing wanted —
"bottleneck on the east wall" — with no language model involved.

**One thing the engine does not record yet:** per-exit evacuation counts. Needed
for exit imbalance and unused-exit findings. Small addition — attribute each
evacuation to the nearest exit cell at removal.

### G. Severity and ordering

Three levels drive every colour on the view — `--rose` critical, `--amber`
caution, `--emerald` pass. Problems sort by severity then by number of occupants
affected, and only the **top five** are shown. A long list is a wall of text by
another name; five findings with graphics is a report.

### H. Export

`⬇ Export report` produces one page: plan, path plot, congestion map, verdict bar,
the problem and recommendation rows with their glyphs, and a fixed **limitations**
block stating what is not modelled (smoke, crush, stairs, wayfinding) and the
target basis used. That block is what makes the export safe to send to a client.

---

## 15. What Is NOT Changing

- Backend simulation engine — untouched
- REST API structure — unchanged (only `?slot=` param added in Phase 2)
- Canvas rendering core (Renderer.js draw loop) — unchanged
- AppState structure for single-sim flow — unchanged
- WebSocket JSON frame format — unchanged
- Keyboard shortcuts — same keys, same behaviour
- Mobile — still out of scope (canvas tool is desktop-only)
- No new npm dependencies — Google Fonts via CDN `<link>` in `<head>` only

