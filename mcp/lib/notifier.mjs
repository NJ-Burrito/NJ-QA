// The notifier: a small always-on process that raises NJ-QA's Windows toasts (and sounds) whether or not the hub window, the bridge or a
// Batch Monitor is running. docs/NOTIFICATIONS.md section 10.
//
// Why it exists: toasts are raised by whoever projects the runs (notify.mjs pushNew): the hub's bridge, an MCP/CLI call, the Batch Monitor's
// watcher. The bridge ends 2 minutes after the last hub window; a watcher ends at every WAKE; NJ-QA.exe in the tray projects only at launch.
// So with the window closed nothing projected and nothing toasted, until the app opened and showed the pile.
//
// Event driven, no polling loop: fs.watch on the runs and decisions folders (debounced), a 60 s tick for clocks (a lease deadline passes
// without any file changing), a 30 s heartbeat on the lock. It derives and hands the result to pushNew, which claims every id once (so the
// bridge, the watcher and this process never double a toast), collapses a backlog into ONE summary toast and ignores anything older than an hour.
// It writes no live file, so it never races the hub's own projection.
//
// Single instance: LOCAL/notifier.lock (an exclusive create holding the pid, its mtime is the heartbeat). A lock whose pid is dead, or whose
// heartbeat is older than 2 minutes, is taken over. Started by the per-user logon task setup registers (tools/notifier-task.ps1), by `launch`
// and by setup (ensureNotifier); it exits by itself when the tool's code changes under it (the task starts the new one within 5 minutes).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { roots } from './paths.mjs';
import { isDir, pidAlive } from './util.mjs';
import { listRuns, digestFor } from './project.mjs';
import { mergeNotes, pushNew } from './notify.mjs';
import { codeStamp } from './version.mjs';
import { scanInbox } from './inbox.mjs';
import { kickDailyMail } from './daily-mail.mjs';

export const lockFile = () => path.join(roots().local, 'notifier.lock');
export const STALE_MS = 120000;

const readLock = (file) => {
  try { const st = fs.statSync(file); return { pid: JSON.parse(fs.readFileSync(file, 'utf8')).pid, age: Date.now() - st.mtimeMs }; } catch { return null; }
};

/**
 * Take the lock or say who has it. -> {ok:true, touch(), mine(), release()} | {ok:false, reason:'running', pid}.
 * ponytail: two processes taking over the same STALE lock in the same millisecond could both win once; the heartbeat's mine() check makes the
 * loser exit within 30 s. A real mutex (named pipe) if that ever shows up.
 */
export function acquireLock(file = lockFile(), { pid = process.pid, staleMs = STALE_MS } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let i = 0; i < 2; i++) {
    try {
      fs.writeFileSync(file, JSON.stringify({ pid, at: new Date().toISOString() }), { flag: 'wx' });
      return {
        ok: true,
        mine: () => readLock(file)?.pid === pid,
        touch: () => { try { const t = new Date(); fs.utimesSync(file, t, t); } catch { /* the next beat */ } },
        release: () => { if (readLock(file)?.pid === pid) { try { fs.rmSync(file, { force: true }); } catch { /* gone */ } } },
      };
    } catch (e) {
      if (e.code !== 'EEXIST') return { ok: false, reason: e.code || 'error' };
      const cur = readLock(file);
      if (cur && pidAlive(cur.pid) && cur.age < staleMs) return { ok: false, reason: 'running', pid: cur.pid };
      try { fs.rmSync(file, { force: true }); } catch { /* the next pass */ }   // dead pid or no heartbeat: taken over
    }
  }
  return { ok: false, reason: 'race' };
}

/** True when a notifier is alive (cheap: one stat and one pid probe). */
export function notifierRunning(file = lockFile()) {
  const cur = readLock(file);
  return !!(cur && pidAlive(cur.pid) && cur.age < STALE_MS);
}

// V8 flags (any Node >= 20 takes both): the notifier holds data for a few seconds a minute, so it trades speed for a small heap, and a small
// new space keeps the garbage of each look from being kept. tools/notifier.vbs passes the same two.
const NODE_FLAGS = ['--optimize-for-size', '--max-semi-space-size=2'];

/** Start the notifier hidden and detached unless one runs (launch, setup). A failure never stops the caller. */
function ensureNotifier() {
  try {
    if (process.env.NJQA_NO_NOTIFIER || process.env.NJQA_NO_PUSH || process.env.NJQA_NOW || notifierRunning()) return { running: true, started: false };
    const c = spawn(process.execPath, [...NODE_FLAGS, path.join(roots().home, 'mcp', 'cli.mjs'), 'notifier'], { detached: true, stdio: 'ignore', windowsHide: true, env: process.env });
    c.on('error', () => {});
    c.unref();
    return { running: false, started: true };
  } catch { return { running: false, started: false }; }
}

/** One look at the runs: derive and push. Never throws. */
export function notifyOnce() {
  try { scanInbox(); } catch { /* Outlook busy or closed: the next tick tries again */ }
  kickDailyMail();   // every 15 min: the day's report draft of each project with work today (never sends)
  // a run is reloaded only when its files changed or a clock can change it (project.mjs digestFor)
  try { return pushNew(mergeNotes(listRuns().map((id) => digestFor(id).notes))); } catch { return { pushed: 0, error: true }; }
}

/**
 * Run until stop() (or the code changes / the lock is lost). -> {started:false, reason} when another notifier runs, else {started:true, stop, done}.
 * Options are for tests: debounceMs, tickMs (clock tick), beatMs (heartbeat), code (the code-stamp probe).
 */
export function runNotifier({ debounceMs = 1500, tickMs = 60000, beatMs = 30000, code = () => codeStamp(), log = () => {} } = {}) {
  const lock = acquireLock();
  if (!lock.ok) return { started: false, reason: lock.reason, pid: lock.pid };
  const code0 = code();
  const watchers = [];
  let debounce = null, stopped = false, resolve;
  const done = new Promise((r) => { resolve = r; });
  const stop = (why = 'stop') => {
    if (stopped) return;
    stopped = true;
    clearTimeout(debounce); clearInterval(tick); clearInterval(beat);
    for (const w of watchers) try { w.close(); } catch { /* closed */ }
    lock.release();
    log(`notifier stopped: ${why}`);
    resolve(why);
  };
  const run = (why) => { if (stopped) return; const r = notifyOnce(); if (r.pushed) log(`${why}: ${r.pushed} toast(s)`); };
  const schedule = () => { clearTimeout(debounce); debounce = setTimeout(() => run('change'), debounceMs); };
  const onChange = (_ev, name) => { const f = String(name || ''); if (/\.(crswap|tmp)$/.test(f) || /(^|[\\/])evidence([\\/]|$)/.test(f)) return; schedule(); };
  // the data folder may be missing or on a network drive that fires no events: the tick covers it and re-arms the watch when the folder appears
  const arm = () => {
    if (watchers.length) return;
    const r = roots();
    for (const dir of [r.runs, r.decisions]) {
      if (!dir || !isDir(dir)) continue;
      try { watchers.push(fs.watch(dir, { recursive: true }, onChange)); } catch { /* recursive watch unsupported: the tick still covers */ }
    }
  };
  const beatNow = () => {
    if (stopped) return;
    if (!lock.mine()) return stop('lock lost');
    lock.touch();
    if (code() !== code0) return stop('code changed');
  };
  const beat = setInterval(beatNow, beatMs);
  const tick = setInterval(() => { arm(); run('tick'); }, tickMs);
  arm();
  run('start');
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.once(sig, () => stop(sig));
  process.once('exit', () => lock.release());
  return { started: true, stop, done };
}
