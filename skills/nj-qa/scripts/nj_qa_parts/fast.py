# nj_qa part: fast. Executed into nj_qa's own namespace by nj_qa.py.
# Fast drops PHASES (harvest, scavenge, Sani, the leader while the work is small); it never drops a gate or changes a role's model.
FAST_LIMITS = {"requests": 2, "desks": 6, "notes": 6, "routes": 2}  # measured, not a ticket count (spec 4)
FAST_NEED = "fast.json"  # derived state the hub reads: {leaderless, why[], harvest{}, recommended, reason_ar}; rewritten by every command below
HARVEST_DATE = re.compile(r"harvested (\d{4}-\d{2}-\d{2})")
COPIED_HEAD = re.compile(r"^<!-- copied from run (.+?) \(harvested (\d{4}-\d{2}-\d{2})\)")


def fast_check(run):
    """-> (leaderless, [why not]). The plan's route work totals against FAST_LIMITS; an escalation (mode.json leader_required) always needs a leader."""
    run = pathlib.Path(run)
    mj = read_json(run / "mode.json", {}) or {}
    plan = read_json(run / "plan.json", None)
    why = [f"escalated: {mj.get('leader_reason') or 'a leader was asked for'}"] if mj.get("leader_required") else []
    if not isinstance(plan, dict) or not plan.get("routes"):
        return False, why + ["no plan.json with routes yet, so the work cannot be measured"]
    routes = plan["routes"]
    got = {"requests": sum((r.get("work") or {}).get("files", 0) for r in routes), "desks": sum((r.get("work") or {}).get("desks", 0) for r in routes),
           "notes": len([n for n in plan.get("notes") or [] if not n.get("mirror_of")]), "routes": len(routes)}  # an individual-route copy is not a new note
    why += [f"{k} {got[k]} is over {lim}" for k, lim in FAST_LIMITS.items() if got[k] > lim]
    return not why, why


def fast_line(run):
    ok, why = fast_check(run)
    return "LEADERLESS" if ok else "NEEDS LEADER: " + "; ".join(why)


def _codes_of(w):
    """The service-code labels (S-094 ...) the Jira tickets of a work folder carry."""
    out = set()
    for f in sorted((w / "raw").glob("*.json")) if (w / "raw").is_dir() else []:
        d = read_json(f, {})  # an earlier run's raw/*.json can be a list
        fl = d.get("fields") if isinstance(d, dict) else None  # fields can be a list
        out |= {l for l in ((fl.get("labels") or []) if isinstance(fl, dict) else []) if re.fullmatch(r"S-\d+", str(l))}
    return out


def earlier_harvest(run, explicit=None):
    """-> {path, run, date} of the newest earlier harvest/user.md of the same service (same code label, else same Arabic name), or None.
    A copy of a copy keeps the ORIGINAL harvest's run and date. `explicit` = a work folder (path, or <run>/<work> under the data folder)."""
    run = pathlib.Path(run).resolve()
    data = data_of(run)
    cands = []
    if explicit:
        e = pathlib.Path(explicit)
        cands = [e if e.is_absolute() else (data / "runs" / e if data else e)]
    elif data and (data / "runs").is_dir():
        codes, name = _codes_of(run), _service_name(run)
        for w in (data / "runs").glob("*/*"):
            if w.resolve() != run and w.is_dir() and ((codes and codes & _codes_of(w)) or (name and _service_name(w) == name)):
                cands.append(w)
    best = None
    for w in cands:
        f = w / "harvest" / "user.md"
        if not f.is_file():
            continue
        text = f.read_text(encoding="utf-8-sig")
        if re.match(r"<!--\s*not harvested", text):
            continue
        m = COPIED_HEAD.match(text)
        src, date = (m.group(1), m.group(2)) if m else (f"{w.parent.name}/{w.name}", (HARVEST_DATE.search(text.splitlines()[0]) if text else None) and HARVEST_DATE.search(text.splitlines()[0]).group(1)
                                                         or dt.datetime.fromtimestamp(f.stat().st_mtime).date().isoformat())
        if best is None or date > best["date"]:
            best = {"path": f, "run": src, "date": date, "work": w}
    return best


def harvest_state(run):
    """What this fast run stands on: copied (run, date) | own (harvested in this run, e.g. by an escalated leader) | none."""
    f = pathlib.Path(run) / "harvest" / "user.md"
    if not f.is_file():
        return {"state": "none"}
    head = f.read_text(encoding="utf-8-sig").splitlines()[:1]
    m = COPIED_HEAD.match(head[0]) if head else None
    if m:
        return {"state": "copied", "run": m.group(1), "date": m.group(2)}
    return {"state": "none"} if head and head[0].lstrip().startswith("<!-- not harvested") else {"state": "own"}


def test_keys_of(run):
    """The In-QA tickets the inventory says to test: [(key, type)]; Bugs we reported (retest-mine) count as tests."""
    rows = read_json(pathlib.Path(run) / "inventory.json", []) or []
    return [(r.get("key"), str(r.get("type") or "")) for r in rows if r.get("action") in ("test", "retest-mine")]


def fast_recommend(run):
    """-> (recommended, reason_ar). Fast is recommended for a retest of In-QA Bugs / sub-tasks that fits FAST_LIMITS (or, with no plan yet, at most 3 keys)."""
    run = pathlib.Path(run)
    keys = test_keys_of(run)
    kind = lambda t: t.lower().replace("-", "").replace(" ", "")
    if not keys or any(kind(t) not in ("bug", "subtask") for _, t in keys):
        return False, ""
    plan = read_json(run / "plan.json", None)
    if isinstance(plan, dict) and plan.get("routes"):
        if not fast_check(run)[0]:
            return False, ""
        files = sum((r.get("work") or {}).get("files", 0) for r in plan["routes"])
    elif len(keys) > 3:
        return False, ""
    else:
        files = None
    h = earlier_harvest(run)
    hv = f"والخدمة حُصدت في {h['date'][8:10]}/{h['date'][5:7]}" if h else "ولا حصاد سابق لها"
    on = f"على {'طلب واحد' if files == 1 else f'{files} طلبات'}" if files else "على الخدمة نفسها"
    return True, f"⚡ مقترح: إعادة اختبار {len(keys)} بلاغ {on}، {hv}"


def write_fast_state(run, **extra):
    """fast.json for the hub: leaderless, why, the harvest the run stands on. Never raises (it must not fail the command that called it)."""
    try:
        run = pathlib.Path(run)
        ok, why = fast_check(run)
        old = read_json(run / FAST_NEED, {}) or {}
        write_json(run / FAST_NEED, {"v": 1, "leaderless": ok, "why": why, "limits": FAST_LIMITS, "harvest": harvest_state(run),
                                     **{k: old[k] for k in ("recommended", "reason_ar") if k in old}, **extra})
    except (OSError, ValueError, TypeError) as x:
        print(f"note: {FAST_NEED} not written ({type(x).__name__}: {x})", file=sys.stderr)


def fast_setup(run, keys, service_from=None, by="director"):
    """The director's setup from the Jira keys (spec 5): notes.json, plan.json, decisions.md, the copied harvest, navigation.md, shared-requests.md.
    -> [problems]. Never overwrites a file that exists: the director may already have edited it."""
    run = pathlib.Path(run)
    bad = []
    if mode_of(run) != "fast":
        return ["the run is not in fast mode: `nj_qa.py mode --run <S> --mode fast` first"]
    if (run / "notes.json").exists() or (run / "plan.json").exists():
        return ["notes.json or plan.json already exists: fast-setup writes a new run only (edit the files by hand)"]
    rows = {r.get("key"): r for r in read_json(run / "inventory.json", []) or []}
    notes = []
    for i, k in enumerate(keys, 1):
        raw = read_json(run / "raw" / f"{k}.json", None)
        if not raw:
            bad.append(f"raw/{k}.json is missing: run jira_refresh.py first")
            continue
        f = raw.get("fields") or {}
        notes.append({"id": f"N{i}", "key": k, "title": f.get("summary") or k, "text": f.get("description") or "", "status": (f.get("status") or {}).get("name", ""),
                      "reporter": (f.get("reporter") or {}).get("displayName", ""), "created": f.get("created", "")})
    if bad:
        return bad
    h = earlier_harvest(run, service_from)
    plan = {"notes": [{"id": n["id"], "title": n["title"], "stage_order": j, "route": "R1"} for j, n in enumerate(notes)],
            "routes": [{"id": "R1", "title": f"{_service_name(run) or run.name}: {len(notes)} note(s)", "work": {"cases": len(notes), "files": 1}}]}
    write_json(run / "notes.json", {"v": 1, "notes": notes})
    write_json(run / "plan.json", plan)
    known = [r for r in rows.values() if str(r.get("action", "")).startswith("known")]
    (run / "decisions.md").write_text(
        "# Decisions (settled)\n"
        f"- Mode: fast ({now().date().isoformat()}): notes only, no harvest, no scavengers, no automator. {fast_line(run)}.\n"
        + "".join(f"- Known bug {r['key']} ({r.get('status', '')}): {r.get('summary', '')}\n" for r in known)
        + "- Fixed = every requirement of the note's text is a criteria row, each passed with its own ringed shot. A part not reached keeps the note blocked or not-fixed.\n", encoding="utf-8")
    (run / "harvest").mkdir(exist_ok=True)
    if h:
        body = h["path"].read_text(encoding="utf-8-sig")
        body = body.split("\n", 1)[1] if COPIED_HEAD.match(body) and "\n" in body else body
        (run / "harvest" / "user.md").write_text(f"<!-- copied from run {h['run']} (harvested {h['date']}); fast mode, not re-harvested -->\n{body}", encoding="utf-8")
        nav = h["work"] / "navigation.md"
        (run / "navigation.md").write_text(
            f"# READ FIRST: earlier run of this service (read-only; copy scripts into this run's kit/):\n"
            f"{nav.as_posix() if nav.is_file() else h['work'].as_posix() + ' (no navigation.md there)'} and its kit/\n"
            f"# Added by the crew ({now().date().isoformat()})\n", encoding="utf-8")
    else:
        (run / "harvest" / "user.md").write_text(f"<!-- not harvested (fast mode, {by}, {now().date().isoformat()}) -->\n# Screens: not harvested\nNo earlier harvest of this service was found; read the screens live.\n", encoding="utf-8")
        (run / "navigation.md").write_text("# No earlier run of this service: read the form and the desks live; write what you learn below.\n", encoding="utf-8")
    (run / "shared-requests.md").write_text("# Shared requests\n", encoding="utf-8")
    try:
        name_service(run)
    except (OSError, subprocess.SubprocessError):
        pass
    log(run, ev="fast-setup", keys=keys, harvest=harvest_state(run))
    write_fast_state(run)
    return []


def fast_escalate(run, reason):
    """fast -> a leader, never silent (spec 4): logs fast-escalated and sets mode.json leader_required. The mode stays fast."""
    run = pathlib.Path(run)
    mj = read_json(run / "mode.json", {}) or {}
    write_json(run / "mode.json", {**mj, "leader_required": True, "leader_reason": reason})
    log(run, ev="fast-escalated", reason=reason)
    write_fast_state(run)


def report_stamp(run, agent):
    """sha1 of an agent's report.json: review.json keeps it, publish compares it."""
    f = pathlib.Path(run) / "reports" / agent / "report.json"
    return hashlib.sha1(f.read_bytes()).hexdigest() if f.is_file() else ""


def stale_problems(rv, run):
    """The tester swapped two pictures after the review was built and a ticket was closed with the old ones."""
    return [f"reports/{a}/report.json changed after the review was built: run `review-from-report --force` and set the decisions again" for a, h in (rv.get("built_from") or {}).items() if report_stamp(run, a) != h]


def name_service(run):
    """A new run has no service.json, so the hub showed the key and left it Ungrouped: take the name from the ticket's «...» and file it under its directorate."""
    run = pathlib.Path(run)
    if not _service_name(run):
        summary = ((read_json(run / "raw" / f"{run.name}.json", {}) or {}).get("fields") or {}).get("summary") or ""
        m = re.search(r"«([^«»]{6,})»", summary)
        if m:
            write_json(run / "service.json", {**(read_json(run / "service.json", {}) or {}), "name_ar": m.group(1).strip()})
    name, cli = _service_name(run), pathlib.Path(__file__).resolve().parents[3] / "mcp" / "cli.mjs"
    if name and cli.is_file() and data_of(run):
        subprocess.run(["node", str(cli), "set_hierarchy", "--json", json.dumps({"key": run.name, "group": "auto", "name_ar": name}, ensure_ascii=False)],
                       capture_output=True, timeout=30, env={**os.environ, "NJQA_DATA": str(data_of(run))})  # the hub's tree is a convenience: a failure never stops the setup


def review_from_report(run, agents, leader_notes=None, force=False):
    """The director's builder: reports/<agent>/report.json + notes.json + plan.json -> review.json.
    `agents` is one name or several: notes merge by id, the agent whose lease started last wins a retaken
    note (Faddi-R3b over Faddi-R3); findings are renumbered F1...; each note keeps its own agent's tickets and build.
    The tester's `findings` and `unlisted_observations` become findings[] with leader decision `pending`; publish refuses them until the director decides.
    -> (problems, count)."""
    run = pathlib.Path(run)
    agents = [agents] if isinstance(agents, str) else list(dict.fromkeys(agents))
    if not agents:
        return ["needs --agent (or --agents A,B,C)"], 0
    if (run / "review.json").exists() and not force:
        return ["review.json exists: pass --force to rebuild it (the leader's edits would be lost)"], 0
    reps = {}
    for agent in agents:
        rp = run / "reports" / agent / "report.json"
        rep = read_json(rp, None)
        if not isinstance(rep, dict):
            return [f"reports/{agent}/report.json is missing or unreadable"], 0
        problems = report_problems(rep, rp.parent)
        if problems:
            return [f"report-check fails first ({agent}): " + problems[0]], 0
        reps[agent] = (rp, rep)
    started = {e.get("agent"): i for i, e in enumerate(load_events(run)) if e.get("ev") == "lease-start"}  # ledger order: strict, unlike two starts in one second
    given = list(agents)
    agents.sort(key=lambda a: (started.get(a, -1), given.index(a)))  # the later lease wins a note both reported; an agent with no lease keeps the given order
    notes = {n["id"]: n for n in (read_json(run / "notes.json", {}) or {}).get("notes", [])}
    plan = {n["id"]: n for n in (read_json(run / "plan.json", {}) or {}).get("notes", [])}
    (run / "evidence").mkdir(exist_ok=True)

    def ev(rp, rel):
        src = rp.parent / rel
        dst, i = run / "evidence" / src.name, 1
        while dst.exists() and not filecmp.cmp(src, dst, shallow=False):  # two agents, one name in one minute: keep both, -2 as the naming rule says
            i += 1
            dst = run / "evidence" / f"{src.stem}-{i}{src.suffix}"
        shutil.copy2(src, dst)
        side = src.with_name(src.name + ".evidence.json")
        if side.exists():
            shutil.copy2(side, dst.with_name(dst.name + ".evidence.json"))
        return {"path": f"evidence/{dst.name}", "caption": src.stem.rsplit("-2026", 1)[0].replace("-", " "), "kind": "shot"}

    leader_notes = leader_notes or {}
    win = {}
    for agent in agents:  # later agents overwrite: the winner of each note is known before any shot is copied
        for r in reps[agent][1].get("notes", []):
            if not notes.get(r["id"]) or not plan.get(r["id"]):
                return [f"note {r['id']} ({agent}) is not in notes.json and plan.json"], 0
            win[r["id"]] = agent
    by_id, findings = {}, []
    for agent in agents:
        rp, rep = reps[agent]
        serials = [{"serial": t.get("serial"), "desk": t.get("desk_reached", "")} for t in rep.get("tickets", []) if isinstance(t, dict)]
        for r in rep.get("notes", []):
            if win[r["id"]] != agent:
                continue
            n, p = notes[r["id"]], plan[r["id"]]
            shots, seen = [], []
            for e in [e for c in r.get("criteria") or [] for e in c.get("evidence") or []] + list(r.get("evidence") or []):
                if e not in seen:
                    seen.append(e)
                    shots.append(ev(rp, e))
            fixed = r["verdict"] == "fixed"
            s = serials[0]["serial"] if serials else None
            by_id[r["id"]] = {"id": r["id"], "title": n.get("title", ""), "stage_order": p["stage_order"], "side": p.get("side", ""), "route": p.get("route", "R1"),
                        "headline": r.get("headline", ""), "test_action": r.get("test_action", ""), "expected": r.get("expected", ""), "current": r.get("seen", ""),
                        "criteria": [{"text": c["text"], "result": c["result"], **({"detail": c["detail"]} if c.get("detail") else {})} for c in r.get("criteria") or []],
                        "verdict": r["verdict"], "tester_verdict": r["verdict"], "agent": agent,
                        "proposed_action": {"kind": "comment-done" if fixed else "comment", "text": ("Close with an evidence comment" if fixed else "Leave open with a comment that says why") + (f" (record {s})." if s else ".")},
                        "evidence": shots, "source": n.get("text", ""),
                        "interp": [{"who": "tester", "text": r.get("interpretation", "")}] + ([{"who": "leader", "text": leader_notes[r["id"]]}] if leader_notes.get(r["id"]) else []),
                        "said": [f"{n.get('reporter', '')} {str(n.get('created', ''))[:10]}".strip()], "tickets": serials, "build": rep.get("build", ""),
                        **({"mirror_of": n["mirror_of"]} if n.get("mirror_of") else {}),
                        "jira": {"key": n.get("key", ""), "status": n.get("status", ""), "reporter": n.get("reporter", ""), "created": n.get("created", "")}}  # key: close_fixed.py finds the ticket by it
        for f in rep.get("findings") or []:
            f = f if isinstance(f, dict) else {"title": str(f), "seen": str(f)}
            findings.append({"id": f"F{len(findings) + 1}", "title": f.get("title") or str(f.get("seen", ""))[:80], "screen": f.get("screen", ""), "agent": agent, "seen": f.get("seen", ""),
                             "expected": f.get("expected", ""), "evidence": [ev(rp, e) for e in f.get("evidence") or []], "class": f.get("class") or "defect", "found_while": f.get("found_while"),
                             "leader": {"decision": "pending", "why": ""}, "draft": None})
        for t in rep.get("unlisted_observations") or []:
            t = t if isinstance(t, dict) else {"seen": str(t)}  # testers write a line or {screen, seen, evidence}; the dict was printed raw as the title (2026-12-30)
            seen = str(t.get("seen") or t.get("text") or t.get("title") or "")
            findings.append({"id": f"F{len(findings) + 1}", "title": str(t.get("title") or seen)[:80], "screen": t.get("screen", ""), "agent": agent, "seen": seen, "expected": t.get("expected", ""),
                             "evidence": [ev(rp, e) for e in t.get("evidence") or []], "class": "defect",
                             "leader": {"decision": "pending", "why": ""}, "draft": None})
    order = list(plan)
    out = sorted(by_id.values(), key=lambda x: order.index(x["id"]))  # the plan's order, whichever report a note came from
    build = next((reps[a][1].get("build") for a in reversed(agents) if reps[a][1].get("build")), "")
    svc = read_json(run / "service.json", {}) or {}
    codes = sorted(_codes_of(run))
    write_json(run / "review.json", {"v": 1, "run": run.parent.name, "service": {"key": run.name, "name_ar": _service_name(run), "code": svc.get("code") or (codes[0] if codes else ""), "task": "notes"},
                                     "built_from": {a: report_stamp(run, a) for a in agents},  # its own line: team and public word the next one differently, and every team copy must be able to merge this file
                                     "state": "draft", "label": "", "build": build, "notes": out, "findings": findings, "tickets": []})
    log(run, ev="review-built", agent=",".join(agents), notes=len(out), findings=len(findings))
    return [], len(out)
