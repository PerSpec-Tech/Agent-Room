# Agent-Room — UI Design Proposal

---

## Phase 10 — Scenario AI Redesign *(proposal, pending approval)*

### The core problem

The LLM scenario feature is the most technically impressive part of the app — it classifies occupants into research-backed movement groups from plain language. But it lives in a 180 px sidebar column with a 3-row textarea, a small button, and a table at 10px font size. It looks like a secondary option, not a primary feature.

The result: a first-time user can easily miss it entirely, run the simulation with default homogeneous agents, and never discover what the app is actually capable of.

---

### What the user suggested vs what I'd recommend

**User idea:** two explicit modes — "Manual" and "AI" — with a toggle button. When AI is selected, a larger LLM panel appears.

**Why I'd push back on a hard toggle:**
- A mode switch adds a conceptual model users have to learn and maintain ("what mode am I in?")
- It implies Manual and AI are mutually exclusive. They aren't — you can use AI to set group parameters and still manually adjust the agent count
- The current setup is *already* optional: ignore the textarea and Submit works fine. The problem isn't the model, it's the visual weight
- A toggle would likely cause the same confusion as the current layout, just with an extra click

**What I'd do instead:** Keep AI as the *enhanced optional path* but give it visual prominence that makes it feel like a feature highlight, not an afterthought. The "zero config" path (just Submit with defaults) remains always accessible without any toggle.

---

### Proposed redesign: Scenario panel as a first-class section

#### Layout change: widen the left sidebar

Currently 180px. Proposed: **260px**.

The extra 80px sounds small but it:
- Lets the group table render at readable font sizes (13px instead of 10px)
- Gives the textarea room to breathe
- Allows proper padding inside the scenario card
- Doesn't meaningfully shrink the canvas on a typical 1440px monitor (canvas goes from ~1090px to ~1010px — imperceptible in practice)

#### Sidebar structure (proposed)

```
┌─────────────────────────────┐  260px
│  TOOLS                      │
│  ┌──── Wall         [1] ─┐  │
│  ├──── Exit         [2] ─┤  │
│  ├──── Obstacle     [3] ─┤  │
│  └──── Eraser       [4] ─┘  │
│  ─────────────────────────  │
│  ✦ SCENARIO AI              │  ← new section label style
│  ┌─────────────────────────┐│
│  │ Describe the emergency… ││  ← 5-row textarea, full width
│  │                         ││
│  │                         ││
│  │                         ││
│  └─────────────────────────┘│
│  [ ✦  Analyse Scenario    ] │  ← full-width primary button
│                             │
│  ─ result card below ─────  │  ← only visible after Analyse
│  ┌─────────────────────────┐│
│  │ Hospital  ·  Fire  HIGH ││
│  │ ─────────────────────── ││
│  │ ● General Adult  60% 0.6││
│  │ ● Trained Staff  40% 0.9││  ← group table, 13px, readable
│  │ ─────────────────────── ││
│  │ Agents  [–] [ 80 ] [+]  ││  ← stepper inside the card
│  └─────────────────────────┘│
│  ─────────────────────────  │
│  SIMULATION                 │
│  [ ▶  Play               ] │
│  [↺ Reset]  [✕ Clear]      │
│  Sim Speed  ¼ ½ 1 2 4      │
│  ─────────────────────────  │
│  EXPORT                     │
│  [⬇ PNG]  [⬇ SVG]         │
└─────────────────────────────┘
```

Key differences from current:
- "SCENARIO AI" label has a `✦` prefix and slightly different color (accent-tinted, not pure muted grey) — distinguishes this section as special
- Textarea is 5 rows, not 3
- Analyse button is full-width primary (same visual weight as Submit/Play), not a small outlined button
- Agent count moves **inside** the scenario result card as a `[–] [count] [+]` stepper — this makes the connection between "AI suggested 80 agents" and the count explicit
- Submit becomes a dedicated button at the bottom of the result card (not a separate section)
- The Simulation section is simplified: just Play, Reset/Clear, and Sim Speed

#### The "quick start" preset strip

Between the textarea and the Analyse button, a horizontal strip of three scenario preset chips:

```
Presets:  [🔥 Office Fire]  [🏥 Hospital EQ]  [🎉 Nightclub]
```

Clicking a preset populates the textarea and immediately triggers Analyse. These are zero-friction entry points for users who don't know what to type. Backend already has these as `scenario_presets` in `profiles.json` — the chips just pre-fill the textarea and call Analyse.

This directly addresses onboarding: a user who doesn't know what to write has three one-click starting points, each demonstrating what the feature does.

#### Visual identity for the AI section

The scenario card gets a distinct treatment to signal "this is AI-generated, not a form":
- Left-side accent border: 3px solid `var(--accent)` (same blue as active tool / buttons)
- Subtle blue-tinted background: `rgba(59,130,246,0.04)`
- The panic level badge is more prominent: color-coded pill (green/amber/red) at full contrast, not the current tiny muted text
- Interpretation text stays but is limited to 2 lines with a "more" expand if longer

#### Agent count redesign

Remove the standalone `<input type="number">` label. The agent count lives in two places:
1. **Inside the scenario card** (when AI is active) — as a stepper `[–] [80] [+]` with the AI's suggested value pre-filled and a "suggested by AI" hint below
2. **As a simple number input** in the Simulation section (when no scenario) — only visible when no AI card is shown, for the manual path

This eliminates the awkward current state where "Agents: 50" sits as a disconnected label below a scenario card that already suggests a different count.

#### Submit button location

Move "Submit Scenario" to the **bottom of the scenario card** when a scenario is active. When no scenario is active, it stays as a standalone button in the Simulation section. This makes the connection: "I described my scenario → I reviewed the groups and count → I submit" — one visual unit.

---

### What we are explicitly NOT doing

- **No manual/AI toggle switch** — the current opt-in model is correct; we're fixing the visual weight, not the architecture
- **No modal or drawer** — opening a separate overlay for the scenario breaks flow and hides the canvas while you type
- **No canvas resize trick** — some proposals use a resizable sidebar; this adds complexity with minimal benefit given 260px is enough
- **No new LLM providers or streaming UI** — the API integration is fine; this is purely a visual redesign

---

### Implementation plan (if approved)

| Step | Change | Scope |
|------|--------|-------|
| A | Widen sidebar: `/ 260px 1fr 170px` in body grid | CSS: 1 line |
| B | Scenario section label style + textarea to 5 rows | CSS + HTML |
| C | Analyse button promoted to full-width primary | CSS |
| D | Preset chip strip (3 chips, click → populate + analyse) | JS + CSS |
| E | Result card: panic badge redesign, group table at 13px | CSS |
| F | Agent stepper `[–][count][+]` inside the result card | ControlPanel.js + CSS |
| G | Submit button moves inside the card (conditional placement) | ControlPanel.js |
| H | Simulation section simplified (agent count removed when scenario active) | ControlPanel.js |

Steps A–C are CSS-only and risk-free. D is the largest (new preset logic). E–H are moderate JS changes.

---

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
