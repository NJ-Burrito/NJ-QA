# Automation builder detail

This edition ships no test engine and no site template. Write an ordinary Playwright project for the owner's own site, inside `<S>/automation/`, and prove it there.

## Layout
```
<S>/automation/
  package.json  playwright.config.ts  .env.example
  support/      sign-in, waits, ringed screenshots
  tests/        one spec per route
  README.md     setup, run, what each route does, what is not covered
  handover.md   result per route, record created, build, evidence
  progress.md   only when unfinished
```

## Rules
- Do not name a folder `lib`: a hook refuses writes there.
- Credentials come from environment variables; `.env.example` holds names only. Never write a value.
- Navigate with on-screen controls. Locate by role, label and stable attributes.
- Wait on events and assertions; no fixed pauses.
- One route per spec, fresh records each run, no dependency on earlier data.
- Failures are two kinds: a script fault (fix it) and a product defect (report it, keep the test failing). Never weaken an assertion or skip a test to get green.
- A step that needs a person (one-time code) pauses and says so.

## Order
1. Read the harvest, list routes and their acceptance.
2. Build and walk route by route.
3. Clean install and full run; save the output in `handover.md`.

If something only the owner can answer blocks you, write `<S>/needs-nader-<topic>.md`, end the lease and reply with its path.
