# Reporting to the owner

Result first. Short labelled blocks, the same order every time.

## Before a batch
Say the services, their notes count, the mode and the estimate (`estimate.json`, printed by `plan-check`).

## Per service
One table: `Stage | Status | Est. finish | Tokens per model | Stage total`, then a totals row.
Under it: notes tested with a count per verdict; blocked notes with their cause; defects outside the notes (found, kept, approved: `NJQA findings --run <S>`); decisions waiting.

## Figures
- Tokens: `python -X utf8 <NJQA_HOME>/skills/nj-qa/scripts/tokens.py <session dir> --run <RUN> --service <KEY> --budget <thousands>` (`--since`, `--until`, `--json --out <file>`).
- Re-price: `NJQA estimate --run <S>`; override with `--finish HH:MM --reason "<why>"` plus `--opus`, `--sonnet`, `--haiku` in thousands.
- After publish: `NJQA calibrate --run <S>`; history: `NJQA estimate-report --run <S>`.
- Mark estimates with `~` and say when one slipped and why.

## Honesty
Report what was not tested and why. A failed or skipped step is said as it is.
