# Limits, walls, healing

`NJQA` = `python -X utf8 <NJQA_HOME>/skills/nj-qa/scripts/nj_qa.py`.

## Enforced by the scripts
| Limit | Value |
|---|---|
| worker lease | 15 to 45 minutes, sized to its route (30 when unknown) |
| leader lease | 240 minutes |
| agents per note | 2 |
| send-backs per agent | 1 |
| services at once | 2 (`NJQA_MAX_SERVICES`) |
| token stop per service | set in the hub's settings; `lease-start` refuses past it |

- `NJQA lease-left --run <S> --agent <name>`: minutes left, `REPORT-NOW`, `PAUSE` or `STOP`.
- `NJQA lease-check --run <S>` lists expired leases; `NJQA lease-enforce --run <S> --status apply` stops them.
- `NJQA lease-pid --run <S> --agent <name> --pid <n>` registers a process so only it can be ended.
- `NJQA status --run <S>` shows live leases and budget.
- `NJQA lift-limit` is the director's, on the owner's decision only.

## Walls
A wall is anything one fix after reading the error does not clear. Write `<S>/walls/<agent>-<n>.md`: what you did, the exact error, evidence, ticket and step, what you would try next. Do not push on or work around it.
The leader names the cause (script, data, system) and closes it:
`NJQA wall-close --run <S> --wall <agent>-<n> --outcome corrected` (or `blocked`, `system-defect`).

## Healing
After a wall or weak report, fix the cause where every agent gets it, then record it:
`NJQA lesson --run <S> --cause <cause> --rule "<what to do>" --why "<what went wrong>"`
Causes: `script`, `data`, `route`, `timing`, `tooling`, `brief`, `requirement`. `REPEAT` means the rule did not hold: change the code or route.
Healing changes locators, waits, order or data. It never changes what a note means, what passes, or a verdict.

## Evidence names
`<issue>-<service>-<YYYY-MM-DD>-<HH.MM>[-N].<ext>`, Arabic or English words, at most 150 characters. Generate, do not type:
`python -X utf8 <NJQA_HOME>/skills/nj-qa/scripts/evidence_name.py --issue "<issue>" --service "<service>" --dir <folder>` (`--ext`, `--code DEMO-101`).

## Windows
Start no console or terminal windows the owner did not ask for.
