// The in-app folder picker (no native dialog, no browser permission). Modelled on Business-Wrap's picker: the WHOLE state lives here on
// the node side, so a person (the hub's panel) and an agent (picker_* MCP tools, the CLI) see one picker and either can finish it.
//   open({purpose, path, by}) state   go(path)   up()   mkdir(name)   choose(path?)   cancel()   state()
// Purposes decide what is listed and what Choose does:
//   data            folders          -> assignData(): the marker / name / parent rules; the tool folder and defaults\ are refused with a clear message
//   updates-folder  folders          -> assigned folder "updates" (the hub looks there for NJ-QA-x.y.z.zip|.7z)
//   update-package  folders + .zip/.7z -> the chosen file or package folder (the hub then runs update_inspect)
//   image           .png .jpg .webp… -> a profile photo (the hub reads it once through image.read)
//   export          folders          -> where «تصدير هذه النسخة» saves NJ-QA-<version>.7z (starts in the last chosen folder; refuses the tool and data folders)
//   folder          folders          -> any other path the hub needs
// A refused Choose keeps the picker open and puts the reason in picker.error ({code, message:{ar,en}}). Nothing is written but what Choose commits.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { roots } from './paths.mjs';
import { say, NjqaError } from './messages.mjs';
import { assignData, assignFolder, MARK } from './folders.mjs';
import { isDir } from './util.mjs';
import { exportPlan, lastExportFolder, rememberExportFolder } from './exporter.mjs';

const win = process.platform === 'win32';
const EXT = { 'update-package': ['.zip', '.7z'], image: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'] };
const TITLE = {
  data: { ar: 'اختر مجلد البيانات', en: 'Choose the data folder' },
  'updates-folder': { ar: 'اختر مجلد التحديثات', en: 'Choose the updates folder' },
  'update-package': { ar: 'اختر حزمة التحديث (مجلد أو ‎.zip‎ أو ‎.7z‎)', en: 'Choose the update package (a folder, .zip or .7z)' },
  image: { ar: 'اختر صورة', en: 'Choose a picture' },
  export: { ar: 'اختر أين تحفظ النسخة المصدَّرة', en: 'Choose where to save the exported version' },
  folder: { ar: 'اختر مجلداً', en: 'Choose a folder' },
};
export const PURPOSES = Object.keys(TITLE);
const MAX_IMAGE = 8 * 1024 * 1024;

const parentOf = (abs) => { const d = path.dirname(abs); return d === abs ? '' : d; };
const errOf = (code, p = {}) => ({ code, message: say(code, p), ...(p.path ? { path: p.path } : {}) });

/** Places: «بياناتي» (the data folder) first, then Desktop, Downloads, Documents, Pictures, home, the drives. */
function quickPlaces() {
  const home = os.homedir(), out = [];
  const add = (id, p, label) => { if (p && isDir(p) && !out.some((o) => o.path.toLowerCase() === p.toLowerCase())) out.push({ id, path: p, ...(label ? { label } : {}) }); };
  add('mydata', roots().data);
  add('desktop', path.join(home, 'Desktop'), null);
  add('downloads', path.join(home, 'Downloads'));
  add('documents', path.join(home, 'Documents'));
  add('pictures', path.join(home, 'Pictures'));
  add('home', home);
  if (win) for (let c = 67; c <= 90; c++) { const d = `${String.fromCharCode(c)}:\\`; if (isDir(d)) out.push({ id: 'drive', path: d, label: d.slice(0, 2) }); }
  else out.push({ id: 'drive', path: '/', label: '/' });
  return out;
}

const roleOf = (p) => {
  try {
    if (fs.existsSync(path.join(p, MARK))) return 'data';
    if (fs.existsSync(path.join(p, 'VERSION')) && fs.existsSync(path.join(p, 'hub'))) return 'tool';
    if (fs.existsSync(path.join(p, 'MANIFEST.sha256')) && fs.existsSync(path.join(p, 'VERSION'))) return 'package';
  } catch { /* unreadable */ }
  return '';
};

/** Sub-folders (and, for a file purpose, files of the wanted types) of a folder. '' lists the drives. Never throws. */
export function listFolders(p, exts = null) {
  if (p === undefined || p === null || p === '') {
    return { path: '', parent: null, entries: quickPlaces().filter((x) => x.id === 'drive').map((x) => ({ name: x.label, path: x.path, kind: 'dir' })), truncated: false };
  }
  const s = String(p);
  if (/[\u0000-\u001f]/.test(s) || !path.isAbsolute(s)) return { path: s, parent: null, entries: [], truncated: false, error: errOf('relative') };
  const abs = path.resolve(s);
  const base = { path: abs, parent: parentOf(abs), entries: [], truncated: false };
  const name = path.basename(abs) || abs;
  let st;
  try { st = fs.statSync(abs); } catch (e) { return { ...base, error: errOf(e.code === 'ENOENT' || e.code === 'ENOTDIR' ? 'missing' : 'unreadable', { name }) }; }
  if (!st.isDirectory()) return { ...base, error: errOf('notfolder', { name }) };
  let ds;
  try { ds = fs.readdirSync(abs, { withFileTypes: true }); } catch { return { ...base, error: errOf('unreadable', { name }) }; }
  const dirs = [], files = [];
  for (const d of ds) {
    if (d.isDirectory() || (d.isSymbolicLink() && isDir(path.join(abs, d.name)))) dirs.push(d.name);
    else if (exts && exts.includes(path.extname(d.name).toLowerCase())) files.push(d.name);
  }
  const sort = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  dirs.sort(sort); files.sort(sort);
  const entries = [
    ...dirs.map((n) => { const q = path.join(abs, n), role = roleOf(q); return { name: n, path: q, kind: 'dir', ...(role ? { role } : {}) }; }),
    ...files.map((n) => ({ name: n, path: path.join(abs, n), kind: 'file' })),
  ];
  return { ...base, entries: entries.slice(0, 3000), truncated: entries.length > 3000 };
}

/** A folder name is one path segment: no separators, no . or .., none of the characters Windows refuses, no trailing dot or space. */
export function cleanFolderName(n) {
  const s = String(n ?? '').trim();
  if (!s || s.length > 120 || s === '.' || s === '..' || /[\\/:*?"<>|\u0000-\u001f]/.test(s) || /[. ]$/.test(s) || /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(s)) return null;
  return s;
}

function startFor(purpose, want) {
  if (want && path.isAbsolute(String(want)) && isDir(want)) return path.resolve(want);
  const home = os.homedir(), r = roots();
  const pick = purpose === 'data' ? [path.dirname(r.data)] : purpose === 'export' ? [lastExportFolder(), path.join(home, 'Desktop')] : purpose === 'image' ? [path.join(home, 'Pictures'), path.join(home, 'Desktop')]
    : purpose === 'update-package' ? [path.join(home, 'Downloads'), path.join(home, 'Desktop')] : [path.join(home, 'Desktop')];
  return pick.concat([home]).find((p) => isDir(p));
}

export function createPicker({ onChange = () => {} } = {}) {
  let rev = 0, cur = null, last = null;
  const bump = () => { rev += 1; try { onChange(view()); } catch { /* a listener must not break the picker */ } };
  const exts = () => EXT[cur.purpose] || null;
  function view() {
    return {
      rev, open: !!cur,
      picker: cur ? { id: cur.id, purpose: cur.purpose, title: TITLE[cur.purpose], by: cur.by, since: cur.since, path: cur.listing.path, selected: cur.selected, listing: cur.listing, places: cur.places, error: cur.error, files: exts() } : null,
      last,
    };
  }
  const closed = () => { if (!cur) throw new NjqaError('closed'); };

  function go(p) {
    closed();
    const want = String(p ?? '');
    // a file of the wanted type is selected, and its folder is shown
    if (exts() && want && path.isAbsolute(want)) {
      let st = null; try { st = fs.statSync(want); } catch { /* not there */ }
      if (st && st.isFile()) {
        if (exts().includes(path.extname(want).toLowerCase())) { cur.listing = listFolders(path.dirname(want), exts()); cur.selected = path.resolve(want); cur.error = null; }
        else cur.error = errOf('badfile', { types: exts().join(' ') });
        bump(); return view();
      }
    }
    const l = listFolders(want, exts());
    if (['relative', 'missing', 'notfolder'].includes(l.error?.code)) cur.error = { ...l.error, path: want };
    else { cur.listing = l; cur.selected = l.path; cur.error = null; if (l.path === '') cur.places = quickPlaces(); }
    bump(); return view();
  }

  function commit(target) {
    const purpose = cur.purpose;
    if (purpose === 'data') { const r = assignData(target); return { purpose, path: r.path, result: r }; }
    if (purpose === 'updates-folder') { const r = assignFolder('updates', target); return { purpose, path: r.path, result: r }; }
    if (purpose === 'update-package') {
      const st = fs.statSync(target);
      if (st.isFile()) { if (!EXT['update-package'].includes(path.extname(target).toLowerCase())) throw new NjqaError('badfile', { types: '.zip .7z' }); }
      else {
        const ok = (d) => fs.existsSync(path.join(d, 'VERSION')) && fs.existsSync(path.join(d, 'MANIFEST.sha256'));
        const kids = ok(target) ? [target] : fs.readdirSync(target, { withFileTypes: true }).filter((e) => e.isDirectory() && ok(path.join(target, e.name)));
        if (!kids.length) throw new NjqaError('not-package', { name: path.basename(target) || target });
      }
      return { purpose, path: target, result: { path: target, kind: st.isFile() ? 'file' : 'folder' } };
    }
    if (purpose === 'export') { const r = exportPlan({ dest: target }); rememberExportFolder(r.dir); return { purpose, path: r.dir, result: { path: r.dir, file: r.path, name: r.name, renamed_to_keep_existing: r.renamed_to_keep_existing } }; }
    if (purpose === 'image') {
      const st = fs.statSync(target);
      if (!st.isFile() || !EXT.image.includes(path.extname(target).toLowerCase())) throw new NjqaError('badfile', { types: EXT.image.join(' ') });
      if (st.size > MAX_IMAGE) throw new NjqaError('toobig', { max: '8 MB' });
      return { purpose, path: target, result: { path: target, name: path.basename(target), size: st.size } };
    }
    return { purpose, path: target, result: { path: target } };
  }

  return {
    state: view,
    open({ purpose = 'folder', path: start, by = 'user' } = {}) {
      if (!PURPOSES.includes(purpose)) throw new NjqaError('bad_path', { detail: `unknown purpose ${purpose}` });
      if (cur && cur.purpose !== purpose) { last = { outcome: 'cancelled', purpose: cur.purpose, at: new Date().toISOString() }; cur = null; }
      if (!cur) {
        cur = { id: `pk${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, purpose, by: String(by).slice(0, 40), since: new Date().toISOString(), error: null, places: quickPlaces(), selected: '', listing: null };
        cur.listing = listFolders(startFor(purpose, start), exts());
        cur.selected = cur.listing.path;
        last = null;
        bump();
      } else if (start) go(start);
      return view();
    },
    go,
    up() { closed(); return go(cur.listing.parent == null ? '' : cur.listing.parent); },
    mkdir(name) {
      closed();
      try {
        const clean = cleanFolderName(name);
        if (!clean) throw Object.assign(new Error('badname'), { pk: 'badname' });
        const parent = cur.listing.path;
        if (!parent || !isDir(parent)) throw Object.assign(new Error('missing'), { pk: 'missing' });
        const dir = path.join(parent, clean);
        if (fs.existsSync(dir)) throw Object.assign(new Error('exists'), { pk: 'exists' });
        try { fs.mkdirSync(dir); } catch (e) { throw Object.assign(new Error(String(e.message).slice(0, 160)), { pk: 'failed' }); }
        cur.listing = listFolders(dir, exts()); cur.selected = dir; cur.error = null;
      } catch (e) {
        if (!e.pk) throw e;
        cur.error = errOf(e.pk, { name: String(name ?? ''), detail: e.message });
      }
      bump(); return view();
    },
    choose(p) {
      closed();
      if (p !== undefined && p !== null && p !== '') go(p);
      if (!cur) throw new NjqaError('closed');
      const target = cur.selected || cur.listing.path;
      let err = cur.error;
      if (!err && !target) err = errOf('nofolder');
      if (!err && cur.listing.error) err = cur.listing.error;
      let done = null;
      if (!err) { try { done = commit(path.resolve(target)); } catch (e) { err = { code: e.code || 'failed', message: { ar: e.message_ar || e.message, en: e.message }, path: target }; } }
      if (err) { cur.error = { ...err, path: err.path || target }; bump(); return view(); }
      cur = null;
      last = { outcome: 'chosen', purpose: done.purpose, path: done.path, result: done.result, at: new Date().toISOString() };
      bump(); return view();
    },
    cancel() {
      if (cur) { last = { outcome: 'cancelled', purpose: cur.purpose, at: new Date().toISOString() }; cur = null; bump(); }
      return view();
    },
    /** The path the last Choose picked for this purpose (image.read honours nothing else). */
    lastChosen(purpose) { return last && last.outcome === 'chosen' && last.purpose === purpose ? last.path : null; },
  };
}
