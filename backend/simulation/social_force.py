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
AGENT_RADIUS  = 0.25    # cells  physical radius per agent

A_WALL        = 3.0     # N   wall repulsion magnitude
B_WALL        = 0.2     # cells  wall repulsion decay length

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
                dr = rng.uniform(-0.4, 0.4)
                dc = rng.uniform(-0.4, 0.4)
                self.agents.append(Agent(id=self._next_id, row=r + dr, col=c + dc))
                self._next_id += 1
        else:
            # Fall back: random passable cells
            passable = [(r, c)
                        for r in range(self.grid.rows)
                        for c in range(self.grid.cols)
                        if self.grid.is_passable(r, c)]
            if not passable:
                return
            idxs = rng.integers(0, len(passable), size=count)
            for i, idx in enumerate(idxs):
                r, c = passable[idx]
                dr = rng.uniform(-0.4, 0.4)
                dc = rng.uniform(-0.4, 0.4)
                self.agents.append(Agent(id=self._next_id, row=r + dr, col=c + dc))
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
        acc  = force / MASS
        vel  = vel + acc * dt
        speed = np.linalg.norm(vel, axis=-1, keepdims=True)
        vel  = np.where(speed > MAX_SPEED, vel / speed * MAX_SPEED, vel)
        pos  = pos + vel * dt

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
                # Clamp in-bounds only for non-evacuated agents
                ag.row = float(np.clip(ag.row, 0, self.grid.rows - 1))
                ag.col = float(np.clip(ag.col, 0, self.grid.cols - 1))
                surviving.append(ag)

        self.agents = surviving
        self.elapsed += dt

    def _at_exit(self, ag: Agent) -> bool:
        # Distance-based check against all exit cell centres
        for er, ec in self._exit_cells:
            if np.hypot(ag.row - er, ag.col - ec) < EXIT_RADIUS:
                return True
        # Also catch agents that drifted fully out of bounds near an exit edge
        if ag.row < -0.5 or ag.row > self.grid.rows - 0.5:
            return True
        if ag.col < -0.5 or ag.col > self.grid.cols - 0.5:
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
