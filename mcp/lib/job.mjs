// A tools/ script started as a detached job that reports through a status file (the export and the update): one way to start it, one way to wait for it.
import { spawn } from 'node:child_process';
import { roots } from './paths.mjs';
import { sleep, readJson, atomicWrite, nowIso, isoOfMs } from './util.mjs';

/** A job that has finished one way or the other: its status file will not change again. The one list (the exporter, the updater, the bridge). */
export const isEnded = (state) => state === 'done' || state === 'failed';

/** The first status record of a job (what the hub's card shows before the script has started): written by the starter, rewritten by `writeProgress`. */
export function writeStarting(file, job, fields) {
  atomicWrite(file, JSON.stringify({ v: 1, job, state: 'starting', pct: 1, ...fields, started: nowIso(), at: nowIso() }));
}

/** One step of a tools/ script's progress: read the file, merge, rewrite. `pcts` maps a state to its percentage. Best effort: a status that cannot be
 *  written never stops the job. `at` is the wall clock, not NJQA_NOW. */
export function writeProgress(file, { job, started, pcts }, state, extra = {}) {
  if (!file) return;
  const cur = readJson(file, {}) || {};
  const doc = { v: 1, job, ...cur, ...extra, state, pct: extra.pct ?? pcts[state] ?? cur.pct ?? 0, started, at: isoOfMs(Date.now()) };
  try { atomicWrite(file, JSON.stringify(doc)); } catch { /* best effort */ }
}

/** The environment of a process this tool starts: its three roots, so the child works on the same folders. */
export const jobEnv = () => { const R = roots(); return { ...process.env, NJQA_HOME: R.home, NJQA_LOCAL: R.local, NJQA_DATA: R.data }; };

/** Start `node <args>` detached. Without `wait` return `started`; with it poll `status()` until its `job` says done or failed (or `timeoutS` passes). */
export async function runDetachedJob({ args, job, started, status, wait = false, timeoutS }) {
  const child = spawn(process.execPath, args, { detached: true, stdio: 'ignore', windowsHide: true, env: jobEnv() });
  child.on('error', () => {});
  child.unref();
  if (!wait) return started;
  const end = Date.now() + Math.max(5, timeoutS) * 1000;
  while (Date.now() < end) {
    await sleep(400);
    const s = status();
    if (s.job === job && isEnded(s.state)) return { ...started, ...s, started: true };
  }
  return { ...started, ...status(), timed_out: true };
}
