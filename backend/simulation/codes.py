"""
Code-derived egress criteria.

Every number here is transcribed from a named table in a published document and
carries its citation. Nothing in this file is invented — where a figure could
not be sourced it is absent rather than estimated, because a plausible-looking
wrong limit is worse than no limit at all.

PRIMARY SOURCE — India
  National Building Construction Standards 2026 (NBCS 2026), Bureau of Indian
  Standards, Part F "Fire and Life Safety". Successor to NBC 2016 Part 4.
    Table 2  Occupant Load                [Clauses 4.3, 4.4.2.1]
    Table 3  Capacity Factors             [Clause 4.4.2.3(c)]
    Table 4  Travel Distance              [Clauses 4.4.2.1, 4.4.2.2(a)]

SECONDARY — calculation method
  CFPA-E Guideline No 19:2023 F, "Fire safety engineering concerning evacuation
  from buildings":  t_RSET = t_det + t_a + (t_pre + t_trav),
  where travel time resolves into walking time and flow time.
  Togawa (1955) flow relation: t_flow = N / (F_s · W_e).
  Specific flow F_s ≈ 1.3 persons/m/s for a level doorway (SFPE / Fruin).

IMPORTANT: NBCS prescribes travel distance, occupant load and exit width. It
does **not** prescribe a maximum evacuation *time*. Time-based acceptance comes
from performance-based analysis (RSET vs ASET), not from the prescriptive code —
so this module reports a computed RSET reference, never a code "time limit".
"""
from __future__ import annotations

SOURCE_OCCUPANT_LOAD = "NBCS 2026 Part F, Table 2 (Occupant Load)"
SOURCE_CAPACITY      = "NBCS 2026 Part F, Table 3 (Capacity Factors)"
SOURCE_TRAVEL        = "NBCS 2026 Part F, Table 4 (Travel Distance)"
SOURCE_RSET          = "CFPA-E Guideline No 19:2023 F, clause 5.3"
SOURCE_FLOW          = "SFPE / Fruin specific flow; Togawa (1955) flow relation"

# Specific flow through a level doorway, persons per metre of effective width
# per second. Used only for the computed RSET reference.
SPECIFIC_FLOW = 1.3

# ── NBCS 2026 Table 2 — Occupant Load (m² per person) ───────────────────────
# 'basis' records whether the code states the factor against net or gross area.
OCCUPANCIES = {
    'business':        {'label': 'Business / office',            'group': 'E',  'factor': 7.1,  'basis': 'net'},
    'educational':     {'label': 'Educational',                  'group': 'B',  'factor': 3.0,  'basis': 'net'},
    'residential':     {'label': 'Residential',                  'group': 'A',  'factor': 12.5, 'basis': 'net'},
    'ward':            {'label': 'Hospital — inpatient ward',    'group': 'C',  'factor': 11.0, 'basis': 'net'},
    'outpatient':      {'label': 'Hospital — outpatient',        'group': 'C',  'factor': 7.0,  'basis': 'net'},
    'nursing_home':    {'label': 'Nursing home',                 'group': 'C',  'factor': 12.0, 'basis': 'gross'},
    'assembly_conc':   {'label': 'Assembly — concentrated',      'group': 'D',  'factor': 0.65, 'basis': 'net'},
    'assembly_less':   {'label': 'Assembly — less concentrated', 'group': 'D',  'factor': 1.40, 'basis': 'net'},
    'restaurant':      {'label': 'Dining / restaurant',          'group': 'D',  'factor': 1.80, 'basis': 'net'},
    'gym':             {'label': 'Gym / sports / library',       'group': 'D',  'factor': 4.6,  'basis': 'net'},
    'mall_street':     {'label': 'Mall — street sales floor',    'group': 'D',  'factor': 2.1,  'basis': 'net'},
    'mall_upper':      {'label': 'Mall — upper sales floor',     'group': 'D',  'factor': 4.3,  'basis': 'net'},
    'mercantile':      {'label': 'Mercantile / retail',          'group': 'F',  'factor': 2.1,  'basis': 'gross'},
    'industrial_low':  {'label': 'Industrial — low hazard',      'group': 'G12','factor': 20.0, 'basis': 'gross'},
    'industrial_mod':  {'label': 'Industrial — moderate hazard', 'group': 'G12','factor': 15.0, 'basis': 'gross'},
    'storage':         {'label': 'Storage / car park',           'group': 'H',  'factor': 30.0, 'basis': 'gross'},
    'hazardous':       {'label': 'Hazardous',                    'group': 'J',  'factor': 10.0, 'basis': 'gross'},
}

# ── NBCS 2026 Table 4 — Maximum Travel Distance (m) ────────────────────────
# (unsprinklered, sprinklered) for Type 1 & 2 construction.
TRAVEL_DISTANCE_M = {
    'A':   (30.0, 60.0),
    'B':   (30.0, 45.0),
    'C':   (30.0, 45.0),
    'D':   (30.0, 45.0),
    'E':   (30.0, 60.0),
    'F':   (30.0, 45.0),
    'G12': (45.0, 60.0),
    'G3':  (22.5, 45.0),
    'H':   (30.0, 90.0),
    'J':   (22.5, 30.0),
}

# Table 4, Note 1 — "The common path of travel should be not more than 50
# percent of the above distances." This is the figure usually quoted as the
# single-direction travel limit.
COMMON_PATH_FRACTION = 0.5

# Clause 4.4.2.2(c) — dead-end corridor limits, metres.
DEAD_END_M = {'B': 6.0, 'C': 6.0, 'D': 6.0, '_default': 15.0}

# ── NBCS 2026 Table 3 — Capacity Factors (mm of width per person) ──────────
CAPACITY_MM_PER_PERSON = {
    'A':   {'stair': 10, 'level': 6.5},
    'B':   {'stair': 10, 'level': 6.5},
    'C':   {'stair': 15, 'level': 13.0},
    'D':   {'stair': 10, 'level': 6.5},
    'E':   {'stair': 10, 'level': 6.5},
    'F':   {'stair': 10, 'level': 6.5},
    'G12': {'stair': 10, 'level': 6.5},
    'G3':  {'stair': 10, 'level': 6.5},
    'H':   {'stair': 10, 'level': 6.5},
    'J':   {'stair': 18, 'level': 10.0},
}

# Clause 4.4.2.4.1(b) — minimum clear width of an exit doorway.
MIN_DOOR_MM          = 1000
MIN_DOOR_ASSEMBLY_MM = 2000


def occupancy_list() -> list[dict]:
    """Serialisable occupancy options for the UI."""
    return [
        {'id': k, 'label': v['label'], 'group': v['group'],
         'factor': v['factor'], 'basis': v['basis'],
         'travel': TRAVEL_DISTANCE_M.get(v['group'], (30.0, 45.0)),
         'capacity': CAPACITY_MM_PER_PERSON.get(v['group'], {'level': 6.5})['level']}
        for k, v in OCCUPANCIES.items()
    ]


def occupant_load(area_m2: float, occupancy: str) -> dict:
    """Code minimum number of occupants for a floor area — NBCS Table 2.

    This is the answer to "how many people should I put in this space": the
    code sets a *minimum* the exits must be sized for, not a guess.
    """
    occ = OCCUPANCIES.get(occupancy) or OCCUPANCIES['business']
    n = area_m2 / occ['factor'] if occ['factor'] > 0 else 0.0
    return {
        'occupancy': occupancy,
        'label': occ['label'],
        'group': occ['group'],
        'factorM2': occ['factor'],
        'basis': occ['basis'],
        'areaM2': round(area_m2, 1),
        'occupants': int(round(n)),
        'source': SOURCE_OCCUPANT_LOAD,
    }


def travel_limits(occupancy: str, sprinklered: bool = False) -> dict:
    occ = OCCUPANCIES.get(occupancy) or OCCUPANCIES['business']
    lim = TRAVEL_DISTANCE_M.get(occ['group'], (30.0, 45.0))[1 if sprinklered else 0]
    return {
        'group': occ['group'],
        'sprinklered': sprinklered,
        'travelLimitM': lim,
        # The commonly quoted "single direction" number.
        'commonPathLimitM': round(lim * COMMON_PATH_FRACTION, 1),
        'deadEndLimitM': DEAD_END_M.get(occ['group'], DEAD_END_M['_default']),
        'source': SOURCE_TRAVEL,
    }


def required_exit_width_mm(occupants: int, occupancy: str) -> dict:
    """Total clear exit width the code requires — NBCS Table 3."""
    occ = OCCUPANCIES.get(occupancy) or OCCUPANCIES['business']
    per = CAPACITY_MM_PER_PERSON.get(occ['group'], {'level': 6.5})['level']
    need = occupants * per
    floor = MIN_DOOR_ASSEMBLY_MM if occ['group'] == 'D' else MIN_DOOR_MM
    return {
        'mmPerPerson': per,
        'requiredMm': round(max(need, floor)),
        'minDoorMm': floor,
        'source': SOURCE_CAPACITY,
    }


def rset(pre_movement_s: float, walking_s: float,
         occupants: int, exit_width_m: float) -> dict:
    """Computed RSET reference — CFPA-E 5.3 with the Togawa flow relation.

    Reported as a calculation with its components exposed, never as a code
    limit: the prescriptive code regulates distance and width, not time.
    """
    flow_s = occupants / (SPECIFIC_FLOW * exit_width_m) if exit_width_m > 0 else float('inf')
    travel_s = max(walking_s, flow_s)
    return {
        'preMovementS': round(pre_movement_s, 1),
        'walkingS': round(walking_s, 1),
        'flowS': round(flow_s, 1) if flow_s != float('inf') else None,
        'travelS': round(travel_s, 1) if travel_s != float('inf') else None,
        'rsetS': round(pre_movement_s + travel_s, 1) if travel_s != float('inf') else None,
        'specificFlow': SPECIFIC_FLOW,
        'exitWidthM': round(exit_width_m, 2),
        'source': f'{SOURCE_RSET}; {SOURCE_FLOW}',
    }
