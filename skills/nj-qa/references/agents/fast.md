# Fast mode detail

- One fast tester (lease role `fast`) per route; no harvest, scavengers, automator or preflight.
- It starts from the hub's notes and plan, and the earlier run's notes when they exist.
- It reports `headline`, `test_action`, `expected`, `seen` and `criteria` for each decided note, so the director can run
  `NJQA review-from-report --run <S> --agent <name>` (`--agents A,B` for several), then the judge and `publish`.
- Every gate stays: `report-check`, the judge, the preview check, two agents per note.
- Too big: `NJQA fast-escalate --run <S> --reason "<why>"`; a leader takes over from the report and handoff and does not repeat what passed.

`NJQA` = `python -X utf8 <NJQA_HOME>/skills/nj-qa/scripts/nj_qa.py`. Testing rules: [tester-fast.md](tester-fast.md).
