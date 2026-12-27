# Test modes

Ask the owner on every start and every resume, after showing the service's history. Then record it.

`NJQA mode --run <S>` shows the current mode. Choose with one of:
- `NJQA mode --run <S> --parts notes,scavenge` (parts: `notes`, `scavenge`, `script`)
- `NJQA mode --run <S> --mode fast` (also `notes`, `full`, `scavenge`, `script`)
- `NJQA mode --run <S> --keep` (same parts, on a resume)

Only the owner or director chooses; a crew role is refused. It cannot change while testers or scavengers run. If the owner is away, `NJQA ask-mode --run <S>` leaves the question.

| Mode | What runs |
|---|---|
| notes | testers only |
| full | testers and scavengers |
| scavenge | scavengers only; no note verdicts |
| script | the automator only; no routes, no review; output is `automation/handover.md` |
| fast | one fast tester; no harvest, scavengers, automator or preflight |

## Fast mode
For small work: few notes and steps. The director runs
`NJQA fast-setup --run <S> --keys DEMO-101,DEMO-102` (it reads `raw/<KEY>.json`, which `scripts/jira_refresh.py` writes from your `JIRA_*` connection; `--service-from <earlier work folder>` copies an earlier harvest), then `NJQA plan-check --run <S>` and starts the fast tester with `--role fast`.
`NJQA fast-check --run <S>` says if the work still fits. If it outgrows the limits, `NJQA fast-escalate --run <S> --reason "<why>"` and start a leader.
The director can turn a tester report into a review: `NJQA review-from-report --run <S> --agent <name>` (`--leader-note N1="<reading>"`, `--force` to rebuild).

## Browser
`NJQA browser --run <S>` shows it; the owner or director sets `--set headed` or `--set headless`.
