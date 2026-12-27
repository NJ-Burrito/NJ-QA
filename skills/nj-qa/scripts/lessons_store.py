"""NJ-QA 2 durable lessons: the part of the learning that outlives one run. Stdlib only.

The store lives in the DATA folder (never in the tool folder), next to runs/:
  lessons/lessons.jsonl   one record per line, append-only. A change (edit, accept, retire, restore) is a NEW record with the same id;
                          the last record of an id is the lesson. Nothing is ever deleted or rewritten.
  lessons/hits.jsonl      one line each time lessons are printed to an agent ({at, run, agent, role, ids}); a lesson's hits and
                          last_used are counted from it.
A record: {v:1, id, rev, rule, why, scope{project?, preset?, type?, service?, role?}, source{kind, ref}, created, at, status, by?}
  status  active    printed to every agent whose work matches the scope (binding)
          candidate found by the tool (a wall seen in 2 runs), waits for the owner to accept or retire it; never printed as binding
          retired   kept, never printed
  kind    run | decision | wall | session | import-1.0
The same rules are written in mcp/lib/lessons.mjs (the hub and the MCP tools); mcp/test/lessons.test.mjs proves the two agree on norm() and id().
"""
import datetime as dt, hashlib, json, os, pathlib, re, unicodedata

SCOPE_KEYS = ("project", "preset", "type", "service", "role")
KINDS = ("run", "decision", "wall", "session", "import-1.0")
MIN_WALL_KEY = 15  # a normalised wall shorter than this is too generic to be called "the same wall"
_TASHKEEL = re.compile("[ً-ْـ]")


def norm(s):
    """The comparison form of a rule: NFKC, lower case, Arabic diacritics and tatweel dropped, everything but letters and digits is one space."""
    s = _TASHKEEL.sub("", unicodedata.normalize("NFKC", str(s or "")).lower())
    return " ".join("".join(c if unicodedata.category(c)[0] in "LN" else " " for c in s).split())


def lesson_id(rule):
    return "L-" + hashlib.sha1(norm(rule).encode("utf-8")).hexdigest()[:10]


def wall_key(text):
    """A wall's error text without paths and numbers (serials, times), so the same wall in two runs gives the same key."""
    t = re.sub(r"[A-Za-z]:\\\S+|\S*[\\/]\S+", " ", str(text or ""))
    return norm(re.sub(r"\d+", " ", t))


SCRUBS = [(re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+"), "<email>"), (re.compile(r"(?<!\d)(?:07\d{8}|\d{10})(?!\d)"), "<number>"),
          (re.compile(r"\b(password|passwd|pwd|pin|otp|token)\s*[:=]\s*\S+", re.I), r"\1: <hidden>"), (re.compile(r"\bTU\d\b"), "the back-office account")]


def scrub(s):
    """A lesson never carries a credential or a personal value: an email, a 10-digit number (national ID, phone), a «password: value» pair and the
    staging back-office user name are replaced (a 11-12 digit request serial stays). mcp/lib/lessons.mjs has the same expressions."""
    t = str(s or "")
    for rx, to in SCRUBS:
        t = rx.sub(to, t)
    return t


def now_iso(now=None):
    return (now or dt.datetime.now().replace(microsecond=0)).isoformat()


# ---------------------------------------------------------------- files
def store_file(data):
    return pathlib.Path(data) / "lessons" / "lessons.jsonl"


def hits_file(data):
    return pathlib.Path(data) / "lessons" / "hits.jsonl"


def _lines(f):
    out = []
    try:
        text = pathlib.Path(f).read_text(encoding="utf-8-sig")
    except OSError:
        return out
    for line in text.splitlines():
        try:
            e = json.loads(line)
        except ValueError:
            continue  # a writer may be mid-append
        if isinstance(e, dict):
            out.append(e)
    return out


def _append(f, obj):
    f = pathlib.Path(f)
    f.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(str(f), os.O_WRONLY | os.O_APPEND | os.O_CREAT)  # one write of one whole line
    try:
        os.write(fd, (json.dumps(obj, ensure_ascii=False) + "\n").encode("utf-8"))
    finally:
        os.close(fd)


def fold(data):
    """id -> the latest record of that lesson (file order = time order)."""
    out = {}
    for e in _lines(store_file(data)):
        if e.get("id") and isinstance(e.get("rule"), str):
            out[e["id"]] = e
    return out


def with_hits(data, lessons):
    n, last = {}, {}
    for h in _lines(hits_file(data)):
        for i in h.get("ids") or []:
            n[i] = n.get(i, 0) + 1
            last[i] = max(last.get(i, ""), str(h.get("at") or ""))
    return [{**x, "hits": n.get(x["id"], 0), "last_used": last.get(x["id"])} for x in lessons]


def add_if_new(data, rule, why, scope, source, status="active", lid=None, by=None, now=None):
    """Appends a lesson unless one with this id or the same normalised rule exists (in any status: a retired lesson is not brought back by a
    re-import). -> the record, or None."""
    rule = scrub(" ".join(str(rule or "").split()))
    if not rule:
        return None
    cur = fold(data)
    lid = lid or lesson_id(rule)
    if lid in cur or any(norm(x["rule"]) == norm(rule) for x in cur.values()):
        return None
    at = now_iso(now)
    sc = {k: scope[k] for k in SCOPE_KEYS if scope and scope.get(k)}
    rec = {"v": 1, "id": lid, "rev": 1, "rule": rule, "why": scrub(" ".join(str(why or "").split())), "project": sc.get("project") or "DEMO",
           "scope": sc, "source": source, "created": at, "at": at, "status": status}
    if by:
        rec["by"] = by
    _append(store_file(data), rec)
    return rec


# ---------------------------------------------------------------- scope
def matches(scope, ctx):
    """Every key the lesson names must match the work; a key it leaves out matches anything. A role the caller did not give is not checked."""
    for k in SCOPE_KEYS:
        want = str((scope or {}).get(k) or "").strip().lower()
        if not want:
            continue
        have = ctx.get(k)
        if k == "role" and not have:
            continue
        have = [have] if isinstance(have, str) else list(have or [])
        if want not in [str(h).strip().lower() for h in have if h]:
            return False
    return True


def for_work(data, ctx):
    """Active lessons of the store that match this work, newest first by `at`. Candidates and retired lessons are not returned."""
    got = [x for x in fold(data).values() if x.get("status") == "active" and matches(x.get("scope"), ctx)]
    return sorted(got, key=lambda x: (str(x.get("created") or ""), x["id"]))


def candidates(data):
    return [x for x in fold(data).values() if x.get("status") == "candidate"]


def record_hits(data, run_name, agent, role, ids, now=None):
    if ids:
        _append(hits_file(data), {"at": now_iso(now), "run": run_name, "agent": agent or "cli", "role": role or "", "ids": list(ids)})


# ---------------------------------------------------------------- learning across runs
def _read_work(d):
    try:
        return json.loads((pathlib.Path(d) / "work.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return None


def work_scope(work_dir):
    """The {project, preset} a work's lessons belong to; a folder without work.json is a 1.0 one project service."""
    w = _read_work(work_dir)
    if not w:
        return {"project": "DEMO", "preset": "demo-portal"}
    return {"project": str(w.get("project") or ""), "preset": str(w.get("preset") or "generic")}


def _common(scopes):
    """The scope every source shares (a field they disagree on is dropped, so the lesson is never narrower than its evidence)."""
    out = {}
    for k in ("project", "preset"):
        vals = {s.get(k) for s in scopes}
        if len(vals) == 1 and next(iter(vals)):
            out[k] = next(iter(vals))
    return out


def _work_dirs(data):
    runs = pathlib.Path(data) / "runs"
    if not runs.is_dir():
        return
    for r in sorted(p for p in runs.iterdir() if p.is_dir()):
        for w in sorted(p for p in r.iterdir() if p.is_dir()):
            yield r.name, w


def promote_run_lessons(data, now=None):
    """A rule recorded in the lessons.jsonl of services in 2 DIFFERENT runs becomes a durable lesson. -> the new records."""
    seen = {}
    for run_name, w in _work_dirs(data):
        for e in _lines(w / "lessons.jsonl"):
            if isinstance(e.get("rule"), str) and not e.get("repeat_of"):
                seen.setdefault(norm(e["rule"]), []).append((run_name, w, e))
    added = []
    for key, hits in seen.items():
        if not key or len({r for r, _, _ in hits}) < 2:
            continue
        first = hits[0][2]
        refs = sorted({f"{r}/{w.name}" for r, w, _ in hits})
        n = len({r for r, _, _ in hits})
        why = first.get("why") or f"Recorded in {n} different runs (cause: {first.get('cause', 'tooling')}); a rule that came back is a rule for every later run."
        rec = add_if_new(data, first["rule"], why, _common([work_scope(w) for _, w, _ in hits]), {"kind": "run", "ref": "; ".join(refs[:4])}, now=now)
        if rec:
            added.append(rec)
    return added


def _error_of(wall_md):
    try:
        t = pathlib.Path(wall_md).read_text(encoding="utf-8-sig")
    except OSError:
        return ""
    m = re.search(r"(?is)\*\*Error:?\*\*:?\s*(.*?)(?=\n\s*\*\*[A-Za-z]+:?\*\*|\Z)", t)
    return " ".join(m.group(1).split()) if m else ""


def wall_candidates(data, now=None):
    """The same wall text (normalised: no paths, no numbers) in walls of 2 different runs becomes a CANDIDATE lesson for the owner. -> new records."""
    seen = {}
    for run_name, w in _work_dirs(data):
        for f in sorted((w / "walls").glob("*.md")) if (w / "walls").is_dir() else []:
            err = _error_of(f)
            key = wall_key(err)
            if len(key) >= MIN_WALL_KEY:
                seen.setdefault(key, []).append((run_name, w, f, err))
    added = []
    cur = fold(data)
    for key, hits in seen.items():
        runs = sorted({r for r, _, _, _ in hits})
        wid = "W-" + hashlib.sha1(key.encode("utf-8")).hexdigest()[:10]
        if len(runs) < 2 or wid in cur:
            continue
        text = hits[0][3][:220]
        refs = [f"{r}/{w.name}/{f.stem}" for r, w, f, _ in hits]
        rec = add_if_new(data, f"Recurring wall: {text}",
                         f"The same wall stopped agents in {len(runs)} different runs ({', '.join(runs[:3])}); decide the rule that prevents it, then accept this lesson or retire it.",
                         _common([work_scope(w) for _, w, _, _ in hits]), {"kind": "wall", "ref": "; ".join(refs[:4])}, status="candidate", lid=wid, now=now)
        if rec:
            added.append(rec)
    return added


def sync(data, now=None):
    """Everything the tool learns by itself from the runs folder: promotions, then wall candidates. Idempotent."""
    return {"promoted": promote_run_lessons(data, now), "candidates": wall_candidates(data, now)}
