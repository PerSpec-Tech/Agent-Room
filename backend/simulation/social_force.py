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
from .grid import Grid, EXIT
from .flow_field import build_flow_field, desired_direction

# ── Model constants ──────────────────────────────────────────────────────────
DT            = 0.05    # s  integration time step
V_DESIRED     = 1.2     # cells/s  preferred walking speed
TAU           = 0.5     # s   relaxation time (how fast agent accelerates)
MASS          = 80.0    # kg  (only affects magnitude, not qualitative behaviour)

A_SOC         = 2.0     # N   agent–agent repulsion magnitude
B_SOC         = 0.3     # cells  repulsion decay length
AGENT_RADIUS  = 0.4     # cells  physical radius per agent (0.4 × 0.5 m/cell = 0.2 m radius = 40 cm diameter)

A_WALL        = 5.0     # N   wall repulsion magnitude
B_WALL        = 0.15   # cells  wall repulsion decay length (steeper → less penetration)

MAX_SPEED     = 3.0     # cells/s  velocity cap (prevents explosion)
EXIT_RADIUS   = 1.2     # cells  distance at which agent is considered evacuated
# ─────────────────────────────────────────────────────────────────────────────


@dataclass
class Agent:
    id:  int
    row: float          # continuous position (cell units)
    col: float
    vr:  float = 0.0    # velocity row component
    vc:  float = 0.0    # velocity col component

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "x":  round(self.col, 3),
            "y":  round(self.row, 3),
            "vx": round(self.vc,  3),
            "vy": round(self.vr,  3),
        }


class Simulation:
    def __init__(self, grid: Grid, agent_count: int, speed_scale: float = 1.0):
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
        self._spawn_agents(agent_count)

    # ── Setup ────────────────────────────────────────────────────────────────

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

    def _spawn_agents(self, count: int) -> None:
        spawn_cells = self.grid.spawn_cells()
        rng = np.random.default_rng(42)

        if spawn_cells:
            idxs = rng.integers(0, len(spawn_cells), size=count)
            for i, idx in enumerate(idxs):
                r, c = spawn_cells[idx]
                dr, dc = 0.0, 0.0
                for _ in range(20):
                    tr = rng.uniform(-0.35, 0.35)
                    tc = rng.uniform(-0.35, 0.35)
                    nr = int(np.clip(r + tr, 0, self.grid.rows - 1))
                    nc = int(np.clip(c + tc, 0, self.grid.cols - 1))
                    if self.grid.is_passable(nr, nc):
                        dr, dc = tr, tc
                        break
                self.agents.append(Agent(id=self._next_id, row=r + dr, col=c + dc))
                self._next_id += 1
        else:
            # Fall back: random passable cells (no jitter — cell centres are always safe)
            passable = [(r, c)
                        for r in range(self.grid.rows)
                        for c in range(self.grid.cols)
                        if self.grid.is_passable(r, c)]
            if not passable:
                return
            idxs = rng.integers(0, len(passable), size=count)
            for i, idx in enumerate(idxs):
                r, c = passable[idx]
                self.agents.append(Agent(id=self._next_id, row=float(r), col=float(c)))
                self._next_id += 1

    # ── Step ─────────────────────────────────────────────────────────────────

    def step(self) -> None:
        if not self.agents:
            return

        dt = DT * self.speed_scale
        n  = len(self.agents)

        # Collect state into arrays for vectorised ops
        pos = np.array([[a.row, a.col] for a in self.agents], dtype=np.float64)  # (n,2)
        vel = np.array([[a.vr,  a.vc]  for a in self.agents], dtype=np.float64)  # (n,2)

        force = np.zeros((n, 2), dtype=np.float64)

        # ── Driving force ────────────────────────────────────────────────────
        for i, ag in enumerate(self.agents):
            d = desired_direction(self.flow, ag.row, ag.col)   # (dy, dx)
            v_des = d * V_DESIRED
            force[i] += MASS * (v_des - vel[i]) / TAU

        # ── Agent–agent repulsion (vectorised pairwise) ──────────────────────
        if n > 1:
            dr = pos[:, np.newaxis, :] - pos[np.newaxis, :, :]   # (n,n,2)
            dist_mat = np.linalg.norm(dr, axis=-1)                # (n,n)
            np.fill_diagonal(dist_mat, np.inf)

            r_sum = 2 * AGENT_RADIUS                              # sum of radii
            overlap = r_sum - dist_mat                            # positive = overlapping
            magnitude = A_SOC * np.exp(overlap / B_SOC)          # (n,n)
            np.fill_diagonal(magnitude, 0.0)

            # unit vectors from j to i
            safe_dist = np.where(dist_mat < 1e-9, 1e-9, dist_mat)
            unit = dr / safe_dist[:, :, np.newaxis]              # (n,n,2)
            force += (magnitude[:, :, np.newaxis] * unit).sum(axis=1)

        # ── Wall repulsion (from precomputed field) ──────────────────────────
        for i, ag in enumerate(self.agents):
            r0 = int(np.clip(ag.row, 0, self.grid.rows - 1))
            c0 = int(np.clip(ag.col, 0, self.grid.cols - 1))
            d_wall = float(self._wall_dist[r0, c0])
            if d_wall < 1e-9:
                d_wall = 1e-9
            mag = A_WALL * np.exp((AGENT_RADIUS - d_wall) / B_WALL)
            grad = self._wall_grad[r0, c0]                        # points away from wall
            force[i] += mag * grad

        # ── Euler integration ────────────────────────────────────────────────
        pos_old = pos.copy()
        acc  = force / MASS
        vel  = vel + acc * dt
        speed = np.linalg.norm(vel, axis=-1, keepdims=True)
        vel  = np.where(speed > MAX_SPEED, vel / speed * MAX_SPEED, vel)
        pos  = pos + vel * dt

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

        # ── Emergency snap: if an agent is still in an impassable cell (e.g.
        #    caught between two obstacles), teleport it to the nearest passable cell.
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
