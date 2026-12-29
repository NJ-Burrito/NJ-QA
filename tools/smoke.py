"""Smoke test of the whole crew flow. Standard library only, its own temporary data folder, never %USERPROFILE%\\NJ-QA-data.

  python -X utf8 tools/smoke.py        exit 0 = every check passed
"""
import datetime as dt, http.server, json, os, pathlib, random, shutil, struct, subprocess, sys, tempfile, threading, zlib

HOME = pathlib.Path(__file__).resolve().parents[1]
QA = HOME / "skills" / "nj-qa" / "scripts"
TMP = pathlib.Path(tempfile.mkdtemp(prefix="njqa-smoke-")).resolve()
DATA = TMP / "data"
ENV = {k: v for k, v in os.environ.items() if not k.upper().startswith(("NJQA", "NJ_QA", "JIRA", "AGENT_"))}
ENV.update(NJQA_DATA=str(DATA), NJQA_LOCAL=str(TMP / "local"), NJQA_LEASE_DIR=str(TMP / "leases"), USERPROFILE=str(TMP / "user"), HOME=str(TMP / "user"),
           LOCALAPPDATA=str(TMP / "user" / "local"), APPDATA=str(TMP / "user" / "roaming"), TEMP=str(TMP / "temp"), TMP=str(TMP / "temp"), PYTHONUTF8="1", PYTHONDONTWRITEBYTECODE="1")
for d in ("data", "local", "leases", "user/local", "user/roaming", "temp"):
    (TMP / d).mkdir(parents=True, exist_ok=True)
DONE = []


def check(ok, what, detail=""):
    if not ok:
        print(f"FAIL {what}\n{detail}".rstrip())
        sys.exit(1)
    DONE.append(what)
    print(f"ok   {what}")


def run(args, code=0, what=None):
    r = subprocess.run(args, env=ENV, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=90, cwd=str(TMP))
    out = (r.stdout or "") + (r.stderr or "")
    if what or r.returncode != code:
        check(r.returncode == code, what or " ".join(map(str, args[-6:])), f"exit {r.returncode}, wanted {code}\n{out[-2000:]}")
    return out


def nj(s, *args, code=0, what=None):
    return run([sys.executable, "-X", "utf8", str(QA / "nj_qa.py"), *args, "--run", str(s)], code, what)


def cli(tool, **args):
    out = run(["node", str(HOME / "mcp" / "cli.mjs"), tool, "--json", json.dumps(args)])
    return json.JSONDecoder().raw_decode(out[out.index("{"):])[0]   # warnings on stderr may follow


def put(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(value if isinstance(value, str) else json.dumps(value, ensure_ascii=False, indent=1), encoding="utf-8")


def png(path, seed, size=64):
    rnd = random.Random(seed)
    raw = b"".join(b"\x00" + bytes(rnd.getrandbits(8) for _ in range(size * 3)) for _ in range(size))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


def shot_name(issue):
    return run([sys.executable, "-X", "utf8", str(QA / "evidence_name.py"), "--issue", issue, "--service", "shop checkout"]).strip()


def lease(s, agent, role, *extra):
    nj(s, "lease-start", "--agent", agent, "--role", role, *extra, what=f"lease-start {role}")


def end(s, agent, role):
    nj(s, "lease-end", "--agent", agent, "--status", "done", what=f"lease-end {role}")


NOTES = [{"id": "N1", "key": "DEMO-101", "text": "The total includes delivery."}, {"id": "N2", "key": "DEMO-102", "text": "An empty name is refused with a message."}]
SHOTS = {"N1": shot_name("total includes delivery"), "N2": shot_name("empty name accepted")}
VERDICT = {"N1": "pass", "N2": "fail"}


def plan_and_test(s):
    put(s / "notes.json", {"v": 1, "notes": NOTES})
    put(s / "plan.json", {"notes": [{"id": n["id"], "title": n["text"], "stage_order": i, "route": "R1"} for i, n in enumerate(NOTES)],
                          "routes": [{"id": "R1", "title": "checkout", "work": {"cases": 2}}]})
    nj(s, "plan-check", what="plan-check")


def tester_report(s):
    d = s / "reports" / "tester-r1"
    for i, (n, f) in enumerate(SHOTS.items()):
        png(d / f, i)
    rep = {"agent": "tester-r1", "route": "R1", "build": "1.0", "notes": [
        {"id": n, "verdict": VERDICT[n], "seen": "seen on the screen (QA build)", "interpretation": "tested as written", "evidence": [SHOTS[n]]} for n in SHOTS]}
    put(d / "report.json", {**rep, "notes": [{**rep["notes"][0], "evidence": []}, rep["notes"][1]]})
    out = nj(s, "report-check", str(d / "report.json"), code=2, what="a report without a picture is REFUSED")
    check("REFUSED" in out, "the refusal says REFUSED", out)
    put(d / "note.txt", "not a picture\n")
    put(d / "report.json", {**rep, "notes": [{**rep["notes"][0], "evidence": ["note.txt"]}, rep["notes"][1]]})
    nj(s, "report-check", str(d / "report.json"), code=2, what="a text file is not a picture")
    put(d / "report.json", rep)
    nj(s, "report-check", str(d / "report.json"), what="report-check: one pass, one fail")


def review(s):
    for i, f in enumerate(SHOTS.values()):
        png(s / "evidence" / f, i)
    notes = [{"id": n, "title": NOTES[i]["text"], "route": "R1", "stage_order": i, "verdict": VERDICT[n], "headline": f"{VERDICT[n]}: checked on the QA build",
              "test_action": "walked the checkout", "expected": NOTES[i]["text"], "current": ("✅ " if VERDICT[n] == "pass" else "❌ ") + "seen on the screen",
              "criteria": [{"text": NOTES[i]["text"], "result": VERDICT[n]}], "evidence": [{"path": f"evidence/{SHOTS[n]}"}]} for i, n in enumerate(SHOTS)]
    rv = {"v": 1, "run": s.parent.name, "service": {"key": s.name, "name_ar": "shop checkout"}, "state": "draft", "build": "1.0", "notes": notes, "findings": [], "tickets": []}
    put(s / "review.json", {**rv, "notes": [{**notes[0], "evidence": []}, notes[1]]})
    nj(s, "preview-check", code=2, what="a review with a verdict and no picture is REFUSED")
    put(s / "review.json", rv)


class Site(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = b"SECRET_KEY=smoke\n" if self.path == "/.env" else b"<html>shop</html>"
        self.send_response(200)
        self.send_header("Set-Cookie", "sid=abc123")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


def main():
    real = pathlib.Path(os.environ.get("USERPROFILE") or pathlib.Path.home()) / "NJ-QA-data"  # roots-literal-ok: the real folder this test must not touch
    listing = lambda: sorted(p.name for p in real.glob("runs/*")) if real.is_dir() else []
    before = listing()
    check(DATA != real and TMP in DATA.parents, "the data folder is a temporary one")

    # ---------------- a website work from the generic-web preset
    w = cli("work_new", name="Shop checkout", type="web", preset="generic-web", project="Demo shop")
    s = pathlib.Path(w["dir"]).resolve()
    check(DATA in s.parents, "the work was created inside the temporary data folder", str(s))
    put(s / "approach.md", "".join(f"## {h}\n{'checkout totals 3x4' if h == 'Risks' else 'exploratory'} [notes:S1]\n\n" for h in ("Type", "Risks", "Levels", "Techniques", "Oracles", "Exit criteria")))
    nj(s, "mode", "--parts", "notes,scavenge,script", "--by", "owner", what="mode notes, scavenge, script")
    lease(s, "leader-1", "leader")
    plan_and_test(s)
    for role in ("security", "regression"):
        nj(s, "ondemand", "--role", role, "--set", "on", what=f"switch on {role}")
    nj(s, "lease-start", "--agent", "sani-1", "--role", "automator", code=2, what="the automator waits for a proven path")
    lease(s, "hamza-1", "harvester"); end(s, "hamza-1", "harvester")
    lease(s, "tester-r1", "tester", "--route", "R1", "--notes", "N1,N2")
    tester_report(s)
    end(s, "tester-r1", "tester")
    lease(s, "sana-1", "scavenger"); end(s, "sana-1", "scavenger")
    lease(s, "monitor-1", "monitor"); end(s, "monitor-1", "monitor")
    lease(s, "sani-1", "automator"); end(s, "sani-1", "automator")

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Site)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        url = f"http://127.0.0.1:{srv.server_address[1]}/"
        nj(s, "service-record", "--host", "127.0.0.1", what="service-record")
        lease(s, "Awn", "security")
        out = nj(s, "security-pass", "--agent", "Awn", "--url", url, what="passive security pass")
        check("exposed file /.env" in out and "cookie sid" in out and "abc123" not in out and "SECRET_KEY" not in out, "findings named, no secret printed", out)
        nj(s, "security-pass", "--agent", "Awn", "--url", "http://localhost:1/", code=2, what="another host is REFUSED")
        end(s, "Awn", "security")
    finally:
        srv.shutdown()
        srv.server_close()

    review(s)
    lease(s, "adil-1", "judge", "--route", "R1")
    nj(s, "judge", "--route", "R1", what="judge")
    end(s, "adil-1", "judge")
    lease(s, "hafiz-1", "regression")
    nj(s, "regression-list", "--prev", str(s / "review.json"), what="regression-list")
    end(s, "hafiz-1", "regression")
    nj(s, "publish", what="publish")
    nj(s, "learn-report", "--agent", "leader-1", "--reason", "smoke run", what="learn-report")
    end(s, "leader-1", "leader")

    # ---------------- a folder without work.json passes by the same general rules
    s2 = DATA / "runs" / s.parent.name / "plain-folder"
    s2.mkdir(parents=True)
    plan_and_test(s2)
    lease(s2, "tester-r1", "tester", "--route", "R1", "--notes", "N1,N2")
    tester_report(s2)
    end(s2, "tester-r1", "tester")
    review(s2)
    nj(s2, "publish", what="publish without work.json, no harvest file")

    # ---------------- the hub's live data, read back, and the owner's decision
    run(["node", str(HOME / "mcp" / "cli.mjs"), "project"], what="project to the hub's live data")
    live = [p for p in TMP.rglob("*") if p.is_file() and "live" in p.parts]
    check(bool(live), "live data files were written inside the temporary folder")
    for folder in (s, s2):
        got = cli("get_service", run=folder.parent.name, key=folder.name, part="notes")
        text = json.dumps(got)
        check('"N1"' in text and '"N2"' in text and '"fail"' in text, f"get_service reads back {folder.name}", text[:800])
    cli("set_decision", run=s.parent.name, key=s.name, kind="note", id="N1", decision="approve")
    text = json.dumps(cli("read_decisions", run=s.parent.name, key=s.name))
    check('"approve"' in text and "N1" in text, "the owner's approve is recorded", text[:800])

    # ---------------- the maintainer without a Jira connection
    out = run([sys.executable, "-X", "utf8", str(QA / "maintain.py"), "scan"], code=1, what="maintain without JIRA_* stops")
    check("JIRA_BASE_URL" in out, "and says which variables are missing", out)
    run([sys.executable, "-X", "utf8", str(QA / "maintain.py"), "selftest"], what="maintain selftest")
    run(["node", str(HOME / "mcp" / "cli.mjs"), "plain-check", "--text", "✅ «Shop checkout» is ready for your review."], what="an English headline passes the lint")

    check(listing() == before, "the real data folder was not touched")
    print(f"SMOKE PASSED: {len(DONE)} checks")


if __name__ == "__main__":
    try:
        main()
    finally:
        shutil.rmtree(TMP, ignore_errors=True)   # sabotage-ok: only the temporary folder this script made with mkdtemp
