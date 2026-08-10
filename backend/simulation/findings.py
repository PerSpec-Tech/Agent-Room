"""
Findings and recommendations — derived deterministically from a finished run.

No language model is involved. Every finding is a rule over data the engine
already produces (congestion accumulators, the geodesic arrival field, per-exit
counts, retired agents), and every recommendation follows mechanically from a
finding. The UI renders each as a glyph plus two numbers, so the text here is
deliberately terse: a location and the figures that prove it.
"""
from __future__ import annotations

import numpy as np

from .grid import EXIT, EMPTY

# A cell needs at least this share of the busiest cell's traffic before a low
# speed there means anything — otherwise an empty awkward corner outranks the
# real doorway.
BOTTLENECK_VOL_FRAC = 0.35
BOTTLENECK_SLOW_MAX = 0.55   # mean speed below this fraction of preferred
# Congestion has to last before it is worth reporting. Without this floor a
# clean plan still yields a "bottleneck" from a few seconds of incidental
# bunching, which trains the user to ignore the findings.
BOTTLENECK_MIN_SECS = 60.0
NEAR_EXIT_CELLS     = 2      # a queue forms just inside the door, not on it
MAX_FINDINGS        = 5

# Typical single-direction travel-distance guidance, metres. Configurable per
# occupancy in the UI; this is only the default the verdict compares against.
DEFAULT_TRAVEL_LIMIT_M = 18.0


def _zone_name(r: int, c: int, rows: int, cols: int) -> str:
    """Compass-style location, e.g. 'north-east' or 'centre'."""
    v = 'north' if r < rows / 3 else 'south' if r > 2 * rows / 3 else ''
    h = 'west'  if c < cols / 3 else 'east'  if c > 2 * cols / 3 else ''
    if v and h:
        return f'{v}-{h}'
    return v or h or 'centre'


def _wall_name(r: int, c: int, rows: int, cols: int) -> str:
    """Name the nearest envelope edge — 'east wall', 'north wall'…"""
    d = {'north': r, 'south': rows - 1 - r, 'west': c, 'east': cols - 1 - c}
    return f'{min(d, key=d.get)} wall'


def analyse(sim, cell_meters: float = 0.5,
            travel_limit_m: float = DEFAULT_TRAVEL_LIMIT_M) -> dict:
    """Return {findings: [...], recommendations: [...], metrics: {...}}."""
    grid = sim.grid
    rows, cols = grid.rows, grid.cols
    findings: list[dict] = []
    recs: list[dict] = []

    occ  = sim._occ_ticks
    spd  = sim._occ_speed
    total_out = sim.evacuated

    # ── Bottlenecks — volume × slowness ─────────────────────────────────────
    if occ is not None and occ.max() > 0:
        peak = occ.max()
        mean_u = np.divide(spd, occ, out=np.ones_like(spd), where=occ > 0)
        busy   = occ >= peak * BOTTLENECK_VOL_FRAC
        score  = np.where(busy & (mean_u < BOTTLENECK_SLOW_MAX),
                          (occ / peak) * (1.0 - mean_u), 0.0)
        # Suppress neighbours of an already-reported peak so one doorway does
        # not fill the whole list.
        taken = np.zeros_like(score, dtype=bool)
        for _ in range(2):
            if score.max() <= 0:
                break
            r, c = np.unravel_index(int(np.argmax(np.where(taken, 0.0, score))), score.shape)
            if score[r, c] <= 0:
                break
            secs = float(occ[r, c]) * 0.05    # agent-ticks → agent-seconds
            if secs < BOTTLENECK_MIN_SECS:
                break                          # nothing left worth reporting
            # A queue forms just *inside* a doorway, not on the threshold, so
            # look nearby before deciding this is an open-floor pinch point.
            at_exit = _near_exit(grid, r, c, NEAR_EXIT_CELLS)
            where = (_wall_name(r, c, rows, cols) if at_exit
                     else _zone_name(r, c, rows, cols))
            findings.append({
                'type': 'bottleneck',
                'severity': 'critical' if mean_u[r, c] < 0.3 else 'caution',
                'where': f'{where} {"door" if at_exit else "area"}',
                'cell': [int(r), int(c)],
                # Pace and duration are both directly interpretable. A single
                # cell's share of total movement is always small and says
                # nothing useful.
                'facts': [f'{mean_u[r, c] * 100:.0f}% of walking pace',
                          f'{secs / 60:.1f} min congested'],
            })
            recs.append({
                'type': 'widen' if at_exit else 'clear_route',
                'where': where,
                'detail': 'widen the opening' if at_exit else 'clear the route',
            })
            r0, r1 = max(0, r - 3), min(rows, r + 4)
            c0, c1 = max(0, c - 3), min(cols, c + 4)
            taken[r0:r1, c0:c1] = True

    # ── Bodies that could not fit ───────────────────────────────────────────
    stranded = [a for a in sim.retired if a.reason == 'stranded']
    if stranded:
        need = max(a.radius for a in stranded) * 2 * cell_meters
        # Name the opening they could not use, not wherever they piled up —
        # a crowd of blocked occupants backs up well away from the door.
        cr = float(np.mean([a.row for a in stranded]))
        cc = float(np.mean([a.col for a in stranded]))
        if sim._exit_cells:
            r, c = min(sim._exit_cells, key=lambda e: (cr - e[0]) ** 2 + (cc - e[1]) ** 2)
        else:
            r, c = int(round(cr)), int(round(cc))
        where = _wall_name(int(r), int(c), rows, cols)
        findings.append({
            'type': 'too_narrow',
            'severity': 'critical',
            'where': f'{where} door',
            'cell': [int(r), int(c)],
            'facts': [f'{len(stranded)} cannot pass', f'need {need:.2f} m clear'],
        })
        recs.append({'type': 'widen', 'where': where,
                     'detail': f'widen to at least {need:.2f} m'})

    # ── Travel distance ─────────────────────────────────────────────────────
    arrival = sim._arrival
    interior = np.isfinite(arrival) & (grid.cells == EMPTY)
    max_travel_m = 0.0
    if interior.any():
        idx = int(np.argmax(np.where(interior, arrival, -np.inf)))
        r, c = np.unravel_index(idx, arrival.shape)
        max_travel_m = float(arrival[r, c]) * cell_meters
        if max_travel_m > travel_limit_m:
            findings.append({
                'type': 'travel_distance',
                'severity': 'critical' if max_travel_m > travel_limit_m * 1.5 else 'caution',
                'where': _zone_name(int(r), int(c), rows, cols),
                'cell': [int(r), int(c)],
                'facts': [f'{max_travel_m:.0f} m to an exit',
                          f'limit {travel_limit_m:.0f} m'],
            })
            recs.append({'type': 'add_exit',
                         'where': _wall_name(int(r), int(c), rows, cols),
                         'detail': 'add an exit nearer this area'})

    # ── Exit balance ────────────────────────────────────────────────────────
    counts = sim.exit_counts
    if counts and total_out > 0:
        # Group adjacent exit cells into openings before comparing.
        openings = _group_exits(list(counts.items()))
        if len(openings) > 1:
            busiest = max(openings, key=lambda o: o['n'])
            quietest = min(openings, key=lambda o: o['n'])
            if quietest['n'] <= total_out * 0.05:
                r, c = quietest['cell']
                findings.append({
                    'type': 'unused_exit',
                    'severity': 'caution',
                    'where': _wall_name(r, c, rows, cols),
                    'cell': [r, c],
                    'facts': [f'{quietest["n"]} used it',
                              f'{busiest["n"]} used the busiest'],
                })
                recs.append({'type': 'rebalance', 'where': _wall_name(r, c, rows, cols),
                             'detail': 'route occupants to this exit'})
            elif busiest['n'] >= quietest['n'] * 3:
                r, c = busiest['cell']
                findings.append({
                    'type': 'imbalance',
                    'severity': 'caution',
                    'where': _wall_name(r, c, rows, cols),
                    'cell': [r, c],
                    'facts': [f'{busiest["n"]} vs {quietest["n"]}',
                              f'{busiest["n"] / total_out * 100:.0f}% through one door'],
                })
                recs.append({'type': 'rebalance', 'where': _wall_name(r, c, rows, cols),
                             'detail': 'balance the load between exits'})
    elif len([1 for r in range(rows) for c in range(cols)
              if int(grid.cells[r, c]) == EXIT]) and len(_openings_of(grid)) == 1:
        r, c = _openings_of(grid)[0]
        findings.append({
            'type': 'single_exit',
            'severity': 'caution',
            'where': _wall_name(r, c, rows, cols),
            'cell': [r, c],
            'facts': ['1 exit only', f'{total_out} occupants'],
        })
        recs.append({'type': 'add_exit', 'where': 'opposite wall',
                     'detail': 'add a second exit'})

    order = {'critical': 0, 'caution': 1}
    findings.sort(key=lambda f: order.get(f['severity'], 2))

    return {
        'findings': findings[:MAX_FINDINGS],
        'recommendations': recs[:MAX_FINDINGS],
        'metrics': {
            'maxTravelM': round(max_travel_m, 1),
            'travelLimitM': travel_limit_m,
            'exitCounts': [{'cell': list(k), 'n': v} for k, v in counts.items()],
        },
    }


def _near_exit(grid, r: int, c: int, rad: int) -> bool:
    for dr in range(-rad, rad + 1):
        for dc in range(-rad, rad + 1):
            nr, nc = r + dr, c + dc
            if 0 <= nr < grid.rows and 0 <= nc < grid.cols \
                    and int(grid.cells[nr, nc]) == EXIT:
                return True
    return False


def _group_exits(items):
    """Merge adjacent exit cells into single openings, summing their counts."""
    out = []
    for (r, c), n in items:
        for o in out:
            if abs(o['cell'][0] - r) <= 1 and abs(o['cell'][1] - c) <= 1:
                o['n'] += n
                break
        else:
            out.append({'cell': [r, c], 'n': n})
    return out


def _openings_of(grid):
    """Representative cell of each distinct exit opening."""
    cells = [(r, c) for r in range(grid.rows) for c in range(grid.cols)
             if int(grid.cells[r, c]) == EXIT]
    return [o['cell'] for o in _group_exits([(x, 0) for x in cells])]
