# Testing detail (tester and fast tester)

`NJQA` = `python -X utf8 <NJQA_HOME>/skills/nj-qa/scripts/nj_qa.py`.

## Accounts and data
Use only the accounts and values your brief names. Primary first, one backup once, then it is a wall. Never print a value.

## Acting
Keyboard first, then mouse, never forced. Wait for the event that shows the step finished. Fill everything a step requires before pressing forward; press once, wait for the outcome, and read the message before pressing again. Never start a second copy of a script while the first may run.

## Errors and walls
Read the error, try one fix. Still there: write `<S>/walls/<name>-<n>.md` (what you did, exact message, evidence, record and step, next idea) and move to what you can still test.

## One-time codes
Only the owner enters them unless the project's stored settings say otherwise. Write `<S>/needs-nader-otp-<name>.md` once the code box is on screen in your window, and wait without guessing.

## Evidence
- Viewport only, red ring drawn as an overlay (never restyle the element), target scrolled into view.
- A refusal is proven by the message itself plus the field it is about.
- A missing item is claimed only after waiting for it, with a shot of the whole area where it belongs.
- Outputs and documents show the whole page.
- Recording only when the brief asks. Never record sign-in or a screen with a secret.
- Names: [../limits.md](../limits.md).

## Writing seen
Plain words, one fact per line, what the screen showed. Exact on-screen text goes in «». No internal jargon.

## Known bugs
A defect matching a known bug is reported as `duplicate` with its key.

## Scripts that alter traffic
Never intercept or rewrite the site's requests or inject code to get through: `publish` turns those notes into `cannot-test`.

## Pause or stop
Screenshot, write `<S>/handoffs/<name>.md`, `NJQA lease-end --run <S> --agent <name> --status blocked --no-progress --reason pause`, close your browser.

## Never end early
Do not finish while your own background command still runs.
