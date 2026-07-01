import os, json, re
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
import anthropic

scenario_router = APIRouter()

SYSTEM_PROMPT = """You are an evacuation simulation expert. Given a plain-language description of an emergency scenario, extract structured information to configure a pedestrian evacuation simulation.

Return ONLY valid JSON with this exact structure (no markdown fences, no extra text):
{
  "context": "<location type, e.g. Office building>",
  "event": "<emergency event, e.g. fire alarm>",
  "panic_level": "<none | low | medium | high>",
  "interpretation": "<1-2 sentence summary of the scenario>",
  "suggested_agents": <integer 10-300>,
  "suggested_speed": <float 0.5-4.0, simulation speed multiplier>,
  "groups": [
    { "label": "<group name>", "fraction": <0.0-1.0>, "desired_speed": <0.5-2.5> }
  ]
}

Rules:
- groups[*].fraction must sum to exactly 1.0
- desired_speed: 0.5=very slow, 1.0=walking, 1.5=brisk, 2.0=running, 2.5=panic sprint
- panic_level drives desired_speed: none→1.0, low→1.2, medium→1.6, high→2.0
- suggested_speed: simulation ticks per frame multiplier (1=normal, 2=fast)
- 2-4 groups is ideal; use 1 only for very simple scenarios
- Return ONLY the JSON object, nothing else"""


class ScenarioRequest(BaseModel):
    description: str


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

        return {
            "context":          str(data.get("context", "")),
            "event":            str(data.get("event", "")),
            "panic_level":      str(data.get("panic_level", "none")),
            "interpretation":   str(data.get("interpretation", "")),
            "suggested_agents": int(data.get("suggested_agents", 50)),
            "suggested_speed":  float(data.get("suggested_speed", 1.0)),
            "groups":           groups,
        }

    except json.JSONDecodeError as e:
        raise HTTPException(status_code=502, detail=f"LLM returned malformed JSON: {e}")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"LLM error: {type(e).__name__}: {e}")
