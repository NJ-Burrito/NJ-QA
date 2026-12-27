// Folders NJ-QA owns, and the one guarded door to them (docs/ARCHITECTURE.md «In-app folder picker and the bridge»).
// The hub never reads or writes a folder itself and never asks the browser for permission: every read and write goes through these
// functions, on the node side, the same ones the MCP tools use. A write is accepted only inside DATA, LOCAL, the tool folder (HOME)
// or a folder the user assigned in the picker (LOCAL/assigned.json); the relative path is checked segment by segment and the real
// path (after symlinks and junctions) must still lie inside the root. Nothing here opens a port.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { roots, defaultData, within } from './paths.mjs';
import { readJson, atomicWrite, nowIso, isDir } from './util.mjs';
import { NjqaError } from './messages.mjs';

const win = process.platform === 'win32';
const lc = (s) => (win ? String(s).toLowerCase() : String(s));
export { within };
export const MARK = '.njqa-data';

/** Folders a chat or a tool must never be handed (security F-02, F-09, F-10): the tool's own code (HOME), LOCAL, DATA (credentials live there),
 *  any ancestor of them (the profile, a drive), the profile's dot folders, AppData, the Startup folders, Windows and Program Files.
 *  -> a short reason, or null when the folder is fine. The temp folder stays allowed (tests, scratch). */
export function sensitiveFolder(p) {
  const abs = realish(path.resolve(String(p || '')));
  const R = roots(), prof = path.resolve(process.env.USERPROFILE || os.homedir());
  const env = (k) => (process.env[k] ? path.resolve(process.env[k]) : null);
  const tmp = realish(os.tmpdir());
  if (path.parse(abs).root.toLowerCase() === abs.toLowerCase()) return 'a whole drive';
  for (const [name, d] of [['the NJ-QA tool folder', R.home], ['the NJ-QA local folder', R.local], ['the NJ-QA data folder', R.data]]) {
    const r = realish(d);
    if (within(r, abs) || within(abs, r)) return name;
  }
  if (within(tmp, abs) && lc(abs) !== lc(tmp)) return null;   // scratch space (and the tests' roots, checked above) is fine
  if (within(abs, prof)) return 'your user profile folder (or a folder above it)';
  const under = [['your .claude folder', path.join(prof, '.claude')], ['your .ssh folder', path.join(prof, '.ssh')], ['your .config folder', path.join(prof, '.config')],
    ['AppData', env('APPDATA')], ['AppData', env('LOCALAPPDATA')], ['a Startup folder', env('APPDATA') && path.join(env('APPDATA'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')],
    ['a Startup folder', env('ProgramData') && path.join(env('ProgramData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')],
    ['Windows', env('SystemRoot')], ['Program Files', env('ProgramFiles')], ['Program Files', env('ProgramFiles(x86)')], ['ProgramData', env('ProgramData')]];
  for (const [name, d] of under) if (d && within(realish(d), abs)) return name;
  return null;
}

// ------------------------------------------------------------------ assigned folders (LOCAL/assigned.json)
const assignedFile = () => path.join(roots().local, 'assigned.json');
export function readAssigned() {
  const j = readJson(assignedFile(), null) || {};
  const folders = {};
  for (const [id, p] of Object.entries(j.folders && typeof j.folders === 'object' ? j.folders : {})) if (/^[a-z][a-z0-9-]{0,30}$/.test(id) && typeof p === 'string' && path.isAbsolute(p)) folders[id] = p;
  return { v: 1, data: typeof j.data === 'string' && path.isAbsolute(j.data) ? j.data : null, folders, updated: j.updated || null };
}
function writeAssigned(a) {
  const out = { v: 1, data: a.data || null, folders: a.folders || {}, updated: nowIso() };
  atomicWrite(assignedFile(), JSON.stringify(out, null, 1) + '\n');
  return out;
}

// ------------------------------------------------------------------ roots and the path guard
/** Root names: data, local, home, assigned:<id>. -> absolute folder */
export function rootDir(name = 'data') {
  const r = roots();
  if (name === 'data') return r.data;
  if (name === 'local') return r.local;
  if (name === 'home') return r.home;
  const m = /^assigned:([a-z][a-z0-9-]{0,30})$/.exec(String(name));
  if (m) { const p = readAssigned().folders[m[1]]; if (p) return p; }
  throw new NjqaError('outside');
}

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;
/** A relative path as clean segments, or a NjqaError('bad_path'). Separators may be / or \; nothing absolute, no .., no stream (:), no device names. */
export function segments(rel) {
  const s = String(rel ?? '');
  if (s.includes('\0') || /^[\\/]/.test(s) || /^[a-z]:/i.test(s)) throw new NjqaError('bad_path', { detail: 'must be relative to the folder' });
  const segs = s.replace(/\\/g, '/').split('/').filter((x) => x !== '');
  for (const g of segs) {
    if (g === '.' || g === '..') throw new NjqaError('bad_path', { detail: `“${g}”` });
    if (/[<>:"|?*\u0000-\u001f]/.test(g) || RESERVED.test(g) || /[. ]$/.test(g) || g.length > 200) throw new NjqaError('bad_path', { detail: `“${g}”` });
  }
  return segs;
}

/** The real path of the deepest part that exists, plus the part that does not yet (so a new file under a junction is judged by where it lands). */
export function realish(p) {
  let cur = path.resolve(p); const tail = [];
  for (;;) {
    try { return path.join(fs.realpathSync.native(cur), ...tail.reverse()); } catch { /* not there yet */ }
    const up = path.dirname(cur);
    if (up === cur) return path.resolve(p);
    tail.push(path.basename(cur)); cur = up;
  }
}

/** rel inside a root -> absolute path. Throws NjqaError('outside' | 'bad_path'). */
function resolveIn(root, rel) {
  const base = rootDir(root);
  const abs = path.join(base, ...segments(rel));
  if (!within(base, abs) || !within(realish(base), realish(abs))) throw new NjqaError('outside');
  return abs;
}

/** The one temp sub-folder a tool may export into (review 20: the whole temp folder held other programs' files). */
export const exportTmpDir = () => path.join(os.tmpdir(), 'njqa-exports');

/** export_decisions `out` may only point into the data folder, an assigned folder or the dedicated export sub-folder of the temp folder (security F-15: it used to
 *  overwrite any path). The real path is compared, so a junction inside cannot lead out. */
export function confineOut(out) {
  if (!out) return null;
  const abs = path.resolve(String(out));
  const ok = [roots().data, exportTmpDir(), ...Object.values(readAssigned().folders || {})].some((b) => within(realish(b), realish(abs)));
  if (!ok) throw Object.assign(new Error('out must be inside the data folder, an assigned folder or the njqa-exports folder of the temp folder'), { code: 'bad_input' });
  return abs;
}

// ------------------------------------------------------------------ guarded file operations (hub and MCP share these)
const PROTECTED = /(^|\/)(desktop\.ini|\.njqa-data)$|\.(lnk|crswap)$/i;
const MAX_READ = 20 * 1024 * 1024;
const etagOf = (text) => crypto.createHash('sha1').update(text).digest('hex').slice(0, 16);

export function fsRead({ root = 'data', rel }) {
  const abs = resolveIn(root, rel);
  let st;
  try { st = fs.statSync(abs); } catch { return { text: null, etag: null, mtime: null }; }
  if (!st.isFile()) return { text: null, etag: null, mtime: null };
  if (st.size > MAX_READ) throw new NjqaError('toobig', { max: '20 MB' });
  const text = fs.readFileSync(abs, 'utf8').replace(/^﻿/, '');
  return { text, etag: etagOf(text), mtime: Math.round(st.mtimeMs) };
}

/** Atomic (tmp + rename). `ifMatch`: the etag the caller read ('none' = the file must not exist); a different file on disk is a 'conflict'. */
export function fsWrite({ root = 'data', rel, text, ifMatch }) {
  const segs = segments(rel);
  if (!segs.length) throw new NjqaError('bad_path', { detail: 'a file name is needed' });
  if (PROTECTED.test(segs.join('/'))) throw new NjqaError('protected');
  const abs = resolveIn(root, rel);
  if (typeof text !== 'string') throw new NjqaError('bad_path', { detail: 'text must be a string' });
  if (Buffer.byteLength(text) > MAX_READ) throw new NjqaError('toobig', { max: '20 MB' });
  if (ifMatch !== undefined && ifMatch !== null) {
    let cur = null; try { cur = etagOf(fs.readFileSync(abs, 'utf8').replace(/^﻿/, '')); } catch { /* none */ }
    if ((ifMatch === 'none' && cur !== null) || (ifMatch !== 'none' && cur !== ifMatch)) throw new NjqaError('conflict');
  }
  atomicWrite(abs, text);
  return { ok: true, etag: etagOf(text), path: abs };
}

/** Read-modify-write of one JSON file, synchronous, so two writers in this process never interleave. fn(obj) edits or returns the new object. */
export function fsUpdateJson({ root = 'data', rel }, fn) {
  const { text } = fsRead({ root, rel });
  let obj = {}; try { obj = text ? JSON.parse(text) : {}; } catch { obj = {}; }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) obj = {};
  const next = fn(obj) || obj;
  return fsWrite({ root, rel, text: JSON.stringify(next, null, 2) + '\n' });
}

export function fsList({ root = 'data', rel = '' }) {
  const abs = resolveIn(root, rel);
  let ents = [];
  try { ents = fs.readdirSync(abs, { withFileTypes: true }); } catch { return []; }
  return ents.filter((e) => !/\.(crswap|tmp)$/.test(e.name)).map((e) => {
    let st = null; try { st = fs.statSync(path.join(abs, e.name)); } catch { /* gone */ }
    return { name: e.name, kind: e.isDirectory() ? 'dir' : 'file', size: st && st.isFile() ? st.size : null, mtime: st ? Math.round(st.mtimeMs) : null };
  }).sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'dir' ? -1 : 1));
}

export function fsMkdir({ root = 'data', rel }) {
  const abs = resolveIn(root, rel);
  fs.mkdirSync(abs, { recursive: true });
  return { ok: true, path: abs };
}

// ------------------------------------------------------------------ the data folder: what it is, which folder counts, assigning one
const exists = (p) => { try { fs.accessSync(p); return true; } catch { return false; } };
const has = (dir, name, kind) => { try { const s = fs.statSync(path.join(dir, name)); return kind === 'dir' ? s.isDirectory() : s.isFile(); } catch { return false; } };
const INSIDE = ['credentials', 'decisions', 'runs', 'state', 'backup', 'evidence', 'exports', 'updates'];
const writable = (dir) => { try { fs.accessSync(dir, fs.constants.W_OK); return true; } catch { return false; } };

/** The NJ-QA tool folder (VERSION + hub\) or its shipped-defaults folder (settings.json + credentials\): the commonest wrong pick. */
function isToolFolder(dir) {
  return (has(dir, 'VERSION', 'file') && has(dir, 'hub', 'dir')) || (has(dir, 'settings.json', 'file') && has(dir, 'credentials', 'dir'));
}

export function dataState() {
  const d = roots().data;
  const ex = isDir(d);
  return { path: d, default_path: defaultData(), assigned: !!readAssigned().data, env_override: !!process.env.NJQA_DATA, exists: ex, marked: ex && has(d, MARK, 'file'), writable: ex && writable(d), connected: ex && writable(d) };
}

/** Is this the data folder? -> { ok, path, mark? } or { ok:false, code, name } — `code` is a key of messages.mjs. Writes nothing. */
export function verifyData(picked) {
  const p = path.resolve(String(picked || ''));
  const name = path.basename(p) || p;
  if (!isDir(p)) return { ok: false, code: exists(p) ? 'notfolder' : 'missing', name };
  if (has(p, MARK, 'file')) return writable(p) ? { ok: true, path: p } : { ok: false, code: 'no-access', name };
  if (lc(name) === lc(path.basename(defaultData()))) return writable(p) ? { ok: true, path: p, mark: true } : { ok: false, code: 'no-access', name };
  const child = path.join(p, path.basename(defaultData()));
  if (has(child, MARK, 'file') && writable(child)) return { ok: true, path: child };
  if (isToolFolder(p)) return { ok: false, code: 'tool-folder', name };
  if (INSIDE.includes(lc(name))) return { ok: false, code: 'inside-data', name };
  return { ok: false, code: 'not-data-folder', name };
}

/** Make `picked` the data folder (no grant, no prompt). The marker is written when the folder is named NJ-QA-data. -> dataState() plus { changed, marked } */
export function assignData(picked) {
  const v = verifyData(picked);
  if (!v.ok) throw new NjqaError(v.code, { name: v.name, path: defaultData() });
  let marked = false;
  if (v.mark) { fs.writeFileSync(path.join(v.path, MARK), 'NJ-QA data folder\r\n'); marked = true; }
  const before = roots().data;
  const a = readAssigned();
  if (lc(path.resolve(a.data || '')) !== lc(v.path) && !process.env.NJQA_DATA) writeAssigned({ ...a, data: lc(v.path) === lc(defaultData()) ? null : v.path });
  return { ...dataState(), changed: lc(before) !== lc(roots().data), marked, picked: path.resolve(picked) };
}

/** Assign a named folder (e.g. the updates folder the hub watches). The folder must exist; it may be read-only. */
const ASSIGNABLE = ['updates'];
export function assignFolder(id, picked) {
  if (!/^[a-z][a-z0-9-]{0,30}$/.test(id) || !ASSIGNABLE.includes(id)) throw new NjqaError('bad_path', { detail: 'folder id' });   // named ids only (security F-02)
  const p = path.resolve(String(picked || ''));
  if (!isDir(p)) throw new NjqaError(exists(p) ? 'notfolder' : 'missing', { name: path.basename(p) || p });
  const bad = sensitiveFolder(p);
  if (bad) throw new NjqaError('wb_bad', { detail: bad });
  const a = readAssigned();
  writeAssigned({ ...a, folders: { ...a.folders, [id]: p } });
  return { id, path: p };
}
export function unassignFolder(id) {
  const a = readAssigned(); delete a.folders[id]; writeAssigned(a); return { id, path: null };
}
