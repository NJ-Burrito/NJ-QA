// Free credential sets: the node side of Settings › Credentials › «add a set». One implementation for the hub (through the bridge),
// the MCP tools (get_credentials / set_credentials) and the CLI. The data model and its rules live in ./creds-model.js («free sets»);
// the file keeps them under ONE top-level key `sets`, so the three readers that only know `groups` and `values` keep working unchanged.
// Real values never leave this module except through revealValue() (the hub's own channel); every other answer is masked.
import fs from 'node:fs';
import path from 'node:path';
import { roots, within } from './paths.mjs';
import { nowIso } from './util.mjs';
import { model, files, writeLocal, schema, groupKeys, projectOf, projectList, listing as wiredListing, allAccounts } from './creds.mjs';
import { protectText, unprotectText, available as dpapiAvailable } from './dpapi.mjs';
import { MAX_CRED_FILE } from './limits.mjs';
import { NjqaError } from './messages.mjs';
import { CREW_ROLES as ALL_CREW, SECRET_READERS } from './verdicts.mjs';

const bad = (m) => Object.assign(new Error(m), { code: 'bad_input' });
const wiredIds = () => schema().groups.map((g) => g.id);
const clip = (v, n, what) => { const x = String(v ?? ''); if (x.length > n) throw bad(`${what} is longer than ${n} characters`); return x; };

/** The roles an owner-only set answers none of: the crew minus the secret readers. Same list as
 *  skills/nj-qa/scripts/guards.py CREW_ROLES; a test compares them. */
export const CREW_ROLES = new Set(ALL_CREW.filter((r) => !SECRET_READERS.includes(r)));
export const roleOf = (env = process.env) => String(env.NJ_QA_ROLE || env.AGENT_ROLE || '').trim().toLowerCase();
const isCrew = (env = process.env) => CREW_ROLES.has(roleOf(env));

function proj(project) {
  const p = projectOf(project);
  if (!p) throw bad(project ? `unknown project ${project}` : "this run's project has no credentials project: add it in Settings › Credentials under the same name (another project's accounts are never used)");
  return p;
}
const load = (pid) => { const raw = files().local; return { raw, sec: model.setsOf(raw, pid) }; };
function save(raw, pid, sec) {
  const out = model.withSets(raw, pid, sec);
  if (!out.v) out.v = 2;
  return writeLocal(out);
}

const find = (sec, sel, removed = false) => {
  const l = removed ? sec.free : model.live(sec.free), s = String(sel ?? '').trim().toLowerCase();
  if (!s) return null;
  return l.find((x) => x.id.toLowerCase() === s) || l.find((x) => x.title.toLowerCase() === s) || null;
};
const entryOf = (set, sel, removed = false) => {
  const l = removed ? set.entries : model.live(set.entries), s = String(sel ?? '').trim();
  if (!s) return l.length === 1 ? l[0] : null;
  return l.find((e) => e.id === s) || (/^\d+$/.test(s) ? model.live(set.entries)[+s - 1] : null) || l.find((e) => e.title.toLowerCase() === s.toLowerCase()) || null;
};
const rowOf = (entry, sel, removed = false) => {
  const l = removed ? entry.rows : model.live(entry.rows), s = String(sel ?? '').trim().toLowerCase();
  return s ? l.find((r) => r.key.toLowerCase() === s) || l.find((r) => r.label.toLowerCase() === s) || null : null;
};

// ---------------------------------------------------------------- files (images plain, key and certificate files DPAPI-protected)
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml' };
const filesRoot = () => path.join(roots().data, 'credentials', 'files');
const extOf = (name) => (String(name).match(/\.([A-Za-z0-9]{1,8})$/) || [, ''])[1].toLowerCase();

/** Store the bytes of one file row: {name, mime?, bytes: Buffer}. Returns the row's `file` ref. */
function putFile(pid, set, entry, row, f) {
  if (!Buffer.isBuffer(f.bytes) || !f.bytes.length) throw bad('the file is empty');
  if (f.bytes.length > MAX_CRED_FILE) throw bad(`the file is ${f.bytes.length} bytes; the limit is ${MAX_CRED_FILE} (what the bridge accepts after base64)`);
  const name = path.basename(String(f.name || row.key)).slice(0, 120), ext = extOf(name);
  let mime = String(f.mime || MIME[ext] || 'application/octet-stream').toLowerCase();
  if (row.kind === 'image' && !/^image\/(png|jpeg|gif|webp|bmp|svg\+xml)$/.test(mime)) throw bad('an image row takes a png, jpg, gif, webp, bmp or svg picture');
  const enc = row.kind === 'file' && dpapiAvailable();   // a key or certificate: its bytes never rest in the clear (off Windows there is no DPAPI, as for every secret)
  const dir = path.join(filesRoot(), pid, set.id, entry.id);
  fs.mkdirSync(dir, { recursive: true });
  let n = 1; while (fs.existsSync(path.join(dir, `${row.key}-${n}.${ext || 'bin'}${enc ? '.dpapi' : ''}`))) n++;
  const leaf = `${row.key}-${n}.${ext || 'bin'}${enc ? '.dpapi' : ''}`, abs = path.join(dir, leaf), tmp = `${abs}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, enc ? protectText(f.bytes.toString('base64')) : f.bytes);
  fs.renameSync(tmp, abs);
  return { name, mime, size: f.bytes.length, rel: `credentials/files/${pid}/${set.id}/${entry.id}/${leaf}`, enc };
}
const fileAbs = (rel) => { const abs = path.resolve(roots().data, rel), base = path.resolve(filesRoot()); if (!within(base, abs) || within(abs, base)) throw bad('not a credential file'); return abs; };   // inside the files folder, and not the folder itself
/** The bytes of a file row (the owner's channel only: the hub shows an image thumbnail with it). */
export function readFileBytes(project, { set, entry, row }) {
  const p = proj(project), { sec } = load(p.id), s = find(sec, set), e = s && entryOf(s, entry), r = e && rowOf(e, row);
  if (!r || !r.file) throw bad('no such file row');
  const raw = fs.readFileSync(fileAbs(r.file.rel));
  return { name: r.file.name, mime: r.file.mime, bytes: r.file.enc ? Buffer.from(unprotectText(raw.toString('utf8')), 'base64') : raw };
}

const fromPath = (p) => {
  const abs = path.resolve(String(p));
  let st; try { st = fs.statSync(abs); } catch { throw bad(`no file at ${abs}`); }
  if (!st.isFile()) throw bad(`${abs} is not a file`);
  if (st.size > MAX_CRED_FILE) throw bad(`the file is ${st.size} bytes; the limit is ${MAX_CRED_FILE}`);
  return { name: path.basename(abs), bytes: fs.readFileSync(abs) };
};
const fromArg = (a) => {
  if (a.file_path) return fromPath(a.file_path);
  if (a.file && typeof a.file === 'object' && a.file.data_b64) return { name: a.file.name, mime: a.file.mime, bytes: Buffer.from(String(a.file.data_b64), 'base64') };   // the hub's upload
  return null;
};

// ---------------------------------------------------------------- the operations
const touch = (o, now) => { o.updated = now; return o; };
function newEntry(set, now, rows) {
  return touch({ id: model.nextN(set.entries.map((e) => e.id), 'e'), title: '', notes: '', enabled: true, rows }, now);
}

function addWired(raw, pid, type, a) {
  const K = groupKeys(type);
  if (!K) throw bad(`${type} is not a wired set`);
  if (pid === model.MAIN) throw bad(`${type} is one of DEMO's shipped sets: it already exists and cannot be added again`);
  const out = JSON.parse(JSON.stringify(raw));
  const row = (Array.isArray(out.projects) ? out.projects : []).find((p) => p && p.id === pid);
  if (!row) throw bad(`unknown project ${pid}`);
  row.groups = row.groups && typeof row.groups === 'object' ? row.groups : {};
  const sec = model.setsOf(out, pid);
  const hidden = sec.hidden.includes(type);
  if (Object.prototype.hasOwnProperty.call(row.groups, type) && !hidden) throw bad(`${type} is already a set of this project`);
  if (!Object.prototype.hasOwnProperty.call(row.groups, type)) row.groups[type] = { accounts: [{ id: 'a1', title: '', fields: Object.fromEntries(K.map((k) => [k, ''])), enabled: true }], removed: [] };
  sec.hidden = sec.hidden.filter((g) => g !== type);
  const next = model.withSets(out, pid, sec);
  if (!next.v) next.v = 2;
  writeLocal(next);
  return { set: type, wired: true };
}

/** One operation on a project's sets. a.op: set | entry | row | notes | remove | restore (see set_credentials). Returns {project, set?, entry?, row?} ids of what it touched. */
function freeOpUnchecked(project, a) {
  const p = proj(project), pid = p.id, op = String(a.op || '');
  const { raw, sec } = load(pid);
  const now = nowIso(), lang = a.lang === 'ar' ? 'ar' : 'en';
  const need = (x, what) => { if (!x) throw bad(what); return x; };
  const S = () => need(find(sec, a.set, op === 'restore'), `no set ${a.set ?? ''}`);
  let hit = {};
  if (op === 'set') {
    if (a.set === undefined || a.set === null || a.set === '') {
      const type = a.type === undefined ? 'custom' : String(a.type), t = model.typeOf(type);
      if (!t) throw bad(`unknown type ${type}`);
      if (t.wired) return { project: pid, ...addWired(raw, pid, type, a) };
      const title = clip(String(a.title ?? '').trim() || (lang === 'ar' ? t.label_ar : t.label_en), 200, 'a title');
      const id = model.makeKey(sec.free.map((x) => x.id), model.slug(title) ? title : t.id, 's', wiredIds());   // an Arabic title slugs to nothing: the type's id is the base
      const set = touch({ id, type, title, notes: '', access: a.owner_only === false ? 'crew' : 'owner', entries: [] }, now);
      set.entries.push(newEntry(set, now, model.seedRows(type, lang).map((r) => ({ ...r, updated: now }))));
      sec.free.push(set); hit = { set: id, entry: set.entries[0].id };
    } else {
      const s = S();
      if (a.title !== undefined) s.title = clip(String(a.title).trim(), 200, 'a title');
      if (a.owner_only !== undefined) s.access = a.owner_only === false ? 'crew' : 'owner';
      if (a.type !== undefined) { if (!model.typeOf(a.type) || model.typeOf(a.type).wired) throw bad(`unknown free type ${a.type}`); s.type = String(a.type); }
      touch(s, now); hit = { set: s.id };
    }
  } else if (op === 'entry') {
    const s = S();
    if (a.entry === undefined || a.entry === null || a.entry === '') {                    // add: the previous entry's rows, values empty
      const prev = model.live(s.entries).slice(-1)[0];
      const rows = prev ? model.live(prev.rows).map((r) => ({ key: r.key, label: r.label, kind: r.kind, value: '', updated: now })) : model.seedRows(s.type, lang).map((r) => ({ ...r, updated: now }));
      const e = newEntry(s, now, rows);
      if (a.title !== undefined) e.title = clip(String(a.title).trim(), 200, 'a title');
      if (a.enabled !== undefined) e.enabled = !!a.enabled;
      s.entries.push(e); touch(s, now); hit = { set: s.id, entry: e.id };
    } else {
      const e = need(entryOf(s, a.entry), `no entry ${a.entry}`);
      if (a.title !== undefined) e.title = clip(String(a.title).trim(), 200, 'a title');
      if (a.enabled !== undefined) e.enabled = !!a.enabled;
      touch(e, now); touch(s, now); hit = { set: s.id, entry: e.id };
    }
  } else if (op === 'row') {
    const s = S(), e = need(entryOf(s, a.entry), `no entry ${a.entry ?? ''} (name one: the set has ${model.live(s.entries).length})`);
    let r = a.row === undefined || a.row === null || a.row === '' ? null : need(rowOf(e, a.row), `no row ${a.row}`);
    const kind = a.kind === undefined ? (r ? r.kind : 'text') : String(a.kind);
    if (!model.KINDS.includes(kind)) throw bad(`kind must be one of ${model.KINDS.join(', ')}`);
    if (!r) {
      const label = clip(String(a.label ?? '').trim(), 200, 'a label');
      if (!label) throw bad('a new row needs a label');
      r = { key: model.makeKey(e.rows.map((x) => x.key), label, 'f'), label, kind, value: '', updated: now };
      e.rows.push(r);
    } else if (a.label !== undefined) r.label = clip(String(a.label).trim(), 200, 'a label');
    if (kind !== r.kind) { r.kind = kind; if (kind !== 'image' && kind !== 'file') delete r.file; else r.value = ''; }
    if (a.value !== undefined) { if (kind === 'image' || kind === 'file') throw bad('a file row takes file_path, not a value'); r.value = clip(a.value, 20000, 'a value'); }
    const f = fromArg(a);
    if (f) { if (kind !== 'image' && kind !== 'file') throw bad('only an image or file row takes a file'); r.file = putFile(pid, s, e, r, f); r.value = ''; }
    touch(r, now); touch(e, now); touch(s, now); hit = { set: s.id, entry: e.id, row: r.key };
  } else if (op === 'notes') {
    const text = clip(a.notes ?? '', 20000, 'the notes');
    if (a.group !== undefined && a.group !== '') {                                       // a wired set: notes live beside the file's `groups`
      const g = String(a.group);
      if (!groupKeys(g)) throw bad(`unknown group ${g}`);
      const cur = sec.notes[g] || { set: '', entries: {} };
      if (a.entry !== undefined && a.entry !== '') { const en = { ...cur.entries }; if (text) en[String(a.entry)] = text; else delete en[String(a.entry)]; cur.entries = en; } else cur.set = text;
      if (cur.set || Object.keys(cur.entries).length) sec.notes[g] = cur; else delete sec.notes[g];
      hit = { group: g, entry: a.entry };
    } else {
      const s = S();
      if (a.entry !== undefined && a.entry !== '') { const e = need(entryOf(s, a.entry), `no entry ${a.entry}`); e.notes = text; touch(e, now); hit = { set: s.id, entry: e.id }; } else { s.notes = text; hit = { set: s.id }; }
      touch(s, now);
    }
  } else if (op === 'remove' || op === 'restore') {
    const undo = op === 'restore', mark = (o) => { if (undo) delete o.removed; else o.removed = now; touch(o, now); };
    if (a.group !== undefined && a.group !== '') {                                       // a wired set of another project: hidden, never deleted
      const g = String(a.group);
      if (!groupKeys(g)) throw bad(`unknown group ${g}`);
      if (pid === model.MAIN) throw bad(`${g} is one of DEMO's shipped sets and stays`);
      sec.hidden = sec.hidden.filter((x) => x !== g); if (!undo) sec.hidden.push(g);
      hit = { group: g };
    } else {
      const s = S();
      if (a.entry === undefined || a.entry === '') { mark(s); hit = { set: s.id }; } else {
        const e = need(entryOf(s, a.entry, undo), `no entry ${a.entry}`);
        if (a.row === undefined || a.row === '') { mark(e); touch(s, now); hit = { set: s.id, entry: e.id }; } else {
          const r = need(rowOf(e, a.row, undo), `no row ${a.row}`); mark(r); touch(e, now); touch(s, now); hit = { set: s.id, entry: e.id, row: r.key };
        }
      }
    }
  } else throw bad('op must be set, entry, row, notes, remove or restore');
  save(raw, pid, sec);
  return { project: pid, ...hit };
}

// ---------------------------------------------------------------- reading
/** The free sets of one project, masked. An owner-only set is named but empty for a crew role (restricted:true). */
export function setsOfProject(project, { set, removed = false, env = process.env } = {}) {
  const p = proj(project), { sec } = load(p.id);
  const crew = isCrew(env);
  let list = model.setsListing(sec, { removed, restricted: (s) => crew && s.access !== 'crew' });
  if (set) { const s = String(set).toLowerCase(); list = list.filter((x) => x.id.toLowerCase() === s || x.title.toLowerCase() === s); }
  return list;
}
/** The wired notes of one project: {group: {set, entries}} (not secret: notes are free text the owner wrote). */
const wiredNotes = (project) => load(proj(project).id).sec.notes;

/** get_credentials / the CLI: wired groups (the project's own only) and free sets of one project, every secret masked. */
function listingUnchecked(project, group, opts = {}) {
  const p = proj(project), s = group ? String(group) : '';
  const isWired = !!s && !!groupKeys(s);
  if (s && !isWired && !setsOfProject(p.id, { set: s, removed: opts.removed }).length) throw bad(`unknown group or set ${s}`);
  const wl = isWired ? wiredListing(s, p.id) : (s ? [] : wiredListing(undefined, p.id));
  return { project: p.id, projects: projectList(), groups: wl, sets: isWired ? [] : setsOfProject(p.id, { set: s || undefined, removed: opts.removed }), notes: wiredNotes(p.id) };
}

/** The hub op and the MCP tool refuse the same input with the same code and words (bad_path); the checks in here and in creds.mjs say bad_input. */
const asBadPath = (fn) => (...args) => {
  try { return fn(...args); } catch (e) { if (e.code === 'bad_input') throw new NjqaError('bad_path', { detail: e.message }); throw e; }
};
export const freeOp = asBadPath(freeOpUnchecked);
export const credentialsListing = asBadPath(listingUnchecked);

/** One value for the owner's own eyes (the hub's eye button, 10 s): a secret row of a free set, or a wired field. Never reachable from MCP. */
export function revealValue(project, a) {
  const p = proj(project);
  if (a.group) {
    const acc = (allAccounts(p.id)[String(a.group)] || []).find((x) => x.id === String(a.account));
    if (!acc || !(String(a.key) in acc.fields)) throw bad('no such field');
    return { value: acc.fields[String(a.key)] };
  }
  const { sec } = load(p.id), s = find(sec, a.set), e = s && entryOf(s, a.entry), r = e && rowOf(e, a.row);
  if (!r) throw bad('no such row');
  return { value: r.value };
}

// ---------------------------------------------------------------- the preview sheet (all projects)
/** Everything across every project for the read-only sheet: free sets plus the wired sets that hold a value, in one shape. Masked. */
export function previewData({ env = process.env } = {}) {
  const sch = schema(), crew = isCrew(env), out = [];
  const label = Object.fromEntries(sch.fields.map((f) => [`${f.group}.${f.key}`, f]));
  const gl = Object.fromEntries(sch.groups.map((g) => [g.id, g]));
  for (const p of projectList()) {
    const { sec } = load(p.id), items = [];
    for (const s of model.setsListing(sec, { restricted: (x) => crew && x.access !== 'crew' })) items.push(s);
    for (const g of wiredListing(undefined, p.id)) {
      const filled = g.accounts.filter((a) => Object.values(a.fields).some((v) => v));
      if (!filled.length) continue;
      const note = sec.notes[g.group] || { set: '', entries: {} };
      items.push({ id: g.group, type: g.group, wired: true, title: g.label_en, title_ar: g.label_ar, notes: note.set, access: 'owner', updated: '', entries: filled.map((a) => ({
        n: a.n, id: a.id, title: a.title, title_ar: a.title_ar, placeholder: a.placeholder, notes: note.entries[a.id] || '', role: a.role, enabled: a.enabled, updated: '',
        rows: Object.keys(a.fields).filter((k) => a.fields[k]).map((k) => { const f = label[`${g.group}.${k}`] || {}; return { key: k, label: f.label_en || k, label_ar: f.label_ar || k, kind: f.secret ? 'secret' : 'text', value: a.fields[k], has_value: true, updated: '' }; }),
      })) });
    }
    out.push({ project: p.id, name: p.name, main: p.main, sets: items });
  }
  return { types: model.TYPES.map((t) => ({ id: t.id, icon: t.icon, wired: t.wired, label_en: t.label_en, label_ar: t.label_ar })), projects: out, gl: Object.keys(gl) };
}
