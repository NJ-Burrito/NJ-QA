"""NJ-QA 2: the crew additions. Stdlib only, called from nj_qa.py (`ctx` is the nj_qa module: read_json, write_json, log, now, ...).

  ondemand      the on-demand switch: an agent role that never runs in a normal crew run (registry: skills/nj-qa/ondemand.json)
                runs only for a work whose <work>/ondemand.json says ON. Default OFF. Read by lease-start and by the role's own entry command.
  data-claim / data-release / data-list      Amin: which account, ticket or data item is in use by whom (one O_EXCL file per item)
  regression-list                            Hafiz: the notes the previous review left open
  judge                                      Adil: every verdict's evidence is a real capture, every «quote» exists, nothing rests on a tampered script
  vibium-check                               optional (off by default): Vibium `check` reads a note's trace against its expected outcome -> judge/vibium.json

The evidence and quote checks are ported from NJ-QA 3.0.1 (guards.py), self-contained here so nj_qa.py needs no new dependency.
"""
import hashlib, json, os, pathlib, re, struct, time, zlib
import vibium_gate  # optional Vibium second opinion; off by default, never changes a verdict

HERE = pathlib.Path(__file__).resolve().parent
REGISTRY = HERE.parent / "ondemand.json"
CREW_ROLES = set(json.loads((HERE.parent / "crew-roles.json").read_text(encoding="utf-8"))["crew"])  # the one crew-role list


# ---------------------------------------------------------------- the on-demand switch
def ondemand_roles():
    """{role: spec} from the registry; {} when the registry is missing or unreadable (then nothing is on-demand: never a crash)."""
    try:
        return json.loads(REGISTRY.read_text(encoding="utf-8-sig")).get("roles") or {}
    except (OSError, ValueError):
        return {}


def ondemand_state(run):
    """{role: {"on": bool, "at": str|None, "by": str|None}} for every registered role; a role with no entry is OFF."""
    try:
        doc = json.loads((pathlib.Path(run) / "ondemand.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        doc = {}
    have = doc.get("roles") if isinstance(doc, dict) and isinstance(doc.get("roles"), dict) else {}
    return {r: {"on": have.get(r, {}).get("on") is True, "at": have.get(r, {}).get("at"), "by": have.get(r, {}).get("by")} for r in ondemand_roles()}


def ondemand_on(run, role):
    """True when `role` may run in this work. A role the registry does not list is a normal every-run role: True."""
    if role not in ondemand_roles():
        return True
    return ondemand_state(run)[role]["on"]


def ondemand_off_message(role):
    spec = ondemand_roles().get(role, {})
    return (f"{spec.get('name', role)} ({role}) runs only on demand and the switch is OFF for this work. the owner (or the director) turns it on: "
            f"`nj_qa.py ondemand --run <S> --role {role} --set on`, the work card's «{spec.get('label_ar', role)}» button, or MCP set_on_demand. "
            f"The leader never turns it on and never starts it unasked.")


def ondemand_set(run, role, on, by, ctx):
    """Write one role's switch + its ledger event. `nj_qa.py mode` calls this for the script part (the automator), so the mode and the switch are one fact."""
    cur = ondemand_state(run)
    cur[role] = {"on": on, "at": ctx.now().isoformat(), "by": by}
    ctx.write_json(run / "ondemand.json", {"v": 1, "roles": {r: v for r, v in cur.items() if v["at"]}})
    ctx.log(run, ev="hub.ondemand", role=role, on=on, by=by)


def cmd_ondemand(a, run, events, ctx):
    roles = ondemand_roles()
    if a.role and a.role not in roles:
        print(f"REFUSED: --role must be one of {sorted(roles) or '(none registered)'}")
        return 2
    if a.set:
        if a.set not in ("on", "off") or not a.role:
            print("REFUSED: --set needs --role <role> and on|off")
            return 2
        who = (os.environ.get("NJ_QA_ROLE") or "").strip().lower()
        if who in CREW_ROLES:
            print(f"REFUSED: only the owner or the director switches an on-demand agent; role '{who}' never does")
            return 2
        if a.role == "automator" and a.set == "on" and ctx.mode_of(run) == "fast":  # the automator needs a fresh process diagram harvest, which fast never writes
            print("REFUSED: الأتمتة تحتاج حصاد process diagram جديداً، فلا تجتمع مع السريع")
            return 2
        if a.role == "automator" and a.set == "off" and ctx.mode_of(run) == "script":
            print("REFUSED: the script is this run's only part (mode script) and a run needs at least one: choose another mode first (`nj_qa.py mode --parts ...`)")
            return 2
        ondemand_set(run, a.role, a.set == "on", a.by or "the owner", ctx)
    state = ondemand_state(run)
    for r, v in sorted(state.items()):
        if a.role and r != a.role:
            continue
        print(f"{r}: {'ON' if v['on'] else 'OFF'}" + (f" (by {v['by']} at {v['at'][11:16]})" if v["at"] else " (default)"))
    return 0


# ---------------------------------------------------------------- Amin: test data in use
def _lease_problem(agent, events, ctx):
    return None if agent in ctx.live_leases(events) else f"{agent} holds no live lease: start it with lease-start first"


def cmd_data(a, run, events, ctx):
    cdir = run.parent / "data-claims"  # one file per item, created with O_EXCL: two racers cannot both win
    claim_of = lambda item: cdir / (hashlib.sha1(item.encode("utf-8")).hexdigest()[:20] + ".json")
    if a.cmd == "data-list":
        rows = [ctx.read_json(f, None) for f in sorted(cdir.glob("*.json"))] if cdir.is_dir() else []
        rows = [r for r in rows if r]
        for v in sorted(rows, key=lambda r: r.get("item", "")):
            print(f"IN-USE {v['item']} by {v['agent']} since {v['at'][11:16]}")
        print(f"{len(rows)} in use")
        return 0
    if not a.item or not a.agent:
        print("REFUSED: needs --item <kind:id> and --agent")
        return 2
    f = claim_of(a.item)
    if a.cmd == "data-claim":
        why = _lease_problem(a.agent, events, ctx)
        if why:
            print("REFUSED:", why)
            return 6
        cdir.mkdir(parents=True, exist_ok=True)
        rec = {"item": a.item, "agent": a.agent, "at": ctx.now().isoformat(), "run": str(run)}
        for _ in range(5):
            try:
                fd = os.open(str(f), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            except FileExistsError:
                holder = ctx.read_json(f, None)
                if holder is None:  # a racer is between create and write
                    time.sleep(0.05)
                    holder = ctx.read_json(f, None)
                if holder is None:
                    print(f"REFUSED: {a.item} is being claimed by another agent right now; try again")
                    return 2
                if holder.get("agent") == a.agent:
                    break  # idempotent for the holder
                if holder.get("agent") in ctx.live_leases(ctx.load_events(pathlib.Path(holder.get("run", run)))):
                    print(f"REFUSED: {a.item} is in use by {holder['agent']} (live lease); take another or wait")
                    return 2
                stale = f.with_name(f.name + f".stale-{os.getpid()}-{time.time_ns()}")  # the holder's lease is gone: one racer wins the rename
                try:
                    os.replace(f, stale)
                    stale.unlink()
                except OSError:
                    pass
                continue
            with os.fdopen(fd, "w", encoding="utf-8") as h:
                h.write(json.dumps(rec, ensure_ascii=False))
            break
        else:
            print(f"REFUSED: could not claim {a.item}; try again")
            return 2
    else:
        holder = ctx.read_json(f, None)
        if holder and holder["agent"] != a.agent and not ((a.by or "") == "director" and (os.environ.get("NJ_QA_ROLE") or "").lower() == "director"):
            print(f"REFUSED: {a.item} belongs to {holder['agent']}; only the director frees it (--by director, run with NJ_QA_ROLE=director)")
            return 2
        try:
            f.unlink()
        except OSError:
            pass
    ctx.log(run, ev=a.cmd, agent=a.agent, item=a.item)
    print("ok")
    return 0


# ---------------------------------------------------------------- Hafiz: what the previous review left open
def cmd_regression_list(a, run, events, ctx):
    prev = ctx.read_json(a.prev, None) if a.prev else None
    if not isinstance(prev, dict):
        print("REFUSED: needs --prev <previous review.json>")
        return 2
    again = [{"id": n.get("id"), "verdict": n.get("verdict"), "headline": n.get("headline", ""), "prev_build": prev.get("build")}
             for n in prev.get("notes", []) if n.get("verdict") in ("not-fixed", "blocked", "cannot-test", "too-new", "fail")]
    ctx.write_json(run / "regression.json", {"v": 1, "from": str(a.prev), "at": ctx.now().isoformat(), "notes": again})
    print(f"regression: {len(again)} note(s) to run again")
    return 0


# ---------------------------------------------------------------- Adil: the evidence judge (ported from NJ-QA 3.0.1 guards.py)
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
    """None when `path` is a real evidence file, else the reason in one line. A name or an existing path is never enough."""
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
    side = p.with_name(p.name + ".evidence.json")  # optional sidecar written by a capture helper: url, time, locator text, sha256
    if side.is_file():
        try:
            want = json.loads(side.read_text(encoding="utf-8")).get("sha256")
        except (OSError, ValueError):
            return "sidecar .evidence.json is unreadable"
        if want and want.lower() != hashlib.sha256(data).hexdigest():
            return "sha256 in the sidecar does not match the file (the picture was changed after capture)"
    return None


def evidence_under(base, rel):
    """Why `rel` (an evidence path from a report or review) is not a real capture inside `base`, or None."""
    try:
        b = pathlib.Path(base).resolve()
        (b / str(rel)).resolve().relative_to(b)
    except (ValueError, OSError):
        return "path is outside the run folder"
    if os.path.isabs(str(rel)) or re.match(r"^[A-Za-z]:", str(rel)):
        return "path is outside the run folder"
    return evidence_problems(pathlib.Path(base) / str(rel))


def _norm(t):
    return re.sub(r"\s+", " ", re.sub(r"[ً-ْـ]", "", str(t))).strip()


def _strings(x):
    if isinstance(x, str):
        yield x
    elif isinstance(x, list):
        for y in x:
            yield from _strings(y)
    elif isinstance(x, dict):
        for y in x.values():
            yield from _strings(y)


def _corpus(run):
    """Everything an agent actually wrote or captured about the run: reports, walls, handoffs, harvest, navigation, tracker. '' when none."""
    run = pathlib.Path(run)
    out = []
    for sub in ("reports", "walls", "handoffs", "harvest"):
        d = run / sub
        for f in sorted(d.rglob("*")) if d.is_dir() else []:
            if f.is_file() and f.suffix.lower() in (".json", ".md", ".txt"):
                text = f.read_text(encoding="utf-8", errors="ignore")
                out.append(text)
                if f.suffix.lower() == ".json":  # a quote holding " sits as \" in raw JSON; add the parsed strings, as guards.corpus_of does
                    try:
                        out.append(" ".join(_strings(json.loads(text))))
                    except ValueError:
                        pass
    for n in ("navigation.md", "tracker-live.md", "inventory.md"):
        if (run / n).is_file():
            out.append((run / n).read_text(encoding="utf-8", errors="ignore"))
    return _norm(" ".join(out))


def quote_problems(rv, run):
    """Every «on-screen quote» the review cites for a verdict must occur in something an agent wrote. No corpus at all = cannot be checked: []."""
    corpus = _corpus(run)
    if not corpus:
        return []
    bad = []
    for n in rv.get("notes", []):
        if n.get("verdict") not in ("fixed", "not-fixed", "too-new"):
            continue
        for t in _strings([n.get("current"), n.get("headline")]):
            for q in re.findall(r"«([^»]{3,})»", t):
                if _norm(q) not in corpus:
                    bad.append(f"{n.get('id', '?')}: cites «{q[:40]}» but no report, wall or harvest page of this run contains that text")
    return bad


def _sha(path):
    return hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()


def _plan_routes(run, ctx):
    """-> (route ids in plan order, {note id: route}) from plan.json."""
    plan = ctx.read_json(run / "plan.json", {}) or {}
    return [r.get("id") for r in plan.get("routes", []) if r.get("id")], {n.get("id"): n.get("route") for n in plan.get("notes", [])}


def judge(run, ctx, route=None):
    """Adil's check, in code. Writes judge/judge.json bound to review.json's hash. -> (ok, problems).
    With `route`: only that route's notes / reports, written to
    judge/<route>/judge.json. What no route owns (scavenger reports, a note without a route) goes to the FIRST route's judge."""
    run = pathlib.Path(run)
    rv = ctx.read_json(run / "review.json", None)
    routes, note_route = _plan_routes(run, ctx)
    mine = lambda r: route is None or r == route or (r not in routes and routes[:1] == [route])
    per, bad = {}, []
    if rv:
        quotes = quote_problems(rv, run)
        for n in rv.get("notes", []):
            if not mine(n.get("route") or note_route.get(n.get("id"))):
                continue
            i, p = n.get("id", "?"), []
            if n.get("verdict") in ctx.NEEDS_EVIDENCE:
                if not n.get("evidence"):
                    p.append("no evidence")
                for e in n.get("evidence") or []:
                    w = evidence_under(run, e.get("path", ""))
                    if w:
                        p.append(f"{e.get('path')}: {w}")
            if n.get("tampered") and n.get("verdict") not in ("cannot-test", "blocked", "dropped"):  # a tampered note already turned cannot-test is the guard working
                p.append(f"rests on a tampered script ({n['tampered'].get('file')}:{n['tampered'].get('line')})")
            p += [q.split(": ", 1)[1] for q in quotes if q.startswith(f"{i}: ")]
            per[i] = {"ok": not p, "verdict": n.get("verdict"), "problems": p}
            bad += [f"{i}: {x}" for x in p]
    else:  # no review yet: judge the agents' reports
        for f in sorted((run / "reports").rglob("report.json")) if (run / "reports").is_dir() else []:
            rep = ctx.read_json(f, None)
            if isinstance(rep, dict) and mine(rep.get("route")):
                p = ctx.report_problems(rep, f.parent)
                for n in rep.get("notes", []):
                    for ev in n.get("evidence") or []:
                        w = evidence_under(f.parent, ev if isinstance(ev, str) else (ev or {}).get("path", ""))
                        if w and not any(w in x for x in p):
                            p.append(f"{n.get('id', '?')}: evidence {ev} is not a real capture: {w}")
                per[f.parent.name] = {"ok": not p, "problems": p}
                bad += [f"{f.parent.name}: {x}" for x in p]
    out = run / "judge" / route if route else run / "judge"
    out.mkdir(parents=True, exist_ok=True)
    for v in ((ctx.read_json(out / "visual.json", {}) or {}).get("notes") or []):  # Adil's own look at the pictures (agents/nj-qa-judge.md step 2)
        if isinstance(v, dict) and v.get("ok") is False:
            e = per.setdefault(v.get("id", "?"), {"ok": True, "problems": []})
            e["ok"] = False
            e["problems"] = e.get("problems", []) + ["visual: " + "; ".join(map(str, v.get("reasons") or ["refused by the judge"]))]
            bad.append(f"{v.get('id', '?')}: {e['problems'][-1]}")
    flagged = vibium_gate.merge_into_judge(per, out, run, ctx)  # an extra field per note; never in `ok` / `problems`
    ctx.write_json(out / "judge.json", {"v": 1, "at": ctx.now().isoformat(), "review_sha256": _sha(run / "review.json") if rv else None, "ok": not bad, "notes": per})
    ctx.log(run, ev="judge", ok=not bad, problems=len(bad), **({"route": route} if route else {}), **({"vibium_review": flagged} if flagged else {}))
    return not bad, bad


def judge_problems(run, ctx):
    """publish's gate: a judge.json that fails, or that was written for an older review.json, blocks; a missing one blocks only when the
    work's preset lists the `judge` guard (or NJQA_REQUIRE_JUDGE=1). Route judges (judge/<route>/judge.json): every route of plan.json
    needs its own, and each must pass; a run with none still reads the single judge/judge.json."""
    split = sorted(p.parent.name for p in (run / "judge").glob("*/judge.json")) if (run / "judge").is_dir() else []
    if split:
        routes = _plan_routes(run, ctx)[0] or split
        missing = [r for r in routes if r not in split]
        if missing:
            return [f"no route judge yet for {', '.join(missing)} (`nj_qa.py judge --run <S> --route <id>`)"]
        return [f"route {r}: {x}" for r in routes for x in _one_judge(run, ctx, ctx.read_json(run / "judge" / r / "judge.json", None) or {})]
    j = ctx.read_json(run / "judge" / "judge.json", None)
    if j is None:
        return ["the evidence judge has not run (`nj_qa.py judge --run <S>`)"] if (ctx.guard_on(run, "judge") or os.environ.get("NJQA_REQUIRE_JUDGE")) else []
    return _one_judge(run, ctx, j)


def _one_judge(run, ctx, j):
    if not j.get("ok"):
        return ["the evidence judge refused: " + "; ".join(f"{k}: {x}" for k, v in (j.get("notes") or {}).items() for x in v.get("problems", []))[:400]]
    if (run / "review.json").is_file() and not j.get("review_sha256"):
        return ["judge.json carries no review hash although review.json exists: run `nj_qa.py judge` again"]
    if j.get("review_sha256") and (run / "review.json").is_file() and j["review_sha256"] != _sha(run / "review.json"):
        return ["judge.json was written for an older review.json: run `nj_qa.py judge` again"]
    return []


def cmd_judge(a, run, events, ctx):
    ok, bad = judge(run, ctx, getattr(a, "route", None))
    for b in bad:
        print("REFUSED:", b)
    print("judge OK" if ok else f"{len(bad)} problems")
    j = ctx.read_json(run / "judge" / (a.route or "") / "judge.json", {}) or {}
    for i, e in (j.get("notes") or {}).items():
        if e.get("review_flag"):
            print(f"REVIEW: {i}: Vibium disagrees with the tester's verdict ({e['vibium'].get('vibium_status')}): needs a human look; the verdict is unchanged")
    return 0 if ok else 2


COMMANDS = {"ondemand": cmd_ondemand, "data-claim": cmd_data, "data-release": cmd_data, "data-list": cmd_data,
            "regression-list": cmd_regression_list, "judge": cmd_judge, "vibium-check": vibium_gate.cmd_vibium_check}
