// Small file helpers shared by the projector, the CLI, the MCP server and the watcher. Node >= 20, no dependencies.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync, execFile } from 'node:child_process';

const pad = (n) => String(n).padStart(2, '0');

/** Local ISO time without zone, e.g. 2026-11-09T10:29:43. NJQA_NOW pins the clock for tests. */
export const nowIso = () => process.env.NJQA_NOW || isoOfMs(Date.now());

/** The same local ISO form of any epoch ms; never pinned by NJQA_NOW (the tools/ scripts stamp their status files with it). */
export function isoOfMs(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Epoch ms of a local ISO string (no zone = local time, like the ledger writes it). */
export const msOf = (iso) => (iso ? new Date(iso).getTime() : NaN);

export function readText(file, fallback = null) {
  try { return fs.readFileSync(file, 'utf8'); } catch { return fallback; }
}

export function readJson(file, fallback = null) {
  const t = readText(file);
  if (t == null) return fallback;
  try { return JSON.parse(t.replace(/^﻿/, '')); } catch { return fallback; }
}

/** JSON Lines; unknown or partial lines are skipped (a writer may be mid-append). */
export function readJsonl(file) {
  const t = readText(file, '');
  const out = [];
  for (const line of t.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { const v = JSON.parse(line); if (v && typeof v === 'object') out.push(v); } catch { /* partial line */ }
  }
  return out;
}

export function exists(p) { try { fs.accessSync(p); return true; } catch { return false; } }
export function isDir(p) { try { return fs.statSync(p).isDirectory(); } catch { return false; } }
export function mtimeMs(p) { try { return fs.statSync(p).mtimeMs; } catch { return 0; } }

export function listDir(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
}

/** All files under dir (relative posix paths), skipping *.crswap and *.tmp. */
export function walk(dir, rel = '') {
  const out = [];
  for (const e of listDir(path.join(dir, rel))) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(dir, r));
    else if (!/\.(crswap|tmp)$/.test(e.name)) out.push(r);
  }
  return out.sort();
}

const sleepBuf = new Int32Array(new SharedArrayBuffer(4));
const sleepSync = (ms) => Atomics.wait(sleepBuf, 0, 0, ms);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** True when a process with this pid runs: EPERM (another account's process) means it does. */
export const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** A string property of a tool's JSON schema; `extra` adds enum, description and so on. */
export const S = (extra = {}) => ({ type: 'string', ...extra });
export const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
/** The same folder or file, whatever the case or the slashes (Windows). */
export const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

/** False when NJQA_NO_SHELL_NOTIFY is set (tests: no Explorer window, no icon refresh). Read at call time, never cached. */
export const shellNotifyOn = () => !process.env.NJQA_NO_SHELL_NOTIFY;

/** Explorer args for a path: `/select,"<file>"` or `"<folder>"`, passed verbatim. Node's own quoting wraps the whole `/select,…`
 *  in quotes when the path has a space, and Explorer then ignores /select and opens Documents. */
export const explorerArgs = (abs, dir) => [dir ? `"${abs}"` : `/select,"${abs}"`];
/** Windows Explorer on the folder, or on its parent with the file selected. No-op when shell notifications are off (tests). */
export function revealInExplorer(abs, dir = false) {
  if (shellNotifyOn()) spawn('explorer.exe', explorerArgs(abs, dir), { detached: true, stdio: 'ignore', windowsHide: false, windowsVerbatimArguments: true }).unref();
}

function recycleCall(targets, method) {
  if (method !== 'DeleteDirectory' && method !== 'DeleteFile') throw new Error('bad recycle method');
  const ps = `Add-Type -AssemblyName Microsoft.VisualBasic\nforeach ($p in ($env:NJQA_RM | ConvertFrom-Json)) { [Microsoft.VisualBasic.FileIO.FileSystem]::${method}($p, 'OnlyErrorDialogs', 'SendToRecycleBin') }`;
  return [['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { env: { ...process.env, NJQA_RM: JSON.stringify([].concat(targets)) }, windowsHide: true, encoding: 'utf8' }];
}
/** The one Recycle Bin call. targets: one path or an array; method: 'DeleteDirectory' | 'DeleteFile'. -> the spawnSync result (caller judges status). */
export function sendToRecycleBin(targets, method = 'DeleteDirectory') {
  return spawnSync('powershell.exe', ...recycleCall(targets, method));
}
/** The same call without holding the thread, for the bridge: PowerShell takes 0.5-0.9 s to start, and the bridge answers every page on its one
 *  thread. -> a promise of { status, stderr, error }, never rejected (caller judges status). */
export function sendToRecycleBinAsync(targets, method = 'DeleteDirectory') {
  const [args, opts] = recycleCall(targets, method);
  return new Promise((ok) => execFile('powershell.exe', args, opts, (error, _out, stderr) => ok({ status: error ? (typeof error.code === 'number' ? error.code : 1) : 0, stderr, error })));
}

/** Write to <file>.<pid>.tmp, then rename over the target; retry 5x at 40 ms on EPERM/EBUSY (the hub may be reading). */
export function atomicWrite(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, 'utf8');
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, file); return; } catch (e) {
      if (i >= 4 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) { try { fs.unlinkSync(tmp); } catch {} throw e; }
      sleepSync(40);
    }
  }
}

/** Ask Explorer to repaint its folder icons (ie4uinit -show), detached. A failure only leaves the old icons until Explorer refreshes. */
export function repaintShell() {
  try { const c = spawn('ie4uinit.exe', ['-show'], { detached: true, stdio: 'ignore', windowsHide: true }); c.on('error', () => {}); c.unref(); } catch { /* sabotage-ok: cosmetic; stale icons until Explorer refreshes */ }
}

/** One whole line, one write (O_APPEND), so a reader never sees half of it. */
export function appendLine(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const fd = fs.openSync(file, 'a');
  try { fs.writeSync(fd, JSON.stringify(obj) + '\n'); } finally { fs.closeSync(fd); }
}

export const stable = (v) => JSON.stringify(v);

export function deepEqual(a, b) { return stable(a) === stable(b); }

export function sortBy(arr, ...keys) {
  return [...arr].sort((x, y) => {
    for (const k of keys) {
      const a = typeof k === 'function' ? k(x) : x[k];
      const b = typeof k === 'function' ? k(y) : y[k];
      if (a < b) return -1;
      if (a > b) return 1;
    }
    return 0;
  });
}
