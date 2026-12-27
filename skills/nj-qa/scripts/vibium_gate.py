"""Optional second opinion on a tester's verdict: `vibium check` reads the note's Playwright trace and judges the note's expected outcome.

Approved by as the ONE exception to «no model re-checks a machine's output», for this gate only. Stdlib only.

  * OFF by default. On when settings.local.json has {"vibium_gate": {"on": true}} or NJQA_VIBIUM_GATE=1 (NJQA_VIBIUM_GATE=0 forces off).
  * Claude only: every call passes --provider anthropic --model <claude-*>; other providers' keys are stripped from the child env.
    It needs ANTHROPIC_API_KEY (env or ~/.config/vibium/ai.env). NJ-QA's own login is a claude.ai subscription, which is not a key, so
    without a key the result is «not-checked». Nothing here creates or stores a key.
  * Input: <run>/traces/<note id>.zip (a Playwright trace, format 8) and the note's `expected` text as the claim. No trace = not-checked.
  * Output: <run>/judge/vibium.json, one entry per gated note: state agree | disagree | not-checked, reason. It is read into judge.json as
    an extra field only. It never changes a verdict, never enters `problems` / `ok` (so it never blocks or passes anything), and a
    disagreement is only a printed REVIEW line plus a ledger event.
  * fixed / pass should be `passed` by Vibium; not-fixed / fail should be `failed`; `inconclusive`, an error, a timeout or a missing
    binary is not-checked. Other verdicts (too-new, blocked, ...) are not gated. Never `--expect`: it would flag every correct not-fixed.
"""
import hashlib, json, os, pathlib, re, shutil, subprocess, sys, tempfile

DEFAULT_MODEL = "claude-sonnet-5-5"
EXPECT = {"fixed": "passed", "pass": "passed", "not-fixed": "failed", "fail": "failed"}   # tester verdict -> the status Vibium should give
TIMEOUT_S = 240
NOWIN = 0x08000000 if os.name == "nt" else 0   # CREATE_NO_WINDOW


def settings(data):
    """{'on', 'model'} from DATA/settings.local.json `vibium_gate`; defaults off / DEFAULT_MODEL."""
    try:
        o = json.loads((pathlib.Path(data) / "settings.local.json").read_text(encoding="utf-8-sig")) if data else {}
    except (OSError, ValueError):
        o = {}
    g = o.get("vibium_gate") if isinstance(o, dict) else None
    g = g if isinstance(g, dict) else {}
    model = g.get("model") if isinstance(g.get("model"), str) and g["model"].startswith("claude") else DEFAULT_MODEL
    return {"on": g.get("on") is True, "model": model}


def enabled(data, env=None):
    env = os.environ if env is None else env
    flag = env.get("NJQA_VIBIUM_GATE")
    return flag == "1" if flag in ("0", "1") else settings(data)["on"]


def api_key_present(env=None, home=None):
    """True when an ANTHROPIC_API_KEY is set in the environment or in ~/.config/vibium/ai.env (the value is never read out)."""
    env = os.environ if env is None else env
    if (env.get("ANTHROPIC_API_KEY") or "").strip():
        return True
    f = pathlib.Path(home or pathlib.Path.home()) / ".config" / "vibium" / "ai.env"
    try:
        return bool(re.search(r"^\s*(?:export\s+)?ANTHROPIC_API_KEY\s*=\s*['\"]?\S", f.read_text(encoding="utf-8-sig"), re.M))
    except OSError:
        return False


def find_cli(env=None):
    """argv prefix that runs Vibium without a shell: [node, .../vibium/bin/cli.js], or the binary itself. None when not installed."""
    env = os.environ if env is None else env
    if env.get("NJQA_VIBIUM_CLI"):
        return [env["NJQA_VIBIUM_CLI"]]
    w = shutil.which("vibium")
    if not w:
        return None
    js = pathlib.Path(w).resolve().parent / "node_modules" / "vibium" / "bin" / "cli.js"   # the npm shim on Windows: a .cmd, never run through cmd.exe
    node = shutil.which("node")
    if js.is_file() and node:
        return [node, str(js)]
    return None if w.lower().endswith((".cmd", ".bat")) else [w]


def child_env(env=None):
    """The child's environment: Claude's key only; every other provider key and every VIBIUM_AI_* setting is dropped."""
    env = dict(os.environ if env is None else env)
    for k in list(env):
        if k.startswith("VIBIUM_AI_") or (k.endswith("_API_KEY") and k != "ANTHROPIC_API_KEY") or k == "GEMINI_API_KEY":
            del env[k]
    env["PYTHONUTF8"] = "1"
    return env


def _run(argv, env, timeout):
    p = subprocess.run(argv, capture_output=True, text=True, encoding="utf-8", errors="replace", env=env, timeout=timeout, creationflags=NOWIN)
    return p.returncode, p.stdout, p.stderr


def check_one(trace, claim, verdict, model=DEFAULT_MODEL, cli=None, runner=_run, env=None):
    """-> {state: agree|disagree|not-checked, reason, verdict, vibium_status?, model}. Never raises."""
    out = {"state": "not-checked", "reason": "", "verdict": verdict, "model": model}
    want = EXPECT.get(verdict)
    if want is None:
        out["reason"] = f"verdict «{verdict}» is not gated"
    elif not model.startswith("claude"):
        out["reason"] = "model is not a Claude model (Claude only)"
    elif not trace or not pathlib.Path(trace).is_file():
        out["reason"] = "no trace for this note (traces/<note id>.zip)"
    elif not (claim or "").strip():
        out["reason"] = "the note has no expected outcome to check"
    elif not api_key_present(env):
        out["reason"] = "no ANTHROPIC_API_KEY (NJ-QA's Claude login is a subscription, not a key)"
    elif cli is None:
        out["reason"] = "vibium is not installed (npm i -g vibium)"
    else:
        with tempfile.TemporaryDirectory(prefix="njqa-vibium-") as td:
            rep = pathlib.Path(td) / "verdict.json"   # Vibium refuses an existing report file
            sess = f"njqa-vg-{os.getpid()}-{pathlib.Path(td).name[-6:]}"   # its own daemon session, stopped below: nothing is left running
            argv = [*cli, "--session", sess, "check", "-i", str(trace), "--report", str(rep), "--provider", "anthropic", "--model", model, "--ai-base-url", "", "--", claim.strip()[:1500]]
            try:
                code, _, se = runner(argv, child_env(env), TIMEOUT_S)
                res = json.loads(rep.read_text(encoding="utf-8")) if code == 0 and rep.is_file() else None
            except (OSError, ValueError, subprocess.SubprocessError) as e:
                code, res, se = None, None, type(e).__name__
            try:
                runner([*cli, "--session", sess, "daemon", "stop"], child_env(env), 30)
            except (OSError, subprocess.SubprocessError):
                pass
            if not isinstance(res, dict) or res.get("status") not in ("passed", "failed", "inconclusive"):
                out["reason"] = f"vibium gave no verdict (exit {code}): {(se or '').strip().splitlines()[-1][:160] if (se or '').strip() else 'no report'}"
            else:
                out["vibium_status"] = res["status"]
                out["summary"] = str(res.get("summary") or "")[:300]
                if res["status"] == "inconclusive":
                    out["reason"] = "vibium inconclusive" + (f" ({res['reason']})" if res.get("reason") else "")
                else:
                    out["state"] = "agree" if res["status"] == want else "disagree"
                    out["reason"] = out["summary"] or f"vibium says {res['status']}"
    return out


def safe(note_id):
    return re.sub(r"[^A-Za-z0-9._-]", "_", str(note_id))


def run_gate(run, ctx, route=None, runner=_run, cli=False):
    """Check every gated note of review.json that has a trace. Writes judge[/<route>]/vibium.json. -> (entries, disagreements)."""
    run = pathlib.Path(run)
    rv = ctx.read_json(run / "review.json", None) or {}
    out = run / "judge" / route if route else run / "judge"
    out.mkdir(parents=True, exist_ok=True)
    data = ctx.data_of(run)
    on = enabled(data)
    st = settings(data)
    cli = find_cli() if cli is False else cli
    entries = {}
    for n in rv.get("notes", []):
        v = n.get("verdict")
        if v not in EXPECT or (route and n.get("route") not in (None, route)):
            continue
        i = n.get("id", "?")
        if not on:
            e = {"state": "not-checked", "reason": "gate is off (settings vibium_gate.on or NJQA_VIBIUM_GATE=1)", "verdict": v, "model": st["model"]}
        else:
            claim = n.get("expected") if isinstance(n.get("expected"), str) else " ".join(map(str, n.get("expected") or []))
            e = check_one(run / "traces" / f"{safe(i)}.zip", claim, v, st["model"], cli, runner)
        entries[i] = e
    bad = [i for i, e in entries.items() if e["state"] == "disagree"]
    doc = {"v": 1, "at": ctx.now().isoformat(), "enabled": on, "review_sha256": hashlib.sha256((run / "review.json").read_bytes()).hexdigest() if (run / "review.json").is_file() else None, "notes": entries}
    ctx.write_json(out / "vibium.json", doc)
    ctx.log(run, ev="vibium-check", enabled=on, notes=len(entries), agree=sum(e["state"] == "agree" for e in entries.values()), disagree=len(bad),
            **({"route": route} if route else {}), **({"disagreed": bad} if bad else {}))
    return entries, bad


def merge_into_judge(per, out, run, ctx):
    """judge(): add `vibium` (+ `review_flag` on a disagreement) to each note's entry. Extra fields only: `ok` and `problems` stay as they were.
    A vibium.json written for an older review.json is ignored."""
    doc = ctx.read_json(out / "vibium.json", None)
    if not isinstance(doc, dict):
        return []
    rp = run / "review.json"
    if doc.get("review_sha256") and rp.is_file() and doc["review_sha256"] != hashlib.sha256(rp.read_bytes()).hexdigest():
        return []
    flagged = []
    for i, e in (doc.get("notes") or {}).items():
        if i in per:
            per[i]["vibium"] = {k: e.get(k) for k in ("state", "reason", "vibium_status", "model") if e.get(k) is not None}
            if e.get("state") == "disagree":
                per[i]["review_flag"] = True
                flagged.append(i)
    return flagged


def cmd_vibium_check(a, run, events, ctx):
    entries, bad = run_gate(run, ctx, getattr(a, "route", None))
    for i, e in entries.items():
        print(f"{e['state'].upper():12} {i}: {e['reason']}")
    for i in bad:
        print(f"REVIEW: {i}: Vibium disagrees with the tester's «{entries[i]['verdict']}» ({entries[i].get('vibium_status')}): needs a human look; the verdict is unchanged")
    print(f"vibium-check: {len(entries)} gated note(s), {sum(e['state'] == 'agree' for e in entries.values())} agree, {len(bad)} disagree, "
          f"{sum(e['state'] == 'not-checked' for e in entries.values())} not checked")
    return 0
