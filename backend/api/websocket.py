"""
Simulation loop + WebSocket broadcast.

Architecture:
  - One background asyncio task runs the simulation at ~30 fps.
  - Any number of WebSocket clients connect to /ws/sim and receive
    every frame that the background task produces via an asyncio.Queue.
  - REST routes mutate the shared `state` object; the loop reads it.
"""
import asyncio
import json
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from state import state

ws_router = APIRouter()

# All connected WebSocket clients share one broadcast queue per client.
_clients: list[asyncio.Queue] = []

_FRAME_INTERVAL = 1 / 30   # seconds between frames (~30 fps)

_EMPTY_SNAP = {
    "agents": [], "elapsed": 0.0,
    "remaining": 0, "evacuated": 0, "done": False,
}


async def sim_loop() -> None:
    """Background task started at app startup. Steps the simulation and broadcasts."""
    frame = 0
    _step_accum = 0.0   # fractional step accumulator — enables speeds like 0.25×
    while True:
        t_start = asyncio.get_event_loop().time()

        if state.running and state.sim and state.sim.agents:
            # Accumulate fractional steps so 0.25× runs 1 step every 4 frames, etc.
            _step_accum += state.speed
            n_steps = int(_step_accum)
            _step_accum -= n_steps
            for _ in range(n_steps):
                state.sim.step()
            done = not bool(state.sim.agents)
            if done:
                state.running = False
            snap = state.sim.snapshot()
            snap["done"] = done
        elif state.sim:
            snap = state.sim.snapshot()
            snap["done"] = not bool(state.sim.agents)
        else:
            snap = dict(_EMPTY_SNAP)

        if _clients:
            data = json.dumps(snap)
            for q in _clients:
                try:
                    q.put_nowait(data)
                except asyncio.QueueFull:
                    pass  # slow client — drop frame

        elapsed = asyncio.get_event_loop().time() - t_start
        await asyncio.sleep(max(0.0, _FRAME_INTERVAL - elapsed))
        frame += 1


@ws_router.websocket("/ws/sim")
async def simulation_ws(ws: WebSocket) -> None:
    await ws.accept()
    q: asyncio.Queue = asyncio.Queue(maxsize=4)
    _clients.append(q)
    try:
        while True:
            data = await q.get()
            await ws.send_text(data)
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        _clients.remove(q)
