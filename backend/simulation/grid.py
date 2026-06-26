import numpy as np
from dataclasses import dataclass, field
from typing import List, Tuple

EMPTY    = 0
WALL     = 1
EXIT     = 2
OBSTACLE = 3
SPAWN    = 4

PASSABLE = {EMPTY, EXIT, SPAWN}


@dataclass
class Grid:
    rows: int
    cols: int
    cells: np.ndarray = field(repr=False)

    @classmethod
    def from_dict(cls, data: dict) -> "Grid":
        rows = int(data["rows"])
        cols = int(data["cols"])
        raw  = data["cells"]
        arr  = np.array(raw, dtype=np.int8)
        if arr.shape != (rows, cols):
            raise ValueError(f"cells shape {arr.shape} != ({rows}, {cols})")
        return cls(rows=rows, cols=cols, cells=arr)

    def is_passable(self, row: int, col: int) -> bool:
        if row < 0 or row >= self.rows or col < 0 or col >= self.cols:
            return False
        return int(self.cells[row, col]) in PASSABLE

    def exit_cells(self) -> List[Tuple[int, int]]:
        positions = np.argwhere(self.cells == EXIT)
        return [(int(r), int(c)) for r, c in positions]

    def spawn_cells(self) -> List[Tuple[int, int]]:
        positions = np.argwhere(self.cells == SPAWN)
        return [(int(r), int(c)) for r, c in positions]

    def passable_mask(self) -> np.ndarray:
        return np.isin(self.cells, list(PASSABLE))
