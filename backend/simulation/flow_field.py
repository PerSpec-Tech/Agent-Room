"""
Continuous floor field via the Eikonal equation.

A 4-neighbour BFS can only ever produce four directions, so agents move in
axis-aligned steps and turn at right angles — they walk to a wall, then along
it, instead of cutting across the room. Solving |∇T| = 1/F instead gives a true
geodesic arrival-time field whose gradient points along the shortest walkable
path from *any* angle, so agents converge on a doorway diagonally, the way
people actually do.

T is solved with the Fast Sweeping Method (Zhao 2005): Gauss-Seidel sweeps in
the four diagonal orderings, each cell taking the Godunov upwind solution of
its two upwind neighbours. A handful of sweeps converges on grids this size.

The field is built in two zones, so each does exactly one job:

  Interior        sources = exit cells, confined to the enclosure. Confining it
                  costs nothing (any route out has already crossed an exit at
                  T = 0), so interior arrival times match an unconfined solve.

  Exit + exterior sources = passable grid-border cells, confined to the
                  exterior plus the exit cells themselves. An agent that reaches
                  the threshold keeps walking away from the building instead of
                  stalling in the opening. At an exit only the exterior
                  neighbours are in the domain, so a doorway always points out.

The local speed F is reduced close to walls, which bows geodesics off corners
instead of scraping them — pedestrians keep a little clearance from surfaces.
"""

from collections import deque
import numpy as np
from .grid import Grid, EMPTY, EXIT

_NEIGHBOURS = [(-1, 0), (1, 0), (0, -1), (0, 1)]

# Wall-clearance cost: F falls to CLEAR_FLOOR at a surface and recovers to 1.0
# CLEAR_RANGE cells away. Mild on purpose — enough to round off corners without
# distorting which exit is cheapest.
CLEAR_RANGE = 1.6
CLEAR_FLOOR = 0.60

_MAX_SWEEPS = 12


def _speed_field(wall_dist: np.ndarray) -> np.ndarray:
    """Local walking speed, slowed near surfaces."""
    t = np.clip(wall_dist / CLEAR_RANGE, 0.0, 1.0)
    return (CLEAR_FLOOR + (1.0 - CLEAR_FLOOR) * t).astype(np.float32)


def _eikonal(sources, allowed: np.ndarray, speed: np.ndarray) -> np.ndarray:
    """Fast-sweeping solution of |∇T| = 1/F over `allowed`, zero at `sources`."""
    rows, cols = allowed.shape
    T = np.full((rows, cols), np.inf, dtype=np.float64)
    for r, c in sources:
        if allowed[r, c]:
            T[r, c] = 0.0

    row_orders = (range(rows), range(rows - 1, -1, -1))
    col_orders = (range(cols), range(cols - 1, -1, -1))

    for _ in range(_MAX_SWEEPS):
        changed = False
        for ro in row_orders:
            for co in col_orders:
                for r in ro:
                    for c in co:
                        if not allowed[r, c] or T[r, c] == 0.0:
                            continue
                        # Upwind neighbour along each axis
                        a = min(T[r - 1, c] if r > 0 else np.inf,
                                T[r + 1, c] if r < rows - 1 else np.inf)
                        b = min(T[r, c - 1] if c > 0 else np.inf,
                                T[r, c + 1] if c < cols - 1 else np.inf)
                        if a == np.inf and b == np.inf:
                            continue
                        f = 1.0 / speed[r, c]          # slowness, grid spacing = 1
                        if abs(a - b) >= f:
                            cand = min(a, b) + f       # one-sided (wave from one axis)
                        else:
                            cand = 0.5 * (a + b + np.sqrt(2.0 * f * f - (a - b) ** 2))
                        if cand < T[r, c] - 1e-9:
                            T[r, c] = cand
                            changed = True
        if not changed:
            break
    return T


def _descend(T: np.ndarray, allowed: np.ndarray) -> np.ndarray:
    """Unit vectors pointing down the arrival-time gradient (dy, dx)."""
    rows, cols = allowed.shape
    dirs = np.zeros((rows, cols, 2), dtype=np.float32)

    def val(r, c):
        if 0 <= r < rows and 0 <= c < cols and allowed[r, c]:
            return T[r, c]
        return np.inf

    for r in range(rows):
        for c in range(cols):
            if not allowed[r, c] or not np.isfinite(T[r, c]):
                continue
            here = T[r, c]
            up, dn = val(r - 1, c), val(r + 1, c)
            lf, rt = val(r, c - 1), val(r, c + 1)

            # Central difference where both sides exist, one-sided otherwise.
            if np.isfinite(up) and np.isfinite(dn):   gr = 0.5 * (dn - up)
            elif np.isfinite(up):                     gr = here - up
            elif np.isfinite(dn):                     gr = dn - here
            else:                                     gr = 0.0

            if np.isfinite(lf) and np.isfinite(rt):   gc = 0.5 * (rt - lf)
            elif np.isfinite(lf):                     gc = here - lf
            elif np.isfinite(rt):                     gc = rt - here
            else:                                     gc = 0.0

            mag = np.hypot(gr, gc)
            if mag > 1e-9:
                dirs[r, c, 0] = -gr / mag
                dirs[r, c, 1] = -gc / mag
    return dirs


def _dilate(dirs: np.ndarray, passes: int = 2) -> None:
    """Bleed directions one cell into walls so bilinear sampling stays sane for
    an agent whose body straddles a wall boundary."""
    rows, cols = dirs.shape[:2]
    for _ in range(passes):
        blank = [(r, c) for r in range(rows) for c in range(cols)
                 if dirs[r, c, 0] == 0.0 and dirs[r, c, 1] == 0.0]
        if not blank:
            return
        updates = []
        for r, c in blank:
            acc = np.zeros(2, dtype=np.float32)
            for dr, dc in _NEIGHBOURS:
                nr, nc = r + dr, c + dc
                if 0 <= nr < rows and 0 <= nc < cols:
                    acc += dirs[nr, nc]
            mag = float(np.hypot(acc[0], acc[1]))
            if mag > 1e-6:
                updates.append((r, c, acc / mag))
        if not updates:
            return
        for r, c, v in updates:
            dirs[r, c] = v


def build_flow_field(grid: Grid,
                     outside: set | None = None,
                     wall_dist: np.ndarray | None = None):
    """
    Return `(dirs, arrival)`:

      dirs     (rows, cols, 2) — (dy, dx) unit vectors, zero where no path to
               any exit exists.
      arrival  (rows, cols)    — interior geodesic time-to-exit, `inf` outside
               the enclosure or where no route exists. This is the only honest
               measure of "is this agent getting anywhere": straight-line
               distance to an exit rises for long stretches of a correct route
               through a spiral or a switchback corridor.

    `outside` is the exterior cell set (Simulation._exterior_cells). `wall_dist`
    is the distance transform of the passable mask; both are optional and the
    field degrades gracefully without them.
    """
    exits = grid.exit_cells()
    dirs = np.zeros((grid.rows, grid.cols, 2), dtype=np.float32)
    if not exits:
        return dirs, np.full((grid.rows, grid.cols), np.inf, dtype=np.float32)

    outside = set() if outside is None else outside
    passable = grid.passable_mask()

    if wall_dist is None:
        from scipy.ndimage import distance_transform_edt
        wall_dist = distance_transform_edt(passable.astype(np.float32))
    speed = _speed_field(np.asarray(wall_dist, dtype=np.float32))

    is_outside = np.zeros((grid.rows, grid.cols), dtype=bool)
    for r, c in outside:
        is_outside[r, c] = True
    is_exit = (grid.cells == EXIT)

    # ── Interior: head for the nearest exit ──────────────────────────────────
    inner = passable & ~is_outside
    T_in = _eikonal(exits, inner, speed)
    d_in = _descend(T_in, inner)
    interior_only = inner & ~is_exit
    dirs[interior_only] = d_in[interior_only]

    # ── Exit cells + exterior: head away, toward open ground ─────────────────
    border = [(r, c) for (r, c) in outside
              if r in (0, grid.rows - 1) or c in (0, grid.cols - 1)]
    if border:
        outer = (is_outside | is_exit) & passable
        T_out = _eikonal(border, outer, speed)
        d_out = _descend(T_out, outer)
        dirs[is_outside] = d_out[is_outside]
        dirs[is_exit]    = d_out[is_exit]

    _dilate(dirs)
    return dirs, T_in


def sample_dirs(flow: np.ndarray, rows_f: np.ndarray, cols_f: np.ndarray) -> np.ndarray:
    """Bilinearly sample the direction field at continuous positions.

    Cell centres sit on integer coordinates, so this interpolates between the
    four surrounding centres — without it every agent's desired heading jumps
    discontinuously as it crosses a cell boundary, which reads as a visible
    kink in the path.
    """
    rows, cols = flow.shape[:2]
    rf = np.clip(rows_f, 0.0, rows - 1.001)
    cf = np.clip(cols_f, 0.0, cols - 1.001)
    r0 = rf.astype(np.int32)
    c0 = cf.astype(np.int32)
    r1 = np.minimum(r0 + 1, rows - 1)
    c1 = np.minimum(c0 + 1, cols - 1)
    fr = (rf - r0)[:, np.newaxis]
    fc = (cf - c0)[:, np.newaxis]

    out = (flow[r0, c0] * (1 - fr) * (1 - fc) +
           flow[r1, c0] * fr * (1 - fc) +
           flow[r0, c1] * (1 - fr) * fc +
           flow[r1, c1] * fr * fc)
    mag = np.linalg.norm(out, axis=-1, keepdims=True)
    return np.where(mag > 1e-9, out / np.maximum(mag, 1e-9), 0.0)


def desired_direction(flow: np.ndarray, row: float, col: float) -> np.ndarray:
    """Single-agent convenience wrapper around `sample_dirs`."""
    return sample_dirs(flow,
                       np.array([row], dtype=np.float64),
                       np.array([col], dtype=np.float64))[0]
