// The product line's names (roots.json at HOME). Dev 2.0 uses its own names so it runs beside a live 1.0 install without touching it;
// a release package carries the 1.0 names so an in-place update keeps every path (docs/2.0/03-ARCHITECTURE.md section 6).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const RELEASE = Object.freeze({ v: 1, channel: 'release', id: 'njqa', data: 'NJ-QA-data', local: 'NJ-QA', proto: 'njqa', agentPrefix: 'nj-qa', skill: 'nj-qa', shortcut: 'NJ-QA' });
export const SELF_HOME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** roots.json of a tool folder; a folder without one is a 1.0.x install, i.e. the release names. */
export function readRoots(home = SELF_HOME) {
  try { return { ...RELEASE, ...JSON.parse(fs.readFileSync(path.join(home, 'roots.json'), 'utf8').replace(/^﻿/, '')) }; }
  catch { return { ...RELEASE }; }
}
export const ROOTS = readRoots();

// ---------------------------------------------------------------- what ships: one list, for tools/pack.ps1 and the hub's export alike (tools/export-version.mjs --stage)
// Lives here, not in tools/export-version.mjs, so the first-run icon walk (mcp/lib/firstrun.mjs) does not import a tool script.
const SKIP_DIR = new Set(['node_modules', '.git', '.dev', '__pycache__', '.cache', 'fonts', '.agent-ops']);   // fonts: a local font folder is never packed (an install may hold a private copy); the OFL fonts ship from nj-font/
const DATA_DIRS = [RELEASE.data, ROOTS.data, 'NJ-QA-2-data'];   // the data folder of either product line, wherever a copy of it ends up (roots-literal-ok)
const SKIP_TOP_DIR = new Set(['dist', 'state', 'live', 'logs', ...DATA_DIRS, 'runs', 'QA Engineer']);   // QA Engineer: the QA knowledge base, git-ignored and never packed
const SKIP_PATH = new Set(['hub/test/out', 'hub/dev/demo-assets', 'hub/dev/demo-checks', 'docs/assets/src', 'brand/logo/_concepts', 'brand/characters/_previous', 'engine/reports', 'engine/selftest/.gen2']);   // .gen2: the generator selftest's scratch output (holds default passwords by design)
const RUN_FOLDER = /^(\d{4}-\d{2}-\d{2}|[A-Z][A-Z0-9]*-\d+)(-.+)?$/;   // a run folder a session left at the tool root: a date or a ticket key, with or without a suffix
/** Files that hold the owner's own secrets or personal state: skipped when staging, and a finding in the secret scan wherever they turn up. */
export const SECRET_FILE = [/^jira\.json$/i, /\.local\.json$/i, /^\.njqa-data$/i];
const SKIP_FILE = [...SECRET_FILE, /^\.git$/i, /^NJ-QA\.exe$/i, /^NJ-QA\..+\.exe$/i,   // .git: in a git worktree it is a file naming this machine's repo
 /^install-id$/i, /^handoff(-.*)?\.md$/i, /^demo-.*\.py$/i, /^HUB-REWORK-BRIEF\.md$/i,/^MANIFEST\.sha256$/i, /\.crswap$/i, /\.tmp$/i, /\.pyc$/i, /\.log$/i, /\.lnk$/i];
// brand/folder-icons/.cache/<VERSION>/ holds the per-version copies the folder icons point at (mcp/lib/firstrun.mjs): generated, never shipped (`.cache` is in SKIP_DIR),
// so a desktop.ini that leaves this machine (export, pack) is made plain again: IconResource=..\brand\folder-icons\.cache\2.0.22\x.ico -> ..\brand\folder-icons\x.ico
export const ICON_CACHE = '.cache';
/** desktop.ini bytes -> the same bytes with the per-version icon path made plain (the same Buffer when there is nothing to change). */
export function plainIconIni(buf) {
  const u16 = buf[0] === 0xff && buf[1] === 0xfe, t = u16 ? buf.subarray(2).toString('utf16le') : buf.toString('latin1');
  const n = t.replace(/^(IconResource=[^\r\n]*?)\.cache[\\/][^\\/,\r\n]+[\\/]/gm, '$1');
  return n === t ? buf : u16 ? Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(n, 'utf16le')]) : Buffer.from(n, 'latin1');
}
export function skipped(rel, isDir) {
  const parts = rel.split('/'), name = parts[parts.length - 1];
  if (isDir) return SKIP_DIR.has(name) || (parts.length === 1 && (SKIP_TOP_DIR.has(name) || RUN_FOLDER.test(name))) || SKIP_PATH.has(rel);
  return SKIP_FILE.some((r) => r.test(name));
}

const PROGRAM = /\.(exe|dll|msi|scr|com)$/i;   // no program file of ANY name ships: setup compiles NJ-QA.exe on each machine
/** True when an entry of a finished package (NJ-QA/<path>) holds something that must not ship: what `skipped` leaves out, at any depth for the folders of
 *  local state, plus any program file. MANIFEST.sha256 is written after staging, so it is the one skipped name that belongs in the package. */
export function isLeak(entry) {
  const parts = String(entry).replace(/\\/g, '/').split('/');
  if (parts[0] === 'NJ-QA') parts.shift();
  const file = parts.pop() ?? '';
  if (parts.some((d, i) => skipped(parts.slice(0, i + 1).join('/'), true) || DATA_DIRS.includes(d) || ['dist', 'state', 'live', 'logs'].includes(d))) return true;
  return (file !== 'MANIFEST.sha256' && skipped([...parts, file].join('/'), false)) || PROGRAM.test(file);
}
/** The data folders of both product lines: never inside a package, and a finding when a name like it turns up in a scanned tree. */
export const DATA_FOLDER_NAMES = DATA_DIRS;

let userScope;
/** NJQA_HOME as set for the whole Windows account (HKCU\Environment), read once; null elsewhere or when unset. */
export function userScopeHome() {
  if (userScope !== undefined) return userScope;
  userScope = null;
  if (process.platform === 'win32') {
    try {
      const r = spawnSync('reg', ['query', 'HKCU\\Environment', '/v', 'NJQA_HOME'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
      const m = /NJQA_HOME\s+REG_(?:EXPAND_)?SZ\s+(.+)/.exec(r.stdout || '');
      if (m) userScope = path.resolve(m[1].trim().replace(/%([^%]+)%/g, (_, k) => process.env[k] || ''));
    } catch { /* no reg.exe: treat as unset */ }
  }
  return userScope;
}

/** HOME. An NJQA_HOME that is the account-wide variable another product line set (1.0 sets it for the whole account) never redirects
 *  this copy to that install's files. Any other NJQA_HOME (a test's temp folder, a launcher's explicit value) is honoured as given. */
export function homeFromEnv(self = SELF_HOME, env = process.env, scope = userScopeHome) {
  const h = env.NJQA_HOME ? path.resolve(env.NJQA_HOME) : '';
  if (!h) return path.resolve(self);
  if (h === path.resolve(self)) return h;   // the bridge's children name their own folder; roots() runs this per call
  if (readRoots(h).id === readRoots(self).id) return h;
  const inherited = typeof scope === 'function' ? scope() : scope;   // reg.exe, only for a foreign line's folder
  return inherited && inherited.toLowerCase() === h.toLowerCase() ? path.resolve(self) : h;
}
