"""
Social Force Model — Helbing, Molnár, Farkas, Vicsek (1995 / 2000).

Each agent experiences three forces per tick:

  F_drive  — pulls toward desired velocity (from flow field × preferred speed)
  F_agent  — exponential repulsion from every other agent
  F_wall   — exponential repulsion from the nearest impassable cell boundary

Equations follow Helbing 2000 (pedestrian dynamics paper):
  F_drive  = mass * (v_desired - v_actual) / tau
  F_agent  = A_soc * exp((r_ij - d_ij) / B_soc) * n_ij
  F_wall   = A_wall * exp((r_i - d_iw) / B_wall) * n_iw

All positions are in cell units (float).  Time step dt = 0.05 s.
"""

import numpy as np
from dataclasses import dataclass, field
from typing import Optional
from .grid import Grid, EMPTY, EXIT
from .flow_field import build_flow_field, desired_direction

# ── Model constants (serve as defaults when no group profile is supplied) ─────
DT            = 0.05    # s  integration time step
V_DESIRED     = 1.2     # cells/s  preferred walking speed
TAU           = 0.5     # s   relaxation time (how fast agent accelerates)
MASS          = 80.0    # kg  (only affects magnitude, not qualitative behaviour)

A_SOC         = 3.0     # N   agent–agent social repulsion (pre-contact avoidance)
B_SOC         = 0.2     # cells  repulsion decay length
AGENT_RADIUS  = 0.4     # cells  physical radius (0.4 × 0.5 m = 0.2 m radius = 40 cm diameter)

A_WALL        = 20.0    # N   wall repulsion — must dominate agent-agent push near walls
B_WALL        = 0.12    # cells  steep decay so force is concentrated near surface

MAX_SPEED     = 3.0     # cells/s  velocity cap (prevents explosion)
EXIT_RADIUS   = 1.2     # cells  distance at which agent is considered evacuated

STUCK_SPEED   = 0.08   # cells/s — speed below which an agent is considered stuck
STUCK_TICKS   = 20     # consecutive ticks at STUCK_SPEED before a kick is applied (~1 s)
STUCK_KICK    = 1.5    # cells/s — kick magnitude to escape the deadlock
# ─────────────────────────────────────────────────────────────────────────────


@dataclass
class Agent:
    id:  int
    row: float          # continuous position (cell units)
    col: float
    vr:  float = 0.0    # velocity row component
    vc:  float = 0.0    # velocity col component
    stuck_counter: int = 0   # consecutive ticks below STUCK_SPEED
    # per-agent SFM parameters (set from group profile at spawn time)
    desired_speed: float = V_DESIRED
    tau:           float = TAU
    radius:        float = AGENT_RADIUS
    group_id:      str   = 'default'

    def to_dict(self) -> dict:
        return {
            "id":       self.id,
            "x":        round(self.col, 3),
            "y":        round(self.row, 3),
            "vx":       round(self.vc,  3),
            "vy":       round(self.vr,  3),
            "group_id": self.group_id,
        }


class Simulation:
    def __init__(self, grid: Grid, agent_count: int, speed_scale: float = 1.0,
                 groups: list | None = None):
        self.grid        = grid
        self.flow        = build_flow_field(grid)
        self.agents: list[Agent] = []
        self.elapsed     = 0.0
        self.evacuated   = 0
        self.speed_scale = speed_scale
        self._next_id    = 0
        self._wall_dist  = self._precompute_wall_dist()
        self._wall_grad  = self._precompute_wall_grad()
        self._exit_cells = grid.exit_cells()
        # groups: list of dicts with keys id, fraction, desired_speed, tau, radius, label
        self._groups     = groups or []
        self._spawn_agents(agent_count)

    # ── Setup ────────────────────────────────────────────────────────────────

    def _bilinear_wall(self, pos: np.ndarray):
        """Return (boundary_dist, unit_grad) for every agent, bilinearly
        interpolated at the agent's fractional position.

        distance_transform_edt measures cell-centre to cell-centre, so the
        physical wall boundary is 0.5 cells closer.  Subtracting 0.5 gives
        the true gap between the agent and the solid surface.
        """
        rows_g, cols_g = self.grid.rows, self.grid.cols
        rf = np.clip(pos[:, 0], 0.0, rows_g - 1.001)
        cf = np.clip(pos[:, 1], 0.0, cols_g - 1.001)
        r0 = rf.astype(np.int32)
        c0 = cf.astype(np.int32)
        r1 = np.minimum(r0 + 1, rows_g - 1)
        c1 = np.minimum(c0 + 1, cols_g - 1)
        fr = rf - r0
        fc = cf - c0

        w00 = (1 - fr) * (1 - fc)
        w10 =      fr  * (1 - fc)
        w01 = (1 - fr) *      fc
        w11 =      fr  *      fc

        dist = (self._wall_dist[r0, c0] * w00 +
                self._wall_dist[r1, c0] * w10 +
                self._wall_dist[r0, c1] * w01 +
                self._wall_dist[r1, c1] * w11) - 0.5   # physical boundary distance

        grad = (self._wall_grad[r0, c0] * w00[:, np.newaxis] +
                self._wall_grad[r1, c0] * w10[:, np.newaxis] +
                self._wall_grad[r0, c1] * w01[:, np.newaxis] +
                self._wall_grad[r1, c1] * w11[:, np.newaxis])
        gmag = np.linalg.norm(grad, axis=-1, keepdims=True)
        grad = grad / np.maximum(gmag, 1e-9)

        return dist.astype(np.float64), grad.astype(np.float64)

    def _precompute_wall_dist(self) -> np.ndarray:
        """Euclidean distance from each cell centre to nearest wall/obstacle boundary."""
        from scipy.ndimage import distance_transform_edt
        passable = self.grid.passable_mask().astype(np.float32)
        # distance_transform_edt gives distance of passable cells to nearest non-passable
        dist = distance_transform_edt(passable).astype(np.float32)
        return dist

    def _precompute_wall_grad(self) -> np.ndarray:
        """Unit gradient of wall distance — points away from nearest wall."""
        dist = self._wall_dist
        gy, gx = np.gradient(dist)
        mag = np.hypot(gy, gx) + 1e-9
        return np.stack([gy / mag, gx / mag], axis=-1).astype(np.float32)

    def _enclosed_spawn_cells(self) -> list:
        """Return EMPTY cells that are enclosed by walls — unreachable from the
        grid border without crossing a wall, obstacle, or exit cell."""
        from collections import deque
        rows, cols = self.grid.rows, self.grid.cols

        # Flood-fill outward from every EMPTY cell on the grid border.
        # Exits and walls act as barriers so interior cells stay unmarked.
        outside: set = set()
        q: deque = deque()
        for r in range(rows):
            for c in range(cols):
                if (r in (0, rows - 1) or c in (0, cols - 1)):
                    if int(self.grid.cells[r, c]) == EMPTY and (r, c) not in outside:
                        outside.add((r, c))
                        q.append((r, c))

        while q:
            r, c = q.popleft()
            for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                nr, nc = r + dr, c + dc
                if (0 <= nr < rows and 0 <= nc < cols
                        and (nr, nc) not in outside
                        and int(self.grid.cells[nr, nc]) == EMPTY):
                    outside.add((nr, nc))
                    q.append((nr, nc))

        return [(r, c) for r in range(rows) for c in range(cols)
                if int(self.grid.cells[r, c]) == EMPTY and (r, c) not in outside]

    def _spawn_agents(self, count: int) -> None:
        rng = np.random.default_rng(42)

        # Prefer explicit spawn zones; fall back to auto-detected enclosed area.
        explicit = self.grid.spawn_cells()
        all_candidates = explicit if explicit else self._enclosed_spawn_cells()

        if not all_candidates:
            # Last resort: any passable non-exit cell (open plan with no walls).
            all_candidates = [(r, c)
                              for r in range(self.grid.rows)
                              for c in range(self.grid.cols)
                              if self.grid.is_passable(r, c)
                              and int(self.grid.cells[r, c]) != EXIT]
        if not all_candidates:
            return

        # Build per-group spawn assignments: list of (n, desired_speed, tau, radius, group_id)
        if self._groups:
            assignments = []
            allocated = 0
            for i, g in enumerate(self._groups):
                if i < len(self._groups) - 1:
                    n = max(0, round(g.get('fraction', 0.0) * count))
                else:
                    n = max(0, count - allocated)   # last group absorbs rounding remainder
                allocated += n
                assignments.append((
                    n,
                    float(g.get('desired_speed', V_DESIRED)),
                    float(g.get('tau',           TAU)),
                    float(g.get('radius',        AGENT_RADIUS)),
                    str(g.get('id',              f'group_{i}')),
                ))
        else:
            assignments = [(count, V_DESIRED, TAU, AGENT_RADIUS, 'default')]

        for n, desired_speed, tau, radius, group_id in assignments:
            if n <= 0:
                continue

            # Filter candidates by this group's physical radius
            candidates = [(r, c) for r, c in all_candidates
                          if float(self._wall_dist[r, c]) >= radius]
            if not candidates:
                candidates = all_candidates

            idxs = rng.integers(0, len(candidates), size=n)
            for idx in idxs:
                r, c = candidates[int(idx)]
                dr, dc = 0.0, 0.0
                for _ in range(20):
                    tr = rng.uniform(-0.35, 0.35)
                    tc = rng.uniform(-0.35, 0.35)
                    nr = int(np.clip(r + tr, 0, self.grid.rows - 1))
                    nc = int(np.clip(c + tc, 0, self.grid.cols - 1))
                    if (self.grid.is_passable(nr, nc)
                            and int(self.grid.cells[nr, nc]) != EXIT
                            and float(self._wall_dist[nr, nc]) >= radius):
                        dr, dc = tr, tc
                        break
                self.agents.append(Agent(
                    id=self._next_id, row=r + dr, col=c + dc,
                    desired_speed=desired_speed, tau=tau, radius=radius, group_id=group_id,
                ))
                self._next_id += 1

    # ── Step ─────────────────────────────────────────────────────────────────

    def step(self) -> None:
        if not self.agents:
            return

        dt = DT  # fixed; speed is controlled by n_steps in the WS loop, not dt
        n  = len(self.agents)

        # Collect state into arrays for vectorised ops
        pos = np.array([[a.row, a.col] for a in self.agents], dtype=np.float64)  # (n,2)
        vel = np.array([[a.vr,  a.vc]  for a in self.agents], dtype=np.float64)  # (n,2)

        # Per-agent parameter arrays (used throughout the step)
        radii_arr = np.array([a.radius for a in self.agents], dtype=np.float64)  # (n,)
        # Pairwise sum-of-radii matrix — computed once, reused in repulsion + hard separation
        r_sum_mat = radii_arr[:, np.newaxis] + radii_arr[np.newaxis, :]           # (n,n)

        force = np.zeros((n, 2), dtype=np.float64)

        # ── Driving force ────────────────────────────────────────────────────
        for i, ag in enumerate(self.agents):
            d = desired_direction(self.flow, ag.row, ag.col)   # (dy, dx)
            v_des = d * ag.desired_speed
            force[i] += MASS * (v_des - vel[i]) / ag.tau

        # ── Agent–agent repulsion (vectorised pairwise) ──────────────────────
        if n > 1:
            dr = pos[:, np.newaxis, :] - pos[np.newaxis, :, :]   # (n,n,2)
            dist_mat = np.linalg.norm(dr, axis=-1)                # (n,n)
            np.fill_diagonal(dist_mat, np.inf)

            overlap = r_sum_mat - dist_mat                        # positive = overlapping
            magnitude = A_SOC * np.exp(overlap / B_SOC)          # (n,n)
            np.fill_diagonal(magnitude, 0.0)

            # unit vectors from j to i
            safe_dist = np.where(dist_mat < 1e-9, 1e-9, dist_mat)
            unit = dr / safe_dist[:, :, np.newaxis]              # (n,n,2)
            force += (magnitude[:, :, np.newaxis] * unit).sum(axis=1)

        # ── Wall repulsion (bilinear boundary-corrected, vectorised) ────────────
        d_wall_v, wall_grad_v = self._bilinear_wall(pos)
        wall_mag = A_WALL * np.exp((radii_arr - np.maximum(d_wall_v, 1e-9)) / B_WALL)
        force += wall_mag[:, np.newaxis] * wall_grad_v

        # ── Euler integration ────────────────────────────────────────────────
        pos_old = pos.copy()
        acc  = force / MASS
        vel  = vel + acc * dt
        speed = np.linalg.norm(vel, axis=-1, keepdims=True)
        vel  = np.where(speed > MAX_SPEED, vel / speed * MAX_SPEED, vel)
        pos  = pos + vel * dt

        # ── Hard body separation — geometric constraint, not just a force ─────
        if n > 1:
            sep_dr  = pos[:, np.newaxis, :] - pos[np.newaxis, :, :]   # (n,n,2)
            sep_d   = np.linalg.norm(sep_dr, axis=-1)                  # (n,n)
            np.fill_diagonal(sep_d, np.inf)
            overlap_sep = np.maximum(0.0, r_sum_mat - sep_d)           # (n,n)
            np.fill_diagonal(overlap_sep, 0.0)
            if overlap_sep.any():
                safe_d   = np.where(sep_d < 1e-9, 1e-9, sep_d)
                unit_sep = sep_dr / safe_d[:, :, np.newaxis]           # (n,n,2)
                pos += (overlap_sep[:, :, np.newaxis] * unit_sep).sum(axis=1) * 0.5
                vel[np.any(overlap_sep > 0.0, axis=1)] *= 0.85

        # ── Wall penetration correction ───────────────────────────────────
        rows_g, cols_g = self.grid.rows, self.grid.cols
        for i in range(n):
            nr = int(np.clip(pos[i, 0], 0, rows_g - 1))
            nc = int(np.clip(pos[i, 1], 0, cols_g - 1))
            if not self.grid.is_passable(nr, nc):
                or_ = int(np.clip(pos_old[i, 0], 0, rows_g - 1))
                oc  = int(np.clip(pos_old[i, 1], 0, cols_g - 1))
                # Try sliding along each axis independently
                if self.grid.is_passable(or_, nc):
                    pos[i, 0] = pos_old[i, 0]
                    vel[i, 0] = 0.0
                elif self.grid.is_passable(nr, oc):
                    pos[i, 1] = pos_old[i, 1]
                    vel[i, 1] = 0.0
                else:
                    pos[i] = pos_old[i]
                    vel[i, 0] = 0.0
                    vel[i, 1] = 0.0

        # ── Emergency snap: if an agent is still in an impassable cell ────────
        for i in range(n):
            nr = int(np.clip(pos[i, 0], 0, rows_g - 1))
            nc = int(np.clip(pos[i, 1], 0, cols_g - 1))
            if not self.grid.is_passable(nr, nc):
                snap = self._nearest_passable(nr, nc)
                if snap is not None:
                    pos[i, 0] = float(snap[0])
                    pos[i, 1] = float(snap[1])
                    vel[i, 0] = 0.0
                    vel[i, 1] = 0.0

        # ── Radius clearance: hard-push any agent whose body overlaps a surface ──
        d_wall_v2, wall_grad_v2 = self._bilinear_wall(pos)
        too_close = d_wall_v2 < radii_arr
        if too_close.any():
            push = np.maximum(0.0, radii_arr - d_wall_v2)
            pos += wall_grad_v2 * (push * too_close)[:, np.newaxis]
            toward = -(vel * wall_grad_v2).sum(axis=-1)     # +ve = moving toward wall
            cancel = too_close & (toward > 0)
            vel[cancel] += wall_grad_v2[cancel] * toward[cancel, np.newaxis]

        # ── Write back & detect evacuation ──────────────────────────────────
        surviving = []
        for i, ag in enumerate(self.agents):
            ag.row = float(pos[i, 0])
            ag.col = float(pos[i, 1])
            ag.vr  = float(vel[i, 0])
            ag.vc  = float(vel[i, 1])

            if self._at_exit(ag):
                self.evacuated += 1
            else:
                # Stuck detection: kick if nearly stationary for STUCK_TICKS consecutive steps.
                if np.hypot(ag.vr, ag.vc) < STUCK_SPEED:
                    ag.stuck_counter += 1
                    if ag.stuck_counter >= STUCK_TICKS:
                        d = desired_direction(self.flow, ag.row, ag.col)  # (dy, dx) unit vec
                        sign = 1.0 if np.random.random() > 0.5 else -1.0
                        perp = np.array([-d[1], d[0]]) * sign            # 90° rotation
                        kick_dir = d * 0.6 + perp * 0.4
                        kmag = float(np.linalg.norm(kick_dir))
                        if kmag > 1e-9:
                            kick_dir /= kmag
                        ag.vr += float(kick_dir[0]) * STUCK_KICK
                        ag.vc += float(kick_dir[1]) * STUCK_KICK
                        ag.stuck_counter = 0
                else:
                    ag.stuck_counter = 0
                ag.row = float(np.clip(ag.row, 0, rows_g - 1))
                ag.col = float(np.clip(ag.col, 0, cols_g - 1))
                surviving.append(ag)

        self.agents = surviving
        self.elapsed += dt

    def _nearest_passable(self, r: int, c: int):
        """BFS from (r, c) → nearest passable cell, searching up to 6 steps."""
        from collections import deque
        visited = {(r, c)}
        q = deque([(r, c, 0)])
        while q:
            cr, cc, d = q.popleft()
            if d > 6:
                return None
            if self.grid.is_passable(cr, cc):
                return (cr, cc)
            for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                nr, nc = cr + dr, cc + dc
                if 0 <= nr < self.grid.rows and 0 <= nc < self.grid.cols and (nr, nc) not in visited:
                    visited.add((nr, nc))
                    q.append((nr, nc, d + 1))
        return None

    def _at_exit(self, ag: Agent) -> bool:
        for er, ec in self._exit_cells:
            if np.hypot(ag.row - er, ag.col - ec) < EXIT_RADIUS:
                return True
        return False

    # ── Snapshot ─────────────────────────────────────────────────────────────

    def snapshot(self) -> dict:
        return {
            "agents":    [a.to_dict() for a in self.agents],
            "elapsed":   round(self.elapsed, 2),
            "remaining": len(self.agents),
            "evacuated": self.evacuated,
        }
