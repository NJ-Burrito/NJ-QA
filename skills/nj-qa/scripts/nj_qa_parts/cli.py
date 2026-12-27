# nj_qa part: cli. Executed into nj_qa's own namespace by nj_qa.py (one module, same globals); lines moved unchanged from nj_qa.py.
# ---------------------------------------------------------------- cli
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd")
    ap.add_argument("file", nargs="?")
    ap.add_argument("--run")
    ap.add_argument("--agent")
    ap.add_argument("--pid")
    ap.add_argument("--me")
    ap.add_argument("--role")
    ap.add_argument("--project")  # knowledge distill
    ap.add_argument("--background", action="store_true")  # learn: detached, returns at once
    ap.add_argument("--worker", action="store_true")  # learn: the detached child itself
    ap.add_argument("--route")
    ap.add_argument("--notes", default="")
    ap.add_argument("--status")
    ap.add_argument("--no-progress", action="store_true")
    ap.add_argument("--preflight", action="store_true")
    ap.add_argument("--reporter")
    ap.add_argument("--created")
    ap.add_argument("--today")
    ap.add_argument("--delivered")
    ap.add_argument("--reason")
    ap.add_argument("--cause")
    ap.add_argument("--rule")
    ap.add_argument("--why")
    ap.add_argument("--evidence")
    ap.add_argument("--phase")
    ap.add_argument("--n")
    ap.add_argument("--wall")
    ap.add_argument("--outcome")
    ap.add_argument("--no-thumbs", action="store_true")
    ap.add_argument("--live", action="store_true")
    ap.add_argument("--plan", action="store_true")
    ap.add_argument("--action")
    ap.add_argument("--by")
    ap.add_argument("--finish")
    ap.add_argument("--mode")
    ap.add_argument("--keep", action="store_true", help="mode: re-confirm the parts already chosen")
    ap.add_argument("--parts")  # mode: notes,scavenge,script
    ap.add_argument("--keys")  # fast-setup: DEMO-a,DEMO-b
    ap.add_argument("--service-from")  # fast-setup: an earlier work folder to copy the harvest from
    ap.add_argument("--agents", default="")  # review-from-report: A,B,C (several testers' reports, one review)
    ap.add_argument("--leader-note", action="append", default=[])  # review-from-report: N1=the director's reading
    ap.add_argument("--force", action="store_true")  # review-from-report: rebuild an existing review.json
    ap.add_argument("--opus", default="0")
    ap.add_argument("--sonnet", default="0")
    ap.add_argument("--haiku", default="0")
    ap.add_argument("--set")  # ondemand: on|off
    ap.add_argument("--item")  # data-claim / data-release: <kind:id>
    ap.add_argument("--prev")  # regression-list: the previous review.json
    ap.add_argument("--host")  # service-record
    ap.add_argument("--url")  # security-pass
    a = ap.parse_args()

    if a.cmd == "classify":
        today = dt.date.fromisoformat(a.today) if a.today else dt.date.today()
        print(json.dumps(classify(a.status, a.reporter, dt.date.fromisoformat(a.created), today, dt.date.fromisoformat(a.delivered) if a.delivered else None, me=a.me, run=a.run), ensure_ascii=False))
        return 0

    if a.cmd == "report-check":
        f = pathlib.Path(a.file)
        bad = report_problems(json.loads(f.read_text(encoding="utf-8")), f.parent)
        for b in bad:
            print("REFUSED:", b)
        if not bad:
            print("report OK")
        return 2 if bad else 0

    if a.cmd == "knowledge":  # `knowledge distill [--project P] [--run R]`: the data folder comes from the run or NJQA_DATA
        data = data_of(a.run or None)
        if a.file != "distill" or not data:
            print("usage: knowledge distill [--project P] [--run R]")
            return 2
        print(knowledge_line(data, a.project or (lesson_context(pathlib.Path(a.run).resolve())["project"][0] if a.run else None)))
        return 0

    if not a.run:
        print(__doc__)
        return 2
    run = pathlib.Path(a.run).resolve()  # `--run .` must still reach the run-level lessons file
    run.mkdir(parents=True, exist_ok=True)
    events = load_events(run)

    if a.cmd in qa_crew.COMMANDS:  # ondemand, data-claim|release|list, regression-list, judge
        return qa_crew.COMMANDS[a.cmd](a, run, events, sys.modules[__name__])
    if a.cmd in qa_security.COMMANDS:  # service-record, security-pass|gate|authorize (Awn)
        return qa_security.COMMANDS[a.cmd](a, run, events, sys.modules[__name__])

    if a.cmd == "preflight" and mode_of(run) == "fast":  # fast goes straight to Faddi; his own route request is the only filing
        print("REFUSED: ⚡ fast mode has no preflight: start Faddi (`lease-start --role fast`) directly; he files his route's own request.")
        return 2
    if a.cmd == "preflight":
        if a.status not in ("pass", "form-only", "fail") or not (a.evidence or "").strip():
            print("REFUSED: needs --status pass|form-only|fail and --evidence")
            return 2
        if any(e["ev"] == "lease-start" and e.get("role") in (*TESTERS, "scavenger") and not e.get("preflight") for e in events):
            print("REFUSED: crew already started; a preflight recorded afterwards proves nothing")
            return 2
        # a project without the 11/12-digit serial guard files shorter request numbers (67676); record that number, or the hub reads «pass without a serial» as a failure
        m = SERIAL_IN.search(a.evidence)
        log(run, ev="preflight", status=a.status, evidence=a.evidence, serial=m.group(0) if m else None)
        live = run / "tracker-live.md"  # the hub warns until the serial is here, and agents add it minutes later
        if m and a.status == "pass" and m.group(0) not in (live.read_text(encoding="utf-8") if live.is_file() else ""):
            with live.open("a", encoding="utf-8") as h:
                h.write(f"\n{m.group(0)} | preflight\n")
        print("ok")
        return 0

    if a.cmd == "mode":
        if a.keep and mode_of(run) == "fast":  # fast re-confirms as fast
            a.mode, a.parts = "fast", None
        elif a.keep:  # the director re-confirms the same parts on a resume in one step
            a.parts = ",".join(parts_of(run))
        if a.mode is None and a.parts is None:  # read only: what the gates see
            print(f"mode {'fast' if mode_of(run) == 'fast' else parts_label(parts_of(run))}" + ("" if (run / "mode.json").is_file() else " (no mode.json: the default)"))
            print("parts: " + ", ".join(parts_of(run)))
            return 0
        toks = {p.strip().lower() for p in (a.parts or "").split(",") if p.strip()}
        fast = a.mode == "fast" or "fast" in toks
        if fast and (toks - {"fast"}):  # ⚡ runs alone; the automator needs a fresh process diagram harvest, which fast never writes
            print("REFUSED: the script part needs a normal run, so it does not combine with fast mode" if "script" in toks else "REFUSED: ⚡ fast runs alone (no harvest, no scavenging, no script)")
            return 2
        want = {"notes"} if fast else parts_asked(a.mode, a.parts)
        if want is None:
            print(f"REFUSED: --mode must be one of {sorted(MODES)}, or --parts a comma list of {', '.join(PARTS)} (at least one)")
            return 2
        who = (os.environ.get("NJ_QA_ROLE") or "").strip().lower()
        if who in qa_crew.CREW_ROLES:
            print(f"REFUSED: only the owner or the director chooses the test mode; role '{who}' never does")
            return 2
        if any(x.get("role") in (*TESTERS, "scavenger") for x in live_leases(events).values()):  # re-chosen at every start/resume, never under a running crew
            print("REFUSED: testers or scavengers are running; the mode is chosen before they start (on every start or resume)")
            return 2
        if "script" in want and "automator" not in qa_crew.ondemand_roles():
            print("REFUSED: the script part needs the automator in skills/nj-qa/ondemand.json")
            return 2
        by = a.by or (sorted(my_names(run))[:1] or ["user"])[0]
        word = "fast" if fast else "full" if {"notes", "scavenge"} <= want else "notes" if "notes" in want else "scavenge" if "scavenge" in want else "script"
        old = read_json(run / "mode.json", {}) or {}
        keep = {k: old[k] for k in ("leader_required", "leader_reason") if word == "fast" and old.get("mode") == "fast" and k in old}  # an escalation sticks while the mode stays fast
        write_json(run / "mode.json", {"v": 1, "mode": word, **({"parts": ["notes"], "speed": "fast"} if fast else {}), "at": now().isoformat(), "by": by, **keep})
        if ("script" in want) != ("script" in parts_of(run)):  # the one switch the automator's gate reads
            qa_crew.ondemand_set(run, "automator", "script" in want, by, sys.modules[__name__])
        log(run, ev="hub.mode", mode=word, parts=[p for p in PARTS if p in want], by=by)
        if fast:
            write_fast_state(run)
        need = run / MODE_NEED
        if need.exists():
            answer_need(need)  # asked again on every start/resume: never overwrites an earlier answer
        print(f"mode {'fast' if fast else parts_label(want)}")
        print("parts: " + ", ".join(p for p in PARTS if p in want))
        return 0

    if a.cmd == "fast-check":
        print(fast_line(run))
        write_fast_state(run)
        return 0 if fast_check(run)[0] else 1

    if a.cmd == "fast-setup":
        bad = fast_setup(run, [k.strip() for k in (a.keys or "").split(",") if k.strip()], a.service_from, a.by or "director") if a.keys else ["needs --keys DEMO-a,DEMO-b"]
        for b in bad:
            print("REFUSED:", b)
        if not bad:
            print(f"fast-setup: notes.json, plan.json, decisions.md, harvest/user.md ({harvest_state(run)['state']}), navigation.md, shared-requests.md; then `plan-check`")
        return 2 if bad else 0

    if a.cmd == "fast-escalate":
        if mode_of(run) != "fast" or not (a.reason or "").strip():
            print("REFUSED: needs mode fast and --reason")
            return 2
        fast_escalate(run, a.reason.strip())
        print("fast-escalated: a leader is required; the mode stays fast. Start a leader with the tester's report and handoff.")
        return 0

    if a.cmd == "review-from-report":
        notes = dict(x.split("=", 1) for x in a.leader_note if "=" in x)
        who = [x.strip() for x in f"{a.agent or ''},{a.agents}".split(",") if x.strip()]  # --agent A,B or --agents A,B
        bad, n = review_from_report(run, who, notes, a.force)
        for b in bad:
            print("REFUSED:", b)
        if not bad:
            print(f"review.json: {n} notes from reports/{', '.join(who)}; findings wait for the leader's decision, then `publish`")
        return 2 if bad else 0

    if a.cmd == "browser":
        if a.set is not None:
            if a.set not in ("headed", "headless"):
                print("REFUSED: --set must be headed or headless")
                return 2
            who = (os.environ.get("NJ_QA_ROLE") or "").strip().lower()
            if who in qa_crew.CREW_ROLES:
                print(f"REFUSED: only the owner or the director chooses the browser mode; role '{who}' never does")
                return 2
            by = a.by or (sorted(my_names(run))[:1] or ["user"])[0]
            write_json(run / "browser.json", {"mode": a.set, "at": now().isoformat(), "by": by})
            log(run, ev="hub.browser", mode=a.set, by=by)
        print(f"browser {browser_of(run)}")
        return 0

    if a.cmd == "lesson":
        if a.cause not in CAUSES or not (a.rule or "").strip() or not (a.why or "").strip():
            print(f"REFUSED: needs --rule, --why (the reason: a lesson without one is not followed) and --cause one of {sorted(CAUSES)}")
            return 2
        if any(e["rule"] == a.rule for e in read_lessons(run)):
            line = json.dumps({"repeat_of": True, "rule": a.rule, "service": run.name, "at": now().isoformat()}, ensure_ascii=False) + "\n"
            with (run / "lessons.jsonl").open("a", encoding="utf-8") as h:
                h.write(line)
            print("REPEAT: this rule is already recorded and the mistake came back; change how it is enforced (fix the shared code), not just the brief")
            return 3
        line = json.dumps({"v": 2, "rule": a.rule, "why": a.why, "cause": a.cause, "evidence": a.evidence, "service": run.name, "at": now().isoformat()}, ensure_ascii=False) + "\n"
        for f in lesson_files(run):
            with f.open("a", encoding="utf-8") as h:
                h.write(line)
        data = data_of(run)
        promoted = ls.sync(data, now())["promoted"] if data else []
        for x in promoted:
            print(f"PROMOTED {x['id']}: seen in 2 different runs, now a durable lesson for every later run")
        print("ok")
        return 0

    if a.cmd == "learn-report":  # after each batch the leader presents what its service taught; nobody asks the owner
        own = [e for e in (json.loads(x) for x in ((run / "lessons.jsonl").read_text(encoding="utf-8").splitlines() if (run / "lessons.jsonl").exists() else []) if x.strip())
               if e.get("rule") and not e.get("repeat_of")]
        if not own and not (a.reason or "").strip():
            print("REFUSED: no lesson recorded for this service; record them with `lesson` first, or pass --reason why this batch taught nothing")
            return 2
        rep = {"service": run.name, "by": a.agent or "director", "at": now().isoformat(), "none_reason": a.reason if not own else None,
               "lessons": [{k: e.get(k) for k in ("rule", "why", "cause", "evidence")} for e in own]}
        write_json(run / "learn-report.json", rep)
        log(run, ev="learn-report", agent=rep["by"], n=len(own))
        print(f"learn-report: {len(own)} lesson(s) presented to the director ({run / 'learn-report.json'})")
        return 0

    if a.cmd == "batch-learn":  # the director combines every leader's report into the tool after each batch, unasked
        svcs = [d for d in sorted(run.iterdir()) if d.is_dir() and (d / "ledger.jsonl").exists()]
        missing = [d.name for d in svcs if not (d / "learn-report.json").exists()]
        if not svcs or missing:
            print(f"REFUSED: no learn-report.json from {', '.join(missing) or 'any service'}; each leader (the director for a leaderless fast service) runs `learn-report` first")
            return 2
        data = data_of(svcs[0])
        if not data:
            print("REFUSED: no data folder, so no durable store to write the lessons into")
            return 2
        groups = {}
        for d in svcs:
            for e in read_json(d / "learn-report.json", {}).get("lessons") or []:
                groups.setdefault(ls.norm(e["rule"]), []).append((d, e))
        added, known, fixes = [], [], []
        for hits in groups.values():
            e0 = hits[0][1]
            names = sorted({d.name for d, _ in hits})
            rec = ls.add_if_new(data, e0["rule"], e0.get("why") or "", ls._common([ls.work_scope(d) for d, _ in hits]),
                                {"kind": "batch", "ref": f"{run.name}: {', '.join(names)}"}, by="director (batch-learn)", now=now())
            (added if rec else known).append((e0, names, rec["id"] if rec else ls.lesson_id(e0["rule"])))
            if e0.get("cause") in ("script", "tooling", "brief"):
                fixes.append((e0, names))
        md = [f"# Batch learning · {run.name} · {now():%Y-%m-%d %H:%M}", "",
              f"{len(svcs)} service(s), {sum(len(h) for h in groups.values())} lesson(s) presented, {len(added)} new durable, {len(known)} already known.", "",
              "## Added to the tool (active, no owner wait)"] + [f"- `{i}` [{e.get('cause')}] {e['rule']} ({', '.join(n)})" for e, n, i in added]
        md += ["", "## Already known"] + [f"- `{i}` {e['rule']}" for e, n, i in known]
        md += ["", "## Director: fix in the tool's code/briefs (cause script, tooling or brief)"] + [f"- [ ] {e['rule']} ({', '.join(n)})" for e, n in fixes]
        (run / "batch-learn.md").write_text("\n".join(md) + "\n", encoding="utf-8")
        for d in svcs:
            log(d, ev="batch-learn", added=len(added), known=len(known), fixes=len(fixes))
        print(f"batch-learn: {len(added)} new durable lesson(s), {len(known)} known, {len(fixes)} code/brief fix(es) for the director ({run / 'batch-learn.md'})")
        return 0

    if a.cmd == "project":
        for line in project_lines(run):
            print(line)
        return 0

    if a.cmd == "lessons":
        data = data_of(run)
        if data and a.role == "leader":
            ls.sync(data, now())
        lines, ids = lesson_lines(run, a.role, a.agent)
        for line in lines:
            print(line)
        return 0

    if a.cmd == "plan-check" and mode_of(run) == "script":  # script only: no tester and no scavenger, so there is no route plan
        plan = read_json(run / "plan.json", {}) or {}
        if plan.get("routes") or plan.get("notes") or plan.get("scavengers"):
            print("REFUSED: mode script runs no tester and no scavenger: plan.json must carry no routes, notes or scavengers (the automator derives its own routes)")
            return 2
        print("plan OK: script only, no routes (the automator derives its routes from this run's process diagram)")
        return 0

    if a.cmd == "plan-check":
        plan = json.loads((run / "plan.json").read_text(encoding="utf-8"))
        bad = approach_problems(run) + plan_problems(plan)
        for b in bad:
            print("REFUSED:", b)
        if bad:
            return 2
        md = ["# Route plan", ""]
        for r in plan["routes"]:
            md += [f"## {r['id']}: {r.get('title', '')}"]
            md += [f"- {n['stage_order']:>3} · {n.get('side', '-')} · {n['id']}: {n.get('title', '')}" for n in sorted((x for x in plan["notes"] if x["route"] == r["id"]), key=lambda x: x["stage_order"])]
            md.append("")
        (run / "plan.md").write_text("\n".join(md), encoding="utf-8")
        print(f"plan OK: {len(plan['notes'])} notes, {len(plan['routes'])} routes")
        if mode_of(run) == "fast":
            print(fast_line(run))
            write_fast_state(run)
        e = formula_estimate(run, plan, by="leader")
        for line in estimate_lines(e):
            print(line)
        for r in plan["routes"]:
            print(f"LEASE {r['id']}: {lease_minutes(run, 'tester', r['id'])} min")
        return 0

    if a.cmd == "lease-start":
        notes = [x for x in a.notes.split(",") if x]
        if a.role not in ROLES:
            print(f"REFUSED: --role must be one of {sorted(ROLES)}")
            return 2
        if halted(run):
            c = control_of(run)
            print(f"REFUSED: {halted(run).upper()}: the owner {'paused' if halted(run) == 'pause' else 'stopped'} this service at {c.get('at', '')[11:16]}. Start nobody; write the handoff and finish.")
            return 2
        held = unended_leases(events).get(a.agent)
        if held and not lease_alive(held, now()):  # an expired lease is over: it is ended first, never renewed by a second lease-start
            print(f"REFUSED: {a.agent} holds a lease that expired at {str(held.get('deadline', ''))[11:16]} and was never ended. End it first (`lease-end --agent {a.agent}` or `lease-enforce --status apply`), then start it again.")
            return 2
        if budget_state(run) == "stop":
            print(f"REFUSED: STOP: the service has reached its token stop ({budget.millions(budget_of(run)['stop_k'])}). No new agents; finish what is in flight and report.")
            return 2
        if a.role == "leader":  # "at most N services at once" was policy only
            busy = [d.name for d in sorted(run.parent.iterdir()) if d.is_dir() and d != run and (d / "ledger.jsonl").is_file() and not halted(d)  # a paused service holds no slot
                    and any(x.get("role") == "leader" for x in live_leases(load_events(d)).values())] if run.parent.is_dir() else []
            if len(busy) >= MAX_SERVICES and not any(x.get("role") == "leader" for x in live_leases(events).values()):
                print(f"REFUSED: {len(busy)} services are running already ({', '.join(busy)}); at most {MAX_SERVICES} at once. A third starts when one finishes.")
                return 2
        if not qa_crew.ondemand_on(run, a.role):  # an on-demand role (security, regression) never starts unless the switch for this work is ON
            print("REFUSED:", qa_crew.ondemand_off_message(a.role))
            return 2
        if a.role == "automator" and not proven_path(run, events):
            print("REFUSED: the automator starts from a proven path: record `preflight --status pass`, or wait for a tester report with a passing note")
            return 2
        if a.role == "leader":  # the mode is asked every time a leader starts, old work included
            leaders = {x["agent"] for x in events if x["ev"] == "lease-start" and x.get("role") == "leader"}
            ends = [e["at"] for e in events if e["ev"] == "lease-end" and e["agent"] in leaders]
            chosen = [e["at"] for e in events if e["ev"] == "hub.mode"]
            if (run / MODE_NEED).exists() or (ends and (not chosen or max(chosen) < max(ends))):
                print("REFUSED: the test mode must be chosen again before this leader starts. "
                      f"The DIRECTOR runs `nj_qa.py mode --run {run} --keep` (same parts) or asks the owner with `ask-mode`; a leader cannot choose it.")
                return 2
        mode = mode_of(run)
        if mode == "fast" and a.role in ("harvester", "scavenger", "automator"):  # fast drops these phases; an escalated leader that needs a harvest re-asks the mode
            print(f"REFUSED: ⚡ fast mode runs no {a.role} (no harvest, no scavenging, no Sani). If the work really needs one, escalate (`fast-escalate`) and let the director re-ask the mode.")
            return 2
        if a.role == "tester" and mode == "fast":  # a fast test is Faddi's (silver), never Tariq's
            print("REFUSED: ⚡ fast mode: the notes are tested by Faddi (فادي), the silver agent: start him with `--role fast` (agent nj-qa-fast), not a tester.")
            return 2
        if a.role == "fast" and mode != "fast":
            print(f"REFUSED: `--role fast` (Faddi) belongs to ⚡ fast mode only; this service's mode is {mode}. Start a tester.")
            return 2
        if (a.role == "scavenger" and "scavenge" not in CREW_PARTS[mode]) or (a.role in TESTERS and "notes" not in CREW_PARTS[mode]):
            why = {"notes": "the notes only: no scavengers", "scavenge": "scavenging only: the notes are not tested", "script": "the automation script only: no testers, no scavengers", "fast": "⚡ fast: no scavengers"}[mode]
            print(f"REFUSED: the owner chose mode {mode} for this service ({why}).")
            return 2
        if a.preflight and mode == "fast":
            print("REFUSED: ⚡ fast mode has no preflight: start Faddi without --preflight; he files his route's own request.")
            return 2
        pf = [e for e in events if e["ev"] == "preflight"]  # a replacement may take over a FAILED preflight once its predecessor's lease ended
        if a.preflight and (a.role not in TESTERS or any(x.get("preflight") for x in live_leases(events).values()) or (pf and pf[-1]["status"] != "fail")):
            print("REFUSED: --preflight is for ONE tester: the route whose first ticket is the preflight request (it files it and records `preflight`)")
            return 2
        if a.role in (*TESTERS, "scavenger") and guard_on(run, "branch-check"):
            bp = branch_problems(run, final=False)
            if bp:
                print("REFUSED: the branches are not all owned (branch-check --plan). Write branches.json first:", "; ".join(bp[:4]), f"(+{len(bp) - 4} more)" if len(bp) > 4 else "")
                return 2
        if a.role in TESTERS:
            over = {n: agents_used(events, n) for n in notes if len(agents_used(events, n)) >= MAX_AGENTS_PER_NOTE}
            if over:
                print("REFUSED: limit of 2 agents reached; mark these notes blocked:", json.dumps(over, ensure_ascii=False))
                return 2
        deadline = now() + dt.timedelta(minutes=LEADER_LEASE_MIN if a.role == "leader" else lease_minutes(run, a.role, a.route, a.agent))
        log(run, ev="lease-start", agent=a.agent, role=a.role, route=a.route, notes=notes, deadline=deadline.isoformat(), **({"preflight": True} if a.preflight else {}),
            **({"pid": int(a.pid), **(proc_identity(a.pid) or {})} if a.pid and a.pid.isdigit() else {}))
        guards.registry_write(run, a.agent, a.role, deadline.isoformat(), LEASE_GRACE_MIN, start=now().isoformat())  # the hook reads this: an expired lease stops the shell
        print(f"DEADLINE {deadline.isoformat()}")
        if a.role in (*TESTERS, "scavenger"):  # two Faddis shared kit/cmd-co and one browser ran the other's commands
            kit = run / "kit" / (re.sub(r"[^\w.-]", "", a.agent.split()[0], flags=re.A) or "agent")  # the same id engine/lib/otp-stage.ts agentId() gives AGENT_NAME
            kit.mkdir(parents=True, exist_ok=True)
            print(f"KIT {kit.as_posix()}: copy earlier scripts here and drive your browser only from here (one CMD folder per window, e.g. {kit.as_posix()}/cmd-co); the engine's live.ts refuses another agent's folder and a folder a live window already runs")
        if not open_batch(run.parent):  # no Batch Monitor = the run leaves «الآن» when the last lease ends
            print(f"WARN NO WATCHER: run {run.parent.name} has no open batch; start the Batch Monitor now (nj-qa-batch-monitor, Haiku, background): "
                  f"node <NJ-QA>/mcp/cli.mjs watch --run {run.parent.name} --batch 1 --session \"<session dir>\". Never ignore this line.")
        for r in branches_for(run, a.agent, a.route):
            print(f"BRANCH {r.get('id')} · {r.get('desk', '')} · {r.get('outcome')} -> {r.get('leads_to', '')} · ticket {r.get('ticket') or 'own/fresh'}: walk it to its end and answer it in report.branches")
        data = data_of(run)
        if data and a.role == "leader":
            ls.sync(data, now())  # promotions and wall candidates found in the runs folder
        for line in project_lines(run):
            print(line)
        lines, ids = lesson_lines(run, a.role, a.agent)
        if lines:
            print(f"LESSONS: {len(read_lessons(run))} of this run, {len(ids)} durable. Binding: the brief carries the ones that touch the route; the files are {run / 'lessons.jsonl'}, references/lessons.md and DATA/lessons/lessons.jsonl.")
            for line in lines:
                print(line)
        return 0

    if a.cmd == "lease-end":
        if a.agent not in unended_leases(events):
            print(f"REFUSED: {a.agent} holds no live lease (it already ended, or never started); a lease ends once")
            return 2
        if a.no_progress:
            if not (a.reason or "").strip():
                print("REFUSED: --no-progress needs --reason naming the outside block (OTP wait, staging down, our tooling)")
                return 2
            start = next((e for e in reversed(events) if e["ev"] == "lease-start" and e["agent"] == a.agent), {})
            freed = {x["agent"] for x in events if x["ev"] == "lease-end" and x.get("no_progress")}
            for n in ([] if re.match(r"(pause|stop)\b", a.reason.strip(), re.I) else start.get("notes", [])):  # a pause or stop costs the note nothing
                if any(e["ev"] == "lease-start" and n in e.get("notes", []) and e["agent"] in freed for e in events):
                    print(f"REFUSED: note {n} already had one agent freed as no-progress; this one counts")
                    return 2
        # a leader once reported «published» while the review stayed a draft (review-blocked, never re-published),
        # so the service never reached «المراجعة». A leader's done needs the latest publish outcome to be ready.
        role = next((e.get("role") for e in reversed(events) if e["ev"] == "lease-start" and e["agent"] == a.agent), None)
        if role == "leader" and a.status == "done":
            last = next((e["ev"] for e in reversed(events) if e["ev"] in ("review-ready", "review-blocked", "handover-ready")), None)
            if last not in ("review-ready", "handover-ready"):
                print(f"REFUSED: the review is not in «المراجعة» (last publish outcome: {last or 'never published'}); "
                      "fix the problems, run `publish` until it prints review-ready, then lease-end")
                return 2
            if not a.no_progress and not (run / "learn-report.json").exists():  # every leader hands its learning to the director, unasked
                print("REFUSED: no learn-report.json; run `learn-report` (your lessons of this service, or --reason why there are none), then lease-end")
                return 2
        due = unended_leases(events)[a.agent]["deadline"]
        over = round((now() - dt.datetime.fromisoformat(due)).total_seconds() / 60)
        log(run, ev="lease-end", agent=a.agent, status=a.status, no_progress=a.no_progress, reason=a.reason, **({"overrun_min": over} if over > 0 else {}))
        guards.registry_drop(run, a.agent)
        closed = sweep_orphans(run, lease_windows(load_events(run), {a.agent})[-1:], {(str(run), a.agent)})
        if not any(x.get("role") not in ("leader", "monitor") for x in live_leases(load_events(run)).values()):
            reestimate(run, "round end")  # the last worker of a round ended: re-price what is left
        print("ok" + (f" · closed {closed} agent Chrome(s) no script drove any more" if closed else ""))
        return 0

    if a.cmd == "lease-check":
        late = [e for e in unended_leases(events).values() if dt.datetime.fromisoformat(e["deadline"]) <= now()]
        for e in late:
            print(f"EXPIRED {e['agent']} route={e.get('route')} notes={','.join(e.get('notes', []))}")
        return 1 if late else 0

    if a.cmd == "lease-left":
        h = halted(run)
        if h:
            c = control_of(run)
            print(f"{h.upper()}: the owner {'paused' if h == 'pause' else 'stopped'} the service at {c.get('at', '')[11:16]}. Save your evidence, write handoffs/{a.agent}.md "
                  f"(where you stopped, ticket serial + desk, next step), lease-end --no-progress --reason {h}, close your browser, finish.")
            return 4 if h == "pause" else 5
        lease = unended_leases(events).get(a.agent)
        if not lease:
            print(f"REPORT-NOW: no live lease for {a.agent}")
            return 3
        left = (dt.datetime.fromisoformat(lease["deadline"]) - now()).total_seconds() / 60
        if left < -LEASE_GRACE_MIN:
            print(f"STOP-NOW: the lease ended {-left:.0f} min ago. Start nothing: `lease-end`, report what you already have, finish. Your shell is refused by the guard.")
            return 6
        if budget_state(run) == "stop" and lease.get("role") != "leader":
            print(f"REPORT-NOW: the service reached its token stop ({budget.millions(budget_of(run)['stop_k'])}); {left:.0f} minutes were left. Write your report now.")
            return 3
        # A director's note reaches a RUNNING worker here: notes-to/<agent>.md
        # (by name, or by role) and notes-to/all.md are printed on every check until the worker follows them; they outrank the brief.
        for nf in (run / "notes-to" / f"{a.agent}.md", run / "notes-to" / f"{lease.get('role')}.md", run / "notes-to" / "all.md"):
            if nf.exists():
                print(f"NOTE FROM THE DIRECTOR ({nf.name}, follow it now, it outranks your brief):" + chr(10) + f"{nf.read_text(encoding='utf-8').strip()}")
        if left <= REPORT_AT_MIN:
            print(f"REPORT-NOW: {left:.0f} minutes left")
            return 3
        print(f"{left:.0f} minutes left")
        return 0

    if a.cmd == "lease-pid":  # an agent registers the process it starts, so a dead lease can end it by PID, never by image name
        if a.agent not in live_leases(events) or not (a.pid or "").isdigit():
            print("REFUSED: needs a live lease for --agent and a numeric --pid")
            return 2
        log(run, ev="lease-pid", agent=a.agent, pid=int(a.pid), **(proc_identity(a.pid) or {}))
        print("ok")
        return 0

    if a.cmd == "lease-enforce":  # the watcher (Batch Monitor's script) runs this: an expired lease is stopped by code, not by the agent's honour
        n, ended = 0, []
        guards.registry_gc(now())  # entries long past their deadline (or of vanished runs) are garbage, not leases
        for lease in list(unended_leases(events).values()):  # an expired lease stays enforced: kill and stop file are repeated until lease-end
            late = (now() - dt.datetime.fromisoformat(lease["deadline"])).total_seconds() / 60
            if late <= LEASE_GRACE_MIN:
                continue
            n += 1
            ag = lease["agent"]
            (run / "stops").mkdir(exist_ok=True)
            (run / "stops" / f"{ag}.stop").write_text(f"lease ended {lease['deadline']} ({late:.0f} min ago)\n", encoding="utf-8")
            if not any(e["ev"] == "lease-expired" and e.get("agent") == ag and e.get("deadline") == lease["deadline"] for e in events):
                log(run, ev="lease-expired", agent=ag, role=lease.get("role"), deadline=lease["deadline"], late_min=round(late))
            pids = [(e["pid"], {"image": e.get("image"), "created": e.get("created")}) for e in events if e["ev"] in ("lease-start", "lease-pid") and e.get("agent") == ag and e.get("pid")]
            killed = [x for x, ident in pids if lease.get("role") != "leader" and a.status == "apply" and kill_pid(x, ident)]
            ended.append(lease)
            print(f"STOP {ag} ({lease.get('role')}) lease ended {late:.0f} min ago" + (f"; ended pid {', '.join(map(str, killed))}" if killed else ""))
        if n and a.status == "apply":
            closed = sweep_orphans(run, [(_at(x["at"]), now()) for x in ended], {(str(run), x["agent"]) for x in ended})
            if closed:
                print(f"closed {closed} agent Chrome(s) no script drove any more")
        print(f"lease-enforce: {n} expired")
        return 1 if n else 0

    if a.cmd == "sendback":
        used = sum(1 for e in events if e["ev"] == "sendback" and e["agent"] == a.agent)
        if used >= MAX_SENDBACKS:
            print(f"REFUSED: {a.agent} was already sent back once; the leader decides now and flags the note")
            return 2
        log(run, ev="sendback", agent=a.agent)
        print("ok")
        return 0

    if a.cmd == "control":
        if a.action not in CONTROLS:
            print(f"REFUSED: --action must be one of {sorted(CONTROLS)}")
            return 2
        set_control(run, a.action, a.by or "cli", a.reason)
        print("ok")
        return 0

    if a.cmd == "pause-check":
        live = {k: v for k, v in live_leases(events).items() if v.get("role") != "leader"}
        hand = {f.stem for f in (run / "handoffs").glob("*.md")} if (run / "handoffs").is_dir() else set()
        for k, v in live.items():
            print(f"RUNNING {k} ({v.get('role')}) handoff={'yes' if k in hand else 'missing'}")
        for k in sorted(hand - set(live)):
            print(f"HANDOFF {k}")
        print(f"{halted(run) or 'running'}: {len(live)} agents still running, {len(hand)} handoffs written")
        return 1 if live else 0

    if a.cmd == "ask-mode":
        ask_mode(run, a.reason or "start")
        print(f"asked: {run / MODE_NEED}")
        return 0

    if a.cmd == "lift-limit":  # the owner may give named notes one more agent (a picture retake); director only, logged
        notes = [n.strip() for n in (a.notes or "").split(",") if n.strip()]
        if (os.environ.get("NJ_QA_ROLE") or "").strip().lower() != "director" or not notes or not (a.reason or "").strip():
            print("REFUSED: lift-limit needs NJ_QA_ROLE=director, --notes N1,N2 and --reason")
            return 2
        log(run, ev="note-limit-lifted", notes=notes, reason=a.reason.strip())
        print("ok", ",".join(notes))
        return 0
    if a.cmd == "resume-ack":
        f = run / RESUME_NEED
        if not f.exists():
            print("REFUSED: no needs-nader-resume.md")
            return 2
        answer_need(f)
        log(run, ev="resume-started")
        print("ok")
        return 0

    if a.cmd == "learn" and a.background:  # learning runs beside the task, never in its way
        print(f"learn: {learn_background(run)} (log: {run / LEARN_LOG})")
        return 0

    if a.cmd == "learn" and a.worker:
        return 0 if learn_worker(run) else 1

    if a.cmd == "learn":  # «add the learning to the tool so we better our results»
        added = learn_from_decisions(run)
        for line in added:
            print("LEARNED", line)
        data = data_of(run)
        found = ls.sync(data, now()) if data else {"promoted": [], "candidates": []}
        print(f"learn: {len(added)} new line(s) in references/lessons.md, {len(found['promoted'])} promoted to durable, {len(found['candidates'])} wall candidate(s)")
        if data:
            print(knowledge_line(data, lesson_context(run)["project"][0]))
        return 0

    if a.cmd == "sweep":  # agent scripts that ended without closing left 2 Chromes open
        rows = orphan_browsers()
        for r in rows:
            print(f"ORPHAN chrome pid {r['pid']} started {r['started']} (nothing connected to its port {r['port']})")
        if a.status == "apply":
            print(f"closed {sweep_orphans(run)}")
        elif rows:
            print("run `sweep --status apply` to close them (only agent Chromes, demo-chrome- profile, with no script connected)")
        return 0

    if a.cmd == "calibrate":
        row = calibrate(run)
        print(f"calibrated: predicted {row['predicted_min']} min, actual {row['actual_min']} min (from the plan); per phase "
              + ", ".join(f"{k} {v[0]}->{v[1]}" for k, v in row["phases"].items() if v[0] or v[1]) if row else "REFUSED: needs a leader lease, a formula estimate and a review event")
        return 0 if row else 2

    if a.cmd == "estimate-report":  # load vs estimate vs actual per tool type, and the factors each type has learned
        hist = (read_json(rates_file(run), {}) or {}).get("history") or []
        for preset, rows in estimate.correlation(hist).items():
            R = estimate.load_rates(rates_file(run), read_json, preset)
            print(f"## {preset}: {len(rows)} run(s); learned " + ", ".join(f"{k} x{v}" for k, v in R["factors"].items() if v != 1.0) or "nothing yet")
            print("run | service | units | lanes | min est->act | k est->act | min/unit | k/unit")
            for r in rows:
                print(f"{r['run']} | {r['service']} | {r['units']} | {r['lanes']} | {r['pred_min']}->{r['act_min']} | {r['pred_k']}->{r['act_k']} | {r['min_per_unit']} | {r['k_per_unit']}")
        return 0

    if a.cmd == "estimate":
        if not a.finish:  # the per-ticket formula from plan.json; --finish stays as an override with a reason
            plan = read_json(run / "plan.json")
            if not plan or plan_problems(plan):
                print("REFUSED: needs a plan.json that passes plan-check (with work per route), or --finish HH:MM --reason")
                return 2
            e = formula_estimate(run, plan, by=a.by or "leader")
            for line in estimate_lines(e):
                print(line)
            return 0
        if not (a.reason or "").strip():
            print("REFUSED: an override of the formula needs --reason")
            return 2
        try:
            e = write_estimate(run, parse_finish(a.finish), a.opus, a.sonnet, a.haiku, a.by or "leader", a.reason or "")
        except ValueError:
            print("REFUSED: --finish HH:MM or ISO, --opus/--sonnet/--haiku whole numbers (thousands of tokens)")
            return 2
        print(f"estimate: finish {e['finish_at'][11:16]}, ~{e['tokens_k']['total']}k tokens")
        return 0

    if a.cmd == "branch-check":
        bad, info = branch_check(run, final=not a.plan)
        for b in bad:
            print("REFUSED:", b)
        for i in info:
            print(i)
        print("branches OK" if not bad else f"{len(bad)} branch problems")
        return 2 if bad else 0

    if a.cmd == "preview-check":
        rv = review_of(run)
        if rv is None and mode_of(run) == "script":  # script only: nothing to preview but the automator's handover
            bad = handover_problems(run, events)
            for b in bad:
                print("REFUSED:", b)
            print(f"preview OK: script only, the output is {HANDOVER}" if not bad else f"{len(bad)} problems")
            return 2 if bad else 0
        if rv is not None:
            bad = review_problems(rv, run)
        else:
            legacy = read_json(run / "tester" / "review-input.json", None)
            if legacy is None:
                print("REFUSED: no review.json")
                return 2
            bad = preview_problems(legacy, run / "tester")
        bad = bad + branch_problems(run)
        for b in bad:
            print("REFUSED:", b)
        print("preview OK" if not bad else f"{len(bad)} problems")
        return 2 if bad else 0

    if a.cmd == "tamper-scan":
        hits = tamper_scan(run, live=a.live)
        for h in hits:
            print(f"HIT {h['file']}:{h['line']} {h['pattern']} -> {','.join(h['notes']) or 'no note'}")
        print(f"tamper-scan: {len(hits)} hits")
        return 1 if hits else 0

    if a.cmd == "publish":
        ok, problems = publish(run, thumbs=not a.no_thumbs)
        for b in problems:
            print("REFUSED:", b)
        print(("review ready" if (run / "review.json").exists() else f"handover ready (script only: no review; the output is {HANDOVER})") if ok else f"review blocked: {len(problems)} problems")
        return 0 if ok else 2

    if a.cmd == "phase":
        if a.phase not in PHASES:
            print(f"REFUSED: --phase must be one of {sorted(PHASES)}")
            return 2
        log(run, ev="hub.phase", phase=a.phase)
        print("ok")
        return 0

    if a.cmd == "wave-start":
        if not (a.n or "").isdigit():
            print("REFUSED: --n must be a number")
            return 2
        log(run, ev="wave-start", n=int(a.n))
        if "script" in parts_of(run):
            live = any(x.get("role") == "automator" for x in live_leases(load_events(run)).values())
            print("SANI: " + ("automator lease live" if live else "no automator lease live"))
            if not live and proven_path(run, load_events(run)):
                log(run, ev="sani-idle", n=int(a.n))
                print("WARN SANI IDLE: the script part is ON and Sani is not running; start him now, in parallel with the testers.")
        reestimate(run, f"round {int(a.n)} start")
        print("ok")
        return 0

    if a.cmd == "wall-close":
        if a.outcome not in WALL_OUTCOMES or not a.wall:
            print(f"REFUSED: needs --wall and --outcome one of {sorted(WALL_OUTCOMES)}")
            return 2
        if not (run / "walls" / f"{a.wall}.md").is_file():
            print(f"REFUSED: no wall walls/{a.wall}.md")
            return 2
        if any(e["ev"] == "wall-close" and e.get("wall") == a.wall for e in events):
            print(f"REFUSED: wall {a.wall} is already closed")
            return 2
        log(run, ev="wall-close", wall=a.wall, outcome=a.outcome)
        print("ok")
        return 0

    if a.cmd == "findings":
        print(json.dumps(findings_funnel(run), ensure_ascii=False))
        return 0

    if a.cmd == "status":
        live = live_leases(events)
        print("live:", ", ".join(f"{k} until {v['deadline'][11:16]}" for k, v in live.items()) or "none")
        eff = budget_of(run)
        print(f"budget: warn {budget.millions(eff['warn_k'])} / stop {budget.millions(eff['stop_k'])} ({eff['source']}); state {budget_state(run) or 'unmeasured'}")
        return 0

    print(__doc__)
    return 2

def open_batch(run_dir):
    """True when the run folder holds a batch-<n>.json the Batch Monitor has not marked ended."""
    for f in run_dir.glob("batch-*.json"):
        try:
            if not json.loads(f.read_text(encoding="utf-8")).get("ended"):
                return True
        except (OSError, ValueError):
            continue
    return False
