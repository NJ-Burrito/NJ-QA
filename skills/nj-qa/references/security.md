# Security pass (on demand only)

Agent: `nj-qa-security`. Runs only when the owner turns the switch on:
`NJQA ondemand --run <S> --role security --set on`.

## Passive only
GET requests to the one host recorded for the run: response headers, cookie flags, TLS, and a short list of commonly exposed files. No input is sent, no sign-in, no active test.
1. `NJQA service-record --run <S> --host <host>` (the owner or director).
2. `NJQA security-pass --run <S> --agent Awn --url <address>`.

Run it only on a host the owner named and may test. Hosts that look like production and cloud-metadata addresses are refused.

## Report
Findings come in the scavenger's shape and go through the review like any other. Secrets are named by location, never copied.
