"""The service estimate. Stdlib only.

A RANGE, never one number: best (nothing goes wrong), likely (the expected rework and waits), worst (the full rework, every agent to
the end of its time, the automator continued after the testers, every wait on the owner at its longest). `finish_at` and `tokens_k` stay
the likely values, so old readers keep working.

Time, in the order the crew works:
  preflight (serial, one tester files the first request)
  -> the main round: every route and scavenger in parallel; the automator (Sani) runs beside it from here, one session per route
  -> rework: expected = the learned chance of a wall × the learned share of the longest lane; certain once the main round hit one
  -> the route judges, one per route in parallel: the slowest route
  -> the leader's review.
  Waits on the owner (OTPs, a budget or other decision) are their own item. The scribe runs after the owner decides: in the tokens, and shown
  apart in time (`after_decision_min`), never in the finish.
Tokens: per role, from the same work counts; the leader and the Monitor by the minute.
Calibration: per phase and per role, the median actual/raw of the last WINDOW closed services that measured that term, used only from
MIN_SAMPLES on (wall chance and rework share are learned the same way). The likely time is never below the critical path (best).
Re-estimate: at every round start and round end, from what has actually happened (`reestimate`), with one plain line saying why it moved.
"""
import datetime as dt
import json
import math
from needs import open_needs
from leases import LEASE_GRACE_MIN

LEASE_FLOOR, LEASE_CEIL = 15, 45  # a lease is one lane's time x 1.25, between these (minutes); nj_qa_parts/estimate.py reads them from here

SEEDS = {
    "min": {"setup": 5, "file": 6, "desk": 3, "note": 2, "output": 3, "otp": 4, "case": 1.2, "review_base": 10, "review_note": 1.5,
            "rework_share": 0.6, "wall_rate": 0.6, "judge_base": 3, "judge_note": 1, "scribe_base": 5, "scribe_note": 1,
            "sani_build": 25, "sani_file": 3, "sani_desk": 1.5, "relaunch": 3, "relaunch_worst": 15,
            "otp_wait": 3, "otp_wait_worst": 15, "decision_wait": 10, "decision_wait_worst": 30},
    "k": {"leader": 250, "leader_note": 30, "leader_lane": 40, "route": 100, "scav": 80, "harvest": 120, "monitor_min": 3.2,
          "file": 15, "desk": 10, "note": 8, "output": 10, "case": 5, "judge": 50, "judge_note": 10, "scribe": 80, "scribe_note": 10,
          "automator": 150, "automator_route": 40, "data": 60},
}
PHASES = ("pre", "main", "rework", "judge", "review")
MODEL = {"leader": "opus", "tester": "sonnet", "judge": "sonnet", "scribe": "sonnet", "automator": "sonnet",
         "scavenger": "haiku", "harvester": "haiku", "monitor": "haiku", "data": "haiku"}
MIN_SAMPLES, WINDOW = 3, 8  # a term is learned only from 3 closed services that measured it, over the last 8
SHRINK = 2  # pseudo-samples at factor 1.0: how cautiously a new tool type's first runs move its estimate
SANE_PHASE, SANE_RUN = 180, 600  # minutes: a measured phase or run above these crossed an idle night, not work
MAX_SHARE = 1.5  # a rework round is one round of leases: never more than 1.5x the longest lane
IDLE_GAP = 30  # minutes with no lease open and no ledger event beyond this are idle, not work (overnight, owner away)
NOT_WORKERS = ("leader", "monitor")

WHY = {  # plain words for the owner: no lease, wave, lane, calibration
    "decision": ("ينتظر قرارك", "waiting for your decision"),
    "rework": ("بعض الفحوص اصطدمت بعائق في النظام وتُعاد", "some checks hit a block on the system and are being redone"),
    "automation": ("بناء الاختبار الآلي يحتاج جلسة أخرى", "the automated test needs another session"),
    "slower": ("العمل الجاري يأخذ وقتاً أطول من المتوقع", "the work in progress is taking longer than planned"),
    "faster": ("العمل يسير أسرع من المتوقع", "the work is going faster than planned"),
    "tokens": ("الاستهلاك أعلى من المتوقع", "the spend is higher than planned"),
}


def _med(xs):
    xs = sorted(xs)
    return (xs[(len(xs) - 1) // 2] + xs[len(xs) // 2]) / 2 if xs else None


# ---------------------------------------------------------------- rates and calibration
def load_rates(path, read_json, preset=None):
    """Seeds, overridden by estimate-rates.json `rates`, plus `factors` learned from its v2 history (1.0 below MIN_SAMPLES).
    preset: learn only from runs of the same preset.
    one project's rework history priced a desktop tool's rework at 764 min (actual 33) and its total at 25.8M (actual 7.9M)."""
    r = read_json(path, {}) or {}
    out = {g: {**SEEDS[g], **((r.get("rates") or {}).get(g) or {})} for g in SEEDS}
    rows = {}
    for h in r.get("history") or []:  # one row per service and run
        if h.get("v") == 2 and (preset is None or (h.get("preset") or "demo-portal") == preset):
            rows[(h.get("run"), h.get("service"))] = h
    # a row whose clock ran through the night is no sample («rework» 551-850 min, «actual» 852-868 min, which then priced
    # every later rework at 7-13x the longest lane): drop a phase longer than SANE_PHASE and a run longer than SANE_RUN
    # and a negative run
    sane = lambda h: 0 <= (h.get("actual_min") or 0) <= SANE_RUN and all((v or [None, None])[1] is None or v[1] <= SANE_PHASE
                                                                      for v in (h.get("phases") or {}).values())
    rows = [h for h in rows.values() if sane(h)][-WINDOW:]
    f, n = {}, {}
    for kind, terms in (("phases", ("pre", "main", "judge", "review", "automator")), ("roles_k", tuple(MODEL))):
        for term in terms:
            s = [a / p for p, a in ((h.get(kind) or {}).get(term) or (None, None) for h in rows) if p and a is not None and a > 0]
            n[term] = len(s)
            # dynamic per tool type: the factor scales the WORKLOAD formula of this preset and is learned from its
            # first run on, shrunk toward 1 while samples are few (1 run = 1/3 of the way, 3 runs = 3/5 ...), clamped 0.33-3
            med = _med(s)
            f[term] = round(min(3.0, max(0.33, 1 + (med - 1) * len(s) / (len(s) + SHRINK))), 2) if s else 1.0
    # the rework round is learned as two numbers: how often a service needs one, and how long it is against the longest lane
    rw = [h["phases"]["rework"][1] for h in rows if (h.get("phases") or {}).get("rework") and h["phases"]["rework"][1] is not None]
    if len(rw) >= MIN_SAMPLES:
        out["min"]["wall_rate"] = round(sum(1 for x in rw if x > 0) / len(rw), 2)
        sh = [min(MAX_SHARE, h["phases"]["rework"][1] / h["longest"]) for h in rows if h.get("longest") and ((h.get("phases") or {}).get("rework") or [0, 0])[1]]
        if len(sh) >= MIN_SAMPLES:
            out["min"]["rework_share"] = round(_med(sh), 2)
    n["rework"] = len(rw)
    out["factors"], out["samples"] = f, n
    return out


# ---------------------------------------------------------------- the plan's price
def lane_minutes(w, notes, m):
    return (w.get("files", 0) * m["file"] + w.get("desks", 0) * m["desk"] + notes * m["note"]
            + w.get("outputs", 0) * m["output"] + w.get("otps", 0) * m["otp"]
            + w.get("cases", 0) * m.get("case", SEEDS["min"]["case"]))  # NJ-QA 2 generic routes count cases


def compute(plan, lanes_in, R, automator=False, stop_k=None, fast=False, leaderless=False):
    """Price THIS plan. lanes_in = {lane id: (work, notes)} (routes and scavengers). -> the estimate body (minutes from now).
    fast: no harvester and no Amin; leaderless: no leader either, the director's review of each note counts instead. Judges stay, the critical path is the same."""
    m, k, F = R["min"], R["k"], R["factors"]
    routes = {r["id"] for r in plan.get("routes", [])}
    notes = plan.get("notes", [])
    per_route = {r: sum(1 for x in notes if x.get("route") == r) for r in routes}
    pf = {} if fast else (plan.get("preflight") or {})  # fast has no preflight stage: Faddi files his own route request
    lanes = {i: round(m["setup"] + lane_minutes(w, n, m)) for i, (w, n) in lanes_in.items()}
    lease = lambda x: min(LEASE_CEIL, max(LEASE_FLOOR, round(x * 1.25)))
    longest = max(lanes.values(), default=0)
    crit = max(lanes, key=lanes.get) if lanes else "-"
    raw = {"pre": m["setup"] + lane_minutes(pf, 0, m) if pf else 0, "main": longest,
           "rework": min(min(m["rework_share"], MAX_SHARE) * longest, LEASE_CEIL),  # one rework round = one lease at most
           "judge": (m["judge_base"] + m["judge_note"] * max(per_route.values(), default=0)) if routes else 0,
           "review": m["review_base"] + len(notes) * m["review_note"]}
    p = m["wall_rate"]
    sani = 0
    if automator:
        # one Sani per route, all in parallel: the longest route sets the time, not the sum
        sani = m["sani_build"] + max([m["sani_file"] * r.get("work", {}).get("files", 0) + m["sani_desk"] * r.get("work", {}).get("desks", 0)
                                      for r in plan.get("routes", [])] or [0])
    cal = {x: raw[x] * F.get(x, 1.0) for x in ("pre", "main", "judge", "review")}
    sani_l = sani * F.get("automator", 1.0)
    sani_w = sani * max(1.25, F.get("automator", 1.0))
    otps = sum(r.get("work", {}).get("otps", 0) for r in plan.get("routes", [])) + pf.get("otps", 0)
    # the critical path, each phase at its own learned rate; no factor ever scales the whole sum
    best = max(cal["pre"] + cal["main"], sani * F.get("automator", 1.0)) + cal["judge"] + cal["review"]
    likely_work = max(cal["pre"] + cal["main"] + p * raw["rework"], sani_l) + cal["judge"] + cal["review"]
    pre_w = max(lease(raw["pre"]), cal["pre"]) if raw["pre"] else 0
    path_w = pre_w + (max(lease(raw["main"]), cal["main"]) + lease(raw["rework"]) if raw["main"] else 0)
    sani_path_w = pre_w + sani_w if sani else 0  # one session per route by design: no relaunch in the plan (remaining() still prices one after a lease)
    worst_work = max(path_w, sani_path_w) + 1.5 * max(cal["judge"], raw["judge"]) + 1.5 * max(cal["review"], raw["review"])

    # tokens per role (k): (best, likely, worst), raw from the work counts, then the role's learned factor
    walk = lambda w, n: k["file"] * w.get("files", 0) + k["desk"] * w.get("desks", 0) + k["note"] * n + k["output"] * w.get("outputs", 0) + k.get("case", SEEDS["k"]["case"]) * w.get("cases", 0)
    test_main = sum(k["route"] + walk(w, n) for i, (w, n) in lanes_in.items() if i in routes)
    scav_main = sum(k["scav"] + walk(w, 0) for i, (w, n) in lanes_in.items() if i not in routes)
    pre_k = (k["route"] + walk(pf, 0)) if pf else 0
    sh = min(1.0, raw["rework"] / max(longest, 1))  # the rework round redoes at most the whole main round's work
    tri = lambda base, extra: (base, base + p * extra, base + extra)
    raw_roles = {"tester": tri(pre_k + test_main, test_main * sh), "scavenger": tri(scav_main, scav_main * sh),
                 "harvester": tri(0 if fast else 2 * k["harvest"], 0 if fast else k["harvest"]),
                 "judge": tri(sum(k["judge"] + k["judge_note"] * n for n in per_route.values()), 0),  # one judge per route
                 "scribe": tri((k["scribe"] + k["scribe_note"] * len(notes)) if routes else 0, 0)}
    if automator:
        a = (k["automator"] + k["automator_route"]) * max(1, len(routes))  # one Sani per route, each with its own start-up
        raw_roles["automator"] = (a, a, a * 1.25)
    if len(routes) >= 2 and not fast:
        raw_roles["data"] = tri(k["data"], 0)
    lead = k["leader_note"] * len(notes) if leaderless else k["leader"] + k["leader_note"] * len(notes) + k["leader_lane"] * len(lanes)
    wait_l, wait_w = otps * m["otp_wait"], otps * m["otp_wait_worst"]
    for _ in range(2):  # the leader and the Monitor bill by the minute, and the minutes include the waits
        bmin, lmin, wmin = best, max(best, likely_work) + wait_l, max(best, likely_work, worst_work) + wait_w
        raw_roles["leader"] = (lead * bmin / max(lmin, 1), lead, lead * wmin / max(lmin, 1))
        raw_roles["monitor"] = tuple(k["monitor_min"] * x for x in (bmin, lmin, wmin))
        roles = {r: (v[0] * F.get(r, 1.0), v[1] * F.get(r, 1.0), v[2] * max(1.0, F.get(r, 1.0))) for r, v in raw_roles.items()}
        wait_l = otps * m["otp_wait"] + (m["decision_wait"] if stop_k and sum(v[1] for v in roles.values()) > stop_k else 0)
        wait_w = otps * m["otp_wait_worst"] + (m["decision_wait_worst"] if stop_k and sum(v[2] for v in roles.values()) > stop_k else 0)
    likely = max(best, likely_work) + wait_l
    worst = max(likely, worst_work + wait_w)
    tok = [{mm: round(sum(v[i] for r, v in roles.items() if MODEL[r] == mm)) for mm in ("opus", "sonnet", "haiku")} for i in range(3)]
    for t in tok:
        t["total"] = t["opus"] + t["sonnet"] + t["haiku"]
    learned = ", ".join(f"{x} ×{v}" for x, v in F.items() if v != 1.0) or "none yet"
    basis = (f"preflight {round(raw['pre'])} + main round {crit} {longest} + rework {round(p * raw['rework'])} (chance {p}; {round(raw['rework'])} if it happens)"
             f" + route judges {round(raw['judge'])} + review {round(raw['review'])}" + (f"; automator {round(sani)}" if sani else "")
             + ("; fast: no harvest, no scavengers" + (", the director leads" if leaderless else "") if fast else "")
             + f"; waits on the owner {round(wait_l)}-{round(wait_w)}; learned: {learned}; lanes " + ", ".join(f"{i} {v}" for i, v in lanes.items()))
    return {"minutes": round(likely), "range_min": {"best": round(best), "likely": round(likely), "worst": round(worst)},
            "tokens_k": tok[1], "tokens_range_k": {"best": tok[0]["total"], "likely": tok[1]["total"], "worst": tok[2]["total"]},
            "worst_tokens_k": tok[2], "roles_k": {r: round(v[1]) for r, v in roles.items()},
            "roles_bw_k": {r: [round(v[0]), round(v[2])] for r, v in roles.items()},
            "work_min": round(cal["pre"] + cal["main"] + p * raw["rework"], 1), "sani_min": round(sani_l, 1),
            "waits_min": {"likely": round(wait_l), "worst": round(wait_w), "otps": otps},
            "after_decision_min": round(m["scribe_base"] + m["scribe_note"] * len(notes)) if routes else 0,
            "raw": {"phases": {x: round(raw[x], 1) for x in PHASES}, "automator": round(sani, 1), "longest": longest,
                    "roles_k": {r: round(v[1]) for r, v in raw_roles.items()}},
            "lanes": lanes, "crit": crit, "basis": basis}


# ---------------------------------------------------------------- what has happened so far
def progress(events, plan, now, T):
    """Read the ledger: where the service is. T = iso -> datetime."""
    closed, opened = [], {}
    for e in events:
        if e.get("ev") == "lease-start":
            opened[e["agent"]] = e
        elif e.get("ev") == "lease-end" and e.get("agent") in opened:
            s = opened.pop(e["agent"])
            closed.append((s, e))
    waves = [T(e["at"]) for e in events if e.get("ev") == "wave-start"]
    pre_ev = next((e for e in events if e.get("ev") == "preflight" and e.get("status") == "pass"), None)
    has_pre = bool(plan.get("preflight")) and not plan["preflight"].get("form_only")  # a card-only plan files nothing, so no preflight is awaited
    first = next((T(e["at"]) for e in events if e.get("ev") == "lease-start" and e.get("role") not in NOT_WORKERS), None)  # a leaderless ⚡ run logs no wave
    pre_done = T(pre_ev["at"]) if pre_ev else (None if has_pre else (waves[0] if waves else first))
    tol = dt.timedelta(minutes=2)
    main = next((w for w in waves if pre_done and w >= pre_done - tol), None) or (first if not has_pre and not waves else None)
    rework = next((w for w in waves if main and w > main + tol), None)
    workers = lambda xs: [x for x in xs if x.get("role") not in NOT_WORKERS]
    in_main = lambda s: main and T(s["at"]) >= main - tol and (not rework or T(s["at"]) < rework - tol)
    main_bad = any(in_main(s) and (e.get("status") != "done" or e.get("no_progress")) for s, e in closed if s.get("role") not in NOT_WORKERS)
    auto = [(T(s["at"]), T(e["at"]), e.get("status")) for s, e in closed if s.get("role") == "automator"]
    auto_open = [T(s["at"]) for s in opened.values() if s.get("role") == "automator"]
    auto_used = sum((b - a).total_seconds() / 60 for a, b, _ in auto) + sum((now - a).total_seconds() / 60 for a in auto_open)
    return {"pre_done": pre_done, "first_wave": waves[0] if waves else None, "main": main, "rework": rework, "main_bad": main_bad,
            "open": workers(list(opened.values())), "auto_used": auto_used, "auto_open": bool(auto_open),
            "auto_done": any(st == "done" for *_, st in auto), "lead": next((T(e["at"]) for e in events if e.get("ev") == "lease-start" and e.get("role") == "leader"), None)}


def remaining(body, prog, now, T, lanes, R, needs=0):
    """Minutes left from `now`: (best, likely, worst, cause). Only what is still to run counts."""
    m = R["min"]
    raw, F = body["raw"]["phases"], R["factors"]
    mins = lambda a, b: (b - a).total_seconds() / 60
    p = 1.0 if prog["main_bad"] or prog["rework"] else m["wall_rate"]
    cm = raw["main"] * F.get("main", 1)

    def open_left(scale):  # agents at work now: their lane's expected end (never past their own deadline), or their deadline (worst)
        l = w = 0
        for s in prog["open"]:
            if s.get("role") == "automator":
                continue
            el = mins(T(s["at"]), now)
            due = mins(now, T(s["deadline"])) if s.get("deadline") else 0
            lane = lanes.get(s.get("route")) or lanes.get(s.get("agent"))
            exp = (lane * scale - el) if lane else due / 2
            l, w = max(l, min(max(exp, 2), max(due, 2))), max(w, due, 2)
        return l, w
    if not prog["pre_done"]:
        el = mins(prog["first_wave"], now) if prog["first_wave"] else 0
        a = (max(raw["pre"] * F.get("pre", 1) - el, 2), max(raw["pre"] * 1.5 - el, 5))
        rest = [(cm, cm, max(raw["main"] * 1.25, cm)), (0, p * raw["rework"], raw["rework"] * 1.25)]
    elif not prog["main"]:
        a = (0, 0)
        rest = [(cm, cm, max(raw["main"] * 1.25, cm)), (0, p * raw["rework"], raw["rework"] * 1.25)]
    elif not prog["rework"]:
        a = open_left(F.get("main", 1))
        rest = [(raw["rework"] if p == 1 else 0, p * raw["rework"], raw["rework"] * 1.25)]
    else:
        a = open_left(m["rework_share"])
        rest = []
    path_b = a[0] + sum(x[0] for x in rest)
    path_l = a[0] + sum(x[1] for x in rest)
    path_w = a[1] + sum(x[2] for x in rest)
    sani = body["raw"].get("automator") or 0
    s_l = s_w = 0
    if sani and not prog["auto_done"]:
        left = max(sani * F.get("automator", 1) - prog["auto_used"], 0)
        s_l = left + (0 if prog["auto_open"] else m["relaunch"]) + max(0, math.ceil(left / LEASE_CEIL) - 1) * m["relaunch"]
        s_w = max(sani * 1.25 - prog["auto_used"], 5) + (0 if prog["auto_open"] else m["relaunch_worst"])
        s_w += max(0, math.ceil(s_w / LEASE_CEIL) - 1) * m["relaunch_worst"]
        if not prog["auto_open"] and left > 0:  # in practice the next session starts after the testers
            s_w = path_w + s_w
    tail_l = raw["judge"] * F.get("judge", 1) + raw["review"] * F.get("review", 1)
    tail_w = 1.5 * max(raw["judge"], raw["judge"] * F.get("judge", 1)) + 1.5 * max(raw["review"], raw["review"] * F.get("review", 1))
    wl = body["waits_min"]["likely"] if not prog["main"] else 0
    ww = body["waits_min"]["worst"] if not prog["main"] else 0
    wl, ww = wl + needs * m["decision_wait"], ww + needs * m["decision_wait_worst"]
    best = max(path_b, s_l if sani else 0) + tail_l
    likely = max(best, max(path_l, s_l) + tail_l + wl)
    worst = max(likely, max(path_w, s_w) + tail_w + ww)
    cause = ("decision" if needs else "rework" if p == 1 and (prog["main_bad"] or prog["rework"]) else
             "automation" if s_l > path_l else None)
    return best, likely, worst, cause, path_l, s_l


# ---------------------------------------------------------------- close-out measurement
def _busy(iv):
    """Minutes covered by the union of (start, end) intervals: two agents at once count once, a gap between batches counts not at all."""
    tot, cur = 0.0, None
    for a, b in sorted(iv):
        if cur and a <= cur[1]:
            cur[1] = max(cur[1], b)
            continue
        if cur:
            tot += (cur[1] - cur[0]).total_seconds()
        cur = [a, b]
    if cur:
        tot += (cur[1] - cur[0]).total_seconds()
    return round(tot / 60, 1)


def idle_minutes(events, T, lo, hi):
    """Minutes in [lo, hi] that were idle: stretches longer than IDLE_GAP with no worker lease open and no ledger event (the night, the
    owner away). Only the part beyond IDLE_GAP is idle; a short think between rounds is work."""
    marks, open_ = [], {}
    for e in events:
        t = T(e["at"])
        if e.get("ev") == "lease-start" and e.get("role") not in NOT_WORKERS:
            open_[e["agent"]] = t
        elif e.get("ev") == "lease-end":
            open_.pop(e.get("agent"), None)
        marks.append((t, bool(open_)))
    idle, prev = 0.0, (lo, False)
    for t, busy in marks + [(hi, False)]:
        if lo <= t <= hi:
            gap = (t - prev[0]).total_seconds() / 60
            if not prev[1] and gap > IDLE_GAP:
                idle += gap - IDLE_GAP
            prev = (t, busy)
    return round(idle, 1)


def measure(events, T, review_at=None):
    """Actual WORK minutes per phase from the ledger (None when the phase cannot be told apart), for calibration. rework of the math, after the Business-Wrap run and the overnight runs:
      - a phase is the busy time of its leases (union of intervals, each cut at its deadline + 2 min), never first-start to last-end,
        so a night, an owner away or a gap between two batches is not work;
      - a wave is rework only when it re-opens a lane (route) that already ran; a second batch of new lanes is still the main round;
      - the leader's review is the time after the last worker and outside the judges, minus idle stretches."""
    if not events:
        return {}
    closed, opened = [], {}
    for e in events:
        if e.get("ev") == "lease-start":
            opened[e["agent"]] = e
        elif e.get("ev") == "lease-end" and e.get("agent") in opened:
            closed.append((opened.pop(e["agent"]), e))
    slack = dt.timedelta(minutes=LEASE_GRACE_MIN)

    def iv(s, e):
        a, b = T(s["at"]), T(e["at"])
        if s.get("deadline"):
            b = min(b, T(s["deadline"]) + slack)
        return a, max(a, b)
    worker = lambda s: s.get("role") not in NOT_WORKERS + ("judge", "scribe", "automator")
    out = {}
    pre = [iv(s, e) for s, e in closed if s.get("preflight")]
    out["pre"] = _busy(pre) if pre else None
    seen, main, rework = set(), [], []
    for s, e in sorted(((s, e) for s, e in closed if worker(s) and not s.get("preflight")), key=lambda x: T(x[0]["at"])):
        lane = s.get("route") or s.get("agent")
        again = lane in seen  # this lane already ran once: a second agent on it is rework, a new lane in a later batch is main
        if again:
            rework.append(iv(s, e))
        else:
            main.append(iv(s, e))
        seen.add(lane)
    out["main"] = _busy(main) if main else None
    out["rework"] = _busy(rework) if rework else (0 if main else None)
    judges = [iv(s, e) for s, e in closed if s.get("role") == "judge"]
    out["judge"] = _busy(judges) if judges else None
    auto = [iv(s, e) for s, e in closed if s.get("role") == "automator"]
    out["automator"] = _busy(auto) if auto else None
    last = max([b for _, b in main + rework], default=None)
    if review_at and last and review_at > last:
        jud_after = _busy([(max(a, last), b) for a, b in judges if b > last])
        r = (review_at - last).total_seconds() / 60 - jud_after - idle_minutes(events, T, last, review_at)
        out["review"] = round(max(r, 0), 1)
    else:
        out["review"] = None
    return out


# ---------------------------------------------------------------- the nj_qa.py side (nj = the nj_qa module, as qa_crew takes it)
def _inputs(run, nj, plan):
    R = load_rates(nj.rates_file(run), nj.read_json, nj.preset_of(run).get("id", "demo-portal"))
    try:
        auto = bool(nj.qa_crew.ondemand_state(run).get("automator", {}).get("on"))
    except Exception:
        auto = False
    try:
        stop = nj.budget_of(run)["stop_k"]
    except Exception:
        stop = None
    fast = nj.mode_of(run) == "fast"
    return R, compute(plan, nj.lanes_of(run, plan), R, automator=auto, stop_k=stop,
                      fast=fast, leaderless=fast and nj.fast_check(run)[0]), stop


def _doc(nj, base, by, body, start, b, l, w, stop, extra=None):
    at = lambda x: (start + dt.timedelta(minutes=x)).isoformat(timespec="seconds")
    e = {**(base or {}), "v": 2, "at": nj.now().isoformat(timespec="seconds"), "by": by, "finish_at": at(l), "minutes": round(l),
         "range": {"best_at": at(b), "likely_at": at(l), "worst_at": at(w)},
         "tokens_k": body["tokens_k"], "tokens_range_k": body["tokens_range_k"],
         "waits_min": body["waits_min"], "after_decision_min": body["after_decision_min"], "basis": body["basis"]}
    if stop:
        e["budget"] = {"stop_k": stop, "likely_over": body["tokens_range_k"]["likely"] > stop, "worst_over": body["tokens_range_k"]["worst"] > stop}
    e.update(extra or {})
    return e


def plan_estimate(run, nj, plan, by="leader"):
    """plan-check / estimate: price the plan from now; keeps a snapshot (`plan`) that calibration compares the actual against."""
    R, body, stop = _inputs(run, nj, plan)
    r = body["range_min"]
    e = _doc(nj, None, by, body, nj.now(), r["best"], r["likely"], r["worst"], stop,
             {"plan": {"at": nj.now().isoformat(timespec="seconds"), "minutes": r["likely"], "range_min": r, "raw": body["raw"],
                       "tokens_range_k": body["tokens_range_k"]}})
    nj.write_json(run / "estimate.json", e)
    nj.log(run, ev="estimate", by=by, finish_at=e["finish_at"], total_k=e["tokens_k"]["total"], minutes=e["minutes"],
           worst_at=e["range"]["worst_at"], worst_k=e["tokens_range_k"]["worst"])
    return e


def _spent(run, nj, prog, R, now):
    """Fresh tokens spent so far per model (k). The meter (tokens.py) does not see every role yet: a leader or Monitor it does not
    show is added at its per-minute rate (inferred, said in the basis)."""
    s = ((nj.read_json(run.parent / "tokens.json", {}) or {}).get("services") or {}).get(run.name) or {}
    roles = s.get("roles") or {}
    spent = {m: sum((v.get(m) or {}).get("fresh", 0) for v in roles.values()) / 1000 for m in ("opus", "sonnet", "haiku")}
    added = []
    el = (now - prog["lead"]).total_seconds() / 60 if prog["lead"] else 0
    if el > 0 and "leader" not in roles:
        spent["opus"] += el * LEADER_K_MIN
        added.append("leader")
    if el > 0 and "monitor" not in roles:
        spent["haiku"] += el * R["k"]["monitor_min"]
        added.append("monitor")
    return spent, added


LEADER_K_MIN = 9  # the leader's fresh tokens per minute when the meter misses it: 1065k over ~2 h on, 548-1100k over 42-101 min before (inferred)


def reestimate(run, nj, event="refresh"):
    """At a round start or end: from what has happened, re-price only what is left. Returns the new estimate, or None."""
    plan = nj.read_json(run / "plan.json", None)
    old = nj.read_json(run / "estimate.json", None)
    if not plan or not old or not old.get("finish_at") or not (plan.get("routes") or plan.get("scavengers")):
        return None
    R, body, stop = _inputs(run, nj, plan)
    now = nj.now()
    T = lambda s: dt.datetime.fromisoformat(str(s).replace("Z", "+00:00")).replace(tzinfo=None)
    events = [e for e in nj.load_events(run) if e.get("at")]
    if any(e.get("ev") in ("review-ready", "review-blocked") for e in events):
        return None
    prog = progress(events, {k: v for k, v in plan.items() if k != "preflight"} if nj.mode_of(run) == "fast" else plan, now, T)  # fast has no preflight
    needs = len(open_needs(run))
    b, l, w, cause, crew_left, auto_left = remaining(body, prog, now, T, body["lanes"], R, needs)
    # tokens: what was spent + what is left of each role's work (the crew by its work left, the automator by his, the leader and the
    # Monitor by the minute, the judges and the scribe in full: they come after)
    spent, added = _spent(run, nj, prog, R, now)
    plan_min = max(body["range_min"]["likely"], 1)
    crew = min(1.0, crew_left / max(body["work_min"], 1))
    auto = min(1.0, auto_left / max(body["sani_min"], 1))
    share = lambda r, x: (min(1.0, x / plan_min) if r in ("leader", "monitor") else auto if r == "automator" else 1.0 if r in ("judge", "scribe")
                          else (0.0 if prog["main"] else 1.0) if r == "data" else crew)
    tok = {}
    for i, (key, x) in enumerate((("best", b), ("likely", l), ("worst", w))):
        per = {r: (body["roles_bw_k"][r][0], body["roles_k"][r], body["roles_bw_k"][r][1])[i] for r in body["roles_k"]}
        t = {m: round(spent[m] + sum(v * share(r, x) for r, v in per.items() if MODEL[r] == m)) for m in ("opus", "sonnet", "haiku")}
        t["total"] = t["opus"] + t["sonnet"] + t["haiku"]
        tok[key] = t
    body = {**body, "tokens_k": tok["likely"], "tokens_range_k": {k_: v["total"] for k_, v in tok.items()}}
    old_l = T(old["finish_at"])
    new_l = now + dt.timedelta(minutes=l)
    moved = abs((new_l - old_l).total_seconds()) >= 5 * 60
    tok_up = tok["likely"]["total"] > ((old.get("tokens_k") or {}).get("total") or 0) * 1.1
    why = cause if (cause and new_l > old_l) else ("slower" if new_l > old_l else "faster")
    keep = {k_: old[k_] for k_ in ("plan", "orig") if k_ in old}
    if (moved or tok_up) and "orig" not in keep:
        keep["orig"] = {"finish_at": old["finish_at"], "tokens_k": old.get("tokens_k")}
    extra = {"refreshed_at": now.isoformat(timespec="seconds"), "refreshed_by": f"re-estimate ({event})"}
    if moved or tok_up:
        words = ([WHY[why]] if moved else []) + ([WHY["tokens"]] if tok_up else [])
        extra["why"] = {"ar": "، و".join(x[0] for x in words), "en": "; ".join(x[1] for x in words)}
        extra["why_at"] = extra["refreshed_at"]
    elif old.get("why"):
        extra.update({"why": old["why"], "why_at": old.get("why_at")})
    e = _doc(nj, keep, old.get("by", "leader"), body, now, b, l, w, stop, extra)
    e["basis"] = (f"re-estimated at {event}: {round(l)} min left (best {round(b)}, worst {round(w)}); spent so far "
                  f"{round(sum(spent.values()))}k" + (f" (~{'/'.join(added)} not metered yet: added by the minute, inferred)" if added else "")
                  + "; plan: " + body["basis"])
    nj.write_json(run / "estimate.json", e)
    if moved or tok_up:
        nj.log(run, ev="estimate", by="re-estimate", finish_at=e["finish_at"], total_k=e["tokens_k"]["total"], worst_at=e["range"]["worst_at"],
               worst_k=e["tokens_range_k"]["worst"], why=why)
    return e


def workload_of(plan):
    """The load the plan carries, as calibration rows record it, so the load-to-actual relationship can be read per tool type."""
    lanes = (plan.get("routes") or []) + (plan.get("scavengers") or [])
    w = lambda k: sum((x.get("work") or {}).get(k, 0) for x in lanes)
    return {"routes": len(plan.get("routes") or []), "scavengers": len(plan.get("scavengers") or []), "items": len(plan.get("notes") or []),
            "cases": w("cases"), "files": w("files"), "desks": w("desks"), "outputs": w("outputs"), "otps": w("otps")}


def correlation(rows):
    """Per preset: the runs, their load and predicted vs actual, and the per-unit actuals (min and k per item/case). Read by `nj_qa.py
    estimate-report`; the numbers behind the learned factors, so a person can see why an estimate for a tool type is what it is."""
    out = {}
    for h in rows:
        if h.get("v") != 2:
            continue
        p = h.get("preset") or "demo-portal"
        wl = h.get("workload") or {}
        units = (wl.get("cases") or 0) + (wl.get("items") or 0) or None
        out.setdefault(p, []).append({"run": h.get("run"), "service": h.get("service"), "units": units, "lanes": (wl.get("routes") or 0) + (wl.get("scavengers") or 0) or None,
                                      "pred_min": h.get("predicted_min"), "act_min": h.get("actual_min"), "pred_k": h.get("predicted_k"), "act_k": h.get("actual_k"),
                                      "min_per_unit": round(h["actual_min"] / units, 2) if units and h.get("actual_min") else None,
                                      "k_per_unit": round(h["actual_k"] / units, 1) if units and h.get("actual_k") else None})
    return out


def calibrate(run, nj):
    """Close-out: this service's predicted (raw, from the plan snapshot) vs actual, per phase and per role, into estimate-rates.json.
    One row per run and service (a second calibrate replaces it). Time is measured from the plan, not from the leader's start."""
    est = nj.read_json(run / "estimate.json", {}) or {}
    T = lambda s: dt.datetime.fromisoformat(str(s)).replace(tzinfo=None)
    ev = [e for e in nj.load_events(run) if e.get("at")]
    end = next((e for e in reversed(ev) if e.get("ev") in ("review-ready", "review-blocked")), None)
    first = next((e for e in ev if e.get("ev") == "estimate" and e.get("minutes")), None)
    lead = next((e for e in ev if e.get("ev") == "lease-start" and e.get("role") == "leader"), None)
    if not (lead and end and first):
        return None
    paused, p0 = 0.0, None
    for e in ev:  # the owner's pauses are his time, not the crew's
        if e.get("ev") == "hub.control" and e.get("action") == "pause":
            p0 = T(e["at"])
        if e.get("ev") == "hub.control" and e.get("action") in ("resume", "stop") and p0:
            paused += (T(e["at"]) - p0).total_seconds() / 60
            p0 = None
    # work minutes, not wall minutes: the owner's pauses and idle stretches (a night with nothing open) are not the crew's time
    actual = round((T(end["at"]) - T(first["at"])).total_seconds() / 60 - paused - idle_minutes(ev, T, T(first["at"]), T(end["at"])))
    svc = ((nj.read_json(run.parent / "tokens.json", {}) or {}).get("services") or {}).get(run.name) or {}
    fresh = (svc.get("total") or {}).get("fresh")
    plan = est.get("plan") or {}
    raw = plan.get("raw") or {}
    act = measure(ev, T, T(end["at"]))
    phases = {x: [(raw.get("phases") or {}).get(x), act.get(x)] for x in PHASES}
    phases["automator"] = [raw.get("automator") or None, act.get("automator")]
    sroles = svc.get("roles") or {}
    roles = {r: [p, round(sum(v.get("fresh", 0) for v in sroles[r].values()) / 1000) if r in sroles else None]
             for r, p in (raw.get("roles_k") or {}).items()}
    row = {"v": 2, "run": run.parent.name, "service": run.name, "preset": nj.preset_of(run).get("id", "demo-portal"), "at": nj.now().isoformat(timespec="seconds"),
           "predicted_min": first["minutes"], "actual_min": actual, "predicted_k": first.get("total_k"), "actual_k": round(fresh / 1000) if fresh else None,
           "range_min": plan.get("range_min"), "longest": raw.get("longest"), "phases": phases, "roles_k": roles,
           "workload": workload_of(nj.read_json(run / "plan.json", {}) or {}), "type": str((nj.read_json(run / "work.json", {}) or {}).get("type") or "web")}
    f = nj.rates_file(run)
    r = nj.read_json(f, {}) or {}
    r["history"] = [h for h in r.get("history") or [] if (h.get("run"), h.get("service")) != (row["run"], row["service"])] + [row]
    nj.write_json(f, r)
    return row
