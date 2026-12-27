#!/usr/bin/env node
// NJ-QA CLI: the MCP tools plus what the crew needs. `node mcp/cli.mjs <command> [--json '<input>'] [flags]`
//   hub_status | list_runs | get_service | read_decisions | set_decision | export_decisions   (same input as the MCP tools)
//   post_event | set_agent_status | add_wall      crew writes (ledger events, walls); input as --json
//   service_control | ack_guard | set_estimate    the service card's pause/resume/stop, guard acknowledgement and estimate (mcp/lib/control.mjs); same input as the MCP tools
//   project [--all] [--quick] [--run ID]          rebuild LOCAL/live from DATA/runs
//   watch --run ID --batch N [--session DIR]      the Batch Monitor's watcher (see mcp/lib/watch.mjs)
//   import-run <old run dir> [--run-id ID] [--session DIR] [--until HH:MM] [--title T] [--no-thumbs]
//   env                                           write LOCAL/live/env.js (setup calls this)
//   selftest                                      quick sanity check of this install
//   first-run [--done a,b]                        first-run steps of this folder copy + version (mcp/lib/firstrun.mjs)
//   launch                                        what NJ-QA.exe runs at start: first-run, env, project --all --quick
//   defaults-js                                   defaults/credentials/defaults.js from defaults.json (never prints a value)
//   list_notifications | mark_notifications_read  notifications (docs/NOTIFICATIONS.md), same input as the MCP tools
//   notifier [--once]                             the always-on toast + sound watcher (mcp/lib/notifier.mjs; the logon task setup registers runs it); --once = one look, then exit
//   bridge [--stop]                               start (or stop) the bridge: the local helper behind the hub's folder access (mcp/bridge.mjs)
//   source-add <workDir> <type> <uri>             add a source to a work (mcp/lib/sources.mjs; types: code doc flowable media build tickets site text)
//   extract <workDir> [<id>|--all]                extract facts: one source, every queued/failed one (no id), or all (--all)
//   lessons-import --from-1-0 <data folder> [--tool <1.0 tool folder>] [--dry]   carry the 1.0 lessons (its runs' lessons.jsonl and the tool's references/lessons.md, read only) and the session seed into DATA/lessons; --dry writes nothing
//   goto --hash '#/review/<run>/<KEY>/note/<id>'  ask an open hub to go there (the launcher calls it when a toast is clicked)
//   plain-check --file F | --text T | --stdin     the plain-Arabic lint for a Need or a headline (exit 2 = unclear)
//   creds-protect                                 encrypt (DPAPI) any secret still stored as plaintext in DATA/credentials/local.json
//   folder-icons [--reset] [--auto]               put NJ-QA's icons on the tool and data folders, or back to the Windows default
// An unknown name prints every command (the list is read from the COMMANDS table below, so it cannot drift from the dispatch).
import './lib/hide-windows.cjs';   // no console window ever pops up (Nader 2026-11-12)
import { TOOLS } from './lib/tools.mjs';
import { projectAll, writeEnv } from './lib/project.mjs';
import { postEvent, setAgentStatus, addWall } from './lib/ledger.mjs';
import { importRun } from './lib/import-run.mjs';
import { redact, protectLocal } from './lib/creds.mjs';
import { validate } from './lib/validate.mjs';
import { errorBody } from './lib/messages.mjs';

const argv = process.argv.slice(2);
const cmd = argv.shift();
const flag = (n) => { const i = argv.indexOf(`--${n}`); return i < 0 ? undefined : argv[i + 1]?.startsWith('--') ? true : (argv[i + 1] ?? true); };
const has = (n) => argv.includes(`--${n}`);
const out = (v) => process.stdout.write(JSON.stringify(redact(v), null, 1) + '\n');
// hub/build.js (tools/stamp-hub.mjs): an open hub offers a reload when its files changed; a failure never stops a launch
async function stamp() { try { const { stampHub } = await import('../tools/stamp-hub.mjs'); return stampHub(); } catch { return null; } }

function input() {
  const j = flag('json');
  if (!j) return {};
  try { return JSON.parse(j); } catch { throw Object.assign(new Error('--json is not valid JSON'), { code: 'bad_input' }); }
}

// The command table: the dispatch below and the usage list read it, so a command is added in one place. (A tool of tools.mjs is a command too.)
const COMMANDS = {
  post_event: async () => out(postEvent(input())), set_agent_status: async () => out(setAgentStatus(input())), add_wall: async () => out(addWall(input())),   // crew writes (ledger events, walls)
  project: async () => {
    const only = typeof flag('only') === 'string' ? flag('only').split(',').filter(Boolean) : undefined;   // the bridge's runs watcher: only the runs it saw change (2026-12-10)
    const r = projectAll({ runId: typeof flag('run') === 'string' ? flag('run') : undefined, quick: has('quick'), only });
    return out({ ok: true, runs: r.runs, files: Object.keys(r.revs).length });
  },
  'plain-check': async () => {   // «كتابة ما يراه نادر»: --file <need or text file> | --text "<line>"; a needs-nader-* file also needs its 👉 line. Exit 2 = unclear
    const { plainProblems, plainRefusal } = await import('./lib/messages.mjs');
    const f = flag('file'), fs = await import('node:fs'), path = await import('node:path');
    const text = typeof f === 'string' ? fs.readFileSync(f, 'utf8') : has('stdin') ? fs.readFileSync(0, 'utf8') : String(flag('text') ?? '');   // --stdin: the guard hook pipes the text it is about to write
    const isNeed = has('need') || (typeof f === 'string' && /^needs-nader-/.test(path.basename(f)));
    const problems = plainProblems(text, { need: isNeed });
    out({ ok: !problems.length, problems, ...(problems.length ? { refusal: plainRefusal(problems, isNeed ? 'need' : 'headline') } : {}) });
    if (problems.length) process.exitCode = 2;
    return;
  },
  env: async () => { writeEnv(); return out({ ok: true }); },
  'creds-protect': async () => { return out({ ok: true, ...protectLocal() }); },   // F-09: encrypt (DPAPI, this Windows user) every secret field still stored as plaintext in DATA/credentials/local.json
  goto: async () => { const { writeGoto } = await import('./lib/notify.mjs'); const rev = writeGoto(String(flag('hash') || '')); const { stampHeartbeat } = await import('./lib/live-write.mjs'); stampHeartbeat({}); return out({ ok: true, rev }); },
  'defaults-js': async () => { const { writeDefaultsJs } = await import('./lib/firstrun.mjs'); return out({ ok: writeDefaultsJs() }); },
  'folder-icons': async () => { const { refreshFolderIcons, resetFolderIcons } = await import('./lib/firstrun.mjs'); return out(has('reset') ? resetFolderIcons() : refreshFolderIcons(undefined, undefined, { auto: has('auto') })); },   // --auto: setup / updater follow the owner's last choice; --reset: back to the Windows default
  'first-run': async () => {
    const { firstRun } = await import('./lib/firstrun.mjs');
    const done = typeof flag('done') === 'string' ? flag('done').split(',').filter(Boolean) : [];
    const r = firstRun({ extra: done }); writeEnv(); await stamp(); return out(r);
  },
  launch: async () => {
    const { firstRun } = await import('./lib/firstrun.mjs');
    const f = firstRun();
    // Nader 2026-11-15: Claude Code's njqa MCP entry follows this install on every start (added or repointed; never needed by the hub itself)
    try { const { ensureNjqaMcp } = await import('./lib/wb-ext.mjs'); ensureNjqaMcp(); } catch { /* the Settings health row offers the button */ }
    await stamp();
    let creds = null; try { creds = protectLocal(); } catch { /* sabotage-ok: the file stays as it is; the watcher tries again */ }   // F-09 migration
    const p = projectAll({ quick: true });
    writeEnv();   // after the projection: env's directorates come from the history file it wrote
    // the bridge starts with the launcher and ends by itself (idle); a failure here never stops a launch: the hub says so in one line
    let bridge = null;
    try { const c = await import('./lib/bridge-ctl.mjs'); if (!c.readBridge()) c.writeStub({ force: true }); const b = await c.ensureBridge(); bridge = b.port; } catch { /* sabotage-ok: a launch never stops on the bridge; the hub shows «bridge not running» */ }
    return process.stdout.write(JSON.stringify({ ok: true, first: f.first, ran: f.ran, runs: p.runs.length, bridge, creds }) + '\n');
  },
  notifier: async () => {
    const n = await import('./lib/notifier.mjs');
    if (has('once')) return out(n.notifyOnce());
    const { appendLine } = await import('./lib/util.mjs'); const { roots } = await import('./lib/paths.mjs'); const { join } = await import('node:path');
    const h = n.runNotifier({ log: (msg) => appendLine(join(roots().local, 'logs', 'notifier.log'), { at: new Date().toISOString().slice(0, 19), pid: process.pid, msg }) });
    if (!h.started) return out({ ok: true, running: true, reason: h.reason, pid: h.pid });
    return void (await h.done);
  },
  bridge: async () => {
    const c = await import('./lib/bridge-ctl.mjs');
    if (has('stop')) return out(await c.stopBridge());
    const b = await c.ensureBridge();
    return out({ ok: true, running: true, port: b.port, pid: b.pid, version: b.version });
  },
  watch: async () => {
    const { watch } = await import('./lib/watch.mjs');
    return watch({ run: flag('run'), batch: Number(flag('batch') || 1), session: typeof flag('session') === 'string' ? flag('session') : undefined });
  },
  'import-run': async () => {
    const src = argv.find((x, i) => !x.startsWith('--') && !String(argv[i - 1] || '').startsWith('--'));
    if (!src) throw Object.assign(new Error('usage: import-run <old run dir>'), { code: 'bad_input' });
    const report = importRun(src, { runId: typeof flag('run-id') === 'string' ? flag('run-id') : undefined, session: typeof flag('session') === 'string' ? flag('session') : undefined, until: typeof flag('until') === 'string' ? flag('until') : undefined, title: typeof flag('title') === 'string' ? flag('title') : undefined, thumbs: !has('no-thumbs') });
    return out(report);
  },
  'source-add': async () => {
    const [w, type, ...rest] = argv.filter((x) => !x.startsWith('--'));
    if (!w || !type || !rest.length) throw Object.assign(new Error('usage: source-add <workDir> <type> <uri>'), { code: 'bad_input' });
    const { addSource } = await import('./lib/sources.mjs');
    return out(addSource(w, { type, uri: rest.join(' ') }));
  },
  extract: async () => {
    const [w, id] = argv.filter((x) => !x.startsWith('--'));
    if (!w) throw Object.assign(new Error('usage: extract <workDir> [<id>|--all]'), { code: 'bad_input' });
    const m = await import('./lib/sources.mjs');
    return out(id ? await m.extract(w, id) : await m.extractAll(w, { all: has('all') }));
  },
  'lessons-import': async () => {
    const from = flag('from-1-0');
    if (typeof from !== 'string') throw Object.assign(new Error('usage: lessons-import --from-1-0 <1.0 data folder> [--tool <1.0 tool folder>] [--dry]'), { code: 'bad_input' });
    const { importLessons } = await import('./lib/lessons.mjs');
    const path = await import('node:path');
    return out(importLessons({ from10: path.resolve(from), ...(typeof flag('tool') === 'string' ? { tool: path.resolve(flag('tool')) } : {}), dry: has('dry') }));
  },
  selftest: async () => {
    const { selftest } = await import('./lib/selftest.mjs');
    return selftest();
  },
};


async function main() {
  const tool = TOOLS.find((t) => t.name === cmd);
  if (tool) {
    const a = input();
    const bad = validate(a, tool.inputSchema);
    if (bad) throw Object.assign(new Error(bad), { code: 'bad_input' });
    return out(await tool.handler(a));
  }
  const run = Object.hasOwn(COMMANDS, cmd) ? COMMANDS[cmd] : null;
  if (run) return run();
  process.stderr.write(`unknown command: ${cmd || '(none)'}\n`);
  process.stderr.write(`commands: ${[...TOOLS.map((t) => t.name), ...Object.keys(COMMANDS)].join(', ')}\n`);
  process.exitCode = 2;
}

main().catch((e) => {
  process.stderr.write(JSON.stringify(errorBody(e)) + '\n');
  process.exitCode = 1;
});
