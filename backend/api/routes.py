from fastapi import APIRouter

router = APIRouter()

# POST /api/grid      — receive grid from frontend, compute flow fields
# POST /api/sim/start — start simulation
# POST /api/sim/pause — pause simulation
# POST /api/sim/reset — reset simulation
