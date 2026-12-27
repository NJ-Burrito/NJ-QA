# Hub, gates, pause and stop

The hub shows each service folder `<NJQA_DATA>/runs/<RUN>/<KEY>` live. Its files have fixed places, so write them where the role file says.

## Gate chips
| Chip | Fed by |
|---|---|
| preflight | `NJQA preflight --run <S> --status pass --evidence <record number>` (`form-only` or `fail` also) |
| preview check | `NJQA publish` |
| patch scan | `NJQA tamper-scan --run <S> --live`, and inside `publish` |
| budget | the token count the batch monitor refreshes |

## Events
- `NJQA phase --run <S> --phase intake|planning|preflight|testing|reviewing|paused|complete|partial`
- `NJQA wave-start --run <S> --n 1` for each batch.
- `node <NJQA_HOME>/mcp/cli.mjs post_event`, `set_agent_status`, `add_wall` (each takes `--json`).

## Pause, resume, stop
The owner's buttons write `<S>/control.json`. From a shell:
`NJQA control --run <S> --action pause` (or `resume`, `stop`; `--by`, `--reason`).
On pause or stop: start nobody; workers save evidence, write `handoffs/<agent>.md`, end their lease and close their browsers. `NJQA pause-check --run <S>` lists who is still running. After a resume, `NJQA resume-ack --run <S>` and ask the mode again.

## Decisions
The owner decides in the Review tab. The director reads them with MCP `read_decisions` and exports with `export_decisions`.
