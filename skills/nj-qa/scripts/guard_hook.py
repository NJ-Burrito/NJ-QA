"""PreToolUse hook carried by every NJ-QA crew agent in its own frontmatter (`hooks:`), so the rules hold on a machine that has
nothing of the owner's setup. usage (in an agent file):  python -X utf8 {{NJQA_HOME}}/skills/nj-qa/scripts/guard_hook.py --role tester

Reads the tool call as JSON on stdin; exit 2 plus a reason on stderr denies it, exit 0 lets it through. It fails CLOSED: a crash
inside the guard, an import error, or a corrupt guards.py denies the call (exit 2); a guard nobody can trust is worse than a stopped agent.
setup renders the ABSOLUTE interpreter path into the command, so a machine with only `py -3` still runs it (review finding 6).

What it enforces (decision logic in guards.decide; checked by test_guards.py, test_guards_mutation.py and engine/selftest/security-*.ts):
  - no Jira write for any crew agent: the writer scripts, the Jira secret and credential files, REST POST/PUT/DELETE, Jira write MCP tools
  - no script that patches traffic, injects init scripts, fetches inside evaluate, posts a request, or replaces the page (tamper scan at write time)
  - the scribe writes drafts to `drafts/` only; the judge runs nj_qa.py only and writes `judge/` only (roles the crew may add; inert until an agent carries them)
  - an expired, paused or token-stopped lease stops the shell and new agents; only the wind-down commands still run
The agent is bound to a lease NAME from the registry: its first `--agent <name>` must name a live registry entry of its own role that no other
agent_id holds; after that it is bound and a different `--agent` is refused (an agent cannot borrow a sibling's lease, review finding 8).
"""
try:
    import argparse, datetime as dt, json, pathlib, re, sys
    sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
    import guards
except BaseException as _e:  # fail closed: an import error must not leave the guard off (a non-2 exit lets the call through)
    sys.stderr.write(f"NJ-QA guard error (import: {type(_e).__name__}): {_e}. The call is refused; tell the director.\n")
    raise SystemExit(2)


def _safe(s):
    return re.sub(r"[^\w.-]", "_", s)


def bound_agent(event, role):
    """-> (name, problem). The ledger name this agent runs under, from the registry: bound on the agent's first `--agent <name>` that names a
    registry entry of `role` which no other agent_id holds. Later, a different `--agent` is refused. name None = unknown (role-wide rule)."""
    aid = str(event.get("agent_id") or event.get("agentId") or "")
    if not aid:
        return None, None
    bdir = guards.lease_dir() / "bindings"
    f = bdir / (_safe(aid) + ".json")
    cmd = (event.get("tool_input") or {}).get("command", "") if event.get("tool_name") in guards.SHELLS else ""
    m = re.search(r"--agent[ =]+[\"']?([\w.-]+)", cmd)
    try:
        cur = json.loads(f.read_text(encoding="utf-8")).get("agent")
    except (OSError, ValueError):
        cur = None
    if cur:
        if m and m.group(1) != cur:
            return cur, f"this agent is bound to the lease of {cur}; it may not act for {m.group(1)}"
        return cur, None
    if not m:
        return None, None
    name = m.group(1)
    if not any(r.get("agent") == name and r.get("role") == role for r in guards.registry_all()):
        return None, None  # a name the registry does not know binds nothing
    try:
        for g in bdir.glob("*.json") if bdir.is_dir() else []:
            if g != f and json.loads(g.read_text(encoding="utf-8")).get("agent") == name:
                return None, f"the lease of {name} is already bound to another agent"
        bdir.mkdir(parents=True, exist_ok=True)
        f.write_text(json.dumps({"agent": name, "role": role}), encoding="utf-8")
    except (OSError, ValueError):
        return None, None
    return name, None


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--role", required=True)
    a = ap.parse_args(argv)
    try:
        event = json.loads(sys.stdin.read() or "{}")
        agent, problem = bound_agent(event, a.role)
        if problem:
            sys.stderr.write("NJ-QA guard: " + problem + "\n")
            return 2
        res = guards.decide(event, a.role, dt.datetime.now(), agent)
    except Exception as e:  # fail closed
        sys.stderr.write(f"NJ-QA guard error ({type(e).__name__}): {e}. The call is refused; tell the director.\n")
        return 2
    if res["deny"]:
        sys.stderr.write("NJ-QA guard: " + res["why"] + "\n")
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
