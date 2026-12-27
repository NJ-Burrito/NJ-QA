// First run of this folder copy for this version (setup and NJ-QA.exe both call `node mcp/cli.mjs first-run` / `launch`).
// Folder identity: HOME/install-id (a GUID, never packed). Marker: DATA/state/first-run.json
//   { "<install-id>": { "_home": "<folder>", "1.0.0": { "at": "...", "steps": ["defaults.js", "folder-icons", ...] } } }
// A pair (install-id, version) with no record runs every step once and is recorded. A recorded pair runs a step again only when that
// step's own check fails (a desktop.ini gone, defaults.js stale). A folder copied elsewhere (the marker knows its id under another path)
// gets a new install-id, so the copy runs once too. Another version records under its own key and never touches this one.
import { ROOTS, skipped, ICON_CACHE } from './roots.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { roots } from './paths.mjs';
import { readJson, atomicWrite, nowIso, shellNotifyOn, repaintShell, samePath as same } from './util.mjs';
import { migrate } from './migrate.mjs';
import { toolVersion } from './version.mjs';

const win = process.platform === 'win32';
const readText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };

export const markerFile = (data = roots().data) => path.join(data, 'state', 'first-run.json');

function readId(home) { const t = (readText(path.join(home, 'install-id')) || '').trim(); return /^[0-9a-f-]{36}$/i.test(t) ? t : null; }
function newId(home) { const id = randomUUID(); fs.writeFileSync(path.join(home, 'install-id'), id + '\r\n'); return id; }

/** This folder's install-id; a new one when there is none or the marker holds this id for a different folder (a copy). */
export function installId(home = roots().home, marker = readJson(markerFile(), {}) || {}) {
  const id = readId(home);
  if (!id) return newId(home);
  const known = marker[id] && marker[id]._home;
  return known && !same(known, home) ? newId(home) : id;
}

// ------------------------------------------------------------------ defaults.js (file:// cannot load JSON; Settings loads this script)
function defaultsJsText(home) {
  const j = readJson(path.join(home, 'defaults', 'credentials', 'defaults.json'), null);
  return j ? `window.__NJQA_CREDS_DEFAULTS(${JSON.stringify(j)});\n` : null;
}
export function writeDefaultsJs(home = roots().home) {
  const t = defaultsJsText(home); if (t === null) return false;
  const p = path.join(home, 'defaults', 'credentials', 'defaults.js');
  if (readText(p) !== t) atomicWrite(p, t);
  return true;
}
const defaultsJsOk = (home) => { const t = defaultsJsText(home); return t === null || readText(path.join(home, 'defaults', 'credentials', 'defaults.js')) === t; };

// ------------------------------------------------------------------ folder icons (brand/folder-icons/manifest.json)
// manifest: { "folders": { ".": "nj-qa.ico", "hub": "hub.ico", "*": "folder.ico" }, "sub": { "test": "tests" } } (a bare map works too).
// "." (or "root") is the tool folder itself, "*" (or the key "other" names) any other top-level folder. Every folder the export ships below a top-level folder
// (roots.mjs `skipped`, the export's rule: no node_modules, .git, .dev, test output, run folders) wears its top-level folder's icon, or the
// icon of its role when its name is in "sub" (hub/test -> tests). IconResource is relative, so the copy on another machine resolves it.
// Explorer keeps a folder's icon in a cache keyed by the icon FILE'S PATH: a new .ico under the same name keeps showing the old picture after an
// update (the updater never overwrites desktop.ini, and the text was the same in every version). So the ini points at a per-version copy,
// brand/folder-icons/.cache/<VERSION>/<name>.ico: a new version = a new path = Explorer reads the new file. `.cache` is never packed or exported
// (roots.mjs `skipped`; the shipped desktop.ini files are made plain again by roots.mjs `plainIconIni`) and a later version removes the old copies.
// shortcut: the key is VERSION, so a repack of the same version with different icons keeps the cached picture; bump VERSION when icons change.
const SAFE_TAG = /^[0-9A-Za-z][0-9A-Za-z._-]*$/;
const iconTag = (home) => { const v = toolVersion(home); return SAFE_TAG.test(v) ? v : null; };
export const versioned = (home, base) => { const t = iconTag(home); return t ? path.join(path.dirname(base), ICON_CACHE, t, path.basename(base)) : base; };
/** Puts this version's copy of every brand/folder-icons/*.ico in place (a missing or older copy is replaced). -> the number of copies that failed */
function ensureIconCopies(home = roots().home) {
  const dir = path.join(home, 'brand', 'folder-icons'), tag = iconTag(home);
  if (!tag || !fs.existsSync(dir)) return 0;
  const mine = path.join(dir, ICON_CACHE, tag);
  let failed = 0;
  try { fs.mkdirSync(mine, { recursive: true }); } catch { return 1; }
  for (const f of fs.readdirSync(dir)) {
    if (!/\.ico$/i.test(f)) continue;
    const src = path.join(dir, f), dst = path.join(mine, f);
    try { const a = fs.statSync(src), b = fs.existsSync(dst) ? fs.statSync(dst) : null; if (!b || b.size !== a.size || b.mtimeMs < a.mtimeMs) fs.copyFileSync(src, dst); } catch { failed++; }
  }
  return failed;
}
/** Removes the copies of every version but this one (all of them with keep = null: a reset to the Windows default). Generated files only: .ico copies, then the emptied folders. */
function dropIconCopies(home = roots().home, keep = iconTag(home)) {
  const cache = path.join(home, 'brand', 'folder-icons', ICON_CACHE);
  let list = []; try { list = fs.readdirSync(cache, { withFileTypes: true }); } catch { return; }
  for (const e of list) {
    if (!e.isDirectory() || e.name === keep) continue;
    const d = path.join(cache, e.name);
    try { for (const f of fs.readdirSync(d)) if (/\.ico$/i.test(f)) fs.rmSync(path.join(d, f), { force: true }); fs.rmdirSync(d); } catch { /* something else lives there: left */ }
  }
  if (keep === null) { try { fs.rmdirSync(cache); } catch { /* not empty */ } }
}
export const OWNER = 'Owner=njqa';   // the line our desktop.ini files carry; --remove finds them by it
export function iconPlan(home) {
  const dir = path.join(home, 'brand', 'folder-icons');
  const m = readJson(path.join(dir, 'manifest.json'), null);
  if (!m) return null;
  const map = m.folders && typeof m.folders === 'object' ? m.folders : m;
  const sub = m.sub && typeof m.sub === 'object' ? m.sub : {};
  // a value is the .ico name or the designer's { icon: "x.ico", ... }; `root` names the key of the tool folder itself
  const ico = (name) => { let f = map[name]; if (f && typeof f === 'object') f = f.icon; return typeof f === 'string' && fs.existsSync(path.join(dir, f)) ? versioned(home, path.join(dir, f)) : null; };
  const out = [];
  const rootIco = ico('.') || (typeof m.root === 'string' && ico(m.root)) || ico('root');
  if (rootIco) out.push({ dir: home, ico: rootIco, base: path.join(dir, path.basename(rootIco)) });
  const walk = (abs, rel, inherited) => {
    let list; try { list = fs.readdirSync(abs, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const r = `${rel}/${e.name}`;
      if (!e.isDirectory() || skipped(r, true)) continue;
      const role = sub[e.name.toLowerCase()];
      const i = (typeof role === 'string' && ico(role)) || inherited;
      out.push({ dir: path.join(abs, e.name), ico: i, base: path.join(dir, path.basename(i)) });
      // below a fixtures folder is test data compared file for file (docs/contract/fixtures/expected): a desktop.ini there breaks it
      if (e.name.toLowerCase() !== 'fixtures') walk(path.join(abs, e.name), r, i);
    }
  };
  for (const e of fs.readdirSync(home, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name === 'node_modules' || (e.name.startsWith('.') && !map[e.name])) continue;
    const i = ico(e.name) || ico('*') || (typeof m.other === 'string' && ico(m.other));   // "other": the key whose icon an unlisted top folder wears
    if (!i) continue;
    out.push({ dir: path.join(home, e.name), ico: i, base: path.join(dir, path.basename(i)) });
    if (!skipped(e.name, true)) walk(path.join(home, e.name), e.name, i);   // owner-only top folders (.dev, dist, runs): their own icon, nothing deeper
  }
  return out;
}
export const iniText = (dir, ico) => `[.ShellClassInfo]\r\nIconResource=${path.relative(dir, ico)},0\r\n[NJ-QA]\r\n${OWNER}\r\n`;
const iniBytes = (t) => (/^[\x00-\x7f]*$/.test(t) ? Buffer.from(t, 'latin1') : Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(t, 'utf16le')]));
const readIni = (f) => { try { const b = fs.readFileSync(f); return b[0] === 0xff && b[1] === 0xfe ? b.subarray(2).toString('utf16le') : b.toString('latin1'); } catch { return null; } };
const attrib = (...a) => { if (win) spawnSync('attrib', a, { windowsHide: true, stdio: 'ignore' }); };
// Explorer reads a folder's desktop.ini only when the FOLDER is read-only (or system). Zip/7z extraction, robocopy without /A, git and plain
// copies drop that flag, so the check looks at it too (libuv maps FILE_ATTRIBUTE_READONLY to a mode without the write bit).
const folderFlagged = (dir) => { if (!win) return true; try { return (fs.statSync(dir).mode & 0o200) === 0; } catch { return false; } };

// Mark of the Web: a folder extracted from a downloaded .zip/.7z carries
// desktop.ini:Zone.Identifier (ZoneId=3). Explorer then ignores that desktop.ini (the folder keeps the plain yellow icon) although the file,
// its attributes and the .ico are all correct. setup's Unblock-File missed it because Get-ChildItem without -Force skips hidden files.
// An alternate data stream is addressed as "<file>:Zone.Identifier"; removing it is harmless (the ini is our own text).
const ZONE = ':Zone.Identifier';
const hasZone = (f) => { if (!win) return false; try { return fs.existsSync(f + ZONE); } catch { return false; } };
function stripZone(f) { if (!hasZone(f)) return false; try { fs.unlinkSync(f + ZONE); return true; } catch { return false; } }

// One PowerShell for every attribute (attrib.exe once per folder costs seconds for ~200 folders): folders +R, desktop.ini +H +S, then,
// when asked, SHChangeNotify per folder so an Explorer window that is already open repaints. Paths travel in a UTF-8 file (Arabic names).
const PS_ATTR = `$n = 0; $dirs = @(); $clear = $env:NJQA_ATTR_CLEAR -eq '1'
foreach ($l in [IO.File]::ReadAllLines($env:NJQA_ATTR_LIST)) {
  $k, $p = $l -split "\`t", 2
  try {
    if ($clear -and $k -eq 'f') { if ([IO.File]::Exists($p)) { [IO.File]::SetAttributes($p, [IO.FileAttributes]::Normal); [IO.File]::Delete($p); $n++ }; continue }
    $a = [IO.File]::GetAttributes($p)
    $w = if ($clear) { [IO.FileAttributes]([int]$a -band (-bnot [int][IO.FileAttributes]::ReadOnly)) } elseif ($k -eq 'd') { $a -bor [IO.FileAttributes]::ReadOnly } else { $a -bor [IO.FileAttributes]::Hidden -bor [IO.FileAttributes]::System }
    if ($w -ne $a) { [IO.File]::SetAttributes($p, $w); $n++ }
    if ($k -eq 'd') { $dirs += $p }
  } catch { }
}
if ($env:NJQA_ATTR_NOTIFY -eq '1' -and $dirs.Count) {
  try {
    Add-Type -Namespace NJQA -Name Shell -MemberDefinition '[DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern void SHChangeNotify(int e, uint f, string a, System.IntPtr b);'
    foreach ($d in $dirs) { [NJQA.Shell]::SHChangeNotify(0x2000, 0x5, $d, [IntPtr]::Zero) }
    [NJQA.Shell]::SHChangeNotify(0x8000000, 0x1000, $null, [IntPtr]::Zero)
  } catch { }
}
$n`;
/** items: [['d', folder] | ['f', desktop.ini]]. -> how many items' attributes changed (0 off Windows).
 *  clear: the reverse (reset): each desktop.ini is deleted and each folder loses the read-only flag. */
function setIconAttributes(items, { notify = false, clear = false } = {}) {
  if (!win || !items.length) return 0;
  const list = path.join(os.tmpdir(), `njqa-attr-${process.pid}-${Date.now()}.txt`);
  try {
    fs.writeFileSync(list, '﻿' + items.map(([k, p]) => `${k}\t${p}`).join('\r\n'), 'utf8');
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS_ATTR],
      { env: { ...process.env, NJQA_ATTR_LIST: list, NJQA_ATTR_NOTIFY: notify ? '1' : '0', NJQA_ATTR_CLEAR: clear ? '1' : '0' }, windowsHide: true, encoding: 'utf8' });
    return +String(r.stdout || '').trim().split(/\r?\n/).pop() || 0;
  } finally { try { fs.rmSync(list, { force: true }); } catch { /* temp */ } }
}

/** Writes our desktop.ini where it is missing or different (never over someone else's), then flags every folder and ini. -> { placed, changed, flagged } */
export function applyFolderIcons(home = roots().home, { notify = shellNotifyOn() } = {}) {
  const plan = iconPlan(home);
  if (!plan) return { placed: 0, changed: 0, flagged: 0, unblocked: 0, manifest: false };
  let placed = 0, changed = 0, unblocked = 0;
  const items = [];
  const failed = ensureIconCopies(home);   // this version's copies first: the ini must never point at a file that is not there
  for (const { dir, ico, base } of plan) {
    const ini = path.join(dir, 'desktop.ini');
    const cur = readIni(ini);
    if (cur !== null && !cur.includes(OWNER)) continue;
    const want = iniText(dir, !failed || fs.existsSync(ico) ? ico : base);
    if (cur !== want) { if (cur !== null) attrib('-s', '-h', ini); fs.writeFileSync(ini, iniBytes(want)); changed++; }   // a hidden+system file cannot be rewritten in place
    if (stripZone(ini)) unblocked++;
    items.push(['f', ini], ['d', dir]);
    placed++;
  }
  if (!failed) dropIconCopies(home);   // the previous versions' copies go once every ini points at this one's
  for (const ico of new Set(plan.flatMap((x) => [x.ico, x.base]))) if (stripZone(ico)) unblocked++;   // the .ico files of a downloaded copy too (a stream there blocks nothing today, but costs nothing to clear)
  // the nudge goes out whenever anything changed, flags included: an export ships the desktop.ini files verbatim, so on a coworker's machine
  // only the folder flags change, and Explorer (which showed the folders while setup.cmd was double-clicked) has to repaint
  const flagged = setIconAttributes(items, { notify: notify && win });
  if ((changed || flagged || unblocked) && notify && win) { repaintShell(); }
  return { placed, changed, flagged, unblocked, manifest: true, copy_failed: failed };
}
export function folderIconsOk(home) {
  const plan = iconPlan(home);
  return !plan || plan.every(({ dir, ico }) => { const t = readIni(path.join(dir, 'desktop.ini')); return (t === iniText(dir, ico) && fs.existsSync(ico) && folderFlagged(dir) && !hasZone(path.join(dir, 'desktop.ini'))) || (t !== null && !t.includes(OWNER)); });
}
// ------------------------------------------------------------------ shortcut to the data folder
// The folder picker starts on the Desktop, so a coworker opening NJ-QA's folder to find "the data" must land on NJ-QA-data, not on a
// folder inside the tool. This .lnk sits in the tool folder; a double-click in the picker opens the right place. Created only when
// missing (its icon is the data-folder icon, brand/folder-icons/folder-userdata.ico), never shipped (pack.ps1 and the manifest skip *.lnk) and never touched by the updater.
export const DATA_LINK = `بياناتي - ${ROOTS.data}.lnk`;   // «بياناتي - NJ-QA-data.lnk»
const linkOk = (home) => !win || fs.existsSync(path.join(home, DATA_LINK));
function makeLink(home, data) {
  if (!win || fs.existsSync(path.join(home, DATA_LINK))) return true;
  fs.mkdirSync(data, { recursive: true });
  // WScript.Shell saves through the ANSI code page: an Arabic file name or target comes out as "???". So it saves under an ASCII
  // name and the file is renamed (.NET is Unicode), and a non-ASCII target goes in as its 8.3 short path (no shortcut if it has none).
  const ps = `$ErrorActionPreference = 'Stop'; $tmp = Join-Path (Split-Path $env:NJQA_LNK) 'njqa-link.tmp.lnk'
$t = $env:NJQA_TARGET
if ($t -match '[^\\x00-\\x7F]') { $t = (New-Object -ComObject Scripting.FileSystemObject).GetFolder($t).ShortPath }
if ($t -match '[^\\x00-\\x7F]') { exit 2 }
try { $s = (New-Object -ComObject WScript.Shell).CreateShortcut($tmp); $s.TargetPath = $t; $s.Description = 'NJ-QA data folder'; if ($env:NJQA_ICON -and ($env:NJQA_ICON -notmatch '[^\\x00-\\x7F]') -and (Test-Path -LiteralPath $env:NJQA_ICON)) { $s.IconLocation = $env:NJQA_ICON + ',0' }; $s.Save(); Move-Item -LiteralPath $tmp -Destination $env:NJQA_LNK }
finally { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps],
    { env: { ...process.env, NJQA_LNK: path.join(home, DATA_LINK), NJQA_TARGET: data, NJQA_ICON: dataIcoBase(home) }, windowsHide: true });
  return r.status === 0;
}

// ------------------------------------------------------------------ the data folder's own icon
// %USERPROFILE%\NJ-QA-data wears the data-folder icon (brand/folder-icons/folder-userdata.ico), the one the shortcut above uses. Explorer needs
// a hidden+system desktop.ini in the folder and the folder itself marked read-only (the attribute only tells Explorer to read the .ini; files
// inside stay writable). Written ONLY when the folder has no desktop.ini: never over one that is there, never any other file in the data folder.
const dataIcoBase = (home) => path.join(home, 'brand', 'folder-icons', 'folder-userdata.ico');   // the .lnk keeps this plain path (it is made once, never updated)
const dataIcoPath = (home) => versioned(home, dataIcoBase(home));   // the data folder's ini follows the version like every other folder (see ensureIconCopies)
const dataIniText = (ico) => `[.ShellClassInfo]\r\nIconResource=${ico},0\r\nInfoTip=NJ-QA data\r\n[NJ-QA]\r\n${OWNER}\r\n`;
// ours and pointing elsewhere (the icon was renamed or the tool folder moved) = stale; someone else's desktop.ini is never touched
const dataIniStale = (home, data) => { const t = readIni(path.join(data, 'desktop.ini')); return t !== null && t.includes(OWNER) && t !== dataIniText(path.resolve(dataIcoPath(home))); };
const dataIconOk = (home, data) => !win || !fs.existsSync(dataIcoBase(home)) || (fs.existsSync(path.join(data, 'desktop.ini')) && !dataIniStale(home, data) && fs.existsSync(dataIcoPath(home)));
function placeDataIcon(home = roots().home, data = roots().data, { notify = shellNotifyOn() } = {}) {
  const ini = path.join(data, 'desktop.ini');
  if (!win || !fs.existsSync(dataIcoBase(home))) return false;
  const failed = ensureIconCopies(home), ico = failed && !fs.existsSync(dataIcoPath(home)) ? dataIcoBase(home) : dataIcoPath(home);
  const cur = readIni(ini), stale = cur !== null && cur.includes(OWNER) && cur !== dataIniText(path.resolve(ico));
  if (cur !== null && !stale) return false;
  if (stale) attrib('-s', '-h', ini);   // a hidden+system file cannot be rewritten in place
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(ini, iniBytes(dataIniText(path.resolve(ico))));
  attrib('+s', '+h', ini); attrib('+r', data);
  if (notify) { repaintShell(); }
  return true;
}

// Ask the shell itself which icon file a folder will wear (SHGetFileInfo + SHGFI_ICONLOCATION, a fresh process so no cache of ours): the one
// proof that Explorer reads the desktop.ini, which attributes and file contents alone do not give (a Zone.Identifier stream passed both).
const PS_LOC = `[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public class NJQAI {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct FI { public IntPtr h; public int i; public uint a; [MarshalAs(UnmanagedType.ByValTStr, SizeConst=260)] public string n; [MarshalAs(UnmanagedType.ByValTStr, SizeConst=80)] public string t; }
  [DllImport("shell32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SHGetFileInfo(string p, uint a, ref FI i, uint cb, uint f);
}
'@
foreach ($p in [IO.File]::ReadAllLines($env:NJQA_LOC_LIST)) {
  if (-not $p) { continue }
  $i = New-Object NJQAI+FI
  [void][NJQAI]::SHGetFileInfo($p, 0, [ref]$i, [Runtime.InteropServices.Marshal]::SizeOf($i), 0x1000)
  $p + [char]9 + $i.n
}`;
/** dirs -> [{ dir, icon }] where icon is the file the shell reads for that folder (null off Windows or when PowerShell failed). */
function shellIconFiles(dirs) {
  if (!win || !dirs.length) return null;
  const list = path.join(os.tmpdir(), `njqa-loc-${process.pid}-${Date.now()}.txt`);
  try {
    fs.writeFileSync(list, dirs.join('\r\n'), 'utf8');
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS_LOC],
      { env: { ...process.env, NJQA_LOC_LIST: list }, windowsHide: true, encoding: 'utf8' });
    if (r.status !== 0) return null;
    return String(r.stdout || '').split(/\r?\n/).filter(Boolean).map((l) => { const [dir, icon] = l.split('\t'); return { dir, icon: icon || '' }; });
  } catch { return null; } finally { try { fs.rmSync(list, { force: true }); } catch { /* temp */ } }
}
/** Did the shell pick up the icons? Samples the tool folder, a sub folder and the data folder. -> true | false | null (cannot tell: off Windows) */
function shellShowsIcons(home, data, plan = iconPlan(home)) {
  if (!win || !plan || !plan.length) return null;
  const want = new Map(plan.map((x) => [path.resolve(x.dir).toLowerCase(), path.resolve(x.ico).toLowerCase()]));
  const sample = [home, ...plan.filter((x) => same(path.dirname(x.dir), home)).slice(0, 2).map((x) => x.dir)];
  const dataIco = dataIcoPath(home);
  if (fs.existsSync(dataIco) && fs.existsSync(path.join(data, 'desktop.ini'))) { sample.push(data); want.set(path.resolve(data).toLowerCase(), path.resolve(dataIco).toLowerCase()); }
  const got = shellIconFiles(sample);
  if (!got) return null;
  return got.length > 0 && got.every((g) => path.resolve(g.icon || '.').toLowerCase() === want.get(path.resolve(g.dir).toLowerCase()));
}

// ------------------------------------------------------------------ apply or reset to the Windows default (Settings → «📁 أيقونات المجلدات»)
// The owner's last choice is kept in DATA/state/folder-icons.json: after «استعادة الافتراضي» first run, setup and the updater leave the folders
// plain (mode "default") until «تطبيق الأيقونات» (or the MCP tool folder_icons_apply) is used again.
const modeFile = (data) => path.join(data, 'state', 'folder-icons.json');
export const iconsMode = (data = roots().data) => ((readJson(modeFile(data), null) || {}).mode === 'default' ? 'default' : 'custom');
function setMode(data, mode) { try { fs.mkdirSync(path.dirname(modeFile(data)), { recursive: true }); atomicWrite(modeFile(data), JSON.stringify({ mode, at: nowIso() }, null, 1)); } catch { /* the choice is a convenience: the next click sets it */ } }
/** Every folder of the tool (and the data folder) whose desktop.ini NJ-QA wrote: the only ones a reset may touch. */
export function ownIconFolders(home = roots().home, data = roots().data) {
  const dirs = [home];
  const walk = (d) => { let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of es) if (e.isDirectory() && e.name !== 'node_modules' && e.name !== '.git') { const p = path.join(d, e.name); dirs.push(p); walk(p); } };
  walk(home);
  if (data && !dirs.some((d) => same(d, data))) dirs.push(data);
  return dirs.filter((d) => { const t = readIni(path.join(d, 'desktop.ini')); return t !== null && t.includes(OWNER); });
}
/** Back to the Windows default: removes the desktop.ini NJ-QA wrote (Owner=njqa; someone else's is never touched) from the tool folders and the data
 *  folder, drops the folders' read-only flag, asks Explorer to repaint, and remembers the choice. Idempotent. -> { ok, removed, remaining, mode } */
export function resetFolderIcons(home = roots().home, data = roots().data, { notify = shellNotifyOn() } = {}) {
  setMode(data, 'default');
  const own = ownIconFolders(home, data);
  const removed = setIconAttributes(own.flatMap((d) => [['f', path.join(d, 'desktop.ini')], ['d', d]]), { notify: notify && win, clear: true });
  if (notify && win && removed) { repaintShell(); }
  const remaining = win ? ownIconFolders(home, data).length : 0;
  if (!remaining) dropIconCopies(home, null);   // the per-version copies are of no use while the folders are plain
  return { ok: remaining === 0, removed: own.length, remaining, mode: 'default' };
}

/** Every folder icon now (tool folders + the data folder), whatever the first-run record says, then an Explorer repaint.
 *  setup.cmd and Update NJ-QA.cmd (through setup /quiet) run it every time; Settings → «📁 أيقونات المجلدات» and the MCP tool folder_icons_apply too. */
export function refreshFolderIcons(home = roots().home, data = roots().data, { notify = shellNotifyOn(), auto = false } = {}) {
  // auto = setup / the updater: they follow the owner's last choice; the Settings button and the MCP tool are the choice itself
  if (auto && iconsMode(data) === 'default') return { ok: true, skipped: 'default', mode: 'default', folders: 0, changed: 0, flagged: 0, unblocked: 0, data_icon: false, shell_reads_icons: null };
  if (!auto) setMode(data, 'custom');
  const r = applyFolderIcons(home, { notify });
  const dataIcon = placeDataIcon(home, data, { notify });
  if (notify && win && !(r.changed || r.flagged || dataIcon)) { repaintShell(); }
  // ok only when the shell itself reads the icons back (null = cannot tell, off Windows): the Settings button's toast must not claim a success it did not see
  const shell = shellShowsIcons(home, data);
  return { ok: r.manifest !== false && shell !== false, mode: 'custom', folders: r.placed, changed: r.changed, flagged: r.flagged, unblocked: r.unblocked, data_icon: dataIcon || dataIconOk(home, data), shell_reads_icons: shell };
}

// ------------------------------------------------------------------ first run
const STEPS = [
  { id: 'defaults.js', ok: defaultsJsOk, run: writeDefaultsJs },
  { id: 'folder-icons', ok: (h, d) => iconsMode(d) === 'default' || folderIconsOk(h), run: (h, d) => (iconsMode(d) === 'default' ? false : applyFolderIcons(h)) },
  { id: 'data-shortcut', ok: linkOk, run: (h, d) => makeLink(h, d) },
  { id: 'data-icon', ok: (h, d) => iconsMode(d) === 'default' || dataIconOk(h, d), run: (h, d) => (iconsMode(d) === 'default' ? false : placeDataIcon(h, d)) },
];

/** -> { install_id, version, first, ran[], record }. `extra`: steps done by the caller (setup: shortcut, skills, mcp) to record. */
export function firstRun({ home = roots().home, data = roots().data, extra = [] } = {}) {
  const migrated = migrate({ home, data });   // personal-data migrations: every start, setup and update (idempotent, backed up)
  /* the hub accepts a folder only with this marker (hub/js/core/fsa.js): NJ-QA.exe may run before setup ever did */
  const dm = path.join(data, '.njqa-data');
  if (!fs.existsSync(dm)) { fs.mkdirSync(data, { recursive: true }); fs.writeFileSync(dm, 'NJ-QA data folder\r\n'); }
  const mf = markerFile(data);
  const marker = readJson(mf, {}) || {};
  const id = installId(home, marker);
  const ver = toolVersion(home);
  const entry = marker[id] || (marker[id] = {});
  const rec = entry[ver];
  const ran = [];
  for (const s of STEPS) if (!rec || !s.ok(home, data)) { s.run(home, data); ran.push(s.id); }
  let dirty = !rec || !entry._home || !same(entry._home, home);
  entry._home = home;
  if (!rec) entry[ver] = { at: nowIso(), steps: [...STEPS.map((s) => s.id), ...extra] };
  else for (const x of extra) if (!rec.steps.includes(x)) { rec.steps.push(x); dirty = true; }
  if (dirty) { fs.mkdirSync(path.dirname(mf), { recursive: true }); atomicWrite(mf, JSON.stringify(marker, null, 1)); }
  return { install_id: id, version: ver, first: !rec, ran, record: entry[ver], migrated: migrated.changed.length, migrate_errors: migrated.errors };
}

/** What env.js shows: this copy's record for this version, read only (no id is created here). */
export function firstRunInfo({ home = roots().home, data = roots().data } = {}) {
  const id = readId(home); if (!id) return null;
  const r = (readJson(markerFile(data), {}) || {})[id]?.[toolVersion(home)];
  return r ? { at: r.at, version: toolVersion(home), steps: r.steps } : null;
}
