// Workbench W-P2: the folders the owner added, and the only reads and writes the Explorer and the editor may do (docs/2.0/04-WORKBENCH.md).
// The list lives in DATA/settings.local.json under "workbench". A path goes through the same guard NJ-QA's own folders use
// (segments(): no .., no absolute, no device names; then the real path after junctions and symlinks must still lie inside the folder).
// The tool never reads or writes the Claude sign-in files (.credentials.json, .claude.json): they hold tokens.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { NjqaError } from './messages.mjs';
import { fsUpdateJson, within, realish, segments, sensitiveFolder } from './folders.mjs';
import { readSettings } from './userdata.mjs';
import { DATA_FILE } from './data-files.mjs';
import { atomicWrite, isDir, sendToRecycleBinAsync, revealInExplorer } from './util.mjs';

const SETTINGS = DATA_FILE.settings;
const MAX_READ = 2 * 1024 * 1024, MAX_WRITE = 5 * 1024 * 1024, MAX_LIST = 2000;
const SECRET = /^(\.credentials\.json|\.claude\.json|settings\.local\.json|jira\.json|signing\.key)$/i;   // F-09: sign-in files and NJ-QA's own secret stores

export const wbSettings = () => { const w = readSettings().workbench; return w && typeof w === 'object' ? w : {}; };
/** fn(workbench object) -> the new one (or mutate it); the rest of settings.local.json is untouched. */
export function setWb(fn) {
  let out;
  fsUpdateJson({ rel: SETTINGS }, (o) => { const w = { ...(o.workbench && typeof o.workbench === 'object' ? o.workbench : {}) }; out = fn(w) || w; o.workbench = out; return o; });
  return out;
}

// ------------------------------------------------------------------ the added folders
export function foldersGet() {
  return (Array.isArray(wbSettings().folders) ? wbSettings().folders : []).filter((f) => f && typeof f.path === 'string')
    .map((f) => ({ id: f.id, name: f.name || path.basename(f.path) || f.path, path: f.path, exists: isDir(f.path) }));
}
const folderOf = (id) => {
  const f = foldersGet().find((x) => x.id === String(id));
  if (!f) throw new NjqaError('wb_folder', { detail: String(id) });
  return f;
};

export function folderAdd({ path: p, name }) {
  const abs = path.resolve(String(p || ''));
  if (!p || !path.isAbsolute(String(p))) throw new NjqaError('relative');
  if (!isDir(abs)) throw new NjqaError('missing', { name: path.basename(abs) || abs });
  if (path.parse(abs).root.toLowerCase() === abs.toLowerCase() || path.dirname(abs) === abs) throw new NjqaError('wb_bad', { detail: 'a whole drive cannot be added; add a folder' });
  const bad = sensitiveFolder(abs);   // security F-09/F-10: not the tool's code, LOCAL, DATA (credentials), the profile or its dot folders, AppData, Startup, Windows
  if (bad) throw new NjqaError('wb_bad', { detail: bad });
  const have = foldersGet().find((f) => f.path.toLowerCase() === abs.toLowerCase());
  if (have) return { ok: true, folder: have, already: true, folders: foldersGet() };
  const id = 'f' + crypto.randomBytes(3).toString('hex');
  setWb((w) => { w.folders = [...(Array.isArray(w.folders) ? w.folders : []), { id, path: abs, name: String(name || path.basename(abs) || abs).slice(0, 60) }]; });
  return { ok: true, folder: foldersGet().find((f) => f.id === id), folders: foldersGet() };
}

/** Removing a folder only forgets it; nothing on disk is touched. */
export function folderRemove({ id }) {
  folderOf(id);
  setWb((w) => { w.folders = (w.folders || []).filter((f) => f.id !== String(id)); });
  return { ok: true, folders: foldersGet() };
}

// ------------------------------------------------------------------ the guard
/** folder id + relative path -> absolute path inside the folder, or NjqaError('outside' | 'bad_path' | 'wb_folder' | 'wb_secret'). */
export function resolveWb(id, rel = '') {
  const f = folderOf(id);
  const segs = segments(rel);
  if (segs.length && SECRET.test(segs[segs.length - 1])) throw new NjqaError('wb_secret');
  const abs = path.join(f.path, ...segs);
  if (!within(f.path, abs) || !within(realish(f.path), realish(abs))) throw new NjqaError('outside');
  return { f, abs, segs };
}

/** An absolute path (what Claude's tools carry) -> { folder, rel } when it lies inside an added folder (real path too), else null. */
export function locate(abs) {
  const a = path.resolve(String(abs || ''));
  for (const f of foldersGet()) {
    if (within(f.path, a) && within(realish(f.path), realish(a))) return { folder: f, rel: path.relative(f.path, a).split(path.sep).join('/'), abs: a };
  }
  return null;
}

// ------------------------------------------------------------------ list, read, write
export function fsListWb({ folder, rel = '' }) {
  const { abs } = resolveWb(folder, rel);
  let ents;
  try { ents = fs.readdirSync(abs, { withFileTypes: true }); } catch { throw new NjqaError('notfolder', { name: path.basename(abs) }); }
  const entries = ents.filter((e) => !SECRET.test(e.name)).map((e) => {
    let size = 0; try { if (e.isFile()) size = fs.statSync(path.join(abs, e.name)).size; } catch { /* gone */ }
    return { name: e.name, dir: e.isDirectory(), size };
  }).sort((x, y) => (x.dir === y.dir ? x.name.localeCompare(y.name, undefined, { sensitivity: 'base' }) : x.dir ? -1 : 1));
  return { folder, rel, entries: entries.slice(0, MAX_LIST), truncated: entries.length > MAX_LIST };
}

const etagOf = (buf) => crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16);

export function fsReadWb({ folder, rel }) {
  const { abs } = resolveWb(folder, rel);
  let st; try { st = fs.statSync(abs); } catch { throw new NjqaError('wb_unknown', { detail: rel }); }
  if (!st.isFile()) throw new NjqaError('badfile', { types: 'a text file' });
  if (st.size > MAX_READ) throw new NjqaError('toobig', { max: '2 MB' });
  const buf = fs.readFileSync(abs);
  if (buf.subarray(0, 8192).includes(0)) throw new NjqaError('wb_binary');
  return { folder, rel, text: buf.toString('utf8').replace(/^﻿/, ''), etag: etagOf(buf), mtime: Math.round(st.mtimeMs), size: st.size };
}

/** Save a text file inside an added folder. `etag` (from the read) makes a save refuse when the file changed since: Claude may have edited it. */
export function fsWriteWb({ folder, rel, text, etag }) {
  const { abs, segs } = resolveWb(folder, rel);
  if (!segs.length) throw new NjqaError('bad_path', { detail: 'a file name is needed' });
  if (typeof text !== 'string') throw new NjqaError('bad_path', { detail: 'text must be a string' });
  if (Buffer.byteLength(text) > MAX_WRITE) throw new NjqaError('toobig', { max: '5 MB' });
  if (!isDir(path.dirname(abs))) throw new NjqaError('notfolder', { name: path.basename(path.dirname(abs)) });
  if (etag) { let cur = null; try { cur = etagOf(fs.readFileSync(abs)); } catch { /* new file */ } if (cur && cur !== etag) throw new NjqaError('conflict'); }
  atomicWrite(abs, text);
  const st = fs.statSync(abs);
  return { ok: true, folder, rel, etag: etagOf(fs.readFileSync(abs)), mtime: Math.round(st.mtimeMs), size: st.size };
}

// ------------------------------------------------------------------ the Explorer's own changes: new, rename, delete, reveal, find
// Same guard as read and write (resolveWb): nothing outside an added folder, never the sign-in files. A delete goes to the Recycle Bin.
const SKIP_DIR = new Set(['node_modules', '.git', '.hg', '.svn', '__pycache__', '.venv', '.next', 'dist', 'build', 'target']);
const nameOk = (rel) => { if (!String(rel || '').replace(/[\\/]+/g, '')) throw new NjqaError('bad_path', { detail: 'a name is needed' }); };
const exists = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };

/** New file (empty) or folder at folder + rel; missing parent folders are made (inside the folder only). */
export function fsCreateWb({ folder, rel, dir = false }) {
  nameOk(rel);
  const { abs, segs } = resolveWb(folder, rel);
  if (!segs.length) throw new NjqaError('bad_path', { detail: 'a name is needed' });
  if (exists(abs)) throw new NjqaError('wb_exists', { detail: segs.join('/') });
  if (dir) fs.mkdirSync(abs, { recursive: true });
  else { fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, '', { flag: 'wx' }); }
  return { ok: true, folder, rel: segs.join('/'), dir: !!dir };
}

/** Rename or move inside the same added folder. `to` is the new relative path. Refuses an existing target and the folder root. */
export function fsRenameWb({ folder, rel, to }) {
  nameOk(rel); nameOk(to);
  const a = resolveWb(folder, rel), b = resolveWb(folder, to);
  if (!a.segs.length || !b.segs.length) throw new NjqaError('bad_path', { detail: 'a name is needed' });
  if (!exists(a.abs)) throw new NjqaError('wb_unknown', { detail: a.segs.join('/') });
  const same = a.abs.toLowerCase() === b.abs.toLowerCase();
  if (!same && exists(b.abs)) throw new NjqaError('wb_exists', { detail: b.segs.join('/') });
  if (!same && within(a.abs, b.abs)) throw new NjqaError('wb_bad', { detail: 'a folder cannot move into itself' });
  fs.mkdirSync(path.dirname(b.abs), { recursive: true });
  fs.renameSync(a.abs, b.abs);
  return { ok: true, folder, rel: a.segs.join('/'), to: b.segs.join('/') };
}

async function recycleAny(p) {
  if (process.env.NJQA_RECYCLE_DRYRUN) { fs.renameSync(p, p + '.recycled'); return; }   // tests: no Recycle Bin traffic
  const m = isDir(p) ? 'DeleteDirectory' : 'DeleteFile';
  const r = await sendToRecycleBinAsync(p, m);   // off the bridge's thread
  if (r.status !== 0 || exists(p)) throw new NjqaError('wb_bad', { detail: 'could not move it to the Recycle Bin: ' + String(r.stderr || r.error || '').slice(0, 160) });
}
/** Delete = the Recycle Bin, never a permanent delete. The added folder itself cannot be deleted here (forget it instead). */
export function fsDeleteWb({ folder, rel }) {
  nameOk(rel);
  const { abs, segs } = resolveWb(folder, rel);
  if (!segs.length) throw new NjqaError('bad_path', { detail: 'the folder itself cannot be deleted here' });
  if (!exists(abs)) throw new NjqaError('wb_unknown', { detail: segs.join('/') });
  return recycleAny(abs).then(() => ({ ok: true, folder, rel: segs.join('/'), recycled: true }));   // refusals above still throw at once
}

/** Windows Explorer on the file (selected) or the folder. Not run in tests (NJQA_NO_SHELL_NOTIFY). */
export function fsRevealWb({ folder, rel = '' }) {
  const { abs } = resolveWb(folder, rel);
  if (!exists(abs)) throw new NjqaError('wb_unknown', { detail: rel });
  revealInExplorer(abs, isDir(abs));
  return { ok: true, path: abs };
}

function* walkFiles(base, rel, state) {
  let ents; try { ents = fs.readdirSync(path.join(base, rel), { withFileTypes: true }); } catch { return; }
  ents.sort((x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: 'base' }));
  for (const e of ents) {
    if (state.n >= state.max) return;
    if (SECRET.test(e.name)) continue;
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) { if (!SKIP_DIR.has(e.name) && !e.isSymbolicLink()) yield* walkFiles(base, r, state); }
    else if (e.isFile()) { state.n++; yield r; }
  }
}
const pickFolders = (folder) => (folder ? [folderOf(folder)] : foldersGet().filter((f) => f.exists));

/** Every file of the added folders (for Quick Open): [{ folder, name (folder name), rel }], at most 5000. */
export function fsFilesWb({ folder } = {}) {
  const out = []; const state = { n: 0, max: 5000 };
  for (const f of pickFolders(folder)) for (const rel of walkFiles(f.path, '', state)) out.push({ folder: f.id, name: f.name, rel });
  return { files: out, truncated: state.n >= state.max };
}

/** Find in files: plain text or a regular expression over the text files of the added folders (skips node_modules, .git, binaries, files over 1 MB). */
export function fsSearchWb({ query, folder, matchCase = false, regex = false, max = 500 } = {}) {
  const q = String(query ?? '');
  if (!q) return { query: q, matches: [], files: 0, truncated: false };
  if (q.length > 300) throw new NjqaError('wb_bad', { detail: 'the search text is too long' });
  let re;
  try { re = new RegExp(regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), matchCase ? 'g' : 'gi'); } catch (e) { throw new NjqaError('wb_bad', { detail: 'not a valid pattern: ' + String(e.message).slice(0, 80) }); }
  const limit = Math.max(1, Math.min(2000, +max || 500)), t0 = Date.now(), matches = []; let files = 0, truncated = false;
  const state = { n: 0, max: 20000 };
  outer: for (const f of pickFolders(folder)) {
    for (const rel of walkFiles(f.path, '', state)) {
      if (Date.now() - t0 > 4000) { truncated = true; break outer; }
      let st, buf; const abs = path.join(f.path, ...rel.split('/'));
      try { st = fs.statSync(abs); if (st.size > 1024 * 1024 || st.size === 0) continue; buf = fs.readFileSync(abs); } catch { continue; }
      if (buf.subarray(0, 8192).includes(0)) continue;
      const lines = buf.toString('utf8').split(/\r?\n/); let hit = false;
      for (let i = 0; i < lines.length; i++) {
        re.lastIndex = 0; const m = re.exec(lines[i]);
        if (!m || !m[0]) continue;
        hit = true;
        const cut = lines[i].length > 240 ? Math.max(0, m.index - 60) : 0;
        matches.push({ folder: f.id, name: f.name, rel, line: i + 1, col: m.index + 1, len: m[0].length, text: cut || lines[i].length > 240 ? lines[i].slice(cut, cut + 240) : lines[i], cut });
        if (matches.length >= limit) { truncated = true; files++; break outer; }
      }
      if (hit) files++;
    }
  }
  return { query: q, matches, files, truncated };
}
