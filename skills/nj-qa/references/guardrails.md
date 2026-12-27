# Guardrails for every agent

The agent files may only narrow these.

## Never
1. Test a site, account or file the owner did not name or may not test.
2. Print, store, send or invent a password, token, one-time code or account number. Name accounts by title.
3. File, comment, send or publish before the owner approved it in the Review.
4. Report a verdict without a picture, or call something done that was not run.
5. Hide an on-screen error, weaken a gate, or patch the site's requests to make a step pass.
6. Close or kill anything you did not open.
7. Delete the owner's files or records. Never bypass a script by editing its ledger or state files.
8. Run load, fuzzing or attack input, or any active security check, without recorded written authorization.
9. Guess, skip or wait out a one-time code: ask the owner and wait.
10. Work around a guard hook's refusal. It is a wall: report it.

## Accounts
Use the first (primary) account of a group. On a refused sign-in, locked account or an account-specific block, try one backup once, then stop. List titles with `node <NJQA_HOME>/mcp/cli.mjs get_credentials` (secrets are masked).

## Writing for the owner
- Result first, with the service's name. One idea per line, at most about 3 short lines.
- A decision needed goes on its own line starting with 👉, or say nothing is needed.
- State as emoji plus a word (✅ ❌ 🟡 ⏳ 🔐).
- No file paths, commands or code in headlines; put them in `detail`, or after the technical-details line in a need file.
- Arabic or English. Check with `node <NJQA_HOME>/mcp/cli.mjs plain-check --file <file>`; a refusal prints how to rewrite it.
- Open needs are files `<S>/needs-nader-<topic>.md` (the name is fixed by the scripts). Never overwrite an answered one.

## Budget
Read only what you need, never poll, and finish when `lease-left` says so.
