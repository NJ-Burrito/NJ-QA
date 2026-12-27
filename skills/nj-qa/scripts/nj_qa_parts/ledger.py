# nj_qa part: ledger. Executed into nj_qa's own namespace by nj_qa.py (one module, same globals); lines moved unchanged from nj_qa.py.
from leases import lease_alive, live_leases, unended_leases  # cli.py and qa_crew.py read these from this namespace
from budget import data_dir as data_of  # the DATA folder of a run folder (.../runs/<run>[/<work>]), else NJQA_DATA, else None (no durable store)


# ---------------------------------------------------------------- lessons
def lesson_files(run):
    """This service, then the whole run, so the other service learns too."""
    return [run / "lessons.jsonl", run.parent / "lessons.jsonl"]


def read_lessons(run):
    seen, out = set(), []
    for f in lesson_files(run):
        for line in (f.read_text(encoding="utf-8").splitlines() if f.exists() else []):
            try:
                e = json.loads(line)
            except ValueError:
                continue
            if "rule" not in e or e.get("repeat_of") or e["rule"] in seen:
                continue
            seen.add(e["rule"])
            out.append(e)
    return out


def lesson_context(run, role=None):
    """What the work is, as the lessons' scopes see it: project (id and name), preset, type, service (id, name, folder), role."""
    run = pathlib.Path(run).resolve()
    w = read_json(run / "work.json", None)
    data = data_of(run)
    if not isinstance(w, dict):
        return {"project": ["DEMO"], "preset": preset_of(run).get("id", "generic"), "type": "web", "service": [run.name], "role": role}
    proj = [str(w.get("project") or "")]
    pj = read_json(data / "projects" / proj[0] / "project.json", {}) if data and proj[0] else {}
    if isinstance(pj, dict) and pj.get("name"):
        proj.append(str(pj["name"]))
    return {"project": proj, "preset": preset_of(run).get("id", "generic"), "type": str(w.get("type") or ""),
            "service": [str(w.get("id") or ""), str(w.get("name") or ""), run.name], "role": role}


def lesson_lines(run, role=None, agent=None, count=True, own=True, _fast=False):
    """The text every agent must read: the run's own rules (as before), the matching durable lessons, the candidates waiting for the owner.
    Counts one hit per durable lesson shown. -> (lines, durable ids)."""
    if role == "fast" and not _fast:  # Faddi reads the tester's lessons as well as his own
        l1, i1 = lesson_lines(run, "tester", agent, count, own)
        l2, i2 = lesson_lines(run, "fast", agent, count, False, True)
        return l1 + [x for x in l2 if x not in l1], i1 + [x for x in i2 if x not in i1]
    lines = [f"- [{e.get('cause', 'tooling')}] {e['rule']}" for e in (read_lessons(run) if own else [])]
    data, ids = data_of(run), []
    if data:
        lines = ks.lines(data, lesson_context(run, role)["project"][0]) + lines   # approved knowledge first: it outranks a single lesson
        for x in ls.for_work(data, lesson_context(run, role)):
            ids.append(x["id"])
            why = f" (why: {x['why']})" if x.get("why") else ""
            lines.append(f"- [durable {x['id']}] {x['rule']}{why}")
        waiting = ls.candidates(data)
        if waiting:
            lines.append(f"CANDIDATES: {len(waiting)} lesson(s) wait for the owner in the hub (Settings, 📚 Lessons); they are not binding yet.")
        if count and ids:
            ls.record_hits(data, pathlib.Path(run).resolve().name, agent, role, ids, now())
    return lines, ids


def project_lines(run):
    """Where this work's own things live, for every agent: its project, preset, credentials project and addresses. A work of another
    project never reads one project's accounts or DEMO-only rules."""
    import creds
    ctx = lesson_context(run)
    names = [n for n in ctx["project"] if n] or ["default"]
    data, kept = data_of(run), creds.DATA
    creds.DATA = pathlib.Path(data) if data else kept   # the run's own data folder, as the lessons are read
    try:
        return _project_lines(creds, ctx, names)
    finally:
        creds.DATA = kept


def _project_lines(creds, ctx, names):
    lst = creds.projects()
    cp = next((p for p in (creds._pick_project(lst, creds.MAIN if n.lower() == "p-" + creds.MAIN else n) for n in names) if p), None)
    out = [f"PROJECT «{names[-1]}» (id {names[0]}) · preset {ctx['preset']} · type {ctx['type'] or 'web'}: work from this project's sources, knowledge and lessons"]
    if cp:
        rows = creds.listing(project=cp["id"])
        have = [f"{g['group']} ({n})" for g in rows for n in [sum(1 for a in g["accounts"] if any(a["fields"].values()))] if n]   # filled accounts only
        out.append(f"CREDENTIALS project {cp['id']}: " + (", ".join(have) or "no account yet (Settings › Credentials)")
                   + f". Read with NJQA_PROJECT={cp['id']} (cli.mjs get_credentials --json {{\"project\":\"{cp['id']}\"}}); never another project's.")
        # the user's own sets the crew may read (owner-only ones, the default, are never named here)
        try:
            own = [f"{x['id']} ({sum(1 for e in x['entries'] if e['enabled'])})" for x in creds.sets_listing(project=cp["id"]) if x["access"] == "crew" and not x.get("restricted")]
        except Exception:
            own = []
        if own:
            out.append(f"SETS of the project the crew may read: {', '.join(own)} (creds.get(<set>, <row key>); NJQA_ACCOUNT_<SET> picks an entry)")
        addr = [f"{g['group']}.{k}={v}" for g in rows if g["group"] not in guards.SECRET_GROUPS
                for a in g["accounts"] if a["role"] == "primary" for k, v in a["fields"].items() if k in ("url", "baseUrl") and v]
        if addr:
            out.append("ADDRESSES " + " · ".join(addr))
    else:
        out.append(f"CREDENTIALS: no credentials project is named «{names[-1]}». Add it in Settings › Credentials (same name) or ask the director; another project's accounts are never used.")
    out.append(f"KNOWLEDGE and LESSONS: only «{names[-1]}»'s and the unscoped ones (NJQA lessons --run <S> --role <role>)")
    return out


# ---------------------------------------------------------------- ledger
def load_events(run):
    """Unknown or partial lines are skipped: a writer may be mid-append."""
    f = run / "ledger.jsonl"
    out = []
    for x in (f.read_text(encoding="utf-8").splitlines() if f.exists() else []):
        try:
            e = json.loads(x)
        except ValueError:
            continue
        if isinstance(e, dict) and "ev" in e:
            out.append(e)
    return out


def log(run, **e):
    e["at"] = now().isoformat()
    line = (json.dumps(e, ensure_ascii=False) + "\n").encode("utf-8")
    fd = os.open(str(run / "ledger.jsonl"), os.O_WRONLY | os.O_APPEND | os.O_CREAT)  # one write of one whole line
    try:
        os.write(fd, line)
    finally:
        os.close(fd)


def settle_if_idle(run):
    """After the director acted on Jira (close_fixed.py), a service with no live lease is «complete» (a leaderless
    ⚡ run has no leader to log it, so its card stayed «يعمل» with nobody working). Returns True when it logged the phase."""
    ev = load_events(run)
    if live_leases(ev) or any(e["ev"] == "hub.phase" and e.get("phase") == "complete" for e in ev):
        return False
    log(run, ev="hub.phase", phase="complete", by="close_fixed")
    return True


def agents_used(events, note):
    """Agents that count against a note's limit: an outside block with no progress does not count."""
    free = {e["agent"] for e in events if e["ev"] == "lease-end" and e.get("no_progress")}
    # an owner's lift-limit for this note starts its count again: agents before the last lift no longer count
    lift = max((i for i, e in enumerate(events) if e["ev"] == "note-limit-lifted" and note in e.get("notes", [])), default=-1)
    return [e["agent"] for i, e in enumerate(events) if i > lift and e["ev"] == "lease-start" and e.get("role") in TESTERS and note in e.get("notes", []) and e["agent"] not in free]


def budget_of(run):
    """The budget this service runs under: {warn_k, stop_k, source: task | default | built-in} (Settings: per task, else default, else 2500/3000)."""
    return budget.effective(data_of(run), pathlib.Path(run).name)


def budget_state(run):
    """The service's budget state: ok | warn | stop, or None when unmeasured. The fresh tokens in <RUN>/tokens.json (tokens.py --json) are judged against
    the effective budget now, so a change in Settings counts at once; a tokens.json with only a state (no total) is believed as it is."""
    s = ((read_json(run.parent / "tokens.json", {}) or {}).get("services") or {}).get(run.name) or {}
    fresh = (s.get("total") or {}).get("fresh")
    if isinstance(fresh, (int, float)) and not isinstance(fresh, bool):
        return budget.state_of(fresh / 1000, budget_of(run))
    return s.get("state")


def control_of(run):
    """The service's control.json {action, at, by, reason}, or {} when none was ever written."""
    c = read_json(run / "control.json", {}) or {}
    return c if c.get("action") in CONTROLS else {}


def halted(run):
    """'pause' | 'stop' while the owner has the service paused or stopped, else None."""
    a = control_of(run).get("action")
    return a if a in ("pause", "stop") else None


def browser_of(run):
    """headed | headless: <S>/browser.json, headed when it is missing or unreadable (engine/lib/browser-mode.ts reads the same file)."""
    return "headless" if (read_json(pathlib.Path(run) / "browser.json", {}) or {}).get("mode") == "headless" else "headed"


def mode_of(run):
    """The crew parts as mode.json's word: notes | scavenge | full (both) | script (neither); full when no mode.json exists."""
    m = (read_json(pathlib.Path(run) / "mode.json", {}) or {}).get("mode")
    return m if m in MODES else "full"


def parts_of(run):
    """The parts of this run, in PARTS order: the crew parts from mode.json, `script` when the automator's on-demand switch is ON (the one source)."""
    return CREW_PARTS[mode_of(run)] + (["script"] if qa_crew.ondemand_state(run).get("automator", {}).get("on") else [])


def parts_label(parts):
    return "full" if set(parts) == set(PARTS) else "+".join(p for p in PARTS if p in parts)


def parts_asked(mode, parts):
    """--parts a,b (or the short --mode word) -> the set asked for, None when it is not a non-empty subset of PARTS."""
    if parts:
        got = {p.strip().lower() for p in parts.split(",") if p.strip()}
        return got if got and got <= set(PARTS) else None
    return {"full": set(PARTS), "notes": {"notes"}, "scavenge": {"scavenge"}, "script": {"script"}, "fast": {"notes"}}.get(mode)


def handover_problems(run, events):
    """Script only: the automator's handover is the run's output. It must exist, and an automator lease must have run and ended."""
    bad = []
    try:
        ok = bool((pathlib.Path(run) / HANDOVER).read_text(encoding="utf-8-sig").strip())
    except OSError:
        ok = False
    if not ok:
        bad.append(f"{HANDOVER} is missing or empty: a script-only run publishes the automator's handover, not a review")
    if not any(e["ev"] == "lease-start" and e.get("role") == "automator" for e in events):
        bad.append("no automator lease in the ledger: the handover is the automator's own work")
    elif any(v.get("role") == "automator" for v in live_leases(events).values()):
        bad.append("the automator's lease is still open: publish after it ended")
    return bad


def write_json(path, obj):
    tmp = path.with_name(path.name + f".{os.getpid()}.tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def set_control(run, action, by="cli", reason=None):
    """Same files as mcp/lib/control.mjs: control.json, a hub.control event, and for resume the director's needs file."""
    c = {"v": 1, "action": action, "at": now().isoformat(), "by": by, **({"reason": reason} if reason else {})}
    write_json(run / "control.json", c)
    log(run, ev="hub.control", action=action, by=by, **({"reason": reason} if reason else {}))
    if action == "resume":
        # «كتابة ما يراه نادر» (mcp/lib/control.mjs writes the same; `node mcp/cli.mjs plain-check` lints it in test_nj_qa.py)
        name = read_json(run / "service.json", {}).get("name_ar") or run.name
        (run / RESUME_NEED).write_text(
            f"**Window:** Director (Claude session)\n**At:** {c['at']}\n\n"
            f"⏯️ وصل طلب استئناف العمل على «{name}» ({run.name}).\n"
            "👉 لا شيء مطلوب منك: يعيد فريد تشغيل بونانزا لتكمل من حيث توقّف.\n"
            "⏭️ يكمل كل عضو من الفريق من آخر ما حفظه.\n"
            f"<!-- director: Resume requested ({by}). Restart the leader for {run.name}: give it PAUSED.md and handoffs/*.md, "
            f"then run `nj_qa.py resume-ack --run {run}`. -->\n", encoding="utf-8")
        ask_mode(run, "resume")
    return c


def _service_name(run):
    t = run / "service_name.txt"
    n = read_json(run / "service.json", {}).get("name_ar") or (t.read_text(encoding="utf-8").strip() if t.exists() else "")
    if not n:  # a new run has no service.json yet; the Review tree's name (set_hierarchy) still ties it to an earlier ticket
        data = data_of(run)
        n = (read_json(data / "hierarchy.json", {}).get("names") or {}).get(run.name, "") if data else ""
    return n


def _service_codes(w):
    """The service-code labels (S-039 ...) on the work's own Jira ticket (raw/<key>.json), the code that names a service across tickets."""
    f = w / "raw" / f"{w.name}.json"
    try:
        labels = (json.loads(f.read_text(encoding="utf-8")).get("fields") or {}).get("labels") or []
    except (OSError, ValueError):
        return set()
    return {l.upper() for l in labels if re.fullmatch(r"S-\d+", str(l), re.I)}


def _tfs_scripts(data, names):
    """the script answer is read FRESH from git, not only from our own ledgers (a script pushed in a run with another
    ticket key was reported «لا يوجد»). Returns [(code, DD/MM of the last change)] for every package whose README names the service."""
    import subprocess
    cfg = read_json(data / "tfs.json", {}) if data else {}
    clone, dest = cfg.get("clone"), cfg.get("dest") or "tests/e2e/NJ-QA"
    br = (cfg.get("branches") or ["main"])[0]
    if not clone or not names or not pathlib.Path(clone).is_dir():
        return None
    git = lambda *a, t=30: subprocess.run(["git", "-C", clone, *a], capture_output=True, text=True, encoding="utf-8", timeout=t)
    try:
        git("fetch", "-q", "origin", br, t=60)   # fresh; offline = the last fetched copy
        ls = git("ls-tree", "-r", "--name-only", f"origin/{br}", "--", dest).stdout.splitlines()
    except (OSError, subprocess.SubprocessError):
        return None
    out = []
    for f in ls:
        if not f.endswith(".README.md") or "/RunEvidence/" in f:
            continue
        head = git("show", f"origin/{br}:{f}").stdout[:600]
        m = re.search(r"Service: «([^»]+)»", head)
        if m and m.group(1).strip() in names:
            d = git("log", "-1", "--format=%ad", "--date=short", f"origin/{br}", "--", f.rsplit("/", 1)[0]).stdout.strip()
            out.append((f.rsplit("/", 2)[-2], f"{d[8:10]}/{d[5:7]}" if len(d) == 10 else "?"))
    return out


def service_history(run):
    """before the mode question, say whether the service has a script and whether it was scavenged, and when
    (DD/MM). by SERVICE, never by ticket: every work folder with the same key, the same Arabic name or the same
    service code (S-0xx label), and the script read fresh from git. An unknown service says so instead of «لا يوجد»."""
    name, data = _service_name(run), data_of(run)
    codes = _service_codes(run)
    folders = {run.resolve()}
    if data and (data / "runs").is_dir():
        for w in (data / "runs").glob("*/*"):
            if w.is_dir() and (w.name == run.name or (name and _service_name(w) == name) or (codes and codes & _service_codes(w))):
                folders.add(w.resolve())
    names = {n for n in (_service_name(w) for w in folders) if n}
    script, scav = set(), set()
    for w in folders:
        for e in load_events(w):
            d = str(e.get("at", ""))[:10]
            if len(d) < 10:
                continue
            dm = f"{d[8:10]}/{d[5:7]}"
            if e.get("ev") == "tfs-pushed" or (e.get("ev") == "lease-start" and e.get("role") == "automator"):
                script.add((d, dm))
            elif e.get("ev") == "lease-start" and e.get("role") == "scavenger":
                scav.add((d, dm))
    fmt = lambda s: "، ".join(dm for _, dm in sorted(s))
    tfs = _tfs_scripts(data, names)
    if tfs:
        s_line = "نعم على git: " + "، ".join(f"{c} (آخر تغيير {dm})" for c, dm in tfs) + (f"؛ عمل السكربت في تشغيلاتنا: {fmt(script)}" if script else "")
    elif script:
        s_line = "نعم، " + fmt(script)
    elif not names and not codes:
        s_line = "⚠️ غير معروف: الخدمة بلا اسم ولا رمز بعد (شغّل set_hierarchy ثم ask-mode)"
    else:
        s_line = "لا يوجد" + ("" if tfs is not None else " (لم يُقرأ git)")
    who = "، ".join(sorted(codes)) or "، ".join(sorted(names))
    return [f"🤖 السكربت: {s_line}",
            f"🔍 التنقيب: {'نعم، ' + fmt(scav) if scav else 'لم يُنقَّب'}" + (f" (بحثنا في {len(folders)} عمل للخدمة {who})" if who else "")]


def ask_mode(run, why="start"):
    """the test mode is asked on EVERY start and resume of a service, old work included. Opens the hub's question
    (needs-nader-mode.md); the next leader lease is refused until a mode is chosen after it. the question
    carries the service's script and scavenging history (service_history), printed for the director to tell him first."""
    name = _service_name(run) or run.name
    again = " من جديد" if why == "resume" else ""
    hist = service_history(run)
    print("\n".join(hist))
    rec, reason = fast_recommend(run)  # four options, ⚡ first; recommended for a small retest of In-QA Bugs / sub-tasks
    if rec:
        print(reason)
    write_fast_state(run, recommended=rec, reason_ar=reason)
    big = len((read_json(run / "plan.json", {}) or {}).get("notes") or []) > 10
    ask = "⚡ اختبار سريع{} · 🧪 اختبار عادي · 🔍 التنقيب · 🤖 الأتمتة".format(" (مقترح)" if rec else "")
    (run / MODE_NEED).write_text(
        f"**Window:** Director (Claude session)\n**At:** {now().isoformat()}\n\n"
        f"🧭 اختر نوع الاختبار لخدمة «{name}» ({run.name}) قبل أن يبدأ العمل{again}.\n"
        + "".join(h + "\n" for h in hist) + (reason + "\n" if rec else "") +
        f"👉 اختر من بطاقة الخدمة: {ask}.\n"
        "⚡ السريع يعمل وحده: الملاحظات فقط، بلا حصاد ولا تنقيب ولا أتمتة.\n"
        f"<!-- director: FIRST tell the owner the two history lines above (script / scavenged, DD/MM){' and the ⚡ reason line' if rec else ''}, then ask the test mode with ONE multi-select AskUserQuestion ({why}) of exactly these four options in this order: "
        f"⚡ Fast mode{' (Recommended)' if rec else ''} · 🧪 Normal testing{' (Recommended with 🔍 and 🤖: over 10 notes)' if big and not rec else ''} · 🔍 Scavenging · 🤖 Automation; the question says ⚡ runs alone. "
        f"Then `nj_qa.py mode --run {run} --mode fast` or `--parts notes,scavenge,script` (any of the three). -->\n",
        encoding="utf-8")
    log(run, ev="mode-asked", why=why)
