"""Harvest Jira tickets with their sub-tasks and report what changed since the last harvest.

usage: python -X utf8 jira_refresh.py KEY [KEY ...] --out RUN_DIR [--prev DIR_WITH_raw] [--creds credentials.json]
Writes RUN_DIR/<ROOT KEY>/raw/<KEY>.json, attachments/<KEY>/NN-name (files over 25 MB are listed, not fetched)
and RUN_DIR/<ROOT KEY>/changes.md. Read-only on Jira. Credentials are never printed.
Also follows every Bug linked to the story or a sub-task (raw/ only, no attachments) and writes
inventory.md / inventory.json: each ticket's type, status, assignee, reporter and the action the scope rule allows:
  test           story or sub-task in status IN QA
  status-only    story or sub-task in any other status: report it, never test or move it
  retest-mine    linked Bug reported by the Jira user, status IN QA
  known-mine     linked Bug reported by the Jira user, not IN QA yet: not fixed, don't test or re-file
  known-other    linked Bug reported by someone else: read-only, never touch; only to avoid duplicates
Credentials: env JIRA_BASE_URL/JIRA_USER/JIRA_PASS, else block "jira" of --creds or JIRA_CREDENTIALS_FILE.
"""
import argparse, base64, json, os, pathlib, re, time, urllib.error, urllib.parse, urllib.request

MAX_ATT = 25 * 1024 * 1024


def client(creds_path):
    base, user, pw = os.environ.get("JIRA_BASE_URL"), os.environ.get("JIRA_USER"), os.environ.get("JIRA_PASS")
    token = os.environ.get("JIRA_TOKEN")
    if not (base and (token or (user and pw))):
        path = creds_path or os.environ.get("JIRA_CREDENTIALS_FILE")
        if not path:
            raise SystemExit("no Jira credentials: set JIRA_* or pass --creds")
        c = json.loads(pathlib.Path(path).read_text(encoding="utf-8"))["jira"]
        base, user, pw, token = c["baseUrl"], c["user"], c.get("password"), c.get("token")
    # the token goes first. A password sign-in is refused (403 CAPTCHA_CHALLENGE) once the account has failed logins; a token is not.
    auth = "Bearer " + token if token else "Basic " + base64.b64encode(f"{user}:{pw}".encode()).decode()
    head = {"Authorization": auth, "Accept": "application/json"}
    base = base.rstrip("/")

    def get(url, raw=False):
        url = base + url if url.startswith("/") else url
        if not url.startswith(base + "/"):  # F-24: the Jira password goes to the Jira host only
            raise SystemExit(f"refused: {url.split('?')[0]} is not on the configured Jira host")
        for n in range(4):
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers=head), timeout=120) as r:
                    b = r.read()
                    return b if raw else json.loads(b)
            except urllib.error.HTTPError as e:
                if e.code in (429, 500, 502, 503, 504) and n < 3:
                    time.sleep(1.5 * (n + 1))
                    continue
                raise SystemExit(f"Jira {e.code} on {url.split('?')[0]}")
    return get


def snapshot(issue):
    f = issue["fields"]
    return {
        "summary": f["summary"], "status": f["status"]["name"], "updated": f["updated"][:16],
        "assignee": (f.get("assignee") or {}).get("displayName", "—"),
        "description": f.get("description") or "",
        "comments": {c["id"]: c["created"][:16] for c in (f.get("comment") or {}).get("comments") or []},
        "attachments": sorted(a["filename"] for a in f.get("attachment") or []),
    }


def _is_qa(status):
    return status.replace(" ", "").lower() == "inqa"


def inventory(seen, root, me):
    """-> rows {key,type,via,status,assignee,reporter,summary,action}; seen = every fetched issue."""
    rows = []
    for k, i in seen.items():
        f = i["fields"]
        typ = f["issuetype"]["name"]
        st = f["status"]["name"]
        rep = (f.get("reporter") or {}).get("name") or ""
        bug = i.get("_via") is not None
        if bug:
            mine = rep.lower() == (me or "").lower()
            act = ("retest-mine" if _is_qa(st) else "known-mine") if mine else "known-other"
        else:
            act = "test" if _is_qa(st) else "status-only"
        rows.append({"key": k, "type": typ, "via": i.get("_via") or ("story" if k == root else "sub-task"),
                     "status": st, "assignee": (f.get("assignee") or {}).get("displayName", "—"),
                     "reporter": (f.get("reporter") or {}).get("displayName", "—"),
                     "summary": f["summary"], "action": act})
    order = {"test": 0, "status-only": 1, "retest-mine": 2, "known-mine": 3, "known-other": 4}
    return sorted(rows, key=lambda r: (order[r["action"]], r["key"]))


def diff(old, new):
    """old/new: {key: snapshot}. -> list of change lines; empty = nothing changed."""
    out = []
    for k in sorted(set(new) - set(old)):
        out.append(f"🆕 {k} new: [{new[k]['status']}] {new[k]['summary']}")
    for k in sorted(set(old) - set(new)):
        out.append(f"➖ {k} no longer under this ticket: {old[k]['summary']}")
    for k in sorted(set(old) & set(new)):
        o, n = old[k], new[k]
        if o["status"] != n["status"]:
            out.append(f"🔁 {k} status: {o['status']} -> {n['status']}")
        if o["assignee"] != n["assignee"]:
            out.append(f"👤 {k} assignee: {o['assignee']} -> {n['assignee']}")
        if o["summary"] != n["summary"]:
            out.append(f"✏️ {k} summary: {o['summary']} -> {n['summary']}")
        if o["description"] != n["description"]:
            out.append(f"✏️ {k} description changed")
        added = sorted(set(n["comments"]) - set(o["comments"]))
        if added:
            out.append(f"💬 {k} new comments: {', '.join(added)}")
        files = sorted(set(n["attachments"]) - set(o["attachments"]))
        if files:
            out.append(f"📎 {k} new attachments: {', '.join(files)}")
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("keys", nargs="+")
    ap.add_argument("--out", required=True)
    ap.add_argument("--prev")
    ap.add_argument("--creds")
    ap.add_argument("--no-links", action="store_true", help="skip linked Bugs and the inventory")
    a = ap.parse_args()
    get = client(a.creds)
    me = None if a.no_links else get("/rest/api/2/myself").get("name")
    for root in a.keys:
        seen, q = {}, [root]
        while q:
            k = q.pop(0)
            if k in seen:
                continue
            seen[k] = get(f"/rest/api/2/issue/{k}?expand=renderedFields,changelog")
            q += [s["key"] for s in seen[k]["fields"].get("subtasks") or []]
        tree = list(seen)
        if not a.no_links:
            for k in tree:
                for ln in seen[k]["fields"].get("issuelinks") or []:
                    o = ln.get("outwardIssue") or ln.get("inwardIssue")
                    if o and o["fields"]["issuetype"]["name"].lower() == "bug" and o["key"] not in seen:
                        seen[o["key"]] = get(f"/rest/api/2/issue/{o['key']}?expand=renderedFields")
                        seen[o["key"]]["_via"] = f"bug linked to {k}"
            # Bugs usually hang on the service's main story, found by its service-code label (S-094 ...).
            codes = [l for l in seen[root]["fields"].get("labels") or [] if re.fullmatch(r"S-\d+", l)]
            if codes:
                jql = f'project={root.split("-")[0]} AND issuetype=Bug AND labels in ({",".join(codes)})'
                r = get("/rest/api/2/search?" + urllib.parse.urlencode({"jql": jql, "maxResults": 200, "fields": "summary"}))
                for b in r["issues"]:
                    if b["key"] not in seen:
                        seen[b["key"]] = get(f"/rest/api/2/issue/{b['key']}?expand=renderedFields")
                        seen[b["key"]]["_via"] = f"bug on service {'/'.join(codes)}"
        d = pathlib.Path(a.out) / root
        (d / "raw").mkdir(parents=True, exist_ok=True)
        for k, i in seen.items():
            (d / "raw" / f"{k}.json").write_text(json.dumps(i, ensure_ascii=False, indent=1), encoding="utf-8")
            for n, att in enumerate([] if i.get("_via") else i["fields"].get("attachment") or [], 1):
                if att["size"] > MAX_ATT:
                    print(f"  {k}: not fetched, over 25 MB: {att['filename']}")
                    continue
                t = d / "attachments" / k
                t.mkdir(parents=True, exist_ok=True)
                name = re.sub(r'[<>:"/\\|?*]', "_", att["filename"])
                (t / f"{n:02d}-{name}").write_bytes(get(att["content"], raw=True))
        lines = []
        prev = pathlib.Path(a.prev) / root / "raw" if a.prev else None
        if prev and prev.exists():
            old = {p.stem: snapshot(json.loads(p.read_text(encoding="utf-8"))) for p in prev.glob("*.json")}
            lines = diff(old, {k: snapshot(i) for k, i in seen.items()})
        (d / "changes.md").write_text("\n".join(lines) or "no changes", encoding="utf-8")
        print(f"{root}: {len(seen)} tickets, {len(lines)} changes")
        for ln in lines:
            print("  " + ln)
        if not a.no_links:
            rows = inventory(seen, root, me)
            (d / "inventory.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")
            md = ["| Key | Type | Via | Status | Assignee | Reporter | Action | Summary |", "|---|---|---|---|---|---|---|---|"]
            md += [f"| {r['key']} | {r['type']} | {r['via']} | {r['status']} | {r['assignee']} | {r['reporter']} | {r['action']} | {r['summary']} |" for r in rows]
            (d / "inventory.md").write_text("\n".join(md) + "\n", encoding="utf-8")
            cnt = {}
            for r in rows:
                cnt[r["action"]] = cnt.get(r["action"], 0) + 1
            print(f"{root}: inventory " + ", ".join(f"{k} {v}" for k, v in cnt.items()))


if __name__ == "__main__":
    main()
