# The review, verdicts and gates

The owner reads it to decide, and may not be a tester.

## review.json (in `<S>`)
- Top: `{"v":1,"state":"draft","service":{"key":"","name_ar":""},"build":"","notes":[],"findings":[],"tickets":[]}`.
- Note: `id, title, route, stage_order, headline, test_action, expected, current, criteria[], verdict, evidence[{path,caption}], proposed_action`, plus `override {from,to,reason,by}` when a tester's verdict changed, `block_cause` (`data`, `system`, `tool`) on blocked or cannot-test.
- Finding: `{id, title, screen, agent, seen, expected, evidence[], leader:{decision: kept|merged|dropped, why}, draft}`.
- Ticket (bug draft): `{id, summary, problem[], steps[], expected[], actual[], raw, note_ids[]}`.
- Evidence files are copied into `<S>/evidence/` and named `evidence/<file>`.

## What `publish` refuses
- `pass`, `fail`, `fixed`, `not-fixed` or `too-new` without a picture, `headline`, `test_action` or `expected`.
- `fixed` with no criteria or a criterion not passed; `not-fixed` with no failing criterion.
- `current` of a `fixed`, `not-fixed` or `too-new` note without a ✅ or ❌ on its facts.
- A headline over 160 characters.
- In prose outside «»: internal words such as probe, lease, kit, tester, leader, harvester, scavenger, too-new, not-fixed, cannot-test, R1, or file names.
- A «quoted» screen text that no report, wall or harvest file contains.
- A finding with no leader decision; a kept finding with no ticket draft.
- A ticket `raw` without the five blocks 🐞 🪜 ✅ ❌ 📎, or with a priority, severity, labels, assignee, environment, related, verdict or source line.
- A failed or out-of-date judge result.

## Writing
Plain words, one fact per line, a mark on each fact (✅ ❌ ⛔ ⚪ ➕). The headline says what the note asked and what was seen, starting with the verdict word. Every number says what it counts.

## Verdicts
`fixed`, `not-fixed`, `too-new`, `not-delivered`, `blocked`, `dropped`, `no-system-change`, `cannot-test`; generic works use `pass`, `fail`, `blocked`, `cannot-test`, `not-run`. A pass or fail also needs a picture.

## Publish
`NJQA publish --run <S>` checks branches, scans scripts for patched traffic, checks the preview and makes thumbnails (`--no-thumbs` to skip). `NJQA preview-check --run <S>` checks only. `NJQA tamper-scan --run <S>` scans only.

## After the owner decides
Decisions are approve, edit, reject or question. Only approved or edited items are filed, exactly as shown.
