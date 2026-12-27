// The three roots of the hub (docs/ARCHITECTURE.md section 1). Nothing here holds an absolute user path:
// HOME comes from this file's own location, LOCAL and DATA from the environment.
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ROOTS, homeFromEnv } from './roots.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

/** The data folder the user assigned in the hub's folder picker (LOCAL/assigned.json, mcp/lib/folders.mjs); null when none. */
function assignedData(local) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(local, 'assigned.json'), 'utf8').replace(/^﻿/, ''));
    return typeof j.data === 'string' && j.data && path.isAbsolute(j.data) ? j.data : null;
  } catch { return null; }
}
export const defaultData = () => path.resolve(path.join(process.env.USERPROFILE || os.homedir(), ROOTS.data));

export function roots() {
  const home = homeFromEnv(path.join(here, '..', '..'));
  const local = path.resolve(process.env.NJQA_LOCAL || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), ROOTS.local));
  const data = path.resolve(process.env.NJQA_DATA || assignedData(local) || defaultData());
  return { home, local, data, live: path.join(local, 'live'), runs: path.join(data, 'runs'), decisions: path.join(data, 'decisions') };
}

/** A directory as a file: URL that ends in a slash (the hub appends file names to it). */
export function dirUrl(dir) {
  const u = pathToFileURL(path.resolve(dir)).href;
  return u.endsWith('/') ? u : u + '/';
}

export function fileUrl(file) {
  return pathToFileURL(path.resolve(file)).href;
}

/** Ids end up in file names; the hub reads them back from the same string. An id that is empty, ".", "..", or starts with a dot
 *  would walk out of the folder it is joined to (security F-04): refused, never "cleaned". */
export function safeId(id) {
  const s = String(id ?? '').replace(/[^A-Za-z0-9._-]/g, '_');
  if (!s || s.startsWith('.') || s.length > 200) { const e = new Error(`invalid id: ${JSON.stringify(String(id ?? '').slice(0, 40))}`); e.code = 'bad_path'; throw e; }
  return s;
}

/** Is `p` the folder `base` or under it, by the text of the path? The one containment test (F-04, F-15): case-folded on Windows only, where the
 *  file system is. `/a/b` is not inside `/a/bc`. Callers that follow links also test the real paths (folders.mjs `realish`). */
export const within = (base, p) => {
  const lc = (s) => (process.platform === 'win32' ? s.toLowerCase() : s);
  const b = lc(path.resolve(base)), q = lc(path.resolve(p));
  return q === b || q.startsWith(b.endsWith(path.sep) ? b : b + path.sep);
};

/** The joined path must stay inside `base` (a second line of defence behind safeId). */
export function joinInside(base, ...parts) {
  const q = path.resolve(base, ...parts);
  if (!within(base, q)) { const e = new Error('path leaves its folder'); e.code = 'bad_path'; throw e; }
  return q;
}

export const CONTRACT_VERSION = 1;
