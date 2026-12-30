# nj_qa part: reports. Executed into nj_qa's own namespace by nj_qa.py (one module, same globals); lines moved unchanged from nj_qa.py.
# ---------------------------------------------------------------- reports
def report_problems(rep, base):
    bad = []
    if any(not isinstance(n, dict) for n in rep.get("notes", [])):  # scavengers wrote free-text remarks here and crashed report-check
        return ["notes must be objects ({id, verdict, ...}); free-text remarks go in `observations`"]
    run = base.parent.parent if base.parent.name == "reports" else base
    ids = [n.get("id") for n in rep.get("notes", []) if n.get("id")]
    decided = {n.get("id") for n in rep.get("notes", []) if n.get("verdict") in ("fixed", "not-fixed")}
    keep = lambda f, text: bool((note_ids_hit(f, text, ids) or set(ids)) & decided)  # same attribution as tamper_scan: a script named for N39 taints N39 only
    hits = patched(run / "scripts" / rep.get("agent", ""), keep) + patched(base, keep) + patched_elsewhere(run, rep.get("agent", ""), keep)
    if hits:
        bad.append(f"scripts alter the site's traffic ({', '.join(hits[:3])}): verdicts reached that way must be cannot-test")
    for field in ("agent", "route", "notes"):
        if field not in rep:
            bad.append(f"missing {field}")
    # a tester wrote ids C1/C2 and the director rewrote the report. Ids are notes.json's (or plan.json's) exactly.
    listed = {n.get("id") for f in ("notes.json", "plan.json") for n in ((read_json(run / f, {}) or {}).get("notes") or []) if isinstance(n, dict)}
    if listed and not re.match(r"(?i)scav", str(rep.get("agent", "")) + str(rep.get("route", ""))):
        bad += [f"{i}: not a note of this run (notes.json lists: {', '.join(sorted(str(x) for x in listed if x)[:8])}): use those ids exactly" for i in ids if i not in listed]
    fast = mode_of(run) == "fast"  # the director builds review.json from the report (review-from-report), so a decided note carries what it reads
    if fast:
        for n in rep.get("notes", []):
            if n.get("id") in decided:
                bad += [f"{n.get('id')}: missing {f}" for f in ("headline", "test_action", "expected") if not (n.get(f) or "").strip()]
                if not [c for c in n.get("criteria") or [] if isinstance(c, dict) and c.get("text") and c.get("result") in CRITERION_RESULTS]:
                    bad.append(f"{n.get('id')}: missing criteria (every requirement of the note's text as {{text, result, evidence}})")
    if rep.get("notes") and not rep.get("build"):
        bad.append("missing build: the model version and update date from the bottom of the screen")
    for n in rep.get("notes", []):
        i = n.get("id", "?")
        if n.get("verdict") not in VERDICTS:
            bad.append(f"{i}: verdict {n.get('verdict')} not allowed")
        if not (n.get("seen") or "").strip():
            bad.append(f"{i}: says nothing about what was seen on screen")
        if not (n.get("interpretation") or "").strip():
            bad.append(f"{i}: no interpretation")
        ev = n.get("evidence") or []
        if n.get("verdict") in NEEDS_EVIDENCE and not ev:
            bad.append(f"{i}: {n.get('verdict')} without evidence")
        if n.get("verdict") in NEEDS_EVIDENCE and ev and not any(pathlib.Path(str(p)).suffix.lower() in PICTURE_EXT for p in ev):
            bad.append(f"{i}: {n.get('verdict')} without a picture (png, jpg, gif or webp)")
        for p in ev:
            if name_problem(p):
                bad.append(f"{i}: {name_problem(p)}")
            if not (base / p).exists():
                bad.append(f"{i}: evidence file missing: {p}")
            elif (why := evidence_under(base, p)):
                bad.append(f"{i}: evidence {p} is not a real capture: {why}")
        if n.get("verdict") == "blocked" and not (n.get("blocked_reason") or "").strip():
            bad.append(f"{i}: blocked without the exact reason")
    mine = branches_for(run, rep.get("agent", ""), rep.get("route")) if (run / "branches.json").is_file() else []
    got = {b.get("id"): b for b in rep.get("branches") or []}
    # a route split over several leases; a branch an earlier lease of the same route already WALKED stands
    earlier = {b.get("id") for f in (run / "reports").glob("*/report.json") if rep.get("route") and f.parent.name != rep.get("agent")
               for o in [read_json(f, {}) or {}] if o.get("route") == rep.get("route")
               for b in o.get("branches") or [] if b.get("walked") is True and (b.get("end") or "").strip()}  # only WALKED answers carry over: an unwalked one stays this lease's to walk
    for r in mine:
        b = got.get(r.get("id"))
        if not b and r.get("id") in earlier:
            continue
        if not b:
            bad.append(f"branch {r.get('id')} ({r.get('outcome')}) is assigned to you: answer it in `branches` (walked + end, or not walked + why)")
            continue
        if b.get("walked") is True and not (b.get("end") or "").strip():
            bad.append(f"branch {r.get('id')}: walked, but `end` (the end screen or output reached) is empty")
        elif b.get("walked") is not True and not (b.get("why") or "").strip():
            bad.append(f"branch {r.get('id')}: not walked with no reason")
        for p in b.get("evidence") or []:
            if name_problem(p):
                bad.append(f"branch {r.get('id')}: {name_problem(p)}")
            elif not (base / p).exists():
                bad.append(f"branch {r.get('id')}: evidence file missing: {p}")
            elif (why := evidence_under(base, p)):
                bad.append(f"branch {r.get('id')}: evidence {p} is not a real capture: {why}")
    return bad


# ---------------------------------------------------------------- review.json
def review_problems(rv, run):
    """Contract v1 (docs/ARCHITECTURE.md 3.3, 3.4, 6). Every problem is a line the hub shows."""
    bad = []
    if not isinstance(rv, dict) or rv.get("v") != 1:
        return ["review.json: v must be 1"]
    if rv.get("state") not in ("draft", "filed"):
        bad.append("review.json: state must be draft|filed")
    for n in rv.get("notes", []):
        i = n.get("id", "?")
        v = n.get("verdict")
        if v not in VERDICTS:
            bad.append(f"{i}: verdict {v} not allowed")
            continue
        if v in NEEDS_EVIDENCE:
            ev = n.get("evidence") or []
            if not ev:
                bad.append(f"{i}: {v} with no evidence")
            if ev and not any(pathlib.Path(str(e.get("path", ""))).suffix.lower() in PICTURE_EXT for e in ev):
                bad.append(f"{i}: {v} without a picture (png, jpg, gif or webp)")
            for e in ev:
                if name_problem(e.get("path", "")):
                    bad.append(f"{i}: {name_problem(e.get('path', ''))}")
                if not (run / e.get("path", "")).is_file():
                    bad.append(f"{i}: evidence file missing: {e.get('path')}")
                elif (why := evidence_under(run, e.get("path", ""))):
                    bad.append(f"{i}: evidence {e.get('path')} is not a real capture: {why}")
            for f in ("headline", "test_action", "expected"):
                if not (n.get(f) or "").strip():
                    bad.append(f"{i}: missing {f}")
        crit = n.get("criteria") or []
        for c in crit:
            if c.get("result") not in CRITERION_RESULTS:
                bad.append(f"{i}: criterion result {c.get('result')} not allowed")
        results = [c.get("result") for c in crit]
        if v == "fixed" and any(r in ("fail", "blocked") for r in results):
            bad.append(f"{i}: fixed, but a criterion is {'fail' if 'fail' in results else 'blocked'}")
        # «fixed» = EVERY requirement of the note's text
        # is a criterion row and each one passed. A note with no criteria, or with a part not checked, is never «fixed».
        if v == "fixed" and not crit:
            bad.append(f"{i}: fixed, but no criteria: list every requirement of the note's text as a criterion with its own evidence")
        if v == "fixed" and any(r not in ("pass", "n/a") for r in results):
            bad.append(f"{i}: fixed, but a criterion is not passed ({', '.join(sorted({str(r) for r in results if r not in ("pass", "n/a")}))}): every part must be checked before «fixed» (and before a sub-task is moved to Done)")
        if v == "not-fixed" and crit and "fail" not in results:
            bad.append(f"{i}: not-fixed, but no criterion fails")
        bc = n.get("block_cause")
        if bc is not None and (v not in ("blocked", "cannot-test") or bc not in BLOCK_CAUSES):
            bad.append(f"{i}: block_cause {bc!r} needs verdict blocked or cannot-test and one of {', '.join(sorted(BLOCK_CAUSES))}")
        if n.get("tampered") and v == "fixed":
            bad.append(f"{i}: fixed on a path a tampered script touched ({n['tampered'].get('file')}:{n['tampered'].get('line')})")
    for f in rv.get("findings", []):
        if (f.get("leader") or {}).get("decision") not in FINDING_DECISIONS:
            bad.append(f"finding {f.get('id', '?')}: no leader decision")
        # a kept finding the owner approves must be fileable at once; not worth a Bug = dropped
        if (f.get("leader") or {}).get("decision") == "kept" and f.get("draft") not in {t.get("id") for t in rv.get("tickets", [])}:
            bad.append(f"finding {f.get('id', '?')}: kept without a Bug draft in tickets[] (draft it, or drop it with the reason)")
    return bad + wording_problems(rv) + guards.quote_problems(rv, run)


# ---------------------------------------------------------------- wording lint
HEADLINE_MAX = 160
BANNED_WORDS = re.compile(
    r"(?i)(\b(probe|lease|kit|tester|leader|harvester|scavenger|too-new|not-fixed|cannot-test|review\.json|t-r\d\w*)\b"
    r"|\bR[1-9]\b|\.(json|md|ts|mjs|py|txt|log)\b|\breports/|مسار تجريبي|أداة تسجل|الأداة تسجل)")
BUG_BLOCKS = ("🐞", "🪜", "✅", "❌", "📎")
BUG_FORBIDDEN = re.compile(r"(?im)^\W*(priority|severity|labels?|assignee|environment|related|verdict|source)\b|^\W*(الأولوية|الخطورة)\s*:")


def _texts(x):
    """Every string inside x (str | list | dict)."""
    if isinstance(x, str):
        yield x
    elif isinstance(x, list):
        for y in x:
            yield from _texts(y)
    elif isinstance(x, dict):
        for y in x.values():
            yield from _texts(y)


def wording_problems(rv):
    """The mechanical half of the review-page writing standard.
    Runs on every republish, an imported run included (its text is words, not evidence)."""
    bad = []

    def jargon(who, parts):
        for t in _texts(parts):
            plain = re.sub(r"«[^»]*»", " ", t)   # on-screen text in «» is quoted as it is
            m = BANNED_WORDS.search(plain)
            if m:
                bad.append(f"{who}: wording: «{m.group(0)}» is internal jargon or a file name; say it in plain Arabic")
                return
    for n in rv.get("notes", []):
        i = n.get("id", "?")
        h = (n.get("headline") or "").strip()
        if len(h) > HEADLINE_MAX:
            bad.append(f"{i}: wording: headline is {len(h)} characters, keep it to one sentence of at most {HEADLINE_MAX}")
        if n.get("verdict") in ("fixed", "not-fixed", "too-new") and not re.search("[✅❌]", n.get("current") or ""):
            bad.append(f"{i}: wording: «ما رأيناه» needs a ✅ or ❌ on each fact (one fact per line)")
        jargon(i, [n.get(k) for k in ("headline", "test_action", "expected", "current")]   # structured values (who, kind, from, to) are not prose
               + [(n.get("proposed_action") or {}).get("text"), (n.get("override") or {}).get("reason")]
               + [[c.get("text"), c.get("detail")] for c in n.get("criteria") or []] + [x.get("text") for x in n.get("interp") or []])
    for f in rv.get("findings", []):
        jargon(f"finding {f.get('id', '?')}", [f.get(k) for k in ("title", "screen", "seen", "expected")])
    for t in rv.get("tickets", []):
        i = t.get("id", "?")
        raw = t.get("raw") or ""
        miss = [e for e in BUG_BLOCKS if e not in raw]
        if miss:
            bad.append(f"ticket {i}: wording: the Jira text lacks the block emoji(s) {' '.join(miss)} (🐞 المشكلة · 🪜 الخطوات · ✅ المتوقع · ❌ الفعلي · 📎 الدليل)")
        if BUG_FORBIDDEN.search(raw):
            bad.append(f"ticket {i}: wording: the Jira text carries a Priority/Severity/Labels/Assignee/Environment/Related/Verdict/Source line; those are fields, not text")
        jargon(f"ticket {i}", [t.get(k) for k in ("defect", "summary", "problem", "steps", "expected", "actual", "raw")])
    return bad


def review_of(run):
    return read_json(run / "review.json", None)


def preview_problems(inp, tester_dir):
    """The old review-input.json, kept so a run from before the hub still checks."""
    bad = []
    for n in inp.get("notes", []):
        i = n.get("id", "?")
        if n.get("status") in ("✅", "❌"):
            shots = ([n["image"]] if n.get("image") else []) + list(n.get("images") or [])
            if not shots:
                bad.append(f"{i}: a verdict with no screenshot")
            for s in shots:
                if name_problem(s):
                    bad.append(f"{i}: {name_problem(s)}")
                if not (tester_dir / s).exists():
                    bad.append(f"{i}: screenshot missing: {s}")
                elif (why := evidence_under(tester_dir, s)):
                    bad.append(f"{i}: screenshot {s} is not a real capture: {why}")
            for f in ("headline", "test_action", "expected"):
                if not (n.get(f) or "").strip():
                    bad.append(f"{i}: missing {f}")
    for o in inp.get("outside", []):
        if not (o.get("leader") or "").strip():
            bad.append(f"finding «{o.get('title', '?')}»: no leader decision")
    return bad


def run_thumbs(run):
    """480 px WebP thumbs for every evidence picture. Pillow comes from uv, or from the interpreter if it is already there."""
    script = str(HERE / "thumbs.py")
    for cmd in (["uv", "run", "--quiet", "--with", "pillow", "python", "-X", "utf8", script, "--run", str(run)],
                [sys.executable, "-X", "utf8", script, "--run", str(run)]):
        try:
            r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", creationflags=NOWIN)
        except OSError:
            continue
        if r.returncode == 0:
            return True, r.stdout.strip()
    return False, "thumbs.py failed (needs pillow: uv run --with pillow)"


def publish(run, thumbs=True):
    """-> (ok, problems). Appends review-ready or review-blocked; never a half-ready review."""
    rp = run / "review.json"
    if not rp.exists() and mode_of(run) == "script":  # script only: the automator's handover is the output; no review exists and none is written
        problems = handover_problems(run, load_events(run))
        if problems:
            log(run, ev="review-blocked", problems=problems)
            return False, problems
        log(run, ev="handover-ready", handover=HANDOVER)
        evs = load_events(run)
        sweep_orphans(run, lease_windows(evs), {(str(pathlib.Path(run).resolve()), e["agent"]) for e in evs if e["ev"] == "lease-start"})
        return True, []
    if not rp.exists():
        log(run, ev="review-blocked", problems=["review.json is missing"])
        return False, ["review.json is missing"]
    tamper_scan(run)
    problems = stale_problems(read_json(rp, None) or {}, run) + review_problems(read_json(rp, None), run) + branch_problems(run) + qa_crew.judge_problems(run, sys.modules[__name__])
    if problems:
        log(run, ev="review-blocked", problems=problems)
        return False, problems
    if thumbs:
        ok, msg = run_thumbs(run)
        if not ok:
            problems = [msg]
            log(run, ev="review-blocked", problems=problems)
            return False, problems
    log(run, ev="review-ready", notes=len(read_json(rp, {}).get("notes", [])))
    evs = load_events(run)
    sweep_orphans(run, lease_windows(evs), {(str(pathlib.Path(run).resolve()), e["agent"]) for e in evs if e["ev"] == "lease-start"})
    return True, []


# ---------------------------------------------------------------- findings
def decision_items(run):
    """{ 'ticket:T1': 'approve', ... } from the hub's decisions file; the old Edge export is the fallback."""
    f = run.parent.parent.parent / "decisions" / run.parent.name / f"{run.name}.json"
    d = read_json(f, None)
    if d:
        return {k: v.get("decision") for k, v in (d.get("items") or {}).items()}
    old = read_json(run / "tester" / "decisions-from-edge.json", {}) or {}
    return {("ticket:" if x.get("kind") in ("t", "ticket") else "note:") + x["id"]: x.get("decision") for x in old.get("items", [])}


def findings_funnel(base):
    """Defects found outside the notes: what agents reported, what the leader kept as Bug drafts, what the owner decided. Data requests are not defects."""
    found = 0
    for f in sorted((base / "reports").glob("*/report.json")):
        found += len((read_json(f, {}) or {}).get("findings") or [])
    src = review_of(base) or read_json(base / "tester" / "review-input.json", {}) or {}
    tickets = src.get("tickets", [])
    kept = {t["id"] for t in tickets if not (t.get("summary") or t.get("defect") or "").startswith("طلب بيانات")}
    dec = decision_items(base)
    tk = {i: dec.get(f"ticket:{i}") for i in kept}
    approved = sum(v in ("approve", "edit") for v in tk.values())
    rejected = sum(v == "reject" for v in tk.values())
    questioned = sum(v == "question" for v in tk.values())
    return {"found": found, "kept": len(kept), "approved": approved, "rejected": rejected, "questioned": questioned,
            "undecided": len(kept) - approved - rejected - questioned}


def knowledge_line(data, project):
    """Runs the distill for one project and says what it did (a missing node is a plain line, never a failure)."""
    r = ks.distill(HERE.parents[2], data, project)
    if r is None:
        return "knowledge: not distilled (node is missing or the distill failed; run `knowledge distill` later)"
    return f"knowledge ({r['project']}): {len(r['created'])} new draft(s) wait for the owner, {len(r['merged'])} merged, {len(r['stale'])} marked stale"
