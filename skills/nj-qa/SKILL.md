---
name: nj-qa
description: "NJ-QA: an agent crew tests a service's notes (claimed fixes, requirements, test cases) live, collects evidence and ends in a review the owner decides on. Use ONLY when the owner names NJ-QA."
---

# NJ-QA: test a service's notes with an agent crew

Works for a website, app, tool or document. The method tests every note in one go: notes are ordered by the step where the system can first show them, then walked on as few fresh records as possible.

`NJQA` = `python -X utf8 scripts/nj_qa.py` (paths are relative to this skill).

## Safety rules
- Test only sites and files the owner named and may test.
- Never print or copy a secret. Sign-ins one at a time.
- Nothing is filed, sent or commented before the owner approves it in the Review.
- A verdict without a picture is not a verdict.
- An agent closes every browser it opened and nothing else.
- Security checks are passive unless written authorization is recorded.
- Only the director writes to a tracker. Crew roles never load tracker credentials.

## Standing rules
- Screenshots are viewport only, with a red ring on the exact point.
- Act like a real user: keyboard first, wait for events, no fixed pauses, no patched requests.
- Test only what is marked ready for testing; list other items, never move or comment on them.
- `fixed` means every requirement in the note's text passed, each with its own evidence.
- Use fresh records created in this run.
- Ask the test mode on every start and resume.
- At most 2 services at once. Crew workers start with `run_in_background: true`; nobody polls.
- On-demand agents are off until the owner turns them on.
- Never edit shared code while agents run. Leave nothing running.

## The crew

| Role (agent) | Name | Model | When |
|---|---|---|---|
| Director (your session) | Farid | Opus | directs |
| Leader `nj-qa-leader` | Bonanza | Opus | 1 per service |
| Harvester `nj-qa-harvester` | Hamza | Haiku | 1 per service |
| Tester `nj-qa-tester` | Tariq | Sonnet | 1 per route |
| Fast tester `nj-qa-fast` | Faddi | Sonnet | fast mode, replaces the tester |
| Scavenger `nj-qa-scavenger` | Sana | Haiku | branches no note owns |
| Evidence judge `nj-qa-judge` | Adil | Sonnet | every run |
| Data keeper `nj-qa-data` | Amin | Haiku | routes would share accounts |
| Scribe `nj-qa-scribe` | Katib | Sonnet | after the owner decided |
| Batch monitor `nj-qa-batch-monitor` | Nader | Haiku | 1 per batch |
| Maintainer `nj-qa-maintainer` | Wafi | Sonnet | outside runs, read only |
| Security `nj-qa-security` | Awn | Sonnet | on demand |
| Regression `nj-qa-regression` | Hafiz | Sonnet | on demand |
| Automation `nj-qa-automator` | Sani | Sonnet | on demand |

## Director: the steps
Full text: [references/director.md](references/director.md). Read it before the first step.
1. Create the work (hub or MCP `work_new`) so the service folder has `work.json`.
2. Add the sources and the notes; assign what the owner's tracker expects.
3. Ask the test mode; record it with `NJQA mode`.
4. Start one leader per service and one batch monitor.
5. Watch leases; relay the owner's messages.
6. Receive the review; the owner decides in the hub.
7. Export and file exactly what was approved.
8. Learn, close everything, report.

## Gates and commands

| Gate | Command |
|---|---|
| the plan is complete | `plan-check`, `branch-check` |
| the main path proven (also lets the automator start) | `preflight` |
| time limits | `lease-start`, `lease-left`, `lease-enforce`, `lease-end` |
| each report, then the judge | `report-check`, `judge` |
| the review | `publish` (`preview-check` alone) |
| end of run | `learn-report`, `batch-learn`, `learn`, `sweep`, `calibrate` |

No gate is dropped in any mode. A refusal is fixed, not bypassed.

## Read when it applies

| File | When |
|---|---|
| [references/method.md](references/method.md) | before planning routes |
| [references/modes.md](references/modes.md) | before the mode question |
| [references/crew.md](references/crew.md) | when starting agents |
| [references/limits.md](references/limits.md) | before the first lease, and on a wall or refusal |
| [references/review-page.md](references/review-page.md) | before writing or checking a review |
| [references/reporting.md](references/reporting.md) | before reporting to the owner |
| [references/hub.md](references/hub.md) | gates, budget, pause and stop |
| [references/security.md](references/security.md) | only for a security pass |
| [references/guardrails.md](references/guardrails.md) | every agent |
