# nj_qa part: verdict. Executed into nj_qa's own namespace by nj_qa.py (one module, same globals); lines moved unchanged from nj_qa.py.
# ---------------------------------------------------------------- Jira verdict
def working_days_between(created, today, weekend=None):
    """Working days after the filing day, up to and including today."""
    weekend = WEEKEND if weekend is None else weekend
    n, d = 0, created
    while d < today:
        d += dt.timedelta(days=1)
        if d.weekday() not in weekend:
            n += 1
    return n


def my_names(run=None, me=None):
    """Who 'me' is, as lower-case names: --me / NJQA_ME (several separated by | or ,), the hub profile (DATA/profile.json name_en, name_ar), JIRA_USER.
    Nothing is hard-coded: a teammate's own Bugs are reopened by their own name."""
    raw = []
    for v in (me, os.environ.get("NJQA_ME"), os.environ.get("JIRA_USER")):
        if v:
            raw += re.split(r"[|,]", v)
    data = data_of(run or None)
    prof = read_json(data / "profile.json", {}) if data else {}
    if isinstance(prof, dict):
        raw += [prof.get("name_en") or "", prof.get("name_ar") or ""]
    return {n.strip().lower() for n in raw if n and n.strip()}


def classify(status, reporter, created, today, delivered=None, me=None, run=None):
    """A note still failing on staging. `delivered` = when the developer handed it over (Dev completed / In QA), from the changelog.
    The owner decides whether the proposed action is carried out. `me` (a name or several) or the profile says whose Bug is 'reported by me'."""
    if status.strip().lower() in NOT_DELIVERED:
        return {"verdict": "not-delivered", "action": "none yet: the developer hasn't delivered it", "why": f"status {status}"}
    if working_days_between(delivered or created, today) < 1:
        return {"verdict": "too-new", "action": "retest after one working day", "why": "delivered less than one working day ago"}
    names = my_names(run, me if isinstance(me, str) else ("|".join(me) if me else None))
    if status.strip().lower() == "in qa" and (reporter or "").strip().lower() in names:
        return {"verdict": "not-fixed", "action": "reopen", "why": "In QA and reported by you"}
    why = "not In QA, or reported by someone else" if names else "not In QA, or who you are is not set (profile name in the hub, NJQA_ME or --me), so nothing is reopened"
    return {"verdict": "not-fixed", "action": "comment with mentions", "why": why}


# ---------------------------------------------------------------- plan
def plan_problems(plan, generic=True):
    """plan = {notes:[{id,stage_order,side,route}], routes:[{id,tester?,ticket_end?}]}. generic: an NJ-QA 2 work of a non-portal preset
    (no applicant/back-office sides, no portal walk: a route counts its cases instead)."""
    bad, routes = [], {r["id"] for r in plan.get("routes", [])}
    ids = [n["id"] for n in plan.get("notes", [])]
    for i in sorted({x for x in ids if ids.count(x) > 1}):
        bad.append(f"note {i} appears twice")
    for n in plan.get("notes", []):
        if n.get("route") not in routes:
            bad.append(f"note {n['id']} has no valid route ({n.get('route')})")
        if not isinstance(n.get("stage_order"), int):
            bad.append(f"note {n['id']} needs an integer stage_order")
    for r in plan.get("routes", []):  # the estimate and the lease are priced from this
        w = r.get("work")
        if not isinstance(w, dict) or not all(isinstance(w.get(x, 0), int) and w.get(x, 0) >= 0 for x in (*WORK_KEYS, "cases")) or not (w.get("cases", 0) or w.get("desks", 0) + w.get("files", 0) or (plan.get("preflight") or {}).get("form_only")):
            bad.append(f"route {r['id']} needs work {{cases}} (a whole number >= 1: the checks this route runs)")
    if (plan.get("preflight") or {}).get("reuse"):
        bad.append("preflight.reuse: never reuse an old parent record; create a fresh one in this run (values are stored when a record is saved)")
    used = {n.get("route") for n in plan.get("notes", [])}
    for r in sorted(routes - used):
        bad.append(f"route {r} has no notes")
    return bad


# ---------------------------------------------------------------- branches
# Notes drive the routes, so a branch no note names was never walked end to end.
# The process diagram drives branches.json instead: one row per decision outcome, each with an owner, and the owner's report must answer it.
def branch_check(run, final=True):
    """-> (problems, info). branches.json: {v:1, branches:[{id, desk, outcome, covers?:[..], leads_to?, owner: route:R|scav:AGENT|waived, why?, ticket?}]}.
    final=False checks the plan (before the crew starts); final=True also reads the owners' reports (publish, preview-check)."""
    run = pathlib.Path(run)
    if os.environ.get("NJQA_LEGACY_BRANCHES"):  # an imported run predates the gate: forward only
        return [], []
    bad, info = [], []
    bj = read_json(run / "branches.json", None)
    if bj is None or mode_of(run) == "script":   # no branch list = nothing to own; script only: the automator walks its own paths
        return bad, info
    rows = bj.get("branches") or []
    mode = mode_of(run)
    plan = read_json(run / "plan.json", {}) or {}
    routes = {r["id"] for r in plan.get("routes", [])}
    ids = [r.get("id") for r in rows]
    for r in rows:
        i = r.get("id") or "?"
        if not r.get("id") or ids.count(r["id"]) > 1:
            bad.append(f"branch {i}: needs a unique id")
        if not (r.get("outcome") or "").strip():
            bad.append(f"branch {i}: no outcome")
        o = (r.get("owner") or "").strip()
        if o == "waived":
            if not (r.get("why") or "").strip():
                bad.append(f"branch {i}: waived without a reason")
            else:
                info.append(f"WAIVED {i} {r.get('outcome')}: {r['why']}")
        elif o.startswith("route:") and o[6:] and (not routes or o[6:] in routes):
            if mode == "scavenge":
                bad.append(f"branch {i} ({r.get('outcome')}): mode scavenge tests no notes, so no route owns a branch: give it a scavenger or waive it")
        elif o.startswith("scav:") and o[5:]:
            if mode in ("notes", "fast"):
                bad.append(f"branch {i} ({r.get('outcome')}): mode {mode} runs no scavengers: give it a route, or leave it out (out of scope)")
        else:
            bad.append(f"branch {i} ({r.get('outcome')}): owner {o!r} must be route:<route id of plan.json>, scav:<scavenger name> or waived")
    if not final:
        return bad, info
    reps = []
    for f in sorted((run / "reports").glob("*/report.json")):
        d = read_json(f, None)
        if isinstance(d, dict):
            reps.append((f.parent.name, d))
    for r in rows:
        o, i = (r.get("owner") or "").strip(), r.get("id") or "?"
        if o == "waived" or not o:
            continue
        mine = [d for n, d in reps if (o.startswith("scav:") and (d.get("agent") == o[5:] or n == o[5:])) or (o.startswith("route:") and d.get("route") == o[6:])]
        entries = [b for d in mine for b in (d.get("branches") or []) if b.get("id") == i]
        if not mine:
            bad.append(f"branch {i} ({r.get('outcome')}): owner {o} has no report")
        elif not entries:
            bad.append(f"branch {i} ({r.get('outcome')}): owner {o} did not answer it in report.branches (walked or not walked + why)")
        elif any(b.get("walked") is True and (b.get("end") or "").strip() for b in entries):
            pass
        elif any(b.get("walked") is True for b in entries):
            bad.append(f"branch {i} ({r.get('outcome')}): marked walked but names no end screen or output reached (`end`)")
        elif any(b.get("walked") is False and (b.get("why") or "").strip() for b in entries):
            info.append(f"NOT-WALKED {i} ({r.get('outcome')}): {[b for b in entries if b.get('why')][0]['why']}")
        else:
            bad.append(f"branch {i} ({r.get('outcome')}): left unwalked with no reason")
    return bad, info


def branch_problems(run, final=True):
    return branch_check(run, final)[0]


def branches_for(run, agent, route=None):
    """The rows an agent owns, for its lease-start brief and its report-check."""
    rows = (read_json(pathlib.Path(run) / "branches.json", {}) or {}).get("branches") or []
    return [r for r in rows if r.get("owner") == f"scav:{agent}" or (route and r.get("owner") == f"route:{route}")]


# ---------------------------------------------------------------- tamper scan
SKIP_DIRS = {"node_modules", ".git", "evidence", "thumbs", "harvest", "Extensions"}  # Extensions: a browser profile's add-ons are not agent scripts


TEMPLATE_LIB = pathlib.Path(__file__).resolve().parents[1] / "automation" / "template" / "lib"
TEMPLATE_VERSIONS = TEMPLATE_LIB.parents[1] / "template-versions.json"  # stamp.mjs --freeze: {version: {file: sha256}}


def template_lib_copy(run, f):
    """True for <S>/automation/<Code>/lib/** or <S>/automation/NJ-QA/lib/** (template v5) byte-identical to the same file of the automation template's lib/ (reviewed code; its addInitScript lines are the engine's own), or to that file of a recorded older template version (a template fix
    during a run must not hold the live package). An edited copy matches no version and is scanned as usual."""
    parts = f.relative_to(run).parts
    if len(parts) < 2:  # a tester's copy of the package under kit/ is the same reviewed code; byte-identity still decides
        return False
    try:
        body = f.read_bytes()
        # a package's static gates (check.mjs, doctor.mjs) list the forbidden patterns as text and
        # never drive a browser. Skipped only while they import no Playwright, so a hack hidden in one is still scanned.
        if f.name in ("check.mjs", "doctor.mjs") and not re.search(rb"(from\s*['\"]|require\(\s*['\"]|import\(\s*['\"])(@playwright|playwright)", body):
            return True
        if "lib" not in parts[:-1]:
            return False
        # the file's path below the LAST «lib» folder (automation/NJ-QA/lib/**, kit/pkg-r1/NJ-QA/lib/**, <Code>/lib/** …), at any depth
        i = len(parts) - 1 - parts[::-1].index("lib", 1)
        sub = parts[i + 1:]
        ref = TEMPLATE_LIB.joinpath(*sub)
        # a Windows checkout of the same file has CRLF; line endings carry no code, so compare in LF form
        lf = body.replace(b"\r\n", b"\n")
        if ref.is_file() and ref.read_bytes().replace(b"\r\n", b"\n") == lf:  # identical up to line endings = same reviewed code
            return True
        import hashlib
        digests = {hashlib.sha256(x).hexdigest() for x in (body, lf, lf.replace(b"\n", b"\r\n"))}  # the registry was frozen from either form
        rel = "lib/" + "/".join(sub)
        return any(v.get(rel) in digests for v in json.loads(TEMPLATE_VERSIONS.read_text(encoding="utf-8")).values())
    except (OSError, ValueError, AttributeError):
        return False


def product_clone_files(run):
    """Files of a git clone of the product under test kept inside the run: tracked AND
    unmodified against the clone's HEAD. That is the product's own code (its tests use addInitScript), not an agent script. A file an agent
    added (untracked) or edited inside the clone is not in this set, so it is still scanned."""
    keep = set()
    for g in pathlib.Path(run).rglob(".git"):
        repo = g.parent
        if set(repo.relative_to(run).parts) & {"node_modules"}:
            continue
        try:
            tracked = subprocess.run(["git", "-C", str(repo), "ls-files", "-z"], capture_output=True, check=True).stdout.decode("utf-8", "replace").split("\0")
            dirty = subprocess.run(["git", "-C", str(repo), "diff", "--name-only", "-z", "HEAD"], capture_output=True, check=True).stdout.decode("utf-8", "replace").split("\0")
        except (OSError, subprocess.CalledProcessError):
            continue
        keep |= {(repo / t).resolve() for t in set(tracked) - set(dirty) if t}
    return keep


def script_files(run):
    """Every script an agent wrote or ran from the run folder: <S>/scripts/**, <S>/reports/**, and any other script under <S> (a tester that keeps its
    script beside the notes is scanned too), except an automation package's lib/ file identical to the template's and the unmodified tracked
    files of a product clone (product_clone_files). The guard hook scans what is written anywhere else."""
    out, product = [], product_clone_files(run)
    for f in sorted(pathlib.Path(run).rglob("*")):
        if f.is_file() and f.suffix in SCRIPT_EXT and not (set(f.relative_to(run).parts[:-1]) & SKIP_DIRS) and not template_lib_copy(run, f) and f.resolve() not in product:
            out.append(f)
    return out


def patched(scripts_dir, keep=None):
    """Scripts that alter staging traffic. Anything reached that way can't support a verdict. `keep(file, text)` drops a script that served no decided note."""
    hits = []
    d = pathlib.Path(scripts_dir)
    for f in sorted(d.rglob("*")) if d.exists() else []:
        if f.is_file() and f.suffix in SCRIPT_EXT and not (set(f.relative_to(d).parts[:-1]) & SKIP_DIRS):
            text = f.read_text(encoding="utf-8", errors="ignore")
            if keep and not keep(f, text):
                continue
            for line, _ in scan_text(text):
                hits.append(f"{f.name}:{line}")
    return hits


def patched_elsewhere(run, agent, keep=None):
    """Scripts outside scripts/ and reports/ whose path names this agent as a whole folder or file-name segment (t-R7 is not t-R7b's)."""
    a = (agent or "").lower()
    hits = []
    for f in script_files(run) if a else []:
        rel = f.relative_to(run)
        if rel.parts[0] in ("scripts", "reports") or not any(p.lower() == a or p.lower().startswith(a + ".") for p in rel.parts):
            continue
        text = f.read_text(encoding="utf-8", errors="ignore")
        if keep and not keep(f, text):
            continue
        for line, _ in scan_text(text):
            hits.append(f"{rel.as_posix()}:{line}")
    return hits


def note_ids_hit(file, text, note_ids):
    """Which notes does this script belong to: its name or its text names the note."""
    stem = file.stem.lower()
    found = set()
    for nid in note_ids:
        low = nid.lower()
        num = re.search(r"(\d+)$", low)
        digits = num.group(1) if num else ""
        if re.match(r"^n\d+$", low):
            if re.match(rf"^[ns]{digits}(?!\d)", stem) or re.search(rf"(?<![\w-]){low}(?!\d)", text.lower()):
                found.add(nid)
        elif low in stem or low in text.lower() or (digits and len(digits) >= 4 and digits in stem):
            found.add(nid)
    return found


def tamper_scan(run, live=False):
    """-> hits [{file, line, pattern, agent, notes[]}]. Marks the notes in review.json `tampered`; a verdict that rested on a
    patched path (fixed, not-fixed, too-new) becomes cannot-test and the tester's verdict is kept in tester_verdict."""
    rp = run / "review.json"
    rv = read_json(rp, None)
    events = load_events(run)
    leases = {}
    for e in events:
        if e["ev"] == "lease-start":
            leases.setdefault(e["agent"], set()).update(e.get("notes", []))
    note_ids = [n["id"] for n in (rv or {}).get("notes", [])]
    hits = []
    for f in script_files(run):
        text = f.read_text(encoding="utf-8", errors="ignore")
        found = scan_text(text)
        if not found:
            continue
        rel = f.relative_to(run)
        agent = rel.parts[1] if len(rel.parts) > 2 and rel.parts[0] in ("scripts", "reports") else ""
        hit_notes = note_ids_hit(f, text, note_ids)
        if not hit_notes:  # unlabeled script: every note its agent held
            hit_notes = {n for n in leases.get(agent, set()) if n in note_ids}
        for line, pattern in found:
            hits.append({"file": rel.as_posix(), "line": line, "pattern": pattern, "agent": agent, "notes": sorted(hit_notes)})
    if live:  # the Batch Monitor's scan: review.json is left alone, the ledger only hears about a new result
        shown = [{k: v for k, v in h.items() if k != "notes"} for h in hits]
        last = next((e for e in reversed(events) if e["ev"] == "tamper-scan"), None)
        if last is None or last.get("hits") != shown:
            log(run, ev="tamper-scan", hits=shown, live=True)
        return hits
    if rv:
        changed = False
        first = {}
        for h in hits:
            for nid in h["notes"]:
                first.setdefault(nid, h)
        for n in rv.get("notes", []):
            h = first.get(n["id"])
            if h and not n.get("tampered"):
                n["tampered"] = {"file": h["file"], "line": h["line"], "pattern": h["pattern"]}
                if n.get("verdict") in NEEDS_EVIDENCE:
                    n.setdefault("tester_verdict", n["verdict"])
                    n["verdict"] = "cannot-test"
                if n.get("verdict") in ("blocked", "cannot-test"):
                    n["block_cause"] = "tool"
                changed = True
        if changed:
            rp.write_text(json.dumps(rv, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    log(run, ev="tamper-scan", hits=[{k: v for k, v in h.items() if k != "notes"} for h in hits])
    return hits


def confine_problem(base, rel):
    """Why `rel` (an evidence path from a report or review) is not a file inside `base`, or None. An absolute path or a ../ walk out is refused."""
    try:
        b = pathlib.Path(base).resolve()
        (b / str(rel)).resolve().relative_to(b)  # an absolute path that lands INSIDE the run folder is fine (it refused 3 reports for nothing)
    except (ValueError, OSError):
        return "path is outside the run folder"
    return None


def evidence_under(base, rel):
    """None when `rel` under `base` is a real capture: inside the folder, decodable PNG/JPEG, non-blank, matching its sidecar sha256 (guards.evidence_problems)."""
    return confine_problem(base, rel) or guards.evidence_problems(pathlib.Path(base) / str(rel))


def name_problem(path):
    """Forward only: a run imported from before sets NJQA_LEGACY_EVIDENCE=1 and keeps its old file names."""
    return None if os.environ.get("NJQA_LEGACY_EVIDENCE") else evidence_name.name_problem(path)
