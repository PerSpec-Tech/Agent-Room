"""
LLM-powered scenario classifier for the evacuation simulator.

Takes a free-text scenario description and returns a structured list of
behavioural groups, each referencing a named profile from profiles.json.

Design principle: the LLM does semantic classification only — it picks
profile names and group fractions. All numeric SFM parameters (speed, tau,
radius) are resolved here from profiles.json. The LLM never generates raw
numbers, eliminating the false-precision risk.
"""

import json
import os
import re
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

_PROFILES_PATH = Path(__file__).parent.parent / 'simulation' / 'profiles.json'


def _load_profiles() -> dict:
    with open(_PROFILES_PATH, encoding='utf-8') as f:
        return json.load(f)


def _build_system_prompt(data: dict) -> str:
    profiles = data['profiles']
    presets  = data.get('scenario_presets', {})

    profile_lines = '\n'.join(
        f'  {key}: {p["label"]} — {p["description"]}'
        for key, p in profiles.items()
    )

    # Use 3 presets as few-shot examples; keep prompt tight
    example_keys = ['office_fire_alarm', 'hospital_earthquake', 'nightclub_fire']
    example_lines = '\n'.join(
        f'  Input: "{presets[k]["description"]}"\n'
        f'  groups: ' + ', '.join(
            f'{g["label"]} ({int(round(g["fraction"] * 100))}%) → {g["profile"]}'
            for g in presets[k]['groups']
        )
        for k in example_keys if k in presets
    )

    return f"""You are a pedestrian evacuation scenario classifier for a physics-based simulator.

Your task: read a scenario description and output a JSON object classifying occupants into 2–4 behavioural groups. Choose profile names ONLY from the list below — never invent new ones or produce numeric values.

AVAILABLE PROFILES:
{profile_lines}

EXAMPLES:
{example_lines}

OUTPUT FORMAT — respond with ONLY valid JSON, no markdown, no commentary:
{{
  "context": "<building type>",
  "event": "<triggering event>",
  "panic_level": "<none | low | moderate | high>",
  "interpretation": "<one sentence explaining your group choices>",
  "suggested_agents": <integer 5–500>,
  "suggested_speed": <0.5 | 1 | 2 | 4>,
  "groups": [
    {{ "id": "<snake_case_id>", "label": "<Human Label>", "fraction": <0.0–1.0>, "profile": "<profile_key>" }}
  ]
}}

RULES:
- fractions must sum to exactly 1.0
- use 2–4 groups; never just 1
- if the user gives explicit counts (e.g. "30 staff, 70 patients"), derive fractions from those
- suggested_agents: sum explicit person counts; for vague descriptions estimate typical occupancy (office 50–100, hospital 150–250, school class 30, nightclub 200+, stadium 500)
- suggested_speed: 0.5 for drills/orderly evacuation, 1 for normal emergencies, 2 for fires/moderate panic, 4 for high panic/stampede
- when in doubt, prefer slower/more cautious profiles
- output only the JSON object, nothing else"""


def parse_scenario(description: str) -> dict:
    """
    Classify a free-text scenario description into behavioural groups.

    Steps:
      1. Call the LLM with the profiles taxonomy embedded in the system prompt.
      2. Parse the structured JSON response.
      3. Normalise fractions to sum to 1.0.
      4. Resolve each group's profile name → SFM parameters from profiles.json.

    Returns a dict with keys: context, event, panic_level, interpretation, groups.
    Each group dict includes the resolved fields: desired_speed, tau, radius.

    Raises:
      RuntimeError  — LLM_API_KEY not set, or anthropic package missing.
      ValueError    — LLM returned unparseable JSON or no groups.
    """
    # Read key and model fresh on every call so a backend restart isn't needed
    # if .env changes after startup (load_dotenv at module level only runs once).
    load_dotenv(override=True)
    api_key = os.getenv('LLM_API_KEY', '').strip()
    model   = os.getenv('LLM_MODEL', 'claude-haiku-4-5-20251001').strip()

    if not api_key:
        raise RuntimeError(
            'LLM_API_KEY is not set in .env. '
            'Add your Anthropic API key to enable scenario analysis.'
        )

    try:
        import anthropic as _anthropic
    except ImportError:
        raise RuntimeError(
            'The anthropic package is not installed. '
            'Run: pip install anthropic'
        )

    data     = _load_profiles()
    profiles = data['profiles']
    default  = profiles['ambulatory_normal']

    client  = _anthropic.Anthropic(api_key=api_key)
    message = client.messages.create(
        model=model,
        max_tokens=512,
        system=_build_system_prompt(data),
        messages=[{'role': 'user', 'content': description.strip()}],
    )

    raw = message.content[0].text.strip()

    # Strip accidental markdown fences the model sometimes adds despite instructions
    raw = re.sub(r'^```[a-z]*\n?', '', raw, flags=re.MULTILINE)
    raw = re.sub(r'\n?```$', '', raw, flags=re.MULTILINE).strip()

    try:
        result = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError(
            f'LLM returned invalid JSON: {exc}\nRaw output: {raw}'
        ) from exc

    groups = result.get('groups', [])
    if not groups:
        raise ValueError('LLM response contained no groups.')

    # Extract and validate suggested_agents
    try:
        suggested_agents = int(result.get('suggested_agents', 50))
        if not (5 <= suggested_agents <= 500):
            suggested_agents = 50
    except (TypeError, ValueError):
        suggested_agents = 50
    result['suggested_agents'] = suggested_agents

    # Extract and validate suggested_speed (snap to nearest valid value)
    try:
        raw_speed = float(result.get('suggested_speed', 1.0))
        valid_speeds = [0.25, 0.5, 1.0, 2.0, 4.0]
        suggested_speed = min(valid_speeds, key=lambda v: abs(v - raw_speed))
    except (TypeError, ValueError):
        suggested_speed = 1.0
    result['suggested_speed'] = suggested_speed

    # Normalise fractions so they always sum to exactly 1.0
    total = sum(float(g.get('fraction', 0.0)) for g in groups)
    if total > 0:
        for g in groups:
            g['fraction'] = round(float(g['fraction']) / total, 4)

    # Resolve profile name → SFM params; unknown profiles fall back to ambulatory_normal
    for g in groups:
        profile_key = g.get('profile', 'ambulatory_normal')
        prof = profiles.get(profile_key, default)
        g['profile']       = profile_key
        g['desired_speed'] = prof['desired_speed']
        g['tau']           = prof['tau']
        g['radius']        = prof['radius']

    result['groups'] = groups
    return result
