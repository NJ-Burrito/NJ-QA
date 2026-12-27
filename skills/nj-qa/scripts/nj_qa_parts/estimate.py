# nj_qa part: estimate. Executed into nj_qa's own namespace by nj_qa.py (one module, same globals); lines moved unchanged from nj_qa.py.
# ---------------------------------------------------------------- estimate
def parse_finish(text):
    """HH:MM (today, or tomorrow when already past) or an ISO time -> datetime."""
    t = str(text).strip()
    if re.fullmatch(r"\d{1,2}:\d{2}", t):
        h, m = (int(x) for x in t.split(":"))
        d = now().replace(hour=h, minute=m, second=0)
        return d if d >= now() else d + dt.timedelta(days=1)
    return dt.datetime.fromisoformat(t)


def write_estimate(run, finish, opus, sonnet, haiku, by="leader", basis="", minutes=None):
    e = {"v": 1, "at": now().isoformat(), "by": by, "finish_at": finish.isoformat(),
         "tokens_k": {"opus": int(opus), "sonnet": int(sonnet), "haiku": int(haiku), "total": int(opus) + int(sonnet) + int(haiku)},
         **({"basis": basis} if basis else {}), **({"minutes": minutes} if minutes is not None else {})}
    write_json(run / "estimate.json", e)
    log(run, ev="estimate", by=by, finish_at=e["finish_at"], total_k=e["tokens_k"]["total"], **({"minutes": minutes} if minutes is not None else {}))
    return e


# Per-ticket estimate, reworked the model, the range, the
# per-phase and per-role calibration and the re-estimate at every round live in estimate.py; these are its thin entry points.
WORK_KEYS = ("files", "desks", "otps", "outputs")
LEASE_FLOOR, LEASE_CEIL = estimate.LEASE_FLOOR, estimate.LEASE_CEIL
SANI_LEASE_MIN = 75  # one Sani per route, one session: walk one ticket, build the script on it, run it once

def rates_file(run):
    return run.parents[2] / "estimate-rates.json" if len(run.parents) > 2 else run / "estimate-rates.json"


def load_rates(run):
    return estimate.load_rates(rates_file(run), read_json, preset_of(run).get("id", "generic"))  # learn per preset


def lane_minutes(w, notes, m):
    return estimate.lane_minutes(w, notes, m)  # one formula for the estimate and the lease


def lanes_of(run, plan):
    """{lane id: (work, notes)}: every route, plus every scavenger (plan.scavengers, else one per scav owner in branches.json)."""
    lanes = {r["id"]: (r.get("work", {}), sum(1 for n in plan.get("notes", []) if n.get("route") == r["id"])) for r in plan.get("routes", [])}
    if mode_of(run) in ("scavenge", "script"):
        lanes = {}
    if mode_of(run) not in ("notes", "script", "fast"):
        scav = plan.get("scavengers")
        if scav is None:
            owners = {}
            for b in (read_json(run / "branches.json", {}) or {}).get("branches", []):
                o = str(b.get("owner", ""))
                if o.startswith("scav:"):
                    owners[o[5:]] = owners.get(o[5:], 0) + 1
            scav = [{"id": k, "files": 1, "desks": 3 * n} for k, n in owners.items()]
        lanes.update({s["id"]: (s, 0) for s in scav})
    return lanes


def formula_estimate(run, plan, by="leader"):
    return estimate.plan_estimate(run, sys.modules[__name__], plan, by)


def reestimate(run, event):
    """A round started or ended: re-price what is left (never breaks the command that called it)."""
    try:
        return estimate.reestimate(run, sys.modules[__name__], event)
    except Exception as x:  # an estimate that cannot refresh keeps its last numbers
        print(f"note: estimate not refreshed ({type(x).__name__}: {x})", file=sys.stderr)
        return None


def estimate_lines(e):
    """What plan-check / estimate print: the range, the waits, and the budget stop against the worst case, up front."""
    r, t = e.get("range") or {}, e.get("tokens_range_k") or {}
    out = [f"estimate: finish {e['finish_at'][11:16]} ({e['minutes']} min), ~{e['tokens_k']['total']}k tokens"]
    if r:
        out.append(f"  range: {r['best_at'][11:16]} best · {r['likely_at'][11:16]} likely · {r['worst_at'][11:16]} worst; tokens {t.get('best')}k · {t.get('likely')}k · {t.get('worst')}k")
    w = e.get("waits_min") or {}
    if w.get("worst"):
        out.append(f"  waits on the owner inside it: ~{w.get('likely')} min likely, up to {w.get('worst')} (OTPs {w.get('otps', 0)}, a budget decision when over the stop)")
    b = e.get("budget") or {}
    if b.get("worst_over"):
        out.append(f"BUDGET: the {'likely' if b.get('likely_over') else 'worst'} case ({t.get('likely' if b.get('likely_over') else 'worst')}k) passes this service's stop ({b['stop_k']}k). "
                   "Ask the owner now (needs-nader) to raise the stop or cut routes, before the crew starts, not after the main round.")
    out.append(f"  {e.get('basis', '')}")
    return out


def proven_path(run, events):
    """True once this run has walked a path end to end: a passed preflight, or a report with a passing note."""
    if any(e["ev"] == "preflight" and e.get("status") == "pass" for e in events):
        return True
    return any(n.get("verdict") in ("pass", "fixed") for f in (run / "reports").glob("*/report.json")
               for n in (read_json(f, {}) or {}).get("notes", []) if isinstance(n, dict))


def lease_minutes(run, role, route=None, agent=None):
    """A worker's lease fits its own lane (×1.25, 15–45 min), so a long walk is not cut by a fixed 30 and a short one
    does not hold the batch. Harvester, or no plan: the old 30."""
    if role == "automator":  # one Sani per route, the whole route in ONE session (no continuation by design; progress.md only for a pause)
        return SANI_LEASE_MIN
    plan = read_json(run / "plan.json", {}) or {}
    lanes = {}
    try:
        R = load_rates(run)
        lanes = {i: R["min"]["setup"] + lane_minutes(w, n, R["min"]) for i, (w, n) in lanes_of(run, plan).items() if w}
    except (KeyError, TypeError):
        pass
    # a scavenger's lane is its --route (s1), never its agent name (scav-s1): an earlier ticket every scavenger got the flat 30 and ran out before the deep desks
    lane = route if role in TESTERS else ((route if route in lanes else agent) if role == "scavenger" else None)
    if lane not in lanes:
        return LEASE_MIN
    return int(min(LEASE_CEIL, max(LEASE_FLOOR, round(lanes[lane] * 1.25))))


def orphan_browsers():
    """Agent Chromes (temp profile `demo-chrome-*`, opened by the engine) that nothing drives any more: no client is connected to their
    debugging port and they are over 2 minutes old. A script that still runs keeps its CDP connection open, so its window is never listed;
    a person's own Chrome and the hub have no `demo-chrome-` profile. (The parent pid says nothing: every agent Chrome is started through
    `cmd start`, whose cmd exits at once.) Windows only; elsewhere: []."""
    if os.name != "nt":
        return []
    ps = ("Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | ? { $_.CommandLine -match 'user-data-dir=\\S*demo-chrome-' -and $_.CommandLine -notmatch '--type=' } | % {"
          " $port = [regex]::Match($_.CommandLine, 'remote-debugging-port=(\\d+)').Groups[1].Value;"
          " $age = ((Get-Date) - $_.CreationDate).TotalMinutes;"
          " $conn = @(Get-NetTCPConnection -LocalPort $port -State Established -ErrorAction SilentlyContinue).Count;"
          " if ($port -and $conn -eq 0 -and $age -gt 2) { \"$($_.ProcessId)`t$port`t$($_.CreationDate.ToString('s'))\" } }")
    out = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True, creationflags=NOWIN).stdout
    return [dict(zip(("pid", "port", "started"), l.split("	"))) for l in out.splitlines() if l.count("	") == 2]


LESSONS_MD = pathlib.Path(os.environ.get("NJQA_LESSONS_MD") or HERE.parent / "references" / "lessons.md")  # the env var is the tests' seam
NOT_A_BUG_HEAD = "## Not a bug: the owner's rulings"
CORRECTIONS_HEAD = "## the owner's corrections to Bug drafts"
NOT_A_BUG_PREFIX = "Not a bug: "
CORRECTION_PREFIX = "Bug draft correction: "
NOTE_RULING_PREFIX = "Owner ruling on a note: "  # his reason on a note (reject / question) is learned too, unasked


def learn_from_decisions(run, lessons=None):
    """Turns the owner's hub decisions into lessons every later leader reads: a rejected Bug draft or finding WITH his reason becomes a
    «Not a bug» ruling; an edited Bug draft records what he changed. Idempotent (a ruling already written is skipped). -> new lines."""
    lessons = pathlib.Path(lessons or LESSONS_MD)
    f = run.parent.parent.parent / "decisions" / run.parent.name / f"{run.name}.json"
    items = (read_json(f, {}) or {}).get("items") or {}
    rv = read_json(run / "review.json", {}) or {}
    titles = {f"ticket:{t.get('id')}": t.get("summary") or t.get("defect") for t in rv.get("tickets", [])}
    titles.update({f"finding:{x.get('id')}": x.get("title") for x in rv.get("findings", [])})
    notes = {f"note:{x.get('id')}": x.get("title") or x.get("headline") for x in rv.get("notes", [])}
    text = lessons.read_text(encoding="utf-8") if lessons.exists() else "# Lessons\n"
    day = now().date().isoformat()
    rulings, fixes = [], []
    data, scope = data_of(run), ls.work_scope(run)  # the same lesson also goes to the durable store, scoped to this work's project and preset
    shipped = False  # no rulings ship with the tool: lessons go to the durable store
    ref = f"{run.parent.name}/{run.name}"
    for k, d in items.items():  # a note the owner rejected or questioned WITH his words: a ruling the next test of that note must apply
        if not (k.startswith("note:") and notes.get(k) and data):
            continue
        said = [d] if d.get("decision") in ("reject", "question") else []
        # a question he asked and later closed keeps his words in history; a reject he reversed does not, and the answer is the crew's, not his
        said += [h for h in d.get("history") or [] if h.get("decision") == "question"]
        for why in dict.fromkeys((x.get("note") or "").strip() for x in said):
            if why:
                ls.add_if_new(data, f"{NOTE_RULING_PREFIX}{notes[k]} — {why}", "The owner ruled on this note's verdict in the hub; apply his words the next time this note is tested or judged.", scope,
                              {"kind": "decision", "ref": f"{ref} {k}"}, now=now())
    for k, d in items.items():
        if not k.startswith(("ticket:", "finding:")) or not titles.get(k):
            continue
        why = (d.get("note") or "").strip()
        if d.get("decision") == "reject" and why:
            line = f"- **{titles[k]}** — {why} ({day}, {run.name} {k.split(':', 1)[1]})."
            data and ls.add_if_new(data, f"{NOT_A_BUG_PREFIX}{titles[k]} — {why}", f"The owner rejected this {k.split(':', 1)[0]} in the hub and gave this reason: it is not a defect, so do not draft it again.", scope,
                          {"kind": "decision", "ref": f"{ref} {k}"}, now=now())
            if shipped and titles[k] not in text:
                rulings.append(line)
        elif d.get("decision") == "edit" and (d.get("edits") or why):
            what = " ".join("; ".join(f"{f}: {v}" for f, v in (d.get("edits") or {}).items() if f != "raw").split()) or why  # `raw` is the whole Jira text: it landed in every brief
            line = f"- **{titles[k]}** — {what} ({day}, {run.name} {k.split(':', 1)[1]})."
            data and ls.add_if_new(data, f"{CORRECTION_PREFIX}{titles[k]} — {what}", "The owner corrected this Bug draft in the hub; write the draft the way he corrected it.", scope,
                          {"kind": "decision", "ref": f"{ref} {k}"}, now=now())
            if shipped and line not in text:
                fixes.append(line)

    def put(t, head, lines):
        if not lines:
            return t
        if head not in t:
            t = t.rstrip("\n") + f"\n\n{head}\n"
        i = t.index(head)
        j = t.find("\n## ", i + len(head))
        j = len(t) if j < 0 else j
        return t[:j].rstrip("\n") + "\n" + "\n".join(lines) + "\n" + t[j:]

    new = put(put(text, NOT_A_BUG_HEAD, rulings), CORRECTIONS_HEAD, fixes)
    if new != text:
        lessons.write_text(new, encoding="utf-8")
        log(run, ev="learn", rulings=len(rulings), corrections=len(fixes))
    return rulings + fixes


LEARN_LOCK, LEARN_LOG, LEARN_STALE_MIN = "learn.lock", "learn.log", 30


def learn_lock_take(run):
    """True when the caller now owns <S>/learn.lock; False while a live learner holds it. A lock whose process is gone (or older than 30 min) is stale and taken over."""
    f = pathlib.Path(run) / LEARN_LOCK
    for _ in range(2):
        try:
            fd = os.open(str(f), os.O_WRONLY | os.O_CREAT | os.O_EXCL)
        except FileExistsError:
            d = read_json(f, {}) or {}
            try:
                old = (now() - dt.datetime.fromisoformat(d["at"])).total_seconds() / 60 > LEARN_STALE_MIN
            except (KeyError, ValueError):
                old = True
            if not old and d.get("pid") and proc_identity(d["pid"]):
                return False
            f.unlink(missing_ok=True)
            continue
        with os.fdopen(fd, "w", encoding="utf-8") as h:
            json.dump({"pid": os.getpid(), "at": now().isoformat()}, h)
        return True
    return False


def learn_worker(run):
    """The learning itself, run detached (or by hand): lessons from the owner's decisions, durable-lesson sync, Knowledge distill. Writes `learn-done`
    (counts) or `learn-failed` to the ledger and always frees the lock; a failure here never touches the task's own state. -> counts or None."""
    run = pathlib.Path(run)
    try:
        added = learn_from_decisions(run)
        data = data_of(run)
        found = ls.sync(data, now()) if data else {"promoted": [], "candidates": []}
        k = ks.distill(HERE.parents[2], data, lesson_context(run)["project"][0]) if data else None
        c = {"new": len(added) + len(found["promoted"]), "updated": len(k["merged"]) if k else 0, "drafts": len(k["created"]) if k else 0,
             "candidates": len(found["candidates"])}
        log(run, ev="learn-done", **c)
        print(f"learn-done: {c}")
        return c
    except Exception as e:  # noqa: BLE001: the learner may fail in any way; the task must not notice
        import traceback
        traceback.print_exc()
        log(run, ev="learn-failed", error=f"{type(e).__name__}: {e}"[:300])
        return None
    finally:
        (run / LEARN_LOCK).unlink(missing_ok=True)  # a lock left by a crashed worker is also taken over after 30 min or when its pid is gone


def learn_background(run):
    """Starts learn_worker as a hidden, detached process and returns at once.
    One learner per task (learn.lock); the child logs to <S>/learn.log. -> 'started' | 'running'."""
    run = pathlib.Path(run)
    if not learn_lock_take(run):
        return "running"
    try:
        log(run, ev="learn-start")  # before the spawn: a fast worker's learn-done must come after it
        kw = {"creationflags": NOWIN | 0x00000200} if os.name == "nt" else {"start_new_session": True}  # no console window + own process group
        with open(run / LEARN_LOG, "ab") as lg:
            child = subprocess.Popen([sys.executable, "-X", "utf8", str(pathlib.Path(__file__).resolve()), "learn", "--run", str(run), "--worker"],
                                     stdin=subprocess.DEVNULL, stdout=lg, stderr=lg, env={**os.environ, "PYTHONUTF8": "1"}, **kw)
        if (run / LEARN_LOCK).exists():  # a worker that already ended has freed it: never recreate it
            (run / LEARN_LOCK).write_text(json.dumps({"pid": child.pid, "at": now().isoformat()}), encoding="utf-8")
        return "started"
    except Exception:
        (run / LEARN_LOCK).unlink(missing_ok=True)
        raise


def proc_identity(pid):
    """{"image", "created"} of a live process: the pair that tells a reused PID from the process we recorded. None when it is gone."""
    try:
        pid = int(pid)
        if os.name == "nt":
            ps = f"$p = Get-Process -Id {pid} -ErrorAction SilentlyContinue; if ($p) {{ $p.ProcessName + [char]9 + $p.StartTime.ToString('o') }}"
            out = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True, creationflags=NOWIN, timeout=30).stdout.strip()
            image, _, created = out.partition("\t")
        else:
            q = lambda f: subprocess.run(["ps", "-o", f + "=", "-p", str(pid)], capture_output=True, text=True, timeout=30).stdout.strip()
            image, created = q("comm"), q("lstart")
        return {"image": image, "created": created} if image and created else None
    except Exception:
        return None


def same_process(pid, ident):
    """True only when PID `pid` is still the process whose identity (image and creation time) was recorded."""
    if not isinstance(ident, dict) or not ident.get("image") or not ident.get("created"):
        return False
    cur = proc_identity(pid)
    return bool(cur) and str(cur["image"]).lower() == str(ident["image"]).lower() and cur["created"] == ident["created"]


def kill_pid(pid, ident=None):
    """End one process tree by the PID an agent registered (never by image name). Not our own, not a system pid, and only if the process is still the one
    that was recorded (image and creation time match: a PID Windows gave to something else is never killed). -> True if asked."""
    if not isinstance(pid, int) or pid <= 4 or pid == os.getpid():
        return False
    if not same_process(pid, ident):
        return False
    cmd = ["taskkill", "/PID", str(pid), "/T", "/F"] if os.name == "nt" else ["kill", "-9", str(pid)]
    return subprocess.run(cmd, capture_output=True, creationflags=NOWIN).returncode == 0


def _at(s):
    return dt.datetime.fromisoformat(str(s))


def lease_windows(events, agents=None):
    """[(start, end)] of the leases in `events` (lease-start to its lease-end, or to now while it lives); `agents` limits it to those names."""
    out, open_ = [], {}
    for e in events:
        if e["ev"] == "lease-start" and (agents is None or e["agent"] in agents):
            open_[e["agent"]] = e["at"]
        elif e["ev"] == "lease-end" and e["agent"] in open_:
            out.append((_at(open_.pop(e["agent"])), _at(e["at"])))
    return out + [(_at(s), now()) for s in open_.values()]


def other_live_windows(exclude):
    """Windows of every live lease in the registry (any run) except the (run, agent) pairs in `exclude`: a browser started inside one of them
    cannot be attributed to the lease being closed."""
    out = []
    for r in guards.registry_all():
        if (r.get("run"), r.get("agent")) in exclude:
            continue
        try:
            end = _at(r["deadline"]) + dt.timedelta(minutes=float(r.get("grace_min", LEASE_GRACE_MIN)))
            start = _at(r["start"]) if r.get("start") else _at(r["deadline"]) - dt.timedelta(minutes=LEASE_MIN)
        except (KeyError, ValueError):
            continue
        if end >= now():
            out.append((start, end))
    return out


def sweep_orphans(run=None, windows=None, exclude=None):
    """Closes the agent Chromes nothing drives any more. Never raises.
    With `windows` (the lease or leases being closed) only browsers started inside them, and inside no other live lease, are closed;
    without it (the owner's explicit `sweep`) every orphan is."""
    try:
        rows = orphan_browsers()
        if windows is not None:
            others = other_live_windows(exclude or set())
            keep = []
            for r in rows:
                try:
                    st = _at(r["started"])
                except (KeyError, ValueError):
                    continue
                if any(a <= st <= b for a, b in windows) and not any(a <= st <= b for a, b in others):
                    keep.append(r)
            rows = keep
        for r in rows:
            subprocess.run(["taskkill", "/PID", str(r["pid"]), "/T", "/F"], capture_output=True, creationflags=NOWIN)
        if rows and run is not None:
            log(run, ev="sweep", closed=[r["pid"] for r in rows])
        return len(rows)
    except Exception:  # cleanup must never break a lease or a publish
        return 0


def calibrate(run):
    """Close-out: predicted vs actual per phase and per role into estimate-rates.json (estimate.calibrate)."""
    return estimate.calibrate(run, sys.modules[__name__])


def filing_logs(run):
    """Where the ENGINE records a request it filed (engine/lib/filed.ts recordFiled): the model never writes these."""
    env = [os.environ.get(k) for k in ("NJQA_FILED_CSV", "DEMO_FILED_CSV")]
    cands = [pathlib.Path(x) for x in env if x] + [run / "filed-requests.csv", run / "reports" / "filed-requests.csv", run.parent / "filed-requests.csv",
                                                      _TOOL / "engine" / "reports" / "filed-requests.csv"]
    return [c for c in cands if c.is_file()]


