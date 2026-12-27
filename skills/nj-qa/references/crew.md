# Crew: sizing and starting

Names and roles: the table in [../SKILL.md](../SKILL.md). Model per agent is set in its own file.

## Sizing
- 1 leader and 1 harvester per service; at most 2 services at once.
- 1 tester per route. Fewest routes that stay independent.
- A scavenger only when `branches.json` has `scav:` owners (up to about 4 short branches each).
- 1 judge per route, all in one message, after reports pass `report-check`.
- Data keeper only when 2+ routes would share accounts or records.
- Every agent costs a large start-up load, so put a correction into the next brief rather than adding agents.

## Starting
1. `NJQA lease-start --run <S> --agent <name> --role <role>` first. Roles: `leader`, `tester`, `fast`, `harvester`, `scavenger`, `judge`, `scribe`, `regression`, `data`, `security`, `automator`.
2. Spawn with `run_in_background: true`; start independent agents together.
3. A brief is under 15 lines: route, notes, deadline, report path, the project block, pointers to `navigation.md` and `kit/`.
4. Where the `nj-qa-*` agent types are unavailable, use a general agent with that model and tell it to read the role's file under `agents/`.

## Messages to running workers
Write `<S>/notes-to/<agent>.md`, `<role>.md` or `all.md`; `lease-left` prints it to the worker.

## On-demand agents
Security, regression and automator are off per work. Only the owner or director switches one on:
`NJQA ondemand --run <S> --role <role> --set on`. Anyone may read it: `NJQA ondemand --run <S>`.
Spawn one only when it prints `ON`. The automator starts once a path is proven: a passed preflight or a tester report with a passing note.

Agent detail: [agents/leader.md](agents/leader.md), [agents/tester.md](agents/tester.md), [agents/automator.md](agents/automator.md), [agents/scavenger.md](agents/scavenger.md), [agents/fast.md](agents/fast.md), [agents/tester-fast.md](agents/tester-fast.md).
