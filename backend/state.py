"""
Shared simulation state — single instance used by REST routes and the WS loop.
"""
from dataclasses import dataclass, field
from typing import Optional


@dataclass
class SimState:
    sim: Optional[object] = None   # simulation.social_force.Simulation
    running: bool          = False
    speed: float           = 1.0   # steps-per-frame multiplier
    agent_count: int       = 50
    _grid_data: Optional[dict] = field(default=None, repr=False)  # stored for reset

    def store_grid(self, data: dict) -> None:
        self._grid_data = data

    def reset_sim(self) -> None:
        """Re-spawn agents on the same grid without recomputing flow fields."""
        if self._grid_data is None:
            return
        from simulation.grid import Grid
        from simulation.social_force import Simulation
        grid = Grid.from_dict(self._grid_data)
        self.sim = Simulation(grid, agent_count=self.agent_count)
        self.running = False


# Module-level singleton imported by routes and websocket
state = SimState()
