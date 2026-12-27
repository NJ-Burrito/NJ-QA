---
name: nj-agent-halo
description: Marks NJ-QA browser windows, and no others, with a coloured halo and the crew member's role. Use when an NJ-QA agent opens a headed browser. Cosmetic only.
---

# Agent halo

A coloured border with `TYPE: name` on a browser window an NJ-QA agent drives, so the owner can tell crew windows from their own. It never changes how a page behaves or what a test decides.

Only crew windows get it. A window a person opened stays plain, and a role that is not in the crew draws nothing.

## Text
The type in capitals, then the agent's name and ticket: **TESTER:** tester-r1 DEMO-101.

Roles and colours: the table in `scripts/halo.js` (director, leader, tester, scavenger, harvester, automator, monitor, judge, scribe, data, regression, security, maintainer). `STYLE` in that file picks the look.

## In a Playwright script
Right after creating the context and page:
```js
const { installHalo } = require('{{NJQA_HOME}}/skills/nj-agent-halo/scripts/halo.js');
await installHalo(context, page, 'tester', 'tester-r1 DEMO-101');
```
`NJ_QA_ROLE` and `AGENT_NAME` can supply the two values. Without a name it does nothing.

## In a Playwright MCP browser
Print the code, then run it once with `browser_run_code_unsafe` after the first navigation:
```bash
node {{NJQA_HOME}}/skills/nj-agent-halo/scripts/halo.js tester "tester-r1 DEMO-101"
```

## Redrawing from outside
`scripts/halo_keeper.js` can redraw the halo on windows listed in its registry (`NJQA_HALO_DIR`, default the temp folder). Nothing in this edition registers windows for it, so use the two ways above.

## Evidence
`page.screenshot` and `locator.screenshot` hide the halo after `installHalo`, and page text never includes it. Other captures (video, screen capture) may show it, which is fine. Clicks pass through it.
