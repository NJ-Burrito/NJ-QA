# Method: scope, routes, branches, harvest, fixed

`NJQA` = `python -X utf8 <NJQA_HOME>/skills/nj-qa/scripts/nj_qa.py`.

## Scope
- Test only items the owner marked ready for testing. List the others with their status; do not test, move or comment on them.
- Read every known bug near the service first. A matching defect is `duplicate` with its key, never a new draft.
- Bugs reported by other people are never touched.
- Tickets look like `DEMO-101`; use the key your tracker gives.

## Notes and plan
`<S>/notes.json`: one entry per note with `id`, `key`, exact `text`, `status`, `reporter`, `created`. Read every comment and attachment a note depends on.

`<S>/plan.json`:
```json
{"preflight":{},"notes":[{"id":"N1","title":"","stage_order":1,"route":"R1"}],
 "routes":[{"id":"R1","title":"","work":{"cases":3}}]}
```
- Each route has `work: {cases: n}`. A folder without `work.json` follows the same rules.
- With `work.json`, write `<S>/approach.md` with sections `## Type`, `## Risks` (rate each `3x4`), `## Levels`, `## Techniques`, `## Oracles`, `## Exit criteria`, citing sources as `[name:S1]`. `plan-check` refuses a plan without it.

Then `NJQA plan-check --run <S>`.

## Routes
- Order notes by the step where each can first be seen, then test them in that order.
- Notes on the same step go to the same tester.
- On screens with back and forward actions, move the same record; do not file a new one per note.
- A note that needs a different ending gets its own short route.
- Take one main route to the very end once per service.
- Every user type the service offers gets its own route with its own account.
- Share records: `<S>/shared-requests.md` lines `record · step · who walks it · notes it can show`. Check every note visible on the way.

## Fresh records
Old records keep values stored when they were created, so they cannot show a fix. Create new records, including any parent record the service acts on. A failing value on an older record is not a verdict.

## Branches
Notes only reach the branches they name. List every decision outcome in `<S>/branches.json`:
```json
{"v":1,"branches":[{"id":"B1","desk":"review step","outcome":"REJECT","leads_to":"end","owner":"route:R1"}]}
```
`owner` is `route:<id>`, `scav:<name>` or `waived` with a `why`. `NJQA branch-check --run <S> --plan` checks the plan; `publish` also reads the owners' reports.

## Wrong on purpose
Prove a rule by breaking it once: predict the correction, enter one believable mistake with everything else valid, judge the response, then correct it. Silent acceptance, wrong field or no reason is a finding.

## Harvest
Re-read the service each run: the process first, then user screens, then staff screens. List what differs from the last copy. Testers start from what exists and apply differences as they land.

## Fixed means every part
Write one `criteria` row per requirement. All must pass (`n/a` only with a reason). A part not reached keeps the note `blocked` or `not-fixed`.

## Too new
A fix filed less than one working day before the test that still fails is `too-new`, to retest; after that `not-fixed`. A note not yet delivered is `not-delivered`.
