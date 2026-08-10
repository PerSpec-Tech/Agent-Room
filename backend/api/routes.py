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
    alarm: str = "voice_auto"     # warning system quality — scales pre-movement


class SpeedPayload(BaseModel):
    value: float


@router.post("/grid")
async def submit_grid(payload: GridPayload):
    grid = Grid.from_dict({"rows": payload.rows, "cols": payload.cols, "cells": payload.cells})
    if not grid.exit_cells():
        raise HTTPException(status_code=400, detail="No exit cells placed. Add at least one exit (green).")

    state.agent_count = payload.agentCount
    state.groups      = payload.groups
    state.alarm       = payload.alarm
    state.store_grid({"rows": payload.rows, "cols": payload.cols, "cells": payload.cells})
    state.sim     = Simulation(grid, agent_count=payload.agentCount,
                               groups=payload.groups, alarm=payload.alarm)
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


def _code_checks(sim, occupancy: str, sprinklered: bool, limits: dict, report: dict) -> dict:
    """Compliance against the prescriptive tables, plus a computed RSET.

    The prescriptive code regulates *distance and width*, not time — so the two
    pass/fail checks are travel distance and exit width, and RSET is reported as
    a calculation with its parts shown rather than as a limit to be met.
    """
    from simulation import codes
    from simulation.grid import EXIT, EMPTY
    import numpy as np

    grid = sim.grid
    cell_m = 0.5

    # Enclosed floor area: everything the exterior flood fill did not reach.
    interior = sum(1 for r in range(grid.rows) for c in range(grid.cols)
                   if int(grid.cells[r, c]) == EMPTY and (r, c) not in sim._outside)
    area_m2 = interior * cell_m * cell_m

    load  = codes.occupant_load(area_m2, occupancy)
    n_sim = sim.evacuated + sim.stranded + sim.timed_out

    # Total clear exit width = number of exit cells × cell size.
    exit_cells = int(np.count_nonzero(grid.cells == EXIT))
    width_m    = exit_cells * cell_m
    width      = codes.required_exit_width_mm(max(n_sim, load["occupants"]), occupancy)

    max_travel = report["metrics"]["maxTravelM"]
    walking_s  = max(0.0, sim.elapsed - sim._pre_p90)

    return {
        "occupancy":   load,
        "limits":      limits,
        "travelCheck": {
            "actualM": max_travel,
            "limitM":  limits["travelLimitM"],
            "pass":    max_travel <= limits["travelLimitM"],
        },
        "widthCheck": {
            "actualMm":   round(width_m * 1000),
            "requiredMm": width["requiredMm"],
            "mmPerPerson": width["mmPerPerson"],
            "forOccupants": max(n_sim, load["occupants"]),
            "pass":       width_m * 1000 >= width["requiredMm"],
            "source":     width["source"],
        },
        "rset": codes.rset(sim._pre_p90, walking_s, max(n_sim, 1), width_m),
        "simulatedS": round(sim.elapsed, 1),
    }


@router.get("/codes/occupancies")
async def list_occupancies():
    """Occupancy types with their code-derived factors (NBCS 2026 Part F)."""
    from simulation import codes
    return {
        "occupancies": codes.occupancy_list(),
        "sources": {
            "occupantLoad": codes.SOURCE_OCCUPANT_LOAD,
            "capacity":     codes.SOURCE_CAPACITY,
            "travel":       codes.SOURCE_TRAVEL,
            "rset":         codes.SOURCE_RSET,
            "flow":         codes.SOURCE_FLOW,
        },
    }


@router.get("/sim/results")
async def sim_results(occupancy: str = "business", sprinklered: bool = False):
    """Findings for a finished run — deterministic rules, no LLM.

    Travel-distance and exit-width criteria come from NBCS 2026 rather than
    from any figure chosen here.
    """
    if state.sim is None:
        raise HTTPException(status_code=400, detail="No simulation to analyse.")
    from simulation import findings, codes
    sim = state.sim

    limits = codes.travel_limits(occupancy, sprinklered)
    report = findings.analyse(sim, travel_limit_m=limits["travelLimitM"])
    report["code"] = _code_checks(sim, occupancy, sprinklered, limits, report)
    report["summary"] = {
        "elapsed":     round(sim.elapsed, 1),
        "preMovement": round(sim._pre_p90, 1),
        "evacuated":   sim.evacuated,
        "stranded":    sim.stranded,
        "timedOut":    sim.timed_out,
        "total":       sim.evacuated + sim.stranded + sim.timed_out,
        "rate":        round(sim.evacuated / sim.elapsed, 2) if sim.elapsed > 0 else 0.0,
    }
    return report


@router.post("/sim/speed")
async def sim_speed(payload: SpeedPayload):
    state.speed = max(0.25, min(8.0, payload.value))
    return {"speed": state.speed}
