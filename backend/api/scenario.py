import os, json, re
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
import anthropic

from simulation import profiles

scenario_router = APIRouter()

_PROFILE_MENU = "\n".join(
    f'  - "{pid}" — {p["label"]}: {p["description"]}'
    for pid, p in profiles.all_profiles().items()
)

# Expert-authored preset mixes, shown to the model as worked examples so a
# free-text scenario is calibrated against them rather than invented from
# nothing. The same data drives the one-click presets in the UI.
_PRESET_EXAMPLES = "\n".join(
    "  %s\n    → %s" % (
        preset["description"],
        ", ".join(
            f'{g["label"]} {round(g["fraction"] * 100)}% ({g["profile"]})'
            for g in preset.get("groups", [])
        ),
    )
    for preset in profiles.all_presets().values()
)

# Display metadata for the preset chips. Kept in code rather than profiles.json
# so that data file stays purely about the movement model.
_PRESET_META = {
    "office_fire_alarm":     {"icon": "🔥", "agents": 50},
    "hospital_fire":         {"icon": "🏥", "agents": 90},
    "hospital_earthquake":   {"icon": "🏚", "agents": 90},
    "school_fire_drill":     {"icon": "🎒", "agents": 120},
    "nightclub_fire":        {"icon": "🎉", "agents": 180},
    "shopping_centre_alert": {"icon": "🛍", "agents": 140},
    "stadium_evacuation":    {"icon": "🏟", "agents": 250},
}
_DEFAULT_META = {"icon": "▣", "agents": 60}

SYSTEM_PROMPT = f"""You are an evacuation simulation expert. Given a plain-language description of an emergency scenario, extract structured information to configure a pedestrian evacuation simulation.

Each occupant group must be mapped to one of these research-backed movement profiles, which supply its walking speed, reaction time and body radius:
{_PROFILE_MENU}

Return ONLY valid JSON with this exact structure (no markdown fences, no extra text):
{{
  "context": "<location type, e.g. Office building>",
  "event": "<emergency event, e.g. fire alarm>",
  "panic_level": "<none | low | medium | high>",
  "interpretation": "<1-2 sentence summary of the scenario>",
  "suggested_agents": <integer 10-300>,
  "groups": [
    {{ "label": "<group name>", "fraction": <0.0-1.0>, "profile": "<profile id from the list above>" }}
  ]
}}

Worked examples — expert-authored group mixes for common scenarios. Match this level of granularity, and in particular do not forget occupants who cannot self-evacuate when the venue implies them:
{_PRESET_EXAMPLES}

Rules:
- groups[*].fraction must sum to exactly 1.0
- groups[*].profile MUST be one of the profile ids listed above, chosen to match who that group actually is
- Pick the profile by occupant type first (a wheelchair user is "mobility_impaired" even in a panic), then let panic_level shade the choice for able-bodied groups: none→ambulatory_normal, low→ambulatory_fast, medium→panic_moderate, high→panic_high
- 2-4 groups is ideal; use 1 only for very simple scenarios
- Return ONLY the JSON object, nothing else"""


class ScenarioRequest(BaseModel):
    description: str


@scenario_router.get("/scenarios")
async def list_scenarios():
    """Curated scenarios, ready to run without an LLM call.

    Deterministic and reproducible — the same preset always yields the same
    group mix, which is what you want when comparing one layout against
    another. It also means the tool is fully usable with no LLM_API_KEY set.
    """
    out = []
    for pid, preset in profiles.all_presets().items():
        meta = _PRESET_META.get(pid, _DEFAULT_META)
        out.append({
            "id":               pid,
            "label":            pid.replace("_", " ").title(),
            "icon":             meta["icon"],
            "description":      preset.get("description", ""),
            "suggested_agents": meta["agents"],
            "groups":           [profiles.resolve(dict(g)) for g in preset.get("groups", [])],
        })
    return {"scenarios": out}


@scenario_router.post("/scenario/parse")
async def parse_scenario(req: ScenarioRequest):
    desc = req.description.strip()
    if not desc:
        raise HTTPException(status_code=400, detail="Description is empty.")

    api_key = os.getenv("LLM_API_KEY", "")
    model   = os.getenv("LLM_MODEL", "claude-haiku-4-5-20251001")

    if not api_key:
        raise HTTPException(status_code=503, detail="LLM_API_KEY not configured on server.")

    try:
        client = anthropic.Anthropic(api_key=api_key)
        msg = client.messages.create(
            model=model,
            max_tokens=512,
            system=SYSTEM_PROMPT,
            messages=[{"role": "user", "content": f"Scenario: {desc}"}],
        )
        raw = msg.content[0].text.strip()

        # Strip markdown code fences if model wraps the response
        raw = re.sub(r"^```(?:json)?\s*", "", raw, flags=re.MULTILINE)
        raw = re.sub(r"\s*```\s*$", "", raw, flags=re.MULTILINE)
        raw = raw.strip()

        data = json.loads(raw)

        # Normalise group fractions so they sum to exactly 1.0
        groups = data.get("groups", [])
        total  = sum(g.get("fraction", 0) for g in groups)
        if total > 0:
            for g in groups:
                g["fraction"] = round(g.get("fraction", 0) / total, 4)

        # Resolve each group's named profile into concrete kinematics. An
        # unknown or missing id falls back to the general-adult defaults, so a
        # malformed LLM response still produces a runnable scenario.
        groups = [profiles.resolve(g) for g in groups]

        return {
            "context":          str(data.get("context", "")),
            "event":            str(data.get("event", "")),
            "panic_level":      str(data.get("panic_level", "none")),
            "interpretation":   str(data.get("interpretation", "")),
            "suggested_agents": int(data.get("suggested_agents", 50)),
            "groups":           groups,
        }

    except json.JSONDecodeError as e:
        raise HTTPException(status_code=502, detail=f"LLM returned malformed JSON: {e}")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"LLM error: {type(e).__name__}: {e}")
