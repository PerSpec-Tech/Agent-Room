"""
Loader for profiles.json — research-backed movement parameters per occupant type.

Speeds are in cells/s (1 cell = 0.5 m), tau in seconds, radius in cells.
See profiles.json for the source citation behind each figure.
"""
import json
import os
from typing import Optional

_PATH = os.path.join(os.path.dirname(__file__), "profiles.json")
_DATA: Optional[dict] = None

# Fallbacks when a group names no profile (or an unknown one).
DEFAULT_SPEED  = 1.2
DEFAULT_TAU    = 0.5
DEFAULT_RADIUS = 0.4
DEFAULT_PRE_MEDIAN = 45.0
DEFAULT_PRE_SIGMA  = 0.7

# Alarm system and building management shift everyone's pre-movement together,
# independently of who they are. Multiplies each group's median.
ALARM_FACTORS = {
    "voice_directive": 0.6,   # live directive voice, trained staff on hand
    "voice_auto":      1.0,   # automatic voice message  (default)
    "bell":            1.6,   # bell / siren only
    "poor":            2.0,   # unfamiliar occupants, poor management
}
DEFAULT_ALARM = "voice_auto"


def _load() -> dict:
    global _DATA
    if _DATA is None:
        with open(_PATH, encoding="utf-8") as f:
            _DATA = json.load(f)
    return _DATA


def all_profiles() -> dict:
    return _load().get("profiles", {})


def profile_ids() -> list[str]:
    return list(all_profiles().keys())


def all_presets() -> dict:
    return _load().get("scenario_presets", {})


def get(pid: str) -> Optional[dict]:
    return _load().get("profiles", {}).get(str(pid or ""))


def resolve(group: dict, alarm: str = DEFAULT_ALARM) -> dict:
    """Fill a scenario group's kinematics from its named profile.

    An explicit desired_speed on the group wins over the profile's, so the LLM
    can still shade a group faster or slower than the stock archetype.

    `alarm` scales pre-movement for every group together — it describes the
    building's warning system, not the occupants.
    """
    p = get(group.get("profile", ""))
    pre = (p or {}).get("pre_movement", {})
    factor = ALARM_FACTORS.get(alarm, 1.0)

    if p:
        group.setdefault("label", p.get("label", "Occupants"))
        group["desired_speed"] = float(group.get("desired_speed", p["desired_speed"]))
        group["tau"]    = float(p.get("tau", DEFAULT_TAU))
        group["radius"] = float(p.get("radius", DEFAULT_RADIUS))
        # Carried through to the UI so a group's numbers can be traced back to
        # the literature they came from.
        group["profile_label"] = p.get("label", "")
        group["sources"] = list(p.get("sources", []))
    else:
        group["desired_speed"] = float(group.get("desired_speed", DEFAULT_SPEED))
        group["tau"]    = float(group.get("tau", DEFAULT_TAU))
        group["radius"] = float(group.get("radius", DEFAULT_RADIUS))

    group["pre_median"] = float(pre.get("median_s", DEFAULT_PRE_MEDIAN)) * factor
    group["pre_sigma"]  = float(pre.get("sigma", DEFAULT_PRE_SIGMA))
    return group
