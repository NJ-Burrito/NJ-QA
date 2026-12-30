"""NJ-QA guards that run in code, not in prose (METHOD-FIXES.md, objections 1 to 5).

Imported by nj_qa.py (tamper scan, evidence truth, leases) and by guard_hook.py (the PreToolUse hook every crew agent carries in its own
frontmatter). Standard library only, so a hook starts fast and fails the same way on every machine.

 * scan_text        script patterns that alter what staging sees or does (route, init scripts, fetch in evaluate, request.post, setContent)
 * evidence_problems  a screenshot is a real, non-blank, decodable file (PNG chunks and CRC, JPEG markers, MP4/WebM/PDF/GIF magic), never a name
 * quote_problems   «quoted on-screen text» a review cites must exist in something an agent actually wrote
 * decide            the hook's whole decision as one pure function (Jira, Azure and mail secrets and writes are the director's only)
"""
import datetime as dt, hashlib, json, os, pathlib, posixpath, re, struct, sys, tempfile, zlib
from leases import LEASE_GRACE_MIN

# ---------------------------------------------------------------- tamper scan (objection 2, T2)
PATCH_SIGNS = re.compile(
    r"\.route\(|\.fulfill\(|route\.continue\([^)]*(postData|headers)|continue\(\s*\{[^}]*postData|"
    r"Fetch\.(enable|fulfillRequest|continueRequest)|Network\.(setRequestInterception|setExtraHTTPHeaders|emulateNetworkConditions)|"
    r"page\.unroute|setExtraHTTPHeaders|routeFromHAR|routeWebSocket|"
    r"addInitScript|evaluateOnNewDocument|addScriptTag|exposeFunction|exposeBinding|"
    r"\.setContent\(|"
    r"\brequest\.(post|put|patch|delete|fetch|newContext)\(|\bAPIRequestContext\b|\.dispatchEvent\(")
EVAL_VALUE = re.compile(r"\.value\s*=(?!=)")  # `.value =` inside an evaluate(...) writes a field the way no user does
# inside an evaluate window: a request sent from the page, a synthetic submit, a beacon
EVAL_BAD = re.compile(r"\bfetch\s*\(|XMLHttpRequest|sendBeacon|\.requestSubmit\s*\(|\.submit\s*\(\s*\)")


def scan_text(text):
    """-> [(line, pattern)] for one script's text."""
    hits = []
    lines = text.splitlines()
    for i, line in enumerate(lines, 1):
        if line.lstrip().startswith(("//", "/*", "*", "#")):  # a comment that names the rule («Never .route()») is not a patch
            continue
        m = PATCH_SIGNS.search(line)
        if m:
            hits.append((i, m.group(0).strip()[:40]))
    for m in re.finditer(r"evaluate\w*\(", text):  # the next 400 characters of an evaluate call
        window = text[m.end(): m.end() + 400]
        v = EVAL_VALUE.search(window)
        if v:
            hits.append((text.count("\n", 0, m.end() + v.start()) + 1, ".value = (in evaluate)"))
        b = EVAL_BAD.search(window)
        if b:
            hits.append((text.count("\n", 0, m.end() + b.start()) + 1, b.group(0).strip()[:24] + " (in evaluate)"))
    return sorted(set(hits))


# ---------------------------------------------------------------- evidence truth (objection 2, T3)
MIN_EVIDENCE_BYTES = 200
PNG_SIG = b"\x89PNG\r\n\x1a\n"


def _png_problems(data):
    """A PNG that really decodes: signature, IHDR, every chunk CRC, IDAT inflates to exactly the pixel bytes, IEND, not one flat colour."""
    if not data.startswith(PNG_SIG):
        return "not a PNG (no PNG signature)"
    pos, idat, ihdr, end = 8, bytearray(), None, False
    while pos + 12 <= len(data):
        (n,) = struct.unpack(">I", data[pos:pos + 4])
        kind, body = data[pos + 4:pos + 8], data[pos + 8:pos + 8 + n]
        crc = data[pos + 8 + n:pos + 12 + n]
        if len(body) != n or len(crc) != 4:
            return "PNG is cut short"
        if zlib.crc32(kind + body) & 0xFFFFFFFF != struct.unpack(">I", crc)[0]:
            return f"PNG chunk {kind.decode('latin1')} is corrupt (bad CRC)"
        if kind == b"IHDR":
            ihdr = struct.unpack(">IIBBBBB", body)
        elif kind == b"IDAT":
            idat += body
        elif kind == b"IEND":
            end = True
            break
        pos += 12 + n
    if not ihdr or not end:
        return "PNG has no header or no end"
    w, h, depth, ctype, _, _, inter = ihdr
    if w < 1 or h < 1:
        return "PNG is 0 pixels"
    if h > 1600 and h > 1.6 * w:  # ratio: whole-page PDF renders (1600x1860) and slides (1500x1800) pass; 9614 past shots checked. viewport only: a 1368x2900 «viewport» was a full-page shot by another name
        return f"PNG is {w}x{h}: taller than any viewport, a full-page capture; take one viewport shot per fact"
    try:
        raw = zlib.decompress(bytes(idat))
    except zlib.error:
        return "PNG pixel data does not decompress"
    chans = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}.get(ctype)
    if chans and inter == 0:
        want = h * (1 + (w * chans * depth + 7) // 8)
        if len(raw) != want:
            return f"PNG pixel data is {len(raw)} bytes, a {w}x{h} image needs {want}"
    if chans and inter == 0 and len(raw) > 4096:
        stride = len(raw) // h
        body = bytearray()
        for y in range(h):  # drop each row's filter byte; what is left are filtered pixel bytes
            body += raw[y * stride + 1:(y + 1) * stride]
        # a flat page is one colour (filter 0) or zeros after a Sub/Up filter; a real screenshot has text, edges, anti-aliasing, a ring
        if len(set(body)) <= 2 or (len(body) - body.count(0)) / len(body) < 0.0002:
            return "PNG is one flat colour (a blank page proves nothing)"
    return None


def evidence_problems(path):
    """None when `path` is a real evidence file, else the reason in one line. A name or an existing path is never enough (T3)."""
    p = pathlib.Path(path)
    if not p.is_file():
        return "file does not exist"
    size = p.stat().st_size
    if size == 0:
        return "file is empty (0 bytes)"
    ext = p.suffix.lower()
    if ext in (".md", ".txt", ".json"):
        return None if p.read_bytes().strip() else "text file is blank"
    if size < MIN_EVIDENCE_BYTES:
        return f"file is only {size} bytes, too small to be a capture"
    data = p.read_bytes()
    bad = None
    if ext == ".png":
        bad = _png_problems(data)
    elif ext in (".jpg", ".jpeg"):
        bad = None if data[:2] == b"\xff\xd8" and data.rstrip(b"\0")[-2:] == b"\xff\xd9" else "not a complete JPEG"
    elif ext == ".gif":
        bad = None if data[:4] == b"GIF8" else "not a GIF"
    elif ext == ".pdf":
        bad = None if data[:5] == b"%PDF-" else "not a PDF"
    elif ext == ".mp4":
        bad = None if data[4:8] == b"ftyp" else "not an MP4 (no ftyp box)"
    elif ext == ".webm":
        bad = None if data[:4] == b"\x1aE\xdf\xa3" else "not a WebM"
    if bad:
        return bad
    side = p.with_name(p.name + ".evidence.json")  # optional sidecar written by the capture helper: url, time, locator text, sha256
    if side.is_file():
        try:
            want = json.loads(side.read_text(encoding="utf-8")).get("sha256")
        except (OSError, ValueError):
            return "sidecar .evidence.json is unreadable"
        if want and want.lower() != hashlib.sha256(data).hexdigest():
            return "sha256 in the sidecar does not match the file (the picture was changed after capture)"
    return None


def norm(t):
    return re.sub(r"\s+", " ", re.sub(r"[ً-ْـ]", "", str(t))).strip()


def corpus_of(run):
    """Everything an agent actually wrote or captured about the run: reports, walls, handoffs, harvest, navigation, tracker. '' when none."""
    run = pathlib.Path(run)
    out = []
    for sub in ("reports", "walls", "handoffs", "harvest"):
        d = run / sub
        for f in sorted(d.rglob("*")) if d.is_dir() else []:
            if f.is_file() and f.suffix.lower() in (".json", ".md", ".txt"):
                text = f.read_text(encoding="utf-8", errors="ignore")
                out.append(text)
                if f.suffix.lower() == ".json":  # a quote holding " sits as \" in the raw JSON; the parsed strings are added beside the raw text
                    try:
                        out.append(" ".join(_strings(json.loads(text))))
                    except ValueError:
                        pass
    for n in ("navigation.md", "tracker-live.md", "inventory.md"):
        if (run / n).is_file():
            out.append((run / n).read_text(encoding="utf-8", errors="ignore"))
    return norm(" ".join(out))


def _strings(x):
    if isinstance(x, str):
        yield x
    elif isinstance(x, list):
        for y in x:
            yield from _strings(y)
    elif isinstance(x, dict):
        for y in x.values():
            yield from _strings(y)


def quote_problems(rv, run):
    """Every «on-screen quote» the review cites for a verdict must occur in something an agent wrote (a report, wall, harvest page).
    No corpus at all (an imported run) means it cannot be checked: [] (the caller says 'not verified')."""
    corpus = corpus_of(run)
    if not corpus:
        return []
    bad = []
    for n in rv.get("notes", []):
        if n.get("verdict") not in ("fixed", "not-fixed", "too-new"):
            continue
        for t in _strings([n.get("current"), n.get("headline")]):
            for q in re.findall(r"«([^»]{3,})»", t):
                if norm(q) not in corpus:
                    bad.append(f"{n.get('id', '?')}: cites «{q[:40]}» but no report, wall or harvest page of this run contains that text")
    return bad


# ---------------------------------------------------------------- roles (objection 1)
_ROLES = json.loads((pathlib.Path(__file__).resolve().parent.parent / "crew-roles.json").read_text(encoding="utf-8"))  # the one crew-role list
CREW_ROLES = set(_ROLES["crew"]) - set(_ROLES["secret_readers"])  # the maintainer keeps reading owner-only sets
SECRET_GROUPS = {"jira", "azure", "email", "mail", "mattermost"}


def role_of(env=None):
    env = os.environ if env is None else env
    return (env.get("NJ_QA_ROLE") or env.get("AGENT_ROLE") or "").strip().lower()


def secret_group_block(group, env=None):
    env = os.environ if env is None else env
    if str(group).lower() in SECRET_GROUPS and role_of(env) in CREW_ROLES:
        return f"the '{group}' credentials are the director's: role '{role_of(env)}' has no access"
    return None


def secret_set_block(set_id, access, env=None):
    """The user's own credential sets are owner-only unless he switched one to crew access: a crew role gets a refusal, not the values."""
    env = os.environ if env is None else env
    if access != "crew" and role_of(env) in CREW_ROLES:
        return f"the '{set_id}' credentials are the owner's: role '{role_of(env)}' has no access"
    return None


# ---------------------------------------------------------------- lease registry (objection 3)
def lease_dir():
    return pathlib.Path(os.environ.get("NJQA_LEASE_DIR") or (pathlib.Path(tempfile.gettempdir()) / "njqa-leases"))


def lease_key(run, agent):
    return hashlib.sha1(f"{pathlib.Path(run).resolve()}|{agent}".encode("utf-8")).hexdigest()[:16]


def registry_write(run, agent, role, deadline, grace_min, start=None):
    d = lease_dir()
    d.mkdir(parents=True, exist_ok=True)
    rec = {"run": str(pathlib.Path(run).resolve()), "agent": agent, "role": role, "deadline": deadline, "grace_min": grace_min, **({"start": start} if start else {})}
    tmp = d / (lease_key(run, agent) + ".tmp")
    tmp.write_text(json.dumps(rec, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, d / (lease_key(run, agent) + ".json"))


def registry_drop(run, agent):
    try:
        (lease_dir() / (lease_key(run, agent) + ".json")).unlink()
    except OSError:
        pass


def registry_all():
    out = []
    for f in sorted(lease_dir().glob("*.json")) if lease_dir().is_dir() else []:
        try:
            out.append(json.loads(f.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            continue
    return out


def _stale(rec, now):
    """A registry entry long past its deadline (a finished or abandoned run) is garbage: it must not deny a new agent (finding 22)."""
    try:
        return (now - dt.datetime.fromisoformat(rec["deadline"])).total_seconds() / 60 > LEASE_STALE_MIN
    except (KeyError, ValueError):
        return False


def registry_gc(now=None, run_gone=True):
    """Drops stale entries (and entries whose run folder no longer exists). -> number dropped."""
    now = now or dt.datetime.now()
    n = 0
    d = lease_dir()
    for f in sorted(d.glob("*.json")) if d.is_dir() else []:
        try:
            rec = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if _stale(rec, now) or (run_gone and rec.get("run") and not pathlib.Path(rec["run"]).exists()):
            try:
                f.unlink()
                n += 1
            except OSError:
                pass
    return n


def entry_block(rec, now):
    """Why this lease may no longer act, or None: expired past its grace, or its service paused/stopped by the owner, or at the token stop."""
    try:
        late = (now - dt.datetime.fromisoformat(rec["deadline"])).total_seconds() / 60
    except (KeyError, ValueError):
        return None
    if late > float(rec.get("grace_min", LEASE_GRACE_MIN)):
        return f"lease of {rec.get('agent')} ended {late:.0f} min ago"
    try:
        ctl = json.loads((pathlib.Path(rec["run"]) / "control.json").read_text(encoding="utf-8")).get("action")
    except (OSError, ValueError):
        ctl = None
    if ctl in ("pause", "stop"):
        return f"the owner {'paused' if ctl == 'pause' else 'stopped'} this service"
    if rec.get("role") != "leader":
        try:
            st = ((json.loads((pathlib.Path(rec["run"]).parent / "tokens.json").read_text(encoding="utf-8")).get("services") or {}).get(pathlib.Path(rec["run"]).name) or {}).get("state")
        except (OSError, ValueError):
            st = None
        if st == "stop":
            return "the service reached its token stop"
    return None


def lease_block(role, agent=None, now=None):
    """The hook's lease check. With a bound agent name: that lease. Otherwise every lease of the role: blocked only when ALL of them are
    blocked (a sibling still in time keeps the role alive, because the hook cannot always tell which agent is calling). None = go on."""
    now = now or dt.datetime.now()
    recs = [r for r in registry_all() if r.get("role") == role and (agent is None or r.get("agent") == agent) and not _stale(r, now)]
    if not recs:
        return None
    reasons = [entry_block(r, now) for r in recs]
    return reasons[0] if all(reasons) else None


# ---------------------------------------------------------------- the PreToolUse hook (objection 1, 3, F-07)
JIRA_WRITERS = re.compile(r"(?<![\w-])(file_bugs(\.py)?|task\.py|_jira(\.py)?)(?![\w-])", re.I)
JIRA_SECRET_PATH = re.compile(r"secrets[\\/]+jira\.json|(?<![\w-])jira\.json|credentials[\\/]+local\.json|\.credentials\.json", re.I)
REST_WRITE = re.compile(r"(?is)[\\/]rest[\\/]api[\\/].*?(-X\s*(POST|PUT|DELETE|PATCH)|--request\s+(POST|PUT|DELETE|PATCH)|-Method\s+(Post|Put|Delete|Patch)|--data|-d\s|-Body\b|--upload-file|urlopen|requests\.(post|put|delete|patch)|\.post\(|method\s*=)"
                        r"|(-X\s*(POST|PUT|DELETE|PATCH)|-Method\s+(Post|Put|Delete|Patch)|--data|-Body\b).*?[\\/]rest[\\/]api[\\/]")
JIRA_MCP_WRITE = re.compile(r"(?i)(jira|atlassian).*(create|edit|update|transition|comment|delete|link|assign|worklog|attach|add)|(create|edit|update|transition|comment|delete|link|assign|worklog|attach|add).*(jira|atlassian)")
SCRIPT_EXT = (".ts", ".mjs", ".js", ".cjs", ".tsx", ".py", ".ps1", ".psm1", ".cmd", ".bat", ".sh", ".vbs")
SHELLS = ("Bash", "PowerShell")
# A kill by image/process NAME reaches processes the agent did not start. Only a kill by the agent's own recorded PID passes.
KILL_BY_NAME = re.compile(r"(?i)\btaskkill\b[^\r\n;&|]*?/IM\b|\b(Stop-Process|spps|kill)\b[^\r\n;&|]*?-(Name|ProcessName)\b|\b(pkill|killall)\b"
                          r"|\bwmic\b[^\r\n;&|]*\bprocess\b[^\r\n;&|]*\bname\b[^\r\n;&|]*\b(delete|terminate)\b"
                          r"|\bGet-Process\b[^\r\n;&|]*\|\s*(Stop-Process|spps|kill)\b")
# A script body that carries a Jira write anywhere: the REST path plus a write marker, or one of the writers / secret files (finding 12)
JIRA_SCRIPT_REST = re.compile(r"[\\/]rest[\\/](api|agile)[\\/]", re.I)
JIRA_SCRIPT_WRITE = re.compile(
    r"requests\.(post|put|delete|patch)|\.(post|put|delete|patch)\s*\(|urlopen|Invoke-(RestMethod|WebRequest)|\biwr\b|\birm\b|"
    r"-Method\s+[\"']?(Post|Put|Delete|Patch)|method\s*[=:]\s*[\"']?(POST|PUT|DELETE|PATCH)|curl\b[^\n]*(-X\s*(POST|PUT|DELETE|PATCH)|--data|\s-d\s)|"
    r"wget\b[^\n]*--post|http\.request|https\.request|axios\.(post|put|delete|patch)|XMLHttpRequest|\bfetch\s*\(", re.I)
# a crew process may never claim the director's authority on the data register (finding 24)
CLAIM_DIRECTOR = re.compile(r"--by[ =]+[\"']?director", re.I)
LEASE_STALE_MIN = 12 * 60  # a registry entry this long past its deadline is garbage, not a lease (finding 22)


def jira_script_block(body):
    """Why this script text may not be written (a Jira write inside any script type), or None. Best effort: real enforcement is a
    read-only Jira identity for agents (references/guardrails.md)."""
    body = str(body or "")[:400_000]
    if JIRA_WRITERS.search(body) or JIRA_SECRET_PATH.search(body):
        return "the script names the Jira writers or a credentials file"
    if JIRA_SCRIPT_REST.search(body) and JIRA_SCRIPT_WRITE.search(body):
        return "the script writes to the Jira REST API"
    return None


def _norm_path(p):
    return posixpath.normpath(re.sub(r"/+", "/", str(p).strip().replace("\\", "/"))).lower()


# One whole `python [-X utf8] <script> <args>` command: no newline, no chaining, no redirection, no substitution (findings 7, 8)
_NJ_CMD = re.compile(r"""[ \t]*(?:python3?|py)(?:\.exe)?(?:[ \t]+-X[ \t]+utf8)?[ \t]+(?:"(?P<q>[^"\r\n]+)"|'(?P<s>[^'\r\n]+)'|(?P<b>[^\s"';&|`$<>]+))(?P<rest>(?:[ \t]+[^\r\n;&|`$<>]*)?)[ \t]*""")


def nj_command(cmd, names):
    """-> (script_name, argument text) when `cmd` is exactly one run of an INSTALLED NJ-QA script (this folder), else None."""
    m = _NJ_CMD.fullmatch(str(cmd))
    if not m:
        return None
    script = m.group("q") or m.group("s") or m.group("b")
    if _norm_path(script) not in {_norm_path(pathlib.Path(__file__).resolve().parent / f"{n}.py") for n in names}:
        return None
    return pathlib.PurePosixPath(_norm_path(script)).stem, m.group("rest").strip()


def wind_down_ok(cmd):
    r = nj_command(cmd, ("nj_qa",))
    return bool(r and re.match(r"(lease-end|lease-left|report-check|lessons?)\b", r[1]))


def judge_ok(cmd):
    return nj_command(cmd, ("nj_qa", "evidence_name", "thumbs")) is not None


def _deny(why):
    return {"deny": True, "why": why}


# a hand-written filing log opened the preflight gate on
FILED_LOG_WRITE = re.compile(
    r"(?i)(?:>>?|\btee\b|Out-File|(?:Set|Add)-Content)[^\n;|&]{0,200}filed-requests\.csv"
    r"|(?:write|append)File(?:Sync)?\([^\n]{0,200}filed-requests\.csv"
    r"|filed-requests\.csv['\"]\)?(?:\s*,\s*['\"][aw]|\.open\(\s*['\"][aw]|\.write_text)")


def decide(event, role, now=None, agent=None):
    """-> {"deny": False} or {"deny": True, "why": ...} for one tool call of a crew agent of `role`."""
    tool = event.get("tool_name", "")
    inp = event.get("tool_input") or {}
    cmd = inp.get("command", "") if tool in SHELLS else ""
    path = str(inp.get("file_path") or inp.get("path") or inp.get("notebook_path") or "")
    body = str(inp.get("content") or inp.get("new_string") or "")

    if JIRA_MCP_WRITE.search(tool) and not role == "director":
        return _deny(f"{tool}: a Jira write tool. Crew agents never write to Jira; draft it in a file and the director files after approval")
    if tool in SHELLS:
        if KILL_BY_NAME.search(cmd):
            return _deny("a kill by process name (taskkill /IM, Stop-Process -Name, pkill) also closes what you did not start, such as the owner's own Chrome or host: close only your own browser (context.close) or the PIDs you recorded with lease-pid")
        if JIRA_WRITERS.search(cmd):
            return _deny("the Jira writers (file_bugs.py, task.py, the Jira client) are the director's, run only after the owner approved in the hub")
        if JIRA_SECRET_PATH.search(cmd):
            return _deny("Jira and credential files are not for crew agents: the engine reads accounts itself, you never print or open them")
        if REST_WRITE.search(cmd):
            return _deny("a write to the Jira REST API (POST/PUT/DELETE) is refused for every crew agent")
    if role in CREW_ROLES and (tool in ("Write", "Edit") and path.lower().endswith("filed-requests.csv") or FILED_LOG_WRITE.search(cmd or body)):
        return _deny("filed-requests.csv is the engine's: call `recordFiled` after the send, or record the preflight as form-only. A hand-written row proves nothing")
    if path and JIRA_SECRET_PATH.search(path) and tool in ("Read", "Grep", "Glob", "Edit", "Write", "NotebookEdit"):
        return _deny("Jira and credential files are not for crew agents")
    if tool in SHELLS and role != "director" and CLAIM_DIRECTOR.search(cmd):
        return _deny("`--by director` is the director's own claim: a crew agent never frees another agent's data")
    if tool in ("Write", "Edit") and path.lower().endswith(SCRIPT_EXT):
        why = jira_script_block(body)
        if why:
            return _deny(f"{why}: crew agents never write to Jira, not through a script either")
        hits = scan_text(body)
        if hits:
            return _deny(f"script alters what staging sees ({hits[0][1]} at line {hits[0][0]}): a verdict reached that way is cannot-test, so it is not written")
    if role == "scribe":  # Katib: drafts to a file, nothing else
        if tool in SHELLS or tool in ("Agent", "WebFetch", "WebSearch") or tool.startswith("mcp__"):
            return _deny("the scribe writes drafts to files only: no shell, no network, no tools that post")
        if tool in ("Write", "Edit"):
            parts = [x.lower() for x in re.split(r"[\\/]+", path)]
            if "drafts" not in parts or not path.lower().endswith((".md", ".json", ".html", ".txt")):
                return _deny("the scribe writes only under a `drafts/` folder (.md, .json, .html, .txt); the director posts after approval")
    if role == "judge":  # Adil: reads evidence, runs NJ-QA's own checks, writes only judge/
        if tool in ("Agent", "WebFetch", "WebSearch") or tool.startswith("mcp__"):
            return _deny("the evidence judge needs no network and spawns nobody")
        if tool in SHELLS and not judge_ok(cmd):
            return _deny("the evidence judge runs only nj_qa.py, evidence_name.py or thumbs.py, one command at a time")
        if tool in ("Write", "Edit") and "judge" not in [x.lower() for x in re.split(r"[\\/]+", path)]:
            return _deny("the evidence judge writes only under a `judge/` folder")
    if role in CREW_ROLES:  # the owner's authorization folder is the director's: no crew role writes there (review R1)
        if tool in ("Write", "Edit", "NotebookEdit") and "security-authorizations" in path.lower().replace("\\", "/"):
            return _deny("<data>/security-authorizations/ is the director's: no crew role writes into it")
        if tool in SHELLS and "security-authorizations" in cmd.lower() and nj_command(cmd, ("nj_qa",)) is None:
            return _deny("<data>/security-authorizations/ is the director's: a shell command may mention it only as an nj_qa.py argument")
    if role in CREW_ROLES:
        why = lease_block(role, agent, now)
        if why:
            if tool in SHELLS and not wind_down_ok(cmd):
                return _deny(f"{why}: stop. Run `nj_qa.py lease-end`, write your report from what you already have, and finish")
            if tool == "Agent":
                return _deny(f"{why}: no new agents")
    return {"deny": False}


def scan_paths(paths):
    """`guards.py --scan <file|folder> ...` (engine/tools/live.ts, before it runs a command file): the lines report-check would refuse later."""
    out = []
    for p in map(pathlib.Path, paths):
        for f in sorted(p.rglob("*")) if p.is_dir() else [p]:
            if f.is_file() and f.suffix in (".ts", ".mjs", ".js", ".cjs") and "node_modules" not in f.parts:
                out += [f"{f.as_posix()}:{n} ({sign})" for n, sign in scan_text(f.read_text(encoding="utf-8", errors="ignore"))]
    return out


if __name__ == "__main__" and sys.argv[1:2] == ["--scan"]:
    sys.stdout.reconfigure(encoding="utf-8")
    print("\n".join(scan_paths(sys.argv[2:])))
