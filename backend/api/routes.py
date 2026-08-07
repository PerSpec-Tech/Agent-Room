from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Any, Dict, List
from state import state
from simulation.grid import Grid
from simulation.social_force import Simulation

router = APIRouter()


class GridPayload(BaseModel):
    rows: int
    cols: int
    cells: List[List[int]]
    agentCount: int = 50
    groups: List[Dict[str, Any]] = []


class SpeedPayload(BaseModel):
    value: float


@router.post("/grid")
async def submit_grid(payload: GridPayload):
    grid = Grid.from_dict({"rows": payload.rows, "cols": payload.cols, "cells": payload.cells})
    if not grid.exit_cells():
        raise HTTPException(status_code=400, detail="No exit cells placed. Add at least one exit (green).")

    state.agent_count = payload.agentCount
    state.groups      = payload.groups
    state.store_grid({"rows": payload.rows, "cols": payload.cols, "cells": payload.cells})
    state.sim     = Simulation(grid, agent_count=payload.agentCount, groups=payload.groups)
    state.running = False
    snap = state.sim.snapshot()
    return {"status": "ok", "agents": len(state.sim.agents), "snapshot": snap}


@router.post("/sim/start")
async def sim_start():
    if state.sim is None:
        raise HTTPException(status_code=400, detail="Submit a grid first.")
    state.running = True
    return {"status": "running"}


@router.post("/sim/pause")
async def sim_pause():
    state.running = False
    return {"status": "paused"}


@router.post("/sim/reset")
async def sim_reset():
    state.reset_sim()
    return {"status": "idle"}


@router.post("/sim/speed")
async def sim_speed(payload: SpeedPayload):
    state.speed = max(0.25, min(8.0, payload.value))
    return {"speed": state.speed}
