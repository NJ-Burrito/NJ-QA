"""NJ-QA knowledge, read side for the crew. Stdlib only.

Knowledge = a short rule the owner approved, distilled from several lessons of one project (see mcp/lib/knowledge.mjs, which owns the format and
the writes: distill, approve, export). The files: DATA/knowledge/<project-slug>/knowledge.jsonl, append-only, the highest rev of an id is the entry.
This module only READS the active entries of ONE project for the brief, and runs the distill by calling the same node code (`distill`).
"""
import json, os, pathlib, re, shutil, subprocess, unicodedata

TOP = 10


def _read(f):
    try:
        text = pathlib.Path(f).read_text(encoding="utf-8-sig")
    except OSError:
        return []
    out = []
    for line in text.splitlines():
        try:
            e = json.loads(line)
        except ValueError:
            continue
        if isinstance(e, dict):
            out.append(e)
    return out


def project_name(data, sel=None):
    """The project's NAME for an id or a name (any case); empty = NJQA_PROJECT, else one project (knowledge.mjs resolveProject)."""
    s = " ".join(str(sel or os.environ.get("NJQA_PROJECT") or "DEMO").split())
    known = {"demo": "DEMO", "p-demo": "DEMO"}
    for d in sorted((pathlib.Path(data) / "projects").glob("*/project.json")):
        p = _one(d)
        if isinstance(p, dict):
            name = " ".join(str(p.get("name") or p.get("id") or d.parent.name).split())
            for k in (p.get("id"), d.parent.name, name):
                if k:
                    known[" ".join(str(k).split()).lower()] = name
    return known.get(s.lower(), s)


def _one(f):
    try:
        return json.loads(pathlib.Path(f).read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return None


def slug(project):
    t = re.sub(r"[^\w.-]+", "-", unicodedata.normalize("NFKC", str(project or "")).lower()).strip("-")
    return t or "general"


def active(data, project=None, top=TOP):
    """The active entries of one project, strongest first (not stale before stale, then confidence). A project never sees another's."""
    P = project_name(data, project)
    cur = {}
    for e in _read(pathlib.Path(data) / "knowledge" / slug(P) / "knowledge.jsonl"):
        if e.get("id") and e.get("status") in ("draft", "active", "retired") and slug(project_name(data, e.get("project"))) == slug(P):
            if e["id"] not in cur or (e.get("rev") or 1) >= (cur[e["id"]].get("rev") or 1):
                cur[e["id"]] = e
    got = [e for e in cur.values() if e["status"] == "active" and (e.get("statement_en") or e.get("statement_ar"))]
    return sorted(got, key=lambda e: (bool(e.get("stale")), -(e.get("confidence") or 0), e["id"]))[:top]


def lines(data, project=None):
    """Brief lines: the approved knowledge of this project, ahead of the single lessons."""
    out = []
    for e in active(data, project):
        flag = " (some source lessons were retired: re-check before relying on it)" if e.get("stale") else ""
        out.append(f"- [knowledge {e['id']} · {e.get('topic', '')}] {e.get('statement_en') or e.get('statement_ar')}{flag}")
    if out:
        out.insert(0, "KNOWLEDGE (the owner's approved rules for this project, distilled from several lessons: they outrank a single lesson below):")
    return out


def distill(home, data, project=None):
    """Runs the node distill (mcp/cli.mjs knowledge_distill) on `data`. -> the parsed answer or None when node is missing or fails (never fatal)."""
    node = os.environ.get("NJQA_NODE") or shutil.which("node")
    if not node:
        return None
    env = {**os.environ, "NJQA_DATA": str(data)}
    try:
        r = subprocess.run([node, str(pathlib.Path(home) / "mcp" / "cli.mjs"), "knowledge_distill", "--json", json.dumps({"project": project_name(data, project)}, ensure_ascii=False)],
                           capture_output=True, text=True, encoding="utf-8", timeout=60, env=env, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        return json.loads(r.stdout) if r.returncode == 0 else None
    except (OSError, ValueError, subprocess.SubprocessError):
        return None
