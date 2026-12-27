"""PreToolUse hook carried in the frontmatter of the crew agents added on (Adil judge, Katib scribe, Amin data, Hafiz regression, Awn security)
and on (Sani automator), and, narrowly, by the leader. usage in an agent file:  python -X utf8 "{{NJQA_HOME}}/skills/nj-qa/scripts/crew_guard.py" --role judge

Reads the tool call as JSON on stdin; exit 2 plus a reason on stderr denies it, exit 0 lets it through. For these roles it fails CLOSED (a crash
or a bad input denies the call). Since every role also refuses a Write/Edit of an open `needs-nader-<topic>.md` that fails the plain-Arabic lint (`--role need` is that check
alone, for the tester, harvester and scavenger). For `--role leader` it only refuses the two things a leader must never do (switch an on-demand agent on, record a
security authorization) and fails OPEN: the leader's real brake is in nj_qa.py (lease-start and security-pass refuse an agent whose switch is OFF).

What it enforces, in code, for every one of these roles: no Agent tool (they spawn nobody), no web tool, no Jira / mail / chat MCP tool, no Jira
secret, REST write or Jira writer script, no `NJ_QA_ROLE=director`, no `ondemand --set`, no `security-authorize`. Then, per role:
  scribe      no shell; writes only inside a `drafts/` folder, .md .json .html .txt
  judge       shell = nj_qa.py / evidence_name.py / thumbs.py only, one command at a time; writes only inside a `judge/` folder
  data        shell = nj_qa.py data-*, lease-*, lessons; `mcp/cli.mjs get_credentials|get_profile|plain-check`; walk-in.ts --check; writes only inside `data/` or needs-nader-data.md
  regression  the tester's reach (shell, engine, the run folder) without the Agent tool and without Jira
  maintainer  shell = maintain.py scan|history|selftest (reads Jira, never writes) or plain-check; writes only inside `maintainer/`
  automator   the tester's shell without any push (no `git push`, no git remote, no PR, no git host); writes only inside its run folder,
              never `..`, never the install, never a package's `lib/` (copied from the template, never edited per service)
  security    shell = nj_qa.py security-pass|security-gate|lease-*|report-check|lessons only; reads only its run folder, kb/security, references;
              writes only <run>/security/ or <run>/reports/<its own name>/, never `..`, never the install home, never an authorization file
Ported from NJ-QA 3.0.1 guard_hook.py / guards.py (the security rules), simplified: this hook reads no lease registry, so a run is the nearest folder holding ledger.jsonl.
"""
import argparse, json, os, pathlib, re, subprocess, sys
try:
    from needs import is_open_need
    _IMPORT_ERR = None
except Exception as _e:   # raised again inside main()'s try, so the seven new roles fail closed (exit 2) and leader/need stay open
    _IMPORT_ERR = _e

SHELLS = ("Bash", "PowerShell")
WRITES = ("Write", "Edit", "NotebookEdit")
READS = ("Read", "Grep", "Glob", "NotebookRead")
NEW_ROLES = {"judge", "scribe", "data", "regression", "security", "automator", "maintainer"}
MAINTAIN = re.compile(r"""^\s*(?:"?[\w:\\/.~-]*python[\w.]*"?|py)(?:\s+-3)?(?:\s+-X\s+utf8)?\s+["']?[^"'\s]*maintain\.py["']?\s+(scan|history|selftest)\b""")
HOME = pathlib.Path(__file__).resolve().parents[3]

JIRA_SHELL = re.compile(r"(?i)atlassian\.net|/rest/api/|secrets[\\/]+jira|jira\.json|jira[_-]?(write|file|post|comment)|jira_refresh|"
                        r"curl\b[^|;&]*-X\s*(POST|PUT|PATCH|DELETE)|Invoke-(RestMethod|WebRequest)|\biwr\b|\birm\b")
MCP_WRITE = re.compile(r"(?i)jira|atlassian|slack|mail|outlook|teams|github|azure|confluence")
DIRECTOR = re.compile(r"(?i)NJ_QA_ROLE\s*=\s*['\"]?director")
SWITCH = re.compile(r"(?i)\bondemand\b[^\n]*--set\b|\bmode\b[^\n]*--(mode|parts)\b|\bset_test_mode\b|\bbrowser\b[^\n]*--set\b|\bset_browser_mode\b")  # the mode's script part IS the automator's switch; the browser mode is the same lock
PUSH = re.compile(r"(?i)\bgit\b[^\n;&|]*\b(push|remote)\b|\baz\s+repos\b|pull-?request|192\.168\.1\.60|[\\/]_git[\\/]")  # the automator hands over; the director opens the git PR
CHAIN = re.compile(r"[;&|<>`\n\r]|\$\(")
NJ_CMD = re.compile(r"""^\s*(?:"?[\w:\\/.~-]*python[\w.]*"?|py)(?:\s+-3)?(?:\s+-X\s+utf8)?\s+["']?([^"'\s]*?(nj_qa|evidence_name|thumbs)\.py)["']?(?:\s+(\S+))?(.*)$""", re.S)
CLI_CMD = re.compile(r"""^\s*node\s+["']?[^"'\s]*mcp[\\/]cli\.mjs["']?\s+(get_credentials|get_profile|plain-check)\b""")   # plain-check: «كتابة ما يراه نادر», read-only
WALKIN = re.compile(r"""^\s*(?:node\s+\S*tsx\S*\s+|npx\s+tsx\s+)["']?\S*walk-in\.ts["']?\s+--check\b""")


def deny(why):
    return {"deny": True, "why": why}


def segs(p):
    return [x for x in re.split(r"[\\/]+", str(p)) if x]


def real(p):
    return os.path.normcase(os.path.realpath(p))


def under(path, root):
    r = real(root)
    return path == r or path.startswith(r + os.sep)


def nj_command(cmd, scripts):
    """(script, subcommand) when `cmd` is exactly one invocation of one of the NJ-QA scripts, else None. No chaining, no redirection."""
    if CHAIN.search(cmd.strip()):
        return None
    m = NJ_CMD.match(cmd)
    if not m or m.group(2) not in scripts:
        return None
    return m.group(2), (m.group(3) or "")


def run_of(path):
    """The run (work) folder a path lives in: the nearest ancestor holding ledger.jsonl, else None."""
    p = pathlib.Path(real(path))
    for d in [p] + list(p.parents):
        if (d / "ledger.jsonl").is_file():
            return d
    return None


def live_names(run, role):
    """Agent names that ever held a `role` lease in this run (2.0 keeps no registry; the ledger is the registry)."""
    out = set()
    try:
        for line in (run / "ledger.jsonl").read_text(encoding="utf-8").splitlines():
            try:
                e = json.loads(line)
            except ValueError:
                continue
            if e.get("ev") == "lease-start" and e.get("role") == role:
                out.add(e.get("agent"))
    except OSError:
        pass
    return out


def check_need(event):
    """«كتابة ما يراه نادر» enforced at the write: a Write/Edit of an open needs-nader-<topic>.md that fails the plain-Arabic lint is refused with the
    exact rewrite rules (node mcp/cli.mjs plain-check --stdin --need). Fails OPEN on any error: the watcher still marks a stored bad need."""
    try:
        if event.get("tool_name") not in ("Write", "Edit"):
            return None
        inp = event.get("tool_input") or {}
        f = pathlib.Path(str(inp.get("file_path") or ""))
        if not is_open_need(f.name):
            return None
        if event.get("tool_name") == "Write":
            text = str(inp.get("content") or "")
        else:
            old = f.read_text(encoding="utf-8") if f.is_file() else ""
            a, b = str(inp.get("old_string") or ""), str(inp.get("new_string") or "")
            text = old.replace(a, b) if inp.get("replace_all") else old.replace(a, b, 1)
        cli = HOME / "mcp" / "cli.mjs"
        r = subprocess.run(["node", str(cli), "plain-check", "--stdin", "--need"], input=text.encode("utf-8"), capture_output=True, timeout=20)
        if r.returncode != 2:
            return None
        why = json.loads(r.stdout.decode("utf-8")).get("refusal")
        return deny(why) if why else None
    except Exception:
        return None


def report_html_problem(html):
    """The scribe's report.html: Arabic or English; an Arabic report must be right to left."""
    t = re.sub(r"(?is)<(style|script|code|pre)\b.*?</\1>", " ", html)
    t = re.sub(r"(?s)<[^>]+>", " ", t)
    if len(re.findall(r"[\u0621-\u064a]", t)) > len(re.findall(r"[A-Za-z]", t)) and not re.search(r"""<html[^>]*\bdir\s*=\s*["']rtl["']""", html, re.I):
        return 'an Arabic report.html must open with <html lang="ar" dir="rtl">'
    return None


def common(event, role):
    tool = event.get("tool_name", "")
    inp = event.get("tool_input") or {}
    cmd = inp.get("command", "") if tool in SHELLS else ""
    n = check_need(event)
    if n:
        return n
    if tool == "Agent":
        return deny(f"the {role} spawns nobody")
    if tool in ("WebFetch", "WebSearch"):
        return deny(f"the {role} reaches no web page itself")
    if tool.startswith("mcp__") and MCP_WRITE.search(tool):
        return deny(f"the {role} never uses a Jira, mail or chat tool: only the director files, after the owner approved")
    if cmd:
        if JIRA_SHELL.search(cmd):
            return deny(f"the {role} never touches Jira (secrets, REST writes, writer scripts): only the director files")
        if DIRECTOR.search(cmd):
            return deny("a crew role never runs as the director")
        if SWITCH.search(cmd):
            return deny("switching an on-demand agent on, choosing the test mode, or recording a security authorization, is the owner's and the director's alone")
    return None


def decide(event, role):
    tool = event.get("tool_name", "")
    inp = event.get("tool_input") or {}
    cmd = inp.get("command", "") if tool in SHELLS else ""
    raw = str(inp.get("file_path") or inp.get("path") or "")
    r = common(event, role)
    if r:
        return r
    parts = [x.lower() for x in segs(raw)]
    if role == "scribe":
        if tool in SHELLS:
            return deny("the scribe writes drafts to files only: no shell, no network, no tool that posts")
        if tool == "Write" and parts and parts[-1] == "report.html":
            why = report_html_problem(str(inp.get("content") or ""))
            if why:
                return deny("REFUSED (not written): " + why)
        if tool in WRITES:
            if ".." in parts or "drafts" not in parts[:-1] or pathlib.Path(raw).suffix.lower() not in (".md", ".json", ".html", ".txt"):
                return deny("the scribe writes only inside a `drafts/` folder (.md, .json, .html, .txt); the director posts after approval")
    elif role == "judge":
        if tool in SHELLS and not nj_command(cmd, ("nj_qa", "evidence_name", "thumbs")):
            return deny("the evidence judge runs only nj_qa.py, evidence_name.py or thumbs.py, one command at a time")
        if tool in WRITES and ("judge" not in parts[:-1] or ".." in parts):
            return deny("the evidence judge writes only inside a `judge/` folder")
    elif role == "data":
        if tool in SHELLS:
            r = nj_command(cmd, ("nj_qa",))
            single = not CHAIN.search(cmd.strip())
            ok = bool(r and re.match(r"(data-claim|data-release|data-list|lease-left|lease-end|report-check|lessons|lesson)\b", r[1])) or (single and bool(CLI_CMD.match(cmd) or WALKIN.match(cmd)))
            if not ok:
                return deny("the data keeper runs only nj_qa.py data-*/lease-*/lessons, `mcp/cli.mjs get_credentials|get_profile|plain-check` and `walk-in.ts --check`, one command at a time")
        if tool in WRITES and (".." in parts or not ("data" in parts[:-1] or (parts and parts[-1] == "needs-nader-data.md"))):
            return deny("the data keeper writes only inside the run's `data/` folder or needs-nader-data.md")
    elif role == "security":
        if tool in SHELLS:
            r = nj_command(cmd, ("nj_qa",))
            if not (r and re.match(r"(security-pass|lease-left|lease-end|report-check|lessons)\b", r[1])):
                return deny("the security sentinel runs only nj_qa.py security-pass or the lease commands, one command at a time")
        if tool in WRITES:
            if not raw or ".." in segs(raw):
                return deny("the security sentinel writes only to a plain path: no `..`")
            rp = real(raw)
            if re.search(r"(?i)authori[sz]", os.path.basename(rp)) or "security-authorizations" in rp.lower():
                return deny("an authorization is the director's: the security sentinel never writes an authorization file")
            if under(rp, HOME):
                return deny("the security sentinel never writes into the NJ-QA install (engine/, skills/, kb/)")
            run = run_of(rp)
            names = live_names(run, "security") if run else set()
            if not run or not (under(rp, run / "security") or any(under(rp, run / "reports" / n) for n in names if n)):
                return deny("the security sentinel writes only under <run>/security/ or <run>/reports/<its own name>/ of its own run")
        if tool in READS:
            if not raw:
                return deny("the security sentinel gives a path to read: its run folder or kb/security")
            rp = real(raw)
            if not (under(rp, HOME / "skills" / "nj-qa" / "kb" / "security") or under(rp, HOME / "skills" / "nj-qa" / "references") or run_of(rp)):
                return deny("the security sentinel reads only its run folder, kb/security and the references")
    elif role == "maintainer":
        if tool in SHELLS:
            single = not CHAIN.search(cmd.strip())
            if not (single and (MAINTAIN.match(cmd) or CLI_CMD.match(cmd))):
                return deny("the ticket maintainer runs only maintain.py scan|history|selftest (or `mcp/cli.mjs plain-check`), one command at a time; it reads Jira and never writes")
        if tool in WRITES and (".." in parts or not ("maintainer" in parts[:-1] or (parts and parts[-1] == "needs-nader-maintainer.md"))):
            return deny("the ticket maintainer writes only inside a `maintainer/` folder or needs-nader-maintainer.md")
    elif role == "automator":
        if cmd and PUSH.search(cmd):
            return deny("the automation builder never pushes, opens a PR or touches a git remote: it leaves a handover and the director uploads")
        if tool in WRITES:
            if not raw or ".." in parts:
                return deny("the automation builder writes only to a plain path: no `..`")
            if "automation" in parts and "lib" in parts[parts.index("automation"):-1]:
                return deny("a package's `lib/` is copied from the template and never edited per service: record a lesson and say it in the handover")
            if not run_of(raw):
                return deny("the automation builder writes only inside its run folder (<run>/automation/, <run>/drafts/, its walls and handoffs), never the install")
    return {"deny": False}


def decide_leader(event):
    n = check_need(event)
    if n:
        return n
    cmd = (event.get("tool_input") or {}).get("command", "") if event.get("tool_name") in SHELLS else ""
    if cmd and SWITCH.search(cmd):
        return deny("the leader never switches an on-demand agent on, never chooses the test mode and never records a security authorization: that is the owner's and the director's. Leave it as it is and say so in the plan.")
    if cmd and DIRECTOR.search(cmd):
        return deny("a leader never runs as the director")
    return {"deny": False}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--role", required=True)
    a = ap.parse_args(argv)
    role = a.role.strip().lower()
    try:
        if _IMPORT_ERR:
            raise _IMPORT_ERR
        event = json.loads(sys.stdin.read() or "{}")
        if role == "leader":
            res = decide_leader(event)
        elif role == "need":   # tester, harvester, scavenger: only the plain-Arabic check on a needs-nader file
            res = check_need(event) or {"deny": False}
        elif role in NEW_ROLES:
            res = decide(event, role)
        else:
            sys.stderr.write(f"NJ-QA guard: unknown role {role!r}\n")
            return 2
    except Exception as e:  # fail closed for the new roles, open for the leader
        if role in ("leader", "need"):
            return 0
        sys.stderr.write(f"NJ-QA guard error ({type(e).__name__}): {e}. The call is refused; tell the director.\n")
        return 2
    if res["deny"]:
        sys.stderr.write("NJ-QA guard: " + res["why"] + "\n")
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
