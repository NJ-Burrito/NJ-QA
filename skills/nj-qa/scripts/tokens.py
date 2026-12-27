"""Real token use from a session's transcripts, per service and per model. Read-only, stdlib.

usage: python -X utf8 tokens.py SESSION_DIR [--since HH:MM] [--run RUN_DIR] [--until HH:MM] [--service KEY] [--json [--out FILE]]
--json: the machine output the hub reads (docs/ARCHITECTURE.md 3.7): per service, per role, per model {fresh, cache_read}, the
        service's state against the budget (limits: budget.py, docs/BUDGET-CONTRACT.md), and the director's own use. --out writes it to FILE atomically as well as printing it.
--service: one service only, one row per crew role, so services never mix.
--budget N: with --service, exit 3 and print STOP when the service's fresh tokens pass N thousand, WARN past half.
--budget auto: the same with the service's effective budget from Settings (see budget.py), WARN at its warn.
--run: RUN_DIR/<KEY>/raw/*.json folds each sub-task's key into its service. RUN may be the run folder, one service folder, or a run
       id (looked up under $NJQA_DATA/runs, default ~/NJ-QA-data/runs). A dated run id also ignores older records.
SESSION_DIR = ~/.claude/projects/<project>/<session id>; its <session id>.jsonl beside it is the director. The PROJECT folder
       (~/.claude/projects/<project>) works too: every session under it with sub-agents is read, and a service is told apart by
       its ticket key, so sessions that never touched the run add nothing (the Monitor was given the project folder
       and reported 0 for every service).
Counts input + output + cache creation. Cache reads are shown apart: they are far cheaper and would drown the rest.
"""
import collections
import datetime, json, os, pathlib, re, sys

import creds  # the one data-folder / roots.json resolver

KEY = re.compile(r"DEMO-\d+")  # any length: DEMO-54 was never matched and its leader was charged to the next key named

def family(model):
    for f in ("opus", "sonnet", "haiku", "fable"):
        if f in (model or ""):
            return f.capitalize()
    return "other"


def role_of(text):
    "The crew role from an agent's first message: the role file name, then the leading 'NJ-QA <role>' of a brief, then its name."
    head = text[:600]
    m = re.search(r"nj-qa-(leader|harvester|tester|scavenger|batch-monitor)", head)
    if m:
        return "Monitor" if m[1] == "batch-monitor" else m[1].capitalize()
    if re.match(r"\s*batch monitor", head, re.I):
        return "Monitor"
    m = re.match(r"\s*NJ-QA\s+(leader|harvester|tester|scav\w*)", head, re.I)
    if m:
        w = m[1].lower()
        return "Scavenger" if w.startswith("scav") else w.capitalize()
    n = re.search(r"[Yy]our name[:\s]+([\w-]+)", head) or re.match(r"\s*NJ-QA\s+([\w-]+)", head, re.I)
    name = (n[1] if n else "").lower()
    for prefix, role in (("t-", "Tester"), ("tester", "Tester"), ("scav", "Scavenger"), ("harv", "Harvester"), ("lead", "Leader"), ("mon", "Monitor")):
        if name.startswith(prefix):
            return role
    return "Leader" if re.match(r"\s*(you lead|nj-qa leader)", head, re.I) else "Other"


def role_of_meta(path):
    """The crew role from the harness's own record beside the transcript (<agent>.meta.json agentType nj-qa-<role>), or None. the brief text named no role for the leader, the Monitor, Sani and Amin, so ~1.4M of 4.1M went uncounted."""
    try:
        t = json.loads(pathlib.Path(str(path)[:-len(".jsonl")] + ".meta.json").read_text(encoding="utf-8")).get("agentType") or ""
    except (OSError, ValueError, AttributeError):
        return None
    m = re.fullmatch(r"nj-qa-([a-z-]+)", t)
    return None if not m else "Monitor" if m[1] == "batch-monitor" else m[1].capitalize()


def first_text(rec):
    c = (rec.get("message") or {}).get("content")
    if isinstance(c, str):
        return c
    return " ".join(x.get("text", "") for x in c or [] if isinstance(x, dict))


last_role = "Other"


def local_ts(ts):
    """Transcripts stamp UTC («…Z»); run dates and --since/--until are local. a run started at 00:20 (+03)
    was stamped 21:20Z on 12-16, so its dated run id dropped every record and the service read 0."""
    try:
        return datetime.datetime.fromisoformat(ts.replace("Z", "+00:00")).astimezone().isoformat()
    except ValueError:
        return ts


def read(path, since=None, until=None, since_date=None, known=()):
    """-> (service found in the first message, {model family: [fresh, cache read]}). `known`: the run's own keys and work-folder names,
    tried when the message names no DEMO-NNNN."""
    service, seen, out = None, set(), collections.defaultdict(lambda: [0, 0])
    global last_role
    with open(path, encoding="utf-8") as f:
        for i, line in enumerate(f):
            try:
                r = json.loads(line)
            except ValueError:
                continue
            if service is None and r.get("type") == "user":
                text = first_text(r)
                m = KEY.search(text)
                service = m[0] if m else next((k for _, k in sorted((text.find(k), k) for k in known if k and k in text)), "")
                last_role = role_of_meta(path) or role_of(first_text(r))
            m = r.get("message") or {}
            u = m.get("usage") if isinstance(m, dict) else None
            if not u or m.get("id") in seen:
                continue
            ts = local_ts(r.get("timestamp", ""))
            if since_date and ts[:10] < since_date:
                continue
            if since and ts[11:16] < since:
                continue
            if until and ts[11:16] >= until:
                continue
            seen.add(m.get("id"))
            t = out[family(m.get("model"))]
            t[0] += u.get("input_tokens", 0) + u.get("output_tokens", 0) + u.get("cache_creation_input_tokens", 0)
            t[1] += u.get("cache_read_input_tokens", 0)
    return service or "", out


def table(rows):
    """rows = {stage: {model: [fresh, read]}} -> markdown, models always in the same order."""
    models = ["Opus", "Sonnet", "Haiku"]
    k = lambda n: f"{n / 1000:,.0f}k"
    lines = ["| Stage | " + " | ".join(models) + " | Total | Cache reads |", "|---|" + "---:|" * (len(models) + 2)]
    tot = collections.defaultdict(lambda: [0, 0])
    for stage in sorted(rows):
        r = rows[stage]
        for m, v in r.items():
            tot[m][0] += v[0]
            tot[m][1] += v[1]
        lines.append(f"| {stage} | " + " | ".join(k(r[m][0]) if m in r else "0k" for m in models) + f" | {k(sum(v[0] for v in r.values()))} | {k(sum(v[1] for v in r.values()))} |")
    lines.append("| **Total** | " + " | ".join(k(tot[m][0]) if m in tot else "0k" for m in models) + f" | {k(sum(v[0] for v in tot.values()))} | {k(sum(v[1] for v in tot.values()))} |")
    return "\n".join(lines)


import budget  # per task, else the Settings default, else the built-in 2500/3000 (docs/BUDGET-CONTRACT.md)


def data_of_run(run):
    """The DATA folder that holds settings.local.json: from the run folder, else NJQA_DATA, else ~/<data folder name>."""
    return budget.data_dir(run) or creds.data_dir()


def sessions_of(d):
    """A session folder (has subagents/), or a project folder holding several of them."""
    d = pathlib.Path(d)
    if (d / "subagents").is_dir():
        return [d]
    return sorted(x for x in d.iterdir() if x.is_dir() and (x / "subagents").is_dir()) if d.is_dir() else []


def resolve_run(arg):
    """-> (run folder or None, {ticket key: service key}, date floor or None). `arg` is the run folder, one service folder (it has raw/),
    or a run id looked up under $NJQA_DATA/runs (default ~/NJ-QA-data/runs). Sub-task keys and the story key fold into their service."""
    p = pathlib.Path(arg)
    if not p.is_absolute() and len(p.parts) == 1:  # a bare run id: the data folder first (a folder of that name may sit in the cwd)
        data = creds.data_dir()
        if (data / "runs" / arg).is_dir():
            p = data / "runs" / arg
    parent = {}
    if p.is_dir():
        for raw in list(p.glob("*/raw/*.json")) + list(p.glob("raw/*.json")):
            parent[raw.stem] = raw.parent.parent.name
        for w in list(p.glob("*/work.json")) + list(p.glob("work.json")):  # NJ-QA 2 works have no Jira raw/: the folder name is the key
            parent.setdefault(w.parent.name, w.parent.name)
    m = re.match(r"\d{4}-\d{2}-\d{2}", p.name)
    return (p if p.is_dir() else None), parent, (m[0] if m else None)


def pair(v):
    return {"fresh": v[0], "cache_read": v[1]}


def collect(d, since=None, parent=None, until=None, since_date=None, data=None):
    """-> the Tokens object of the contract. Services are told apart by the ticket key in the sub-agent's first message.
    `d` is a session folder or the project folder over several sessions (only sessions with an attributed agent count for the director).
    `data` is the DATA folder whose settings.local.json holds the budget; each service is judged against its own (a per-task entry, else the default)."""
    parent = parent or {}
    default_eff = budget.effective(data)
    director = {}
    services = {}
    for sess in sessions_of(d):
        hit = False
        for f in sorted((sess / "subagents").glob("*.jsonl")):
            service, use = read(f, since, until, since_date, parent)
            service = parent.get(service, service)
            if not service:
                continue
            # a run counts only its own services, and only crew agents: an agent outside the crew that merely names a ticket
            # (a tool fix, a review) is not that service's spend
            if parent and service not in set(parent.values()):
                continue
            role = last_role.lower()
            if role == "other" and parent:
                continue
            hit = True
            cell = services.setdefault(service, {}).setdefault(role, {})
            for m, v in use.items():
                c = cell.setdefault(m.lower(), [0, 0])
                c[0] += v[0]
                c[1] += v[1]
        own_file = sess.parent / f"{sess.name}.jsonl"
        if hit and own_file.exists():
            _, own = read(own_file, since, until, since_date)
            for m, v in own.items():
                c = director.setdefault(m.lower(), [0, 0])
                c[0] += v[0]
                c[1] += v[1]
    director = {m: pair(v) for m, v in director.items()}
    out = {}
    for key in sorted(services):
        roles = {r: {m: pair(v) for m, v in sorted(cell.items())} for r, cell in sorted(services[key].items())}
        total = [sum(p["fresh"] for c in roles.values() for p in c.values()), sum(p["cache_read"] for c in roles.values() for p in c.values())]
        eff = budget.effective(data, key)
        out[key] = {"state": budget.state_of(total[0] / 1000, eff), "roles": roles, "total": pair(total)}
        if eff["source"] == "task":  # only a per-task entry adds fields: the top-level numbers are the default
            out[key].update({"budget_k": eff["warn_k"], "stop_k": eff["stop_k"], "budget_source": "task"})
    import datetime
    return {"v": 1, "at": os.environ.get("NJQA_NOW") or datetime.datetime.now().replace(microsecond=0).isoformat(),
            "budget_k": default_eff["warn_k"], "stop_k": default_eff["stop_k"], "services": out, "director": dict(sorted(director.items()))}


def main():
    d = pathlib.Path(sys.argv[1])
    since = sys.argv[sys.argv.index("--since") + 1] if "--since" in sys.argv else None
    until = sys.argv[sys.argv.index("--until") + 1] if "--until" in sys.argv else None
    parent, floor, run_dir = {}, None, None
    if "--run" in sys.argv:
        run_dir, parent, floor = resolve_run(sys.argv[sys.argv.index("--run") + 1])
    only = sys.argv[sys.argv.index("--service") + 1] if "--service" in sys.argv else None
    data = data_of_run(run_dir)
    if "--json" in sys.argv:
        text = json.dumps(collect(d, since, parent, until, floor, data), ensure_ascii=False, indent=1)
        if "--out" in sys.argv:
            out = pathlib.Path(sys.argv[sys.argv.index("--out") + 1])
            tmp = out.with_name(out.name + f".{os.getpid()}.tmp")
            tmp.write_text(text + chr(10), encoding="utf-8")
            os.replace(tmp, out)
        print(text)
        return
    rows = collections.defaultdict(lambda: collections.defaultdict(lambda: [0, 0]))
    for sess in sessions_of(d):
        own_file = sess.parent / f"{sess.name}.jsonl"
        hit = False
        for f in sorted((sess / "subagents").glob("*.jsonl")):
            service, use = read(f, since, None, floor, parent)
            service = parent.get(service, service)
            if only and service != only:
                continue
            if parent and service and (service not in set(parent.values()) or last_role.lower() == "other"):
                continue   # same rule as collect(): the run's own services, crew agents only
            hit = hit or bool(service)
            row = last_role if only else (service or "other")
            for m, v in use.items():
                rows[row][m][0] += v[0]
                rows[row][m][1] += v[1]
        if hit and not only and own_file.exists():
            _, own = read(own_file, since, None, floor)
            for m, v in own.items():
                rows["Director"][m][0] += v[0]
                rows["Director"][m][1] += v[1]
    print(table(rows))
    if only and "--budget" in sys.argv:
        arg = sys.argv[sys.argv.index("--budget") + 1]
        if arg == "auto":  # the service's effective budget from Settings: its own, else the default, else 2500/3000
            eff = budget.effective(data, only)
            cap, warn_at = eff["stop_k"] * 1000, eff["warn_k"] * 1000
            print(f"budget: warn {eff['warn_k']}k / stop {eff['stop_k']}k ({eff['source']})")
        else:
            cap = int(arg) * 1000
            warn_at = cap / 2
        spent = sum(v[0] for r in rows.values() for v in r.values())
        if spent >= cap:
            print(f"STOP: {spent // 1000}k of {cap // 1000}k spent. Finish what's in flight, start nothing new, report.")
            sys.exit(3)
        if spent >= warn_at:
            print(f"WARN: {spent // 1000}k of {cap // 1000}k spent.")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main()
