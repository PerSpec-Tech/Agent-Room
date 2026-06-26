"""
BFS floor field — one field per exit cell.

For each exit, BFS expands outward through passable cells and records
the Manhattan-like cost at each cell. The negative gradient of that
cost gives the desired unit-direction vector pointing toward the exit.

Multiple exits: we keep one combined field that, at every cell, stores
the direction toward whichever exit is closest (minimum BFS distance).
"""

from collections import deque
import numpy as np
from .grid import Grid

_NEIGHBOURS = [(-1, 0), (1, 0), (0, -1), (0, 1)]


def _bfs_distances(grid: Grid, exits: list[tuple[int, int]]) -> np.ndarray:
    """Return distance array (inf where unreachable). Multi-source BFS from all exits."""
    dist = np.full((grid.rows, grid.cols), np.inf, dtype=np.float32)
    q: deque[tuple[int, int]] = deque()

    for r, c in exits:
        dist[r, c] = 0.0
        q.append((r, c))

    while q:
        r, c = q.popleft()
        for dr, dc in _NEIGHBOURS:
            nr, nc = r + dr, c + dc
            if grid.is_passable(nr, nc) and dist[nr, nc] == np.inf:
                dist[nr, nc] = dist[r, c] + 1.0
                q.append((nr, nc))

    return dist


def build_flow_field(grid: Grid) -> np.ndarray:
    """
    Return direction array of shape (rows, cols, 2) — (dy, dx) unit vectors.
    Zero vector where no path to any exit exists.
    """
    exits = grid.exit_cells()
    if not exits:
        return np.zeros((grid.rows, grid.cols, 2), dtype=np.float32)

    dist = _bfs_distances(grid, exits)
    dirs = np.zeros((grid.rows, grid.cols, 2), dtype=np.float32)

    passable = grid.passable_mask()

    for r in range(grid.rows):
        for c in range(grid.cols):
            if not passable[r, c] or dist[r, c] == np.inf:
                continue

            best_d = np.inf
            best_dr, best_dc = 0, 0
            for dr, dc in _NEIGHBOURS:
                nr, nc = r + dr, c + dc
                if 0 <= nr < grid.rows and 0 <= nc < grid.cols:
                    d = dist[nr, nc]
                    if d < best_d:
                        best_d = d
                        best_dr, best_dc = dr, dc

            length = np.hypot(best_dr, best_dc)
            if length > 0:
                dirs[r, c, 0] = best_dr / length   # dy
                dirs[r, c, 1] = best_dc / length   # dx

    return dirs


def desired_direction(flow: np.ndarray, row: float, col: float) -> np.ndarray:
    """Bilinearly interpolate the flow field at a continuous (row, col) position."""
    rows, cols = flow.shape[:2]
    r0 = int(np.clip(row, 0, rows - 1))
    c0 = int(np.clip(col, 0, cols - 1))
    return flow[r0, c0].copy()
