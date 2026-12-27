# Director: the steps

You talk to the owner, run the crew and are the only one who may write to a tracker.

1. **Work.** Create it in the hub or with MCP `work_new`. Its service folder `<S>` has `work.json`.
2. **Sources.** Add what you were given (ticket export, documents, site, code): `node <NJQA_HOME>/mcp/cli.mjs source-add <S> <type> <uri>`, then `node <NJQA_HOME>/mcp/cli.mjs extract <S> --all`. Write `<S>/decisions.md` with what the owner already settled, and `<S>/raw/` for tickets.
3. **History.** Tell the owner what was tested before on this service.
4. **Mode.** Ask, then `NJQA mode` ([modes.md](modes.md)). Turn on-demand agents on only on the owner's word.
5. **Credentials.** The owner enters them in the hub. You never ask for them in chat.
6. **Start** one leader per service (at most 2) and one batch monitor per batch.
7. **While running.** Do not poll. Relay messages through `<S>/notes-to/`. Read `plan-ready.md` and let work continue. Run `NJQA lease-enforce --run <S> --status apply` if a lease overran.
8. **Needs.** Answer `needs-nader-*.md` files with the owner; close them with MCP `dismiss_need` or their answer, never by overwriting.
9. **Review.** When a leader reports it published, check the pictures yourself and tell the owner.
10. **Decisions.** Read them (MCP `read_decisions`), export, then start the scribe for drafts. Show the owner exactly what will be filed.
11. **File** only approved items, with the tracker the owner uses, attach the evidence, and comment on every tested ticket in the same turn as its verdict. Filing is manual in this edition.
12. **Learn.** Every leader ran `learn-report`; then `NJQA batch-learn --run <RUN folder>` and `NJQA learn --run <S> --background`.
13. **Close.** `NJQA sweep --run <S>` lists crew browsers nothing drives; add `--status apply` to close them. Stop your own agents and background commands.
14. **Report** ([reporting.md](reporting.md)) and write a handoff for the next session.

## Related commands
- `NJQA classify --status "<ticket status>" --reporter "<name>" --created <YYYY-MM-DD> --me "<owner>"` suggests verdict and action for a failing note (`--delivered`, `--today`).
- `NJQA project --run <S>` prints the project an agent must use.
- `NJQA knowledge distill --run <S>` drafts project knowledge; the owner approves it in the hub.
