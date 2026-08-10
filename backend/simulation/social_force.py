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
from .flow_field import build_flow_field, desired_direction, sample_dirs
from . import profiles

# ── Model constants ──────────────────────────────────────────────────────────
DT            = 0.05    # s  integration time step
V_DESIRED     = 1.2     # cells/s  preferred speed when a group names none
V_SPREAD      = 0.10    # relative sd of preferred speed *within* a group
V_PREF_MIN    = 0.20    # cells/s  floor on per-agent preferred speed
V_PREF_MAX    = 2.80    # cells/s  ceiling on per-agent preferred speed
TAU           = 0.5     # s   relaxation time (how fast agent accelerates)
MASS          = 80.0    # kg  (only affects magnitude, not qualitative behaviour)

# Social repulsion. The *range* is what makes a crowd avoid rather than
# collide-and-separate: at B_SOC = 0.2 cells (0.1 m) the term stayed negligible
# until bodies already overlapped, so the geometric constraint did all the work
# and agents bundled into single-file ropes. B_SOC ≈ 0.28 m engages about a
# body-width out, which is where people actually start steering around others.
A_SOC         = 90.0    # N   agent–agent social repulsion (pre-contact avoidance)
B_SOC         = 0.55    # cells  repulsion decay length
LAMBDA_SOC    = 0.35    # anisotropy — weight of neighbours behind vs in front
AGENT_RADIUS  = 0.4     # cells  default physical radius (0.2 m → 40 cm diameter)

# Profile radii are used as authored — a body wider than the opening genuinely
# cannot get through, and reporting that is the useful answer for an evacuation
# study. Such agents are detected up front (see _reachable_mask) and retired as
# "stranded" once they have travelled as far as they can, so a run still ends.
# Sub-cell resolution for wall clearance, shared by the physics and the fit test
# so the two can never disagree. Must be ODD: an even factor straddles the cell
# centre and never samples it, which is the best standing position in a 1-wide
# door. Clearance peaks along a ridge down the middle of an opening, and any
# sampled field underestimates that peak by up to half the sample spacing — 5
# keeps the error to 0.1 cells (5 cm) while costing 25 cells of memory each.
_REFINE           = 5
FIT_EPS           = 1e-6   # tolerance so an exact-fit body resolves deterministically
STRANDED_TICKS    = 200    # flagged-unable: ticks without progress before retiring (~10 s)
HARD_STALL_TICKS  = 1200   # length of the net-progress window (~60 s)
PROGRESS_EPS      = 0.25   # net closing on an exit that counts as progress
KICK_EVERY        = 300    # ticks between rescue nudges while not progressing (~15 s)
# An individual standing still proves nothing on its own — at the back of a
# queue that is exactly what evacuating looks like. Nobody is written off while
# the plan is still delivering people to safety; only once the exits themselves
# have gone quiet for this long does a stalled agent count as going nowhere.
STALL_GRACE       = 45.0   # s since the last successful evacuation
# A log-normal tail is unbounded; without a cap one unlucky sample can hold a
# run open for the whole SIM_MAX_TIME while everyone else has long since left.
PRE_MOVEMENT_CAP  = 300.0  # s  hard ceiling on any single agent's delay
SIM_MAX_TIME      = 600.0  # s  absolute backstop so a run always terminates

A_WALL        = 20.0    # N   wall repulsion — must dominate agent-agent push near walls
B_WALL        = 0.12    # cells  steep decay so force is concentrated near surface

MAX_SPEED     = 3.0     # cells/s  velocity cap (prevents explosion)
EXIT_RADIUS   = 1.2     # cells  absorb radius for exits with no outside to walk into
EXIT_CLEAR    = 1.5     # cells  distance past the exit centre before removal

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
    group: int = 0      # scenario group index (for frontend colour ring)
    # Per-agent kinematics, from the group's movement profile (profiles.json)
    v_pref: float = V_DESIRED     # cells/s  preferred walking speed
    tau:    float = TAU           # s        relaxation time
    radius: float = AGENT_RADIUS  # cells    physical radius
    stranded: bool = False        # body too wide for any route out
    settle_ticks: int = 0         # consecutive ticks barely moving
    window_ref: float = float('inf')  # geodesic time-to-exit at window start
    window_ticks: int = 0         # ticks elapsed in the current progress window
    reason: str = ''              # once retired: 'stranded' | 'unresolved'
    delay: float = 0.0            # s of pre-movement before it starts moving
    waiting: bool = True          # has not begun to move yet

    def to_dict(self) -> dict:
        # `u` is speed as a fraction of *this agent's own* preferred pace. Raw
        # speed would be misleading: a wheelchair user at 0.36 cells/s is
        # walking normally, not congested, and colouring by absolute speed would
        # paint every accessible route as a bottleneck.
        speed = (self.vr * self.vr + self.vc * self.vc) ** 0.5
        u = speed / self.v_pref if self.v_pref > 1e-6 else 0.0
        return {
            "id":    self.id,
            "x":     round(self.col, 3),
            "y":     round(self.row, 3),
            "vx":    round(self.vc,  3),
            "vy":    round(self.vr,  3),
            "group": self.group,
            "r":     round(self.radius, 3),   # cells — drawn at true body size
            "u":     round(min(1.0, u), 3),   # 1 = free-flowing, 0 = stopped
            "w":     1 if self.waiting else 0,  # still in pre-movement
        }


class Simulation:
    def __init__(self, grid: Grid, agent_count: int, speed_scale: float = 1.0,
                 groups: list = None, alarm: str = None):
        self.grid        = grid
        self.agents: list[Agent] = []
        self.elapsed     = 0.0
        self.evacuated   = 0
        self.stranded    = 0     # body cannot fit through any route out
        self.timed_out   = 0     # fits, but never made it through
        # Retired agents are kept, not discarded: where an evacuation leaves
        # people behind is the most important thing a plan can tell you.
        self.retired: list[Agent] = []
        self._last_evac  = 0.0   # sim time of the most recent evacuation
        self._pre_p90    = 0.0   # 90th-percentile pre-movement delay (s)
        self._first_move = None  # sim time the first agent started moving
        self.exit_counts: dict = {}   # (r,c) of exit → how many left through it
        # Congestion accumulators, per cell: how many agent-ticks passed through
        # and the sum of their normalised speeds. Together these give the
        # volume × slowness product the bottleneck finding needs.
        self._occ_ticks: np.ndarray = None
        self._occ_speed: np.ndarray = None
        self.speed_scale = speed_scale
        self._reach_cache: dict = {}
        self._next_id    = 0
        # Re-resolved here (not trusted from the caller) so the alarm setting is
        # applied exactly once — resolve() recomputes pre-movement from the
        # profile every call, so a stale pre_median from an earlier resolve
        # would otherwise silently win.
        self.alarm       = alarm or profiles.DEFAULT_ALARM
        self._groups     = [profiles.resolve(dict(g), self.alarm) for g in (groups or [])]
        self._outside    = self._exterior_cells()
        self._wall_dist  = self._precompute_wall_dist()   # cell-level, for spawn + field cost
        self._wall_grad  = self._precompute_wall_grad()
        # Sub-cell boundary distance drives the physics — see _precompute_wall_fine.
        self._wd_fine, self._wg_fine = self._precompute_wall_fine()
        # Wall distance feeds the field's clearance cost, so it must exist first.
        # `_arrival` is the geodesic time-to-exit, used to judge real progress.
        self.flow, self._arrival = build_flow_field(grid, self._outside, self._wall_dist)
        self._exit_cells = grid.exit_cells()
        # Exits with no exterior neighbour are interior doors — nowhere to walk
        # out to, so they absorb on contact instead.
        self._inner_exits = [
            (r, c) for r, c in self._exit_cells
            if not any((r + dr, c + dc) in self._outside
                       for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)))
        ]
        self._occ_ticks = np.zeros((grid.rows, grid.cols), dtype=np.float64)
        self._occ_speed = np.zeros((grid.rows, grid.cols), dtype=np.float64)
        self._spawn_agents(agent_count)
        if self.agents:
            self._pre_p90 = float(np.percentile([a.delay for a in self.agents], 90))

    # ── Setup ────────────────────────────────────────────────────────────────

    @staticmethod
    def _cell(v: float, limit: int) -> int:
        """Continuous coordinate → cell index. Cell centres sit on integers, so
        cell r spans [r-0.5, r+0.5) — rounding, not truncation."""
        return int(np.clip(round(v), 0, limit - 1))

    def _bilinear_wall(self, pos: np.ndarray):
        """Return (boundary_dist, unit_grad) for every agent, bilinearly
        interpolated at the agent's fractional position on the sub-cell grid.

        Sub-cell `j` is centred at `(j - (K-1)/2) / K` in cell coordinates, so a
        cell-space position maps to `x*K + (K-1)/2`. The field already holds
        distance to the surface, so no further correction is applied here.
        """
        K = _REFINE
        fr_n, fc_n = self._wd_fine.shape
        rf = np.clip(pos[:, 0] * K + (K - 1) / 2.0, 0.0, fr_n - 1.001)
        cf = np.clip(pos[:, 1] * K + (K - 1) / 2.0, 0.0, fc_n - 1.001)
        r0 = rf.astype(np.int32)
        c0 = cf.astype(np.int32)
        r1 = np.minimum(r0 + 1, fr_n - 1)
        c1 = np.minimum(c0 + 1, fc_n - 1)
        fr = rf - r0
        fc = cf - c0

        w00 = (1 - fr) * (1 - fc)
        w10 =      fr  * (1 - fc)
        w01 = (1 - fr) *      fc
        w11 =      fr  *      fc

        dist = (self._wd_fine[r0, c0] * w00 +
                self._wd_fine[r1, c0] * w10 +
                self._wd_fine[r0, c1] * w01 +
                self._wd_fine[r1, c1] * w11)

        grad = (self._wg_fine[r0, c0] * w00[:, np.newaxis] +
                self._wg_fine[r1, c0] * w10[:, np.newaxis] +
                self._wg_fine[r0, c1] * w01[:, np.newaxis] +
                self._wg_fine[r1, c1] * w11[:, np.newaxis])
        gmag = np.linalg.norm(grad, axis=-1, keepdims=True)
        grad = grad / np.maximum(gmag, 1e-9)

        return dist.astype(np.float64), grad.astype(np.float64)

    def _precompute_wall_fine(self):
        """Boundary distance and its gradient on a `_REFINE`× sub-cell grid.

        A cell-resolution distance transform measures to the nearest wall
        *cell centre*, and across an even-width opening the two middle cells sit
        equidistant from opposite jambs — so the field is flat there and no
        amount of interpolation recovers the fact that the midpoint is further
        from both. A 2-cell door then reads as 0.5 clear instead of 1.0, and any
        body wider than that is shoved away from an opening it would fit through
        comfortably. Sub-cell sampling resolves the positions between centres,
        and uses the same refinement as `_reachable_mask` so the physics and the
        "can this body get out" test can never disagree.
        """
        from scipy.ndimage import distance_transform_edt
        K = _REFINE
        fine = np.repeat(np.repeat(self.grid.passable_mask(), K, axis=0), K, axis=1)
        # Distance to the nearest blocked sub-cell centre, less half a sub-cell
        # to land on the surface itself.
        dist = distance_transform_edt(fine, sampling=1.0 / K) - 0.5 / K
        gy, gx = np.gradient(dist, 1.0 / K)
        mag = np.hypot(gy, gx) + 1e-9
        grad = np.stack([gy / mag, gx / mag], axis=-1)
        return dist.astype(np.float32), grad.astype(np.float32)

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

    def _exterior_cells(self) -> set:
        """Return the open space *outside* the enclosure: EMPTY cells reachable
        from the grid border without crossing a wall, obstacle, or exit cell.

        Exits act as barriers, so a doorway is never itself 'outside' — an agent
        standing in the opening still has somewhere to walk to."""
        from collections import deque
        rows, cols = self.grid.rows, self.grid.cols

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

        return outside

    def _clearance_mask(self, radius: float) -> np.ndarray:
        """Cells a body of `radius` can stand in without overlapping a surface.

        distance_transform_edt measures centre-to-centre, so the physical
        boundary is 0.5 cells nearer than the value it reports — the same
        correction _bilinear_wall applies.
        """
        return self.grid.passable_mask() & (self._wall_dist >= radius + 0.5)

    def _reachable_mask(self, radius: float) -> np.ndarray:
        """Cells from which a body of `radius` can actually reach open ground.

        Flood-fills inward from the exterior through cells wide enough to hold
        the body, so a doorway narrower than the body simply does not connect.
        This is what makes "the wheelchair cannot get out of that door" a
        determinate fact rather than a run that hangs.
        """
        key = round(float(radius), 3)
        cached = self._reach_cache.get(key)
        if cached is not None:
            return cached

        from collections import deque
        from scipy.ndimage import distance_transform_edt

        # Solved on a sub-cell grid, because cell resolution alone gets both
        # common doorway widths wrong in opposite directions: the two cells of a
        # 2-wide door each sit one cell from their own jamb, so a body that can
        # walk straight down the middle is rejected. The refinement factor must
        # be ODD — with an even one the samples straddle the cell centre and
        # miss it, which is exactly the best standing position in a 1-wide door.
        K = _REFINE
        rows, cols = self.grid.rows, self.grid.cols
        fine = np.repeat(np.repeat(self.grid.passable_mask(), K, axis=0), K, axis=1)
        # Distance to the nearest blocked sub-cell *centre*; the surface itself
        # is half a sub-cell nearer.
        d = distance_transform_edt(fine, sampling=1.0 / K)
        fits = fine & (d >= radius + 0.5 / K - FIT_EPS)

        seeds = self._outside if self._outside else set(self._exit_cells)
        seen = np.zeros(fine.shape, dtype=bool)
        q: deque = deque()
        for r, c in seeds:
            for sr in range(K * r, K * r + K):
                for sc in range(K * c, K * c + K):
                    if fits[sr, sc] and not seen[sr, sc]:
                        seen[sr, sc] = True
                        q.append((sr, sc))

        fr, fc = fine.shape
        while q:
            r, c = q.popleft()
            for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                nr, nc = r + dr, c + dc
                if (0 <= nr < fr and 0 <= nc < fc
                        and fits[nr, nc] and not seen[nr, nc]):
                    seen[nr, nc] = True
                    q.append((nr, nc))

        # A cell counts as reachable if any of its sub-cells is.
        coarse = seen.reshape(rows, K, cols, K).any(axis=(1, 3))
        self._reach_cache[key] = coarse
        return coarse

    def _enclosed_spawn_cells(self) -> list:
        """EMPTY cells enclosed by walls — everything that isn't exterior."""
        return [(r, c)
                for r in range(self.grid.rows)
                for c in range(self.grid.cols)
                if int(self.grid.cells[r, c]) == EMPTY and (r, c) not in self._outside]

    def _spawn_agents(self, count: int) -> None:
        rng = np.random.default_rng(42)

        # Prefer explicit spawn zones; fall back to auto-detected enclosed area.
        explicit = self.grid.spawn_cells()
        candidates = explicit if explicit else self._enclosed_spawn_cells()

        # Keep only cells with enough wall clearance for the agent body.
        candidates = [(r, c) for r, c in candidates
                      if float(self._wall_dist[r, c]) >= AGENT_RADIUS]

        if not candidates:
            # Last resort: any passable non-exit cell (open plan with no walls).
            candidates = [(r, c)
                          for r in range(self.grid.rows)
                          for c in range(self.grid.cols)
                          if self.grid.is_passable(r, c)
                          and int(self.grid.cells[r, c]) != EXIT]
        if not candidates:
            return

        # Build a shuffled group-id list so groups are spatially mixed.
        groups = self._groups
        if groups:
            total_frac = sum(g.get('fraction', 0) for g in groups) or 1.0
            remaining = count
            group_ids: list[int] = []
            for i, g in enumerate(groups[:-1]):
                n = round(g.get('fraction', 0) / total_frac * count)
                group_ids.extend([i] * n)
                remaining -= n
            group_ids.extend([len(groups) - 1] * max(0, remaining))
            rng.shuffle(group_ids)
        else:
            group_ids = [0] * count

        # Spawn cells wide enough for each distinct body radius. A wide body
        # placed in a narrow nook would be wedged from tick zero, which is a
        # spawning artefact rather than a finding about the plan.
        wide_cache: dict = {}
        def cells_for(radius: float) -> list:
            key = round(float(radius), 3)
            if key not in wide_cache:
                fit = [(r, c) for r, c in candidates
                       if float(self._wall_dist[r, c]) >= radius + 0.5]
                wide_cache[key] = fit or candidates
            return wide_cache[key]

        for i in range(count):
            gid = group_ids[i]
            g   = groups[gid] if groups and gid < len(groups) else {}
            radius = float(g.get('radius', AGENT_RADIUS))

            pool = cells_for(radius)
            r, c = pool[int(rng.integers(0, len(pool)))]
            dr, dc = 0.0, 0.0
            for _ in range(20):
                tr = rng.uniform(-0.35, 0.35)
                tc = rng.uniform(-0.35, 0.35)
                nr = self._cell(r + tr, self.grid.rows)
                nc = self._cell(c + tc, self.grid.cols)
                if (self.grid.is_passable(nr, nc)
                        and int(self.grid.cells[nr, nc]) != EXIT
                        and float(self._wall_dist[nr, nc]) >= radius + 0.5):
                    dr, dc = tr, tc
                    break

            # Kinematics from the group's movement profile. Real crowds vary
            # within a category too, so preferred speed gets a small spread —
            # without it a group advances as one rigid block.
            v = float(g.get('desired_speed', V_DESIRED)) * float(rng.normal(1.0, V_SPREAD))

            # Pre-movement: log-normal, because the distribution is asymmetric —
            # a long right tail of slow responders is what actually drives the
            # tail of an evacuation. median_s already carries the alarm factor.
            med = float(g.get('pre_median', profiles.DEFAULT_PRE_MEDIAN))
            sig = float(g.get('pre_sigma',  profiles.DEFAULT_PRE_SIGMA))
            delay = float(rng.lognormal(np.log(max(med, 1e-3)), sig)) if med > 0 else 0.0

            # Can a body this wide reach open ground at all on this plan?
            reachable = self._reachable_mask(radius)
            self.agents.append(Agent(
                id=self._next_id, row=r + dr, col=c + dc, group=gid,
                v_pref=float(np.clip(v, V_PREF_MIN, V_PREF_MAX)),
                tau=float(g.get('tau', TAU)),
                radius=radius,
                stranded=not bool(reachable[r, c]),
                delay=min(delay, PRE_MOVEMENT_CAP),
                waiting=delay > 0.0,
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

        force = np.zeros((n, 2), dtype=np.float64)

        # Per-agent kinematics (from each agent's movement profile)
        v_pref = np.array([a.v_pref for a in self.agents], dtype=np.float64)
        tau_i  = np.array([a.tau    for a in self.agents], dtype=np.float64)
        rad_i  = np.array([a.radius for a in self.agents], dtype=np.float64)

        # ── Driving force (vectorised — one NumPy lookup for all agents) ───────
        # Bilinearly sampled between cell centres: a nearest-cell lookup makes
        # the desired heading jump as an agent crosses a cell boundary, which
        # shows up as a kink in the path.
        dirs = sample_dirs(self.flow, pos[:, 0], pos[:, 1])   # (n,2) unit directions

        # Pre-movement: an agent that has not yet reacted has no *desired*
        # velocity, so its driving force is toward standing still. Every other
        # force still applies — it occupies space and is pushed by the people
        # around it. A room full of occupants who have not started moving is
        # already congested, and that congestion is real.
        waiting = np.array([a.waiting for a in self.agents], dtype=bool)
        drive_target = dirs * v_pref[:, np.newaxis]
        drive_target[waiting] = 0.0
        force += MASS * (drive_target - vel) / tau_i[:, np.newaxis]

        # ── Agent–agent repulsion (vectorised pairwise) ──────────────────────
        if n > 1:
            dr = pos[:, np.newaxis, :] - pos[np.newaxis, :, :]   # (n,n,2)
            dist_mat = np.linalg.norm(dr, axis=-1)                # (n,n)
            np.fill_diagonal(dist_mat, np.inf)

            r_sum = rad_i[:, np.newaxis] + rad_i[np.newaxis, :]   # per-pair radii
            overlap = r_sum - dist_mat                            # positive = overlapping
            magnitude = A_SOC * np.exp(overlap / B_SOC)          # (n,n)

            # unit vectors from j to i
            safe_dist = np.where(dist_mat < 1e-9, 1e-9, dist_mat)
            unit = dr / safe_dist[:, :, np.newaxis]              # (n,n,2)

            # Anisotropy (Helbing 2000): you steer around what is in front of
            # you, not what is behind. Without it agents are shoved by people
            # they cannot see, which suppresses lane formation.
            speed_i = np.linalg.norm(vel, axis=-1, keepdims=True)
            head    = np.where(speed_i > 1e-6, vel / np.maximum(speed_i, 1e-9), dirs)
            cos_phi = -(unit * head[:, np.newaxis, :]).sum(axis=-1)   # +1 = dead ahead
            magnitude *= LAMBDA_SOC + (1.0 - LAMBDA_SOC) * (1.0 + cos_phi) * 0.5
            np.fill_diagonal(magnitude, 0.0)

            force += (magnitude[:, :, np.newaxis] * unit).sum(axis=1)

        # ── Wall repulsion (bilinear boundary-corrected, vectorised) ────────────
        d_wall_v, wall_grad_v = self._bilinear_wall(pos)
        wall_mag = A_WALL * np.exp((rad_i - np.maximum(d_wall_v, 1e-9)) / B_WALL)
        force += wall_mag[:, np.newaxis] * wall_grad_v

        # ── Euler integration ────────────────────────────────────────────────
        pos_old = pos.copy()
        acc  = force / MASS
        vel  = vel + acc * dt
        speed = np.linalg.norm(vel, axis=-1, keepdims=True)
        vel  = np.where(speed > MAX_SPEED, vel / speed * MAX_SPEED, vel)
        pos  = pos + vel * dt

        # ── Hard body separation — geometric constraint, not just a force ─────
        # Iterating once is enough for small overlaps; deeper overlaps are rare
        # after the force step already included repulsion.
        if n > 1:
            sep_dr  = pos[:, np.newaxis, :] - pos[np.newaxis, :, :]   # (n,n,2)
            sep_d   = np.linalg.norm(sep_dr, axis=-1)                  # (n,n)
            np.fill_diagonal(sep_d, np.inf)
            min_sep = rad_i[:, np.newaxis] + rad_i[np.newaxis, :]
            overlap = np.maximum(0.0, min_sep - sep_d)                 # (n,n)
            np.fill_diagonal(overlap, 0.0)
            if overlap.any():
                safe_d   = np.where(sep_d < 1e-9, 1e-9, sep_d)
                unit_sep = sep_dr / safe_d[:, :, np.newaxis]           # (n,n,2)
                # Push each agent by half the overlap in the separation direction
                pos += (overlap[:, :, np.newaxis] * unit_sep).sum(axis=1) * 0.5
                # Dampen velocity of agents that were in contact to prevent bounce
                vel[np.any(overlap > 0.0, axis=1)] *= 0.85

        # ── Wall penetration correction ───────────────────────────────────
        rows_g, cols_g = self.grid.rows, self.grid.cols
        for i in range(n):
            nr = self._cell(pos[i, 0], rows_g)
            nc = self._cell(pos[i, 1], cols_g)
            if not self.grid.is_passable(nr, nc):
                or_ = self._cell(pos_old[i, 0], rows_g)
                oc  = self._cell(pos_old[i, 1], cols_g)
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

        # ── Emergency snap: if an agent is still in an impassable cell (e.g.
        #    caught between two obstacles), teleport it to the nearest passable cell.
        for i in range(n):
            nr = self._cell(pos[i, 0], rows_g)
            nc = self._cell(pos[i, 1], cols_g)
            if not self.grid.is_passable(nr, nc):
                snap = self._nearest_passable(nr, nc)
                if snap is not None:
                    pos[i, 0] = float(snap[0])
                    pos[i, 1] = float(snap[1])
                    vel[i, 0] = 0.0
                    vel[i, 1] = 0.0

        # ── Radius clearance: hard-push any agent whose body overlaps a surface ──
        # Uses the same bilinear boundary distance so the correction is
        # sub-cell accurate (integer lookup would miss agents at cell edges).
        d_wall_v2, wall_grad_v2 = self._bilinear_wall(pos)
        too_close = d_wall_v2 < rad_i
        if too_close.any():
            push = np.maximum(0.0, rad_i - d_wall_v2)
            pos += wall_grad_v2 * (push * too_close)[:, np.newaxis]
            toward = -(vel * wall_grad_v2).sum(axis=-1)     # +ve = moving toward wall
            cancel = too_close & (toward > 0)
            vel[cancel] += wall_grad_v2[cancel] * toward[cancel, np.newaxis]

        # Geodesic time-to-exit, used to tell "queueing but still closing in"
        # apart from "genuinely going nowhere". Two things it must not be:
        # instantaneous speed (an agent inching through a dense queue is slow
        # almost every tick yet progressing fine), and straight-line distance to
        # an exit (which *rises* along long stretches of a correct route through
        # a spiral or switchback, condemning agents who are doing everything
        # right).
        rows_i = np.clip(np.rint(pos[:, 0]).astype(np.int32), 0, self.grid.rows - 1)
        cols_i = np.clip(np.rint(pos[:, 1]).astype(np.int32), 0, self.grid.cols - 1)
        to_go  = self._arrival[rows_i, cols_i]

        # Congestion accumulation — only for agents actually trying to move, so
        # a crowd standing through pre-movement is not scored as a bottleneck.
        moving = ~waiting
        if moving.any():
            speeds = np.linalg.norm(vel[moving], axis=-1)
            u_norm = np.clip(speeds / np.maximum(v_pref[moving], 1e-6), 0.0, 1.0)
            np.add.at(self._occ_ticks, (rows_i[moving], cols_i[moving]), 1.0)
            np.add.at(self._occ_speed, (rows_i[moving], cols_i[moving]), u_norm)

        # ── Write back & detect evacuation ──────────────────────────────────
        surviving = []
        for i, ag in enumerate(self.agents):
            ag.row = float(pos[i, 0])
            ag.col = float(pos[i, 1])
            ag.vr  = float(vel[i, 0])
            ag.vc  = float(vel[i, 1])

            # Pre-movement expiry. Checked here so an agent starts moving on the
            # tick its delay runs out rather than a frame later.
            if ag.waiting and self.elapsed >= ag.delay:
                ag.waiting = False
                if self._first_move is None:
                    self._first_move = self.elapsed

            speed_i = float(np.hypot(ag.vr, ag.vc))
            ag.settle_ticks = ag.settle_ticks + 1 if speed_i < STUCK_SPEED else 0

            # Net progress over a *sliding window*, not against an all-time best.
            # A crowd surge routinely shoves someone backwards; judged against a
            # high-water mark they could never clear again, such an agent reads
            # as "no progress" for the rest of the run even while walking
            # steadily out. The question that matters is only ever: are you
            # closer than you were a while ago?
            give_up = False
            if ag.waiting:
                # Standing still on purpose. Freezing the watchdog here is not
                # optional — otherwise every slow responder is retired as
                # "unresolved" before it has taken a single step.
                ag.window_ticks = 0
                ag.window_ref = float('inf')
            elif (int(rows_i[i]), int(cols_i[i])) in self._outside:
                ag.window_ticks = 0        # through the door and on its way out
                ag.window_ref = float('inf')
            elif not np.isfinite(to_go[i]):
                ag.window_ticks += 1       # no route from here at all
                give_up = ag.window_ticks >= HARD_STALL_TICKS
            else:
                if not np.isfinite(ag.window_ref):
                    ag.window_ref = float(to_go[i])
                ag.window_ticks += 1
                if ag.window_ticks >= HARD_STALL_TICKS:
                    if ag.window_ref - to_go[i] < PROGRESS_EPS:
                        give_up = True     # a whole window, no net headway
                    else:
                        ag.window_ref  = float(to_go[i])   # open the next window
                        ag.window_ticks = 0

            if self._has_evacuated(ag):
                self.evacuated += 1
                self._last_evac = self.elapsed
                # Attribute the departure to the exit it actually used, so the
                # findings can spot an overloaded door or an unused one.
                if self._exit_cells:
                    er, ec = min(self._exit_cells,
                                 key=lambda e: (ag.row - e[0]) ** 2 + (ag.col - e[1]) ** 2)
                    self.exit_counts[(er, ec)] = self.exit_counts.get((er, ec), 0) + 1
            elif ag.stranded and ag.settle_ticks >= STRANDED_TICKS:
                # Body too wide for any route out. It has walked to the
                # blockage and settled against it — a determinate result.
                self.stranded += 1
                ag.reason = 'stranded'
                self.retired.append(ag)
            elif ((give_up and self.elapsed - self._last_evac >= STALL_GRACE)
                  or self.elapsed >= SIM_MAX_TIME):
                # Made no headway for a whole window *and* the exits have gone
                # quiet, so the plan really has stopped moving people. Without
                # the second test this fires on anyone at the back of a long
                # queue, who is standing still for exactly the right reason.
                self.timed_out += 1
                ag.reason = 'unresolved'
                self.retired.append(ag)
            else:
                # Stuck detection: nudge an agent that is going nowhere, whether
                # it is standing still *or* jittering in place. Keying the
                # rescue on speed alone leaves out the agent that drifts and
                # orbits at walking pace without ever getting closer — which is
                # precisely the one that ends up retired in an open room.
                stalled = (ag.window_ticks > 0 and ag.window_ticks % KICK_EVERY == 0)
                # Never kick an agent that is waiting — it is not stuck.
                if not ag.stranded and not ag.waiting and (speed_i < STUCK_SPEED or stalled):
                    ag.stuck_counter += 1
                    if stalled:
                        ag.stuck_counter = STUCK_TICKS   # rescue now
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

    def _near_any(self, ag: Agent, cells: list, radius: float) -> bool:
        return any(np.hypot(ag.row - r, ag.col - c) < radius for r, c in cells)

    def _has_evacuated(self, ag: Agent) -> bool:
        """An agent counts as evacuated once it is genuinely outside — through
        the opening and clear of it — not merely near the threshold."""
        if not self._outside:
            # No enclosure to leave (open plan, or walls flush to the border):
            # absorb at the exit itself.
            return self._near_any(ag, self._exit_cells, EXIT_RADIUS)

        rows, cols = self.grid.rows, self.grid.cols
        r = self._cell(ag.row, rows)
        c = self._cell(ag.col, cols)

        if (r, c) in self._outside:
            # At the edge of the plan there is no more ground to cover, so
            # reaching it counts however tight the margin outside the building.
            if r in (0, rows - 1) or c in (0, cols - 1):
                return True
            return not self._near_any(ag, self._exit_cells, EXIT_CLEAR)

        # Still inside: only an interior door can absorb here.
        return self._near_any(ag, self._inner_exits, EXIT_RADIUS)

    # ── Snapshot ─────────────────────────────────────────────────────────────

    def snapshot(self) -> dict:
        waiting = sum(1 for a in self.agents if a.waiting)
        return {
            # Total = pre-movement + travel. Reporting travel alone understates
            # clearance and is not comparable with published guidance.
            "waiting":     waiting,
            "preMovement": round(self._pre_p90, 1),
            "firstMove":   round(self._first_move, 1) if self._first_move is not None else None,
            "phase":       ("responding" if waiting and self.evacuated == 0
                            else "complete" if not self.agents
                            else "evacuating"),
            "agents":    [a.to_dict() for a in self.agents],
            "elapsed":   round(self.elapsed, 2),
            "remaining": len(self.agents),
            "evacuated": self.evacuated,
            "stranded":  self.stranded,
            "timedOut":  self.timed_out,
            # Frozen where they gave up, so the plot shows who was left behind.
            "blocked":   [{"id": a.id, "x": round(a.col, 3), "y": round(a.row, 3),
                           "group": a.group, "r": round(a.radius, 3),
                           "reason": a.reason} for a in self.retired],
        }
