// Lessons export / import with attribution: «⬇️ تصدير الدروس» / «⬆️ استيراد الدروس» in Settings › 📚 الدروس, the MCP tools
// lessons_export / lessons_import, and the «من أضاف الدروس» block of History. One .json file (photos are small data URLs, kept once per person in
// `contributors`, so no .zip is needed). Exporting never changes the store; importing only appends records to DATA/lessons/lessons.jsonl.
//
//   file  {format:"njqa-lessons", v:1, exported_at, tool_version, exported_by:{id, name_ar, name_en, install_id?}, contributors:{id:{name_ar, name_en, photo?}},
//          counts, index:{by_place:{project:{directorate:{service:[ids]}}}, by_kind, by_type, by_role, by_status, all}, lessons:[record + authored_by? + trace?]}
//   merge one lesson = same normalised rule AND same normalised scope. A match keeps its status and gains the new contributors in `trace`
//          (a new record, rev+1); no match = a new record with status `candidate` and origin `import`; a retired one in the file is skipped.
//          Each trace entry {by:{id, name_ar, name_en}, from_file, imported_at, original_id} is added once (by.id + original_id), so a second import of
//          the same file adds nothing. The importer's own lessons coming back never add himself to a trace.
//   DATA/lessons/contributors.json   {id:{name_ar, name_en, photo?, first_at, last_at}}: the people the trace names (photos live here, not per lesson).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { roots } from './paths.mjs';
import { readJson, readText, appendLine, atomicWrite, nowIso } from './util.mjs';
import { readVersion } from './version.mjs';
import { DATA_FILE } from './data-files.mjs';
import { foldStore, storeFile, norm, lessonId, scrub, SCOPE_KEYS, KINDS, ROLES, STATUSES } from './lessons.mjs';

export const FORMAT = 'njqa-lessons';
export const FORMAT_V = 1;
export const LIMITS = { bytes: 5 * 1024 * 1024, lessons: 5000, rule: 2000, why: 4000, name: 60, photo: 400 * 1024, contributors: 500, trace: 50 };
const PHOTO = /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const CID = /^C-[0-9a-f]{10}$/;
const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const str = (s, max) => (typeof s === 'string' ? oneLine(s).slice(0, max) : '');

const contributorsFile = (data = roots().data) => path.join(data, 'lessons', 'contributors.json');
export const readContributors = (data = roots().data) => { const c = readJson(contributorsFile(data), {}); return c && typeof c === 'object' && !Array.isArray(c) ? c : {}; };

/** A refusal the hub shows as is: code, English message, Arabic message. */
export function ioError(code, en, ar) { return Object.assign(new Error(en), { code, message_ar: ar }); }

/** One person's id: the names (so a reinstall keeps it), or the install id when no name is set. */
export function personId(name_ar, name_en, install_id = '') {
  const basis = norm(name_ar) || norm(name_en) ? `${norm(name_en)}|${norm(name_ar)}` : `install|${install_id}`;
  return 'C-' + crypto.createHash('sha1').update(basis, 'utf8').digest('hex').slice(0, 10);
}

/** The owner of this install: the profile's names (Settings › «الملف الشخصي»), the photo when set, the install id when one exists. */
export function whoAmI({ data = roots().data, home = roots().home } = {}) {
  const p = readJson(path.join(data, DATA_FILE.profile), null) || {};
  const install_id = (readText(path.join(home, 'install-id'), '') || '').trim();
  const me = { id: personId(p.name_ar, p.name_en, install_id), name_ar: str(p.name_ar, LIMITS.name), name_en: str(p.name_en, LIMITS.name) };
  if (typeof p.photo === 'string' && PHOTO.test(p.photo) && p.photo.length <= LIMITS.photo) me.photo = p.photo;
  if (/^[0-9a-f-]{36}$/i.test(install_id)) me.install_id = install_id;
  return me;
}

const scopeKey = (scope) => SCOPE_KEYS.map((k) => norm(scope?.[k] || '')).join('|');
const sameKey = (l) => `${norm(l.rule)}\u0001${scopeKey(l.scope)}`;
const ANY = '(any)';

/** Where a lesson sits: project › directorate › service, from DATA/hierarchy.json when its service is filed there. */
function placer(data) {
  const h = readJson(path.join(data, 'hierarchy.json'), null);
  const map = new Map();
  for (const p of (Array.isArray(h?.projects) ? h.projects : [])) for (const g of (Array.isArray(p.groups) ? p.groups : [])) for (const k of (Array.isArray(g.services) ? g.services : [])) {
    const at = { project: String(p.name || p.id), directorate: String(g.name || g.id) };
    map.set(norm(k), at);
    if (h.names?.[k]) map.set(norm(h.names[k]), at);
  }
  return (l) => {
    const svc = l.scope?.service;
    const at = svc ? map.get(norm(svc)) : null;
    return { project: at?.project || l.scope?.project || ANY, directorate: at?.directorate || ANY, service: svc || ANY };
  };
}

const sortObj = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, Array.isArray(o[k]) ? o[k].sort() : o[k] && typeof o[k] === 'object' ? sortObj(o[k]) : o[k]]));
function buildIndex(lessons, data) {
  const place = placer(data), by_place = {}, by_kind = {}, by_type = {}, by_role = {}, by_status = {};
  const push = (o, k, id) => (o[k] = o[k] || []).push(id);
  for (const l of lessons) {
    const p = place(l);
    ((by_place[p.project] = by_place[p.project] || {})[p.directorate] = by_place[p.project][p.directorate] || {});
    push(by_place[p.project][p.directorate], p.service, l.id);
    push(by_kind, l.source?.kind || 'run', l.id); push(by_type, l.scope?.type || ANY, l.id); push(by_role, l.scope?.role || ANY, l.id); push(by_status, l.status || 'active', l.id);
  }
  return { by_place: sortObj(by_place), by_kind: sortObj(by_kind), by_type: sortObj(by_type), by_role: sortObj(by_role), by_status: sortObj(by_status), all: lessons.map((l) => l.id).sort() };
}

const freeName = (dir, base) => { for (let i = 1; ; i++) { const f = path.join(dir, i === 1 ? `${base}.json` : `${base}-${i}.json`); if (!fs.existsSync(f)) return f; } };

/** Export every lesson (the latest record of each) into one .json. `out`: a folder or a .json path (default DATA/exports); an existing file is never
 *  replaced (-2, -3 …). The store is only read. -> {path, lessons, contributors, bytes} */
export function exportLessons({ data = roots().data, home = roots().home, out, statuses, plain = false } = {}) {
  // statuses: only those statuses (the tool export ships `['active']`); plain: no photo and no install id (a package is searched for both; the names stay)
  const me = whoAmI({ data, home }), people = readContributors(data), contributors = {};
  if (plain) { delete me.photo; delete me.install_id; }
  const lessons = [...foldStore(data).values()].filter((l) => !statuses || statuses.includes(l.status)).sort((a, b) => (a.id < b.id ? -1 : 1)).map((l) => {
    const rec = { ...l };
    if (l.origin !== 'import') rec.authored_by = me.id;   // the exporter's own lesson
    for (const t of l.trace || []) if (t?.by?.id && !contributors[t.by.id]) {
      const p = people[t.by.id] || t.by;
      contributors[t.by.id] = { name_ar: p.name_ar || '', name_en: p.name_en || '', ...(p.photo && !plain ? { photo: p.photo } : {}) };
    }
    return rec;
  });
  contributors[me.id] = { name_ar: me.name_ar, name_en: me.name_en, ...(me.photo ? { photo: me.photo } : {}) };
  const at = nowIso(), counts = { total: lessons.length, active: 0, candidate: 0, retired: 0 };
  for (const l of lessons) counts[l.status] = (counts[l.status] || 0) + 1;
  const doc = { format: FORMAT, v: FORMAT_V, exported_at: at, tool_version: readVersion(home, ''),
    exported_by: { id: me.id, name_ar: me.name_ar, name_en: me.name_en, ...(me.install_id ? { install_id: me.install_id } : {}) },
    contributors, counts, index: buildIndex(lessons, data), lessons };
  const base = `NJ-QA-lessons-${at.slice(0, 16).replace(/[:T]/g, (c) => (c === 'T' ? '-' : ''))}`;
  let file;
  if (out && /\.json$/i.test(String(out))) { const f = path.resolve(String(out)); file = fs.existsSync(f) ? freeName(path.dirname(f), path.basename(f, '.json')) : f; }
  else file = freeName(path.resolve(String(out || path.join(data, 'exports'))), base);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const text = JSON.stringify(doc, null, 1) + '\n';
  fs.writeFileSync(file, text, { encoding: 'utf8', flag: 'wx' });
  return { path: file, lessons: lessons.length, contributors: Object.keys(contributors).length, bytes: Buffer.byteLength(text) };
}

// ------------------------------------------------------------------ import: validation (the file is data only: nothing in it is run or followed)
const BAD = (detail) => ioError('bad_lessons_file', `This is not an NJ-QA lessons file: ${detail}`, `هذا ليس ملف دروس من NJ-QA صالحاً: ${detail}`);
function person(x) {
  if (!x || typeof x !== 'object' || !CID.test(String(x.id || ''))) return null;
  return { id: x.id, name_ar: str(x.name_ar, LIMITS.name), name_en: str(x.name_en, LIMITS.name) };
}
/** text -> the checked document. Throws a plain refusal (Arabic + English) on the wrong format, a newer version, a size over the limits or a bad shape. */
export function parseLessonsFile(text) {
  if (typeof text !== 'string' || !text.trim()) throw BAD('the file is empty');
  if (Buffer.byteLength(text) > LIMITS.bytes) throw ioError('lessons_file_too_big', `The file is over ${LIMITS.bytes / 1048576} MB`, `الملف أكبر من ${LIMITS.bytes / 1048576} ميغابايت، فلم يُستورد.`);
  let d; try { d = JSON.parse(text.replace(/^﻿/, '')); } catch { throw BAD('it is not JSON'); }
  if (!d || typeof d !== 'object' || d.format !== FORMAT) throw BAD('the format mark is missing');
  if (!Number.isInteger(d.v) || d.v < 1) throw BAD('no version');
  if (d.v > FORMAT_V) throw ioError('lessons_file_newer', `The file was made by a newer NJ-QA (format ${d.v}); update NJ-QA first`, `الملف من نسخة أحدث من NJ-QA (الصيغة ${d.v})؛ حدّث NJ-QA أولاً ثم استورده.`);
  if (!Array.isArray(d.lessons)) throw BAD('no list of lessons');
  if (d.lessons.length > LIMITS.lessons) throw ioError('lessons_file_too_big', `More than ${LIMITS.lessons} lessons`, `في الملف أكثر من ${LIMITS.lessons} درس، فلم يُستورد.`);
  const by = person(d.exported_by);
  if (!by) throw BAD('the exporter is missing');
  const contributors = {};
  const cs = d.contributors && typeof d.contributors === 'object' && !Array.isArray(d.contributors) ? Object.entries(d.contributors) : [];
  if (cs.length > LIMITS.contributors) throw BAD('too many people');
  for (const [id, c] of cs) {
    const p = person({ ...(c || {}), id });
    if (!p) continue;
    if (typeof c.photo === 'string' && PHOTO.test(c.photo) && c.photo.length <= LIMITS.photo) p.photo = c.photo;
    contributors[id] = p;
  }
  if (!contributors[by.id]) contributors[by.id] = by;
  const lessons = d.lessons.map((l, i) => {
    if (!l || typeof l !== 'object' || typeof l.rule !== 'string') throw BAD(`lesson ${i + 1} has no rule`);
    if (l.rule.length > LIMITS.rule || (l.why != null && String(l.why).length > LIMITS.why)) throw BAD(`lesson ${i + 1} is too long`);
    const scope = {};
    for (const k of SCOPE_KEYS) { const v = str(l.scope?.[k], 200); if (v && (k !== 'role' || ROLES.includes(v))) scope[k] = v; }
    const trace = (Array.isArray(l.trace) ? l.trace.slice(0, LIMITS.trace) : []).map((t) => {
      const p = person(t?.by);
      return p ? { by: p, from_file: str(t.from_file, 200), imported_at: str(t.imported_at, 40), original_id: str(t.original_id, 60) } : null;
    }).filter(Boolean);
    return { id: str(l.id, 60), rule: l.rule, why: typeof l.why === 'string' ? l.why : '', scope,
      source: { kind: KINDS.includes(l.source?.kind) ? l.source.kind : 'run', ref: str(l.source?.ref, 300) },
      status: STATUSES.includes(l.status) ? l.status : 'candidate', created: str(l.created, 40), authored_by: CID.test(String(l.authored_by || '')) ? l.authored_by : '', trace };
  });
  return { exported_at: str(d.exported_at, 40), exported_by: by, contributors, lessons };
}

/** The import plan and, with apply:true, its records. Never deletes or overwrites: only appends. -> {apply, file, new, merged, skipped, by_contributor:[…]} */
export function importLessonsFile({ text, from_file = 'lessons.json', apply = false, data = roots().data, home = roots().home } = {}) {
  const doc = parseLessonsFile(text);
  from_file = path.basename(String(from_file || 'lessons.json')).slice(0, 200);
  const me = whoAmI({ data, home }), now = nowIso();
  const cur = foldStore(data), byKey = new Map(), ids = new Set(cur.keys());
  for (const x of cur.values()) byKey.set(sameKey(x), x);
  const people = {}, sum = { new: 0, merged: 0, skipped: 0 }, per = {}, writes = [];
  const bump = (p, what) => { const r = per[p.id] || (per[p.id] = { id: p.id, name_ar: p.name_ar, name_en: p.name_en, new: 0, merged: 0, skipped: 0, ...(p.id === me.id ? { me: true } : {}) }); r[what]++; sum[what]++; };
  for (const L of doc.lessons) {
    const rule = scrub(oneLine(L.rule)), why = scrub(oneLine(L.why));
    const author = doc.contributors[L.authored_by] || (L.trace.length ? null : doc.exported_by);
    const entries = [...L.trace];
    if (author) entries.push({ by: { id: author.id, name_ar: author.name_ar, name_en: author.name_en }, from_file, imported_at: now, original_id: L.id });
    const who = entries.length ? entries[entries.length - 1].by : doc.exported_by;
    const theirs = entries.filter((e) => e.by.id !== me.id);
    if (!rule) { bump(who, 'skipped'); continue; }
    const k = sameKey({ rule, scope: L.scope }), local = byKey.get(k);
    if (local) {
      const have = new Set((local.trace || []).map((t) => `${t.by?.id}|${t.original_id}`)), add = [];
      for (const e of theirs) { const key = `${e.by.id}|${e.original_id}`; if (!have.has(key)) { have.add(key); add.push(e); } }
      if (!add.length) { bump(who, 'skipped'); continue; }
      const rec = { ...local, rev: (local.rev || 1) + 1, at: now, trace: [...(local.trace || []), ...add].slice(-LIMITS.trace) };
      byKey.set(k, rec); writes.push(rec); bump(who, 'merged');
      for (const e of add) people[e.by.id] = e.by;
      continue;
    }
    if (L.status === 'retired') { bump(who, 'skipped'); continue; }
    let id = lessonId(rule);
    if (ids.has(id)) id = /^[A-Z]-[0-9a-f]{6,}$/.test(L.id) && !ids.has(L.id) ? L.id : lessonId(`${rule}|${scopeKey(L.scope)}`);
    if (ids.has(id)) { bump(who, 'skipped'); continue; }
    const seen = new Set(), trace = theirs.filter((e) => { const key = `${e.by.id}|${e.original_id}`; if (seen.has(key)) return false; seen.add(key); return true; }).slice(-LIMITS.trace);
    const rec = { v: 1, id, rev: 1, rule, why, scope: L.scope, source: L.source, created: /^\d{4}-\d{2}-\d{2}/.test(L.created) ? L.created : now, at: now, status: 'candidate', origin: 'import', trace };
    ids.add(id); byKey.set(k, rec); writes.push(rec); bump(who, 'new');
    for (const e of trace) people[e.by.id] = e.by;
  }
  if (apply && writes.length) {
    const file = storeFile(data);
    for (const r of writes) appendLine(file, r);
    const book = readContributors(data);
    for (const id of Object.keys(people)) {
      const p = { ...people[id], ...(doc.contributors[id] || {}) }, old = book[id] || {};
      book[id] = { name_ar: p.name_ar || old.name_ar || '', name_en: p.name_en || old.name_en || '', ...(p.photo || old.photo ? { photo: p.photo || old.photo } : {}), first_at: old.first_at || now, last_at: now };
    }
    atomicWrite(contributorsFile(data), JSON.stringify(book, null, 1) + '\n');
  }
  const by_contributor = Object.values(per).sort((a, b) => (b.new + b.merged) - (a.new + a.merged) || (a.id < b.id ? -1 : 1))
    .map((r) => ({ ...r, ...(doc.contributors[r.id]?.photo ? { photo: doc.contributors[r.id].photo } : {}) }));
  return { apply: !!apply, applied: !!apply && writes.length > 0, file: from_file, exported_by: doc.exported_by, exported_at: doc.exported_at, lessons_in_file: doc.lessons.length, ...sum, by_contributor };
}

/** Who wrote the lessons: the owner (every lesson not imported as new) and each person in a trace. For History's «من أضاف الدروس» and the rows of
 *  Settings › 📚 الدروس. photos:false leaves the pictures out. -> {owner, people:[{id, name_ar, name_en, photo?, owner?, lessons, status{}, by_kind{}, by_type{}, by_role{}, first_import, last_import}]} */
export function lessonPeople({ data = roots().data, home = roots().home, photos = true } = {}) {
  const me = whoAmI({ data, home }), book = readContributors(data), rows = new Map();
  const row = (id, p) => rows.get(id) || rows.set(id, { id, name_ar: p?.name_ar || '', name_en: p?.name_en || '', ...(photos && p?.photo ? { photo: p.photo } : {}), ...(id === me.id ? { owner: true } : {}),
    lessons: 0, status: { active: 0, candidate: 0, retired: 0 }, by_kind: {}, by_type: {}, by_role: {}, first_import: null, last_import: null }).get(id);
  const count = (r, l) => { r.lessons++; r.status[l.status] = (r.status[l.status] || 0) + 1; const inc = (o, k) => { o[k] = (o[k] || 0) + 1; }; inc(r.by_kind, l.source?.kind || 'run'); inc(r.by_type, l.scope?.type || ANY); inc(r.by_role, l.scope?.role || ANY); };
  row(me.id, me);
  for (const l of foldStore(data).values()) {
    if (l.origin !== 'import') count(rows.get(me.id), l);
    const done = new Set();
    for (const t of l.trace || []) {
      const id = t?.by?.id; if (!id || done.has(id)) continue; done.add(id);
      const r = row(id, { ...t.by, ...(book[id] || {}) });
      if (id !== me.id || l.origin === 'import') count(r, l);
      if (t.imported_at) { if (!r.first_import || t.imported_at < r.first_import) r.first_import = t.imported_at; if (!r.last_import || t.imported_at > r.last_import) r.last_import = t.imported_at; }
    }
  }
  const owner = { id: me.id, name_ar: me.name_ar, name_en: me.name_en, ...(photos && me.photo ? { photo: me.photo } : {}) };
  const people = [...rows.values()].sort((a, b) => (b.owner ? 1 : 0) - (a.owner ? 1 : 0) || b.lessons - a.lessons || (a.id < b.id ? -1 : 1));
  return { owner, people };
}
