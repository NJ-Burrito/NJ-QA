"""The token budget a service runs under, in thousands of fresh tokens: stdlib, read-only.

Order (docs/BUDGET-CONTRACT.md): the work's own entry in settings.local.json budget.per_task, else budget.default, else the built-in 3000/4000
(3.0M warn / 4.0M stop, per ticket). The Settings page writes the block through the bridge (mcp/lib/userdata.mjs); this module only reads it and applies the
same validation, so a hand-edited bad entry is ignored instead of half-used. Keep the two in step.
"""
import json, os, pathlib, re

BUILTIN = (3000, 4000)   # the budget is per ticket, 4M by default; warn at 75% of it
STOP_MIN, STOP_MAX = 100, 20000


def problem(warn, stop):
    """None when (warn, stop) is valid: integers (not bool), 1 <= warn < stop, stop 100..20000; else why not."""
    for v in (warn, stop):
        if isinstance(v, bool) or not isinstance(v, int):
            return "warn_k and stop_k must be whole numbers (thousands of tokens)"
    if not STOP_MIN <= stop <= STOP_MAX:
        return f"stop_k must be {STOP_MIN} to {STOP_MAX}"
    if warn < 1 or warn >= stop:
        return "warn_k must be at least 1 and below stop_k"
    return None


def _pair(p):
    if isinstance(p, dict) and problem(p.get("warn_k"), p.get("stop_k")) is None:
        return int(p["warn_k"]), int(p["stop_k"])
    return None


def safe_id(key):
    """Same rule as mcp/lib/paths.mjs safeId (disallowed characters become _); None for an id that rule refuses."""
    s = re.sub(r"[^A-Za-z0-9._-]", "_", str(key if key is not None else ""))
    return None if not s or s.startswith(".") or len(s) > 200 else s


def _block(data):
    if not data:
        return {}
    try:
        o = json.loads((pathlib.Path(data) / "settings.local.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return {}
    b = o.get("budget") if isinstance(o, dict) else None
    return b if isinstance(b, dict) else {}


def effective(data, key=None):
    """-> {"warn_k", "stop_k", "source": "task" | "default" | "built-in"} for the work `key` under the DATA folder `data` (None = built-in)."""
    b = _block(data)
    per = b.get("per_task") if isinstance(b.get("per_task"), dict) else {}
    sid = safe_id(key) if key is not None else None
    t = _pair(per.get(sid)) if sid and sid not in ("__proto__", "constructor", "prototype") else None
    if t:
        return {"warn_k": t[0], "stop_k": t[1], "source": "task"}
    d = _pair(b.get("default"))
    if d:
        return {"warn_k": d[0], "stop_k": d[1], "source": "default"}
    return {"warn_k": BUILTIN[0], "stop_k": BUILTIN[1], "source": "built-in"}


def state_of(fresh_k, eff):
    """ok | warn | stop for `fresh_k` thousand fresh tokens against an effective budget."""
    return "stop" if fresh_k >= eff["stop_k"] else "warn" if fresh_k >= eff["warn_k"] else "ok"


def millions(k):
    """2500 -> '2.5M', 4000 -> '4.0M', 4500 -> '4.5M', 800 -> '800k'."""
    return f"{k / 1000:.1f}M" if k >= 1000 else f"{k}k"


def data_dir(run=None):
    """The DATA folder of a run or service folder (.../runs/<run>[/<work>]); else NJQA_DATA; else None."""
    if run is not None:
        r = pathlib.Path(run).resolve()
        if r.parent.parent.name == "runs":
            return r.parent.parent.parent
        if r.parent.name == "runs":
            return r.parent.parent
    e = os.environ.get("NJQA_DATA")
    return pathlib.Path(e) if e else None
