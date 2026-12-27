# Tester: window, copied scripts, preflight

## Window
Crew windows carry a coloured halo with the role and name, so the owner can tell them apart. In your script, after creating the context and page:
```js
const { installHalo } = require('<NJQA_HOME>/skills/nj-agent-halo/scripts/halo.js');
await installHalo(context, page, 'tester', 'tester-r1 DEMO-101');
```
It is cosmetic and never changes a result.

## Copied scripts
Copy scripts from an earlier run into `<S>/kit/<your name>/` only, then check every address, account title and selector against this run. Never run them from the old folder.

## Preflight tester
When your brief says so, your first job is to create the main record, then record it:
`NJQA preflight --run <S> --status pass --evidence <record number>` (or `form-only` / `fail` with the exact error). Keep testing on that record.

Everything else: [tester-fast.md](tester-fast.md).
