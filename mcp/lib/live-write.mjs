// Writes LOCAL/live/*.js: one statement each, window.__NJQA_PUSH({...}); (docs/ARCHITECTURE.md 2.1).
// Atomic (tmp + rename), rev = previous + 1 only when the data changed, redacted, size-capped. The heartbeat goes last.
import path from 'node:path';
import fs from 'node:fs';
import { roots, safeId, CONTRACT_VERSION } from './paths.mjs';
import { atomicWrite, nowIso, readText, deepEqual } from './util.mjs';
import { redact } from './creds.mjs';

export const CAPS = { heartbeat: 4 * 1024, env: 4 * 1024, history: 256 * 1024, run: 512 * 1024, review: 1024 * 1024 };
const PREFIX = 'window.__NJQA_PUSH(';
const SUFFIX = ');\n';

export const liveFile = (name) => path.join(roots().live, `${name}.js`);

/** Parse a live file back into its envelope; null when missing or broken. */
export function readLive(name) { return readEnvelope(liveFile(name)); }
function readEnvelope(file) {
  const t = readText(file);
  if (!t || !t.startsWith(PREFIX)) return null;
  try { return JSON.parse(t.slice(PREFIX.length, t.lastIndexOf(')'))); } catch { return null; }
}

/* every pass JSON-parsed each live file (review files up to
   1 MB) only to read its rev, ~600 ms of a one-run pass. The envelope's head carries the rev and the ending proves the write finished. */
const HEAD = /^window\.__NJQA_PUSH\(\{"v":\d+,"kind":"[^"\\]*","id":"(?:[^"\\]|\\.)*","rev":(\d+),/;

/** A live file's rev from its first KB and its ending; null when missing or broken. Falls back to the full parse for any other shape. */
export const liveRev = (name) => revOf(liveFile(name));
function revOf(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const n = fs.fstatSync(fd).size;
    const head = Buffer.alloc(Math.min(n, 1024)), tail = Buffer.alloc(Math.min(n, SUFFIX.length));
    fs.readSync(fd, head, 0, head.length, 0);
    fs.readSync(fd, tail, 0, tail.length, n - tail.length);
    const m = HEAD.exec(head.toString('utf8'));
    if (m && tail.toString('utf8') === SUFFIX) return Number(m[1]);
  } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
  const env = readEnvelope(file);
  return env ? env.rev : null;
}

function envelope(kind, id, rev, data) {
  return { v: CONTRACT_VERSION, kind, id, rev, at: nowIso(), data };
}

const text = (env) => PREFIX + JSON.stringify(env) + SUFFIX;
const size = (env) => Buffer.byteLength(text(env), 'utf8');

/** Shrink the data until the file fits its cap: sources to 8 KB, wall and note bodies to 2 KB, then the feed to 100 and 40 events (the projector already keeps it at 200). */
function fit(kind, data, cap) {
  const env = envelope(kind, 'x', 1, data);
  if (size(env) <= cap) return data;
  let d = JSON.parse(JSON.stringify(data));
  const trimStrings = (v, max, keys) => {
    if (Array.isArray(v)) return v.forEach((x) => trimStrings(x, max, keys));
    if (v && typeof v === 'object') {
      for (const k of Object.keys(v)) {
        if (typeof v[k] === 'string' && v[k].length > max && (!keys || keys.includes(k))) v[k] = v[k].slice(0, max) + ' … (full text in file)';
        else trimStrings(v[k], max, keys);
      }
    }
  };
  for (const step of [
    () => trimStrings(d, 8 * 1024, ['source', 'raw']),
    () => trimStrings(d, 2 * 1024, ['where', 'error', 'tried', 'suspect', 'handoff', 'text', 'source', 'raw']),
    () => { if (Array.isArray(d.feed)) d.feed = d.feed.slice(-100); },
    () => { if (Array.isArray(d.feed)) d.feed = d.feed.slice(-40); },
    () => trimStrings(d, 512),
  ]) {
    step();
    if (size(envelope(kind, 'x', 1, d)) <= cap) break;
  }
  return d;
}

/** Write one live file. Returns its rev (the old one when nothing changed). */
export function writeLive(name, kind, id, data, cap) {
  const clean = fit(kind, redact(data), cap);
  const prev = readLive(name);
  if (prev && prev.kind === kind && prev.id === id && deepEqual(prev.data, clean)) return prev.rev;
  const rev = (prev?.rev || 0) + 1;
  atomicWrite(liveFile(name), text(envelope(kind, id, rev, clean)));
  return rev;
}

export const runFileName = (runId) => `run-${safeId(runId)}`;
export const reviewFileName = (runId, key) => `review-${safeId(runId)}-${safeId(key)}`;

/** Heartbeat: revs of everything else, plus what the Monitor and the MCP server stamped. Written last. */
export function writeHeartbeat(revs, stamp = {}) {
  const prev = readLive('heartbeat')?.data || {};
  const data = {
    revs,
    monitor: { alive_at: stamp.monitor_alive_at ?? prev.monitor?.alive_at ?? null },
    mcp: { last_call_at: stamp.mcp_last_call_at ?? prev.mcp?.last_call_at ?? null },
  };
  const clean = redact(data);
  const prevEnv = readLive('heartbeat');
  if (prevEnv && deepEqual(prevEnv.data, clean)) return prevEnv.rev;
  const rev = (prevEnv?.rev || 0) + 1;
  atomicWrite(liveFile('heartbeat'), text(envelope('heartbeat', 'main', rev, clean)));
  return rev;
}

/** Revs currently on disk for every live file except the heartbeat. */
export function currentRevs() {
  const out = {};
  let names = [];
  const dir = roots().live;   // once: roots() reads roots.json, and this loop runs over every live file
  try { names = fs.readdirSync(dir); } catch { /* no live folder yet: nothing projected, so no revs */ }
  for (const f of names.sort()) {
    if (!f.endsWith('.js') || f.startsWith('heartbeat') || f.startsWith('stop-')) continue;
    const rev = revOf(path.join(dir, f));
    if (rev !== null) out[f.slice(0, -3)] = rev;
  }
  return out;
}

/** Stamp the heartbeat without touching the other files (the watcher every 30 s, the MCP server after a call). */
export function stampHeartbeat(stamp) {
  return writeHeartbeat(currentRevs(), stamp);
}
