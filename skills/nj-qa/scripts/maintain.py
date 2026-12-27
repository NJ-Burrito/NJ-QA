"""Wafi (وافي), the ticket maintainer: keeps every Jira ticket we filed in view. READ-ONLY on Jira.

  python -X utf8 maintain.py scan [--jql JQL] [--out DIR] [--max N]   one pass: fetch, compare with the last pass, record what changed, write the report
  python -X utf8 maintain.py history an earlier ticket [--out DIR]               one ticket's recorded timeline (status changes, assignee changes, comments)
  python -X utf8 maintain.py selftest                                   offline check of the change detection

Default scope: the Bugs reported by the API user (`reporter = currentUser()`), every status. A pass stores per ticket the status, assignee, resolution,
the last changelog id and the comment ids in <out>/state.json; events (status / assignee / resolution changes with who and when, new comments with
author, date and the first lines) go to <out>/history.jsonl (append-only: never trimmed, it is the work log), and <out>/report-<date>.md lists, in plain
Arabic, what needs action: «In QA» = retest it (test first, then act), a new comment by someone else = read it and answer, «Re Opened» / «Dev completed» moves.
The first pass records a baseline and reports only the current «In QA» tickets. Out: $NJQA_DATA/maintainer (default ~/NJ-QA-data/maintainer).
It never writes to Jira: the client refuses every write for this role (_role.require_writer); acting on a ticket is the director's, after a retest.
"""
import argparse, datetime as dt, json, os, pathlib, sys, urllib.parse

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
DEFAULT_JQL = "reporter = currentUser() AND issuetype = Bug ORDER BY updated DESC"


def out_dir(a):
    if a.out:
        return pathlib.Path(a.out)
    import creds
    return creds._data() / "maintainer"


def snapshot(issue):
    """One Jira issue (with changelog + comments) -> the stored state and the full event list."""
    f = issue["fields"]
    comments = (f.get("comment") or {}).get("comments", [])
    hist = (issue.get("changelog") or {}).get("histories", [])
    return {"key": issue["key"], "summary": f.get("summary", ""), "status": (f.get("status") or {}).get("name", ""),
            "assignee": (f.get("assignee") or {}).get("displayName", ""), "resolution": (f.get("resolution") or {}).get("name", ""),
            "updated": f.get("updated", ""), "comments": [{"id": c["id"], "author": (c.get("author") or {}).get("displayName", ""),
                                                          "name": (c.get("author") or {}).get("name", ""), "created": c.get("created", ""),
                                                          "text": " ".join((c.get("body") or "").split())[:300]} for c in comments],
            "changes": [{"id": h["id"], "who": (h.get("author") or {}).get("displayName", ""), "at": h.get("created", ""), "field": it.get("field"),
                         "from": it.get("fromString"), "to": it.get("toString")}
                        for h in hist for it in h.get("items", []) if it.get("field") in ("status", "assignee", "resolution")]}


def diff(old, new, me):
    """Events since the last pass. old None = first pass (baseline: no events)."""
    if old is None:
        return []
    ev = []
    seen_ch = int(old.get("last_change") or 0)
    for c in new["changes"]:
        if int(c["id"]) > seen_ch:
            ev.append({"key": new["key"], "kind": c["field"], "from": c["from"], "to": c["to"], "who": c["who"], "at": c["at"]})
    seen_c = set(old.get("comment_ids") or [])
    for c in new["comments"]:
        if c["id"] not in seen_c:
            ev.append({"key": new["key"], "kind": "comment", "who": c["author"], "at": c["created"], "text": c["text"], "mine": c["name"] == me})
    return ev


def stored(s):
    return {"summary": s["summary"], "status": s["status"], "assignee": s["assignee"], "resolution": s["resolution"], "updated": s["updated"],
            "last_change": max([int(c["id"]) for c in s["changes"]] or [0]), "comment_ids": [c["id"] for c in s["comments"]]}


CLOSED = {"done", "closed", "not bug", "rejected", "won't fix", "cancelled", "canceled", "duplicate", "resolved"}


TESTING = {"in qa", "in testing", "testing", "ready for testing", "in review"}
REJECTED = {"not bug", "rejected", "won't fix", "invalid", "works as designed", "by design"}


def rejected_moves(events):
    """a developer's «Not Bug» is a claim to retest, not a closure: on a FRESH request that meets the Bug's
    precondition , on today's build, reading the message at once."""
    return [e for e in events if e["kind"] == "status" and str(e.get("to", "")).lower() in REJECTED]


def open_bugs(snaps):
    return [s for s in snaps if s["status"].lower() not in CLOSED]


def report(path, snaps, events, first, when):
    inqa = [s for s in snaps if s["status"].lower() in TESTING]
    others = [e for e in events if e["kind"] == "comment" and not e.get("mine")]
    moves = [e for e in events if e["kind"] == "status"]
    rej = rejected_moves(events)
    at = lambda e: e["at"][:16].replace("T", " ")
    cell = lambda s, n: s[:n].replace("|", "/")
    L = [f"# Ticket follow-up · {when}", "",
         f"{len(snaps)} ticket(s). " + ("First pass: the current state is now the baseline." if first else f"Since the last pass: {len(moves)} status change(s), {len(others)} comment(s) by others."), "",
         "👉 " + (f"{len(inqa)} in testing: retest first, then act." if inqa else "Nothing needed now."), ""]
    if rej:
        L += ["## 🚫 Closed as «not a bug»: retest before accepting", "", "| Ticket | To | By | When |", "|---|---|---|---|"] + [f"| {e['key']} | {e['to']} | {e['who']} | {at(e)} |" for e in rej] + [""]
    if inqa:
        L += ["## 🧪 In testing", "", "| Ticket | Title | Assignee |", "|---|---|---|"] + [f"| {s['key']} | {cell(s['summary'], 90)} | {s['assignee']} |" for s in inqa] + [""]
    if moves:
        L += ["## 🔀 Status changes", "", "| Ticket | From | To | By | When |", "|---|---|---|---|---|"] + [f"| {e['key']} | {e['from']} | {e['to']} | {e['who']} | {at(e)} |" for e in moves] + [""]
    if others:
        L += ["## 💬 New comments by others", "", "| Ticket | Author | When | Starts with |", "|---|---|---|---|"] + [f"| {e['key']} | {e['who']} | {at(e)} | {cell(e['text'], 120)} |" for e in others] + [""]
    op = sorted(open_bugs(snaps), key=lambda s: (s["status"], int(s["key"].split("-")[-1])))
    L += [f"## 📂 Still open ({len(op)})", ""] + (["| Ticket | Status | Title | Assignee |", "|---|---|---|---|"] +
          [f"| {s['key']} | {s['status']} | {cell(s['summary'], 90)} | {s['assignee']} |" for s in op] if op else ["✅ Nothing open."]) + [""]
    path.write_text("\n".join(L), encoding="utf-8")


def mail_keys(out):
    """Ticket keys of the Jira mails the inbox watch saw after this maintainer's cursor -> (sorted keys, newest seen or None). Read-only."""
    import re, creds
    mp = creds._data() / "inbox" / "mail.jsonl"
    if not mp.exists():
        return [], None
    cp = out / "inbox-cursor.txt"
    cur = cp.read_text(encoding="utf-8").strip() if cp.exists() else ""
    rows = [json.loads(l) for l in mp.read_text(encoding="utf-8").splitlines() if l.strip()]
    rows = [r for r in rows if (r.get("seen") or "") > cur and re.fullmatch(r"[A-Z][A-Z0-9]+-\d+", r.get("key") or "")]
    return sorted({r["key"] for r in rows}), max((r["seen"] for r in rows), default=None)


def fetch(get, jql, cap):
    keys, start = [], 0
    while len(keys) < cap:
        r = get("/rest/api/2/search?jql=" + urllib.parse.quote(jql) + f"&fields=key&startAt={start}&maxResults=100")
        keys += [i["key"] for i in r["issues"]]
        start += len(r["issues"])
        if not r["issues"] or start >= r["total"]:
            break
    for k in keys[:cap]:
        yield get(f"/rest/api/2/issue/{k}?fields=summary,status,assignee,resolution,updated,comment&expand=changelog")


def connect():
    """A read-only GET on the owner's own Jira, from the JIRA_* environment variables."""
    env = os.environ.get
    if not (env("JIRA_BASE_URL") and (env("JIRA_TOKEN") or (env("JIRA_USER") and env("JIRA_PASS")))):
        raise SystemExit("no Jira connection: set JIRA_BASE_URL and either JIRA_TOKEN or JIRA_USER + JIRA_PASS in your environment")
    import jira_refresh
    return jira_refresh.client(None)


def cmd_scan(a):
    get = connect()
    who = get("/rest/api/2/myself")
    me = who.get("name") or who.get("accountId", "")
    out = out_dir(a); out.mkdir(parents=True, exist_ok=True)
    sp = out / "state.json"
    state = json.loads(sp.read_text(encoding="utf-8")) if sp.exists() else {}
    first = not state
    now = dt.datetime.now()
    snaps, events = [], []
    jql, mail, cursor = a.jql, *mail_keys(out)
    if mail and a.jql == DEFAULT_JQL:   # Jira mails seen since the last pass: their tickets join the scope
        base, order = DEFAULT_JQL.split(" ORDER BY ")
        jql = f"({base}) OR key in ({','.join(mail)}) ORDER BY {order}"
        print(f"inbox: {len(mail)} ticket(s) from new Jira mail: {', '.join(mail)}")
    for issue in fetch(get, jql, a.max):
        s = snapshot(issue); snaps.append(s)
        events += diff(state.get(s["key"]) if not first else None, s, me)
        state[s["key"]] = stored(s)
    with (out / "history.jsonl").open("a", encoding="utf-8") as h:
        for e in events:
            h.write(json.dumps({**e, "seen": now.isoformat(timespec="seconds")}, ensure_ascii=False) + "\n")
    tmp = sp.with_suffix(".tmp"); tmp.write_text(json.dumps(state, ensure_ascii=False, indent=1), encoding="utf-8"); os.replace(tmp, sp)
    if cursor:
        (out / "inbox-cursor.txt").write_text(cursor, encoding="utf-8")
    rp = out / f"report-{now:%Y-%m-%d-%H%M}.md"
    report(rp, snaps, events, first, f"{now:%Y-%m-%d %H:%M}")
    inqa = sum(1 for s in snaps if s["status"].lower() in TESTING)
    print(f"maintainer: {len(snaps)} ticket(s), {len(open_bugs(snaps))} open, {len(events)} change(s), {inqa} In QA{' (baseline)' if first else ''} -> {rp}")


def cmd_history(a):
    hp = out_dir(a) / "history.jsonl"
    rows = [json.loads(l) for l in hp.read_text(encoding="utf-8").splitlines() if l.strip()] if hp.exists() else []
    for e in (x for x in rows if x["key"] == a.key):
        print(e["at"][:16], e["kind"], e.get("from") or "", "->" if e["kind"] != "comment" else "", e.get("to") or e.get("text", "")[:120], "·", e["who"])


def selftest():
    def iss(status, ch, cm):
        return {"key": "DEMO-1", "fields": {"summary": "s", "status": {"name": status}, "assignee": {"displayName": "Dev"}, "updated": "u",
                "comment": {"comments": [{"id": i, "author": {"displayName": w, "name": n}, "created": "2026-11-23T10:00", "body": t} for i, w, n, t in cm]}},
                "changelog": {"histories": [{"id": i, "author": {"displayName": "Dev"}, "created": "2026-11-23T09:00", "items": [{"field": "status", "fromString": f, "toString": t}]} for i, f, t in ch]}}
    a = snapshot(iss("In Progress", [("10", "Open", "In Progress")], [("1", "Us", "me", "filed")]))
    assert diff(None, a, "me") == []                                         # baseline: no events
    b = snapshot(iss("In QA", [("10", "Open", "In Progress"), ("11", "In Progress", "In QA")], [("1", "Us", "me", "filed"), ("2", "Dev", "dev", "fixed  it")]))
    ev = diff(stored(a), b, "me")
    assert [e["kind"] for e in ev] == ["status", "comment"], ev               # only the new change and the new comment
    assert ev[0]["to"] == "In QA" and ev[1]["mine"] is False and ev[1]["text"] == "fixed it"
    assert diff(stored(b), b, "me") == []                                    # nothing new = nothing reported
    done = snapshot(iss("Done", [], []))
    assert [s["status"] for s in open_bugs([a, b, done])] == ["In Progress", "In QA"]  # not-closed Bugs listed, Done left out
    nb = snapshot(iss("Not Bug", [("10", "Open", "In Progress"), ("12", "To Do", "Not Bug")], [("1", "Us", "me", "filed")]))
    assert [e["to"] for e in rejected_moves(diff(stored(a), nb, "me"))] == ["Not Bug"]   # a «Not Bug» move is flagged for retest
    assert rejected_moves(ev) == []                                                      # an «In QA» move is not
    print("maintain selftest: PASS")


def main():
    ap = argparse.ArgumentParser(); sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("scan"); s.add_argument("--jql", default=DEFAULT_JQL); s.add_argument("--out"); s.add_argument("--max", type=int, default=500)
    h = sub.add_parser("history"); h.add_argument("key"); h.add_argument("--out")
    sub.add_parser("selftest")
    a = ap.parse_args()
    {"scan": cmd_scan, "history": cmd_history, "selftest": lambda _: selftest()}[a.cmd](a)


if __name__ == "__main__":
    main()
