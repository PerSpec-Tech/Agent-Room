import json
import os

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List, Optional
from state import state
from simulation.grid import Grid
from simulation.social_force import Simulation, V_DESIRED, TAU, AGENT_RADIUS
from llm.scenario_parser import parse_scenario

_PROFILES_PATH = os.path.join(os.path.dirname(__file__), '..', 'simulation', 'profiles.json')


def _load_profiles() -> dict:
    with open(_PROFILES_PATH, encoding='utf-8') as f:
        return json.load(f)

router = APIRouter()


class GroupConfig(BaseModel):
    """One behavioural group to distribute agents into.

    Params are in simulation cell units:
      desired_speed  cells/s  (CELL_METERS=0.5 m/cell → multiply by 0.5 for real m/s)
      tau            s        relaxation time
      radius         cells    physical body radius
    """
    id:            str
    fraction:      float               # 0–1; fractions across all groups should sum to 1
    label:         str   = 'Group'
    desired_speed: float = V_DESIRED
    tau:           float = TAU
    radius:        float = AGENT_RADIUS


class GridPayload(BaseModel):
    rows: int
    cols: int
    cells: List[List[int]]
    agentCount: int = 50
    groups: Optional[List[GroupConfig]] = None   # None → homogeneous default behaviour


class SpeedPayload(BaseModel):
    value: float


class ScenarioPayload(BaseModel):
    description: str


@router.post("/grid")
async def submit_grid(payload: GridPayload):
    grid = Grid.from_dict({"rows": payload.rows, "cols": payload.cols, "cells": payload.cells})
    if not grid.exit_cells():
        raise HTTPException(status_code=400, detail="No exit cells placed. Add at least one exit (green).")

    # Convert group configs to plain dicts for the simulation layer
    groups = None
    if payload.groups:
        groups = [g.model_dump() for g in payload.groups]

    state.agent_count = payload.agentCount
    state.store_grid({"rows": payload.rows, "cols": payload.cols, "cells": payload.cells})
    state.sim     = Simulation(grid, agent_count=payload.agentCount, groups=groups)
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


@router.post("/scenario/parse")
async def scenario_parse(payload: ScenarioPayload):
    """
    Classify a free-text scenario description into behavioural groups.
    Returns context, event, panic_level, interpretation, and resolved groups
    (each with profile key + SFM parameters ready to pass to /api/grid).
    """
    try:
        return parse_scenario(payload.description)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.get("/profiles")
async def get_profiles():
    """Return the full movement-profile database and scenario presets."""
    return _load_profiles()


@router.get("/profiles/{profile_id}")
async def get_profile(profile_id: str):
    """Return a single profile by its key (e.g. 'ambulatory_fast')."""
    data = _load_profiles()
    profile = data.get('profiles', {}).get(profile_id)
    if profile is None:
        raise HTTPException(status_code=404, detail=f"Profile '{profile_id}' not found.")
    return {"id": profile_id, **profile}
