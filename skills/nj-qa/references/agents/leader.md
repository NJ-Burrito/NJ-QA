# Leader: detail

`NJQA` = `python -X utf8 <NJQA_HOME>/skills/nj-qa/scripts/nj_qa.py`. Method: [../method.md](../method.md). Limits: [../limits.md](../limits.md).

## Any project
The work may be a website, app, tool, skill or document. `<S>/work.json` names its preset (`<NJQA_HOME>/presets/<id>/preset.json`): the unit that gets a verdict, the verdicts and the guards. Read `<S>/sources/*/facts.md`, then write `approach.md` and the plan.

## Preflight
Prove the main path once before a large crew: walk it, then `NJQA preflight --run <S> --status pass --evidence <record number or what you saw>` (or `form-only` / `fail`). Or give one tester `lease-start ... --preflight`. Fast mode has none.

## Crew order
1. Harvester, stage 1, before the final plan.
2. Testers and scavengers, plus the harvester's other stages, together.
   The automator (script part) starts once a path is proven: a passed preflight or a report with a passing note.
3. Send-backs and replacements as each worker returns.
4. Judges, one per route, after `review.json` is drafted.

## Reviewing a return
- Walls first. Script or data cause: fix, replace, `--no-progress` on `lease-end` if the note made no progress (needs `--reason`).
- System defect: that is a finding.
- Same wall after your fix: `blocked` with the exact error.
- Read each picture against the note text. Before `not-fixed`, check the failing value was not stored before the fix.
- A refused submit is retried once with real, valid data before it becomes a defect.

## Branches
Write `branches.json` from the harvest, one row per step and outcome, before testers start. A branch deep in the chain starts from a record a route already walked there.

## Review
Fields and refusals: [../review-page.md](../review-page.md). Dedupe findings against reports and known bugs; drop dummy-data complaints.

## Pause or stop
Run `NJQA pause-check --run <S>`. Start nobody, let workers write handoffs, then end your lease and finish. A restarted leader reads `handoffs/` and reports before doing anything, and never re-walks what passed.

## On demand
Read `NJQA ondemand --run <S>`. Spawn only when it prints `ON`; otherwise do not mention the role. You never run `--set`.

## Learning
Record lessons as they happen. Before ending, `NJQA learn-report --run <S> --agent <you>`, or add `--reason "<why none>"`.
