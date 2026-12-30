// The user's service hierarchy: Project → Group → Service (DATA/hierarchy.json, personal, never in HOME).
// The hub writes it through the data-folder handle (with a browser copy first; newest `updated` wins); MCP and the CLI read and set it
// here so an agent can file a new service under the right group. The seed proposal groups known services by their process diagram directorate.
//   { v:1, updated, projects:[{id, name, groups:[{id, name, services:[KEY]}]}], names?: {KEY: name_ar},
//     tasks?: {KEY: {status: done|blocked|deleted, run, at}} }   review-task status: the Review list shows a ticket only
//   under its status filter; a newer run of the ticket brings it back to Active. «deleted» hides, it never removes a run or a decision.
import path from 'node:path';
import fs from 'node:fs';
import { roots } from './paths.mjs';
import { readJson, atomicWrite, nowIso } from './util.mjs';

export const FILE = 'hierarchy.json';
const file = () => path.join(roots().data, FILE);

class HierarchyError extends Error { constructor(code, message) { super(message); this.code = code; } }

const ID = /^[A-Za-z0-9._-]{1,64}$/;
const TASK_STATUSES = ['done', 'blocked', 'deleted'];
const okName = (s) => typeof s === 'string' && s.trim().length > 0 && s.trim().length <= 120;

/** Throws HierarchyError on a doc the hub could not show; returns a clean copy (trimmed names, v:1). */
export function validate(doc) {
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.projects)) throw new HierarchyError('bad_hierarchy', 'hierarchy needs projects[]');
  const ids = new Set(), keys = new Set();
  const seenId = (id, what) => {
    if (!ID.test(String(id || ''))) throw new HierarchyError('bad_hierarchy', `${what} id must be ASCII letters, digits, . _ - (got ${JSON.stringify(id)})`);
    if (ids.has(id)) throw new HierarchyError('bad_hierarchy', `duplicate id ${id}`);
    ids.add(id);
  };
  const projects = doc.projects.map((p) => {
    seenId(p?.id, 'project');
    if (!okName(p.name)) throw new HierarchyError('bad_hierarchy', `project ${p.id} needs a name (1-120 characters)`);
    const groups = (Array.isArray(p.groups) ? p.groups : []).map((g) => {
      seenId(g?.id, 'group');
      if (!okName(g.name)) throw new HierarchyError('bad_hierarchy', `group ${g.id} needs a name (1-120 characters)`);
      const services = (Array.isArray(g.services) ? g.services : []).map(String);
      for (const k of services) {
        if (!k.trim()) throw new HierarchyError('bad_hierarchy', `empty service key in group ${g.id}`);
        if (keys.has(k)) throw new HierarchyError('bad_hierarchy', `service ${k} is filed twice`);
        keys.add(k);
      }
      return { id: g.id, name: g.name.trim(), services };
    });
    return { id: p.id, name: p.name.trim(), groups };
  });
  const out = { v: 1, updated: typeof doc.updated === 'string' ? doc.updated : nowIso(), projects };
  if (doc.tasks && typeof doc.tasks === 'object') {
    const tasks = {};
    for (const [k, v] of Object.entries(doc.tasks)) {
      if (!v || !TASK_STATUSES.includes(v.status) || !String(k).trim()) continue;
      tasks[k] = { status: v.status, run: typeof v.run === 'string' ? v.run : '', at: typeof v.at === 'string' ? v.at : nowIso() };
    }
    if (Object.keys(tasks).length) out.tasks = tasks;
  }
  if (doc.names && typeof doc.names === 'object') {
    out.names = {};
    for (const [k, v] of Object.entries(doc.names)) if (typeof v === 'string' && v.trim()) out.names[k] = v.trim();
  }
  return out;
}

export function readHierarchy() {
  const d = readJson(file(), null);
  if (!d) return null;
  try { return validate(d); } catch { return null; }
}

function writeHierarchy(doc) {
  const clean = validate({ ...doc, updated: nowIso() });
  atomicWrite(file(), JSON.stringify(clean, null, 2) + '\n');
  return clean;
}

// ---------------------------------------------------------------- groups (process diagram store)
/** Arabic name folded for matching: no diacritics or tatweel, one alef, ة→ه, ى→ي, no leading «طلب», letters and digits only. */
export function fold(s) {
  return String(s || '')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[إأآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/^\s*طلب\s+/, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

let indexCache = null;
/** Rows of reference/flowable/INDEX.md: [{name, directorate}] (the first table only). */
function flowableIndex() {
  if (indexCache) return indexCache;
  const p = path.join(roots().home, 'reference', 'flowable', 'INDEX.md');
  const rows = [];
  let text = '';
  try { text = fs.readFileSync(p, 'utf8'); } catch { return (indexCache = rows); }
  let inTable = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\|\s*الخدمة\s*\|\s*المديرية\s*\|/.test(line)) { inTable = true; continue; }
    if (!inTable) continue;
    if (!line.startsWith('|')) { if (rows.length) break; continue; }
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length < 2 || /^-+$/.test(cells[0])) continue;
    const dir = cells[1];
    if (dir && dir !== '—' && dir !== '-') rows.push({ name: cells[0], directorate: dir });
  }
  return (indexCache = rows);
}

/** The directorate for an Arabic service name, or null: an exact folded match, else the longest name that contains the other. */
export function directorateOf(nameAr) {
  const f = fold(nameAr);
  if (!f) return null;
  const rows = flowableIndex();
  const exact = rows.find((r) => fold(r.name) === f);
  if (exact) return exact.directorate;
  // ponytail: substring match on folded names; a token-overlap score if two groups ever claim one name
  const near = rows.filter((r) => { const g = fold(r.name); return g.length > 6 && (g.includes(f) || f.includes(g)); })
    .sort((a, b) => fold(b.name).length - fold(a.name).length)[0];
  return near ? near.directorate : null;
}

// ---------------------------------------------------------------- services known to the hub
/** Every service in the runs ({id, date, services[]}: a loaded run or a history row), latest run first: [{key, name_ar, code?, run, directorate}] */
function knownServices(runList) {
  const seen = new Map();
  const runs = [...runList].sort((a, b) => (a.date + a.id < b.date + b.id ? 1 : -1));
  for (const run of runs) for (const s of Array.isArray(run?.services) ? run.services : []) {   // a history row an older version wrote may have none
    if (seen.has(s.key)) continue;
    seen.set(s.key, { key: s.key, name_ar: s.name_ar || '', ...(s.code ? { code: s.code } : {}), run: run.id, directorate: directorateOf(s.name_ar) });
  }
  return [...seen.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** {KEY: directorate} for env.js (the hub builds its seed proposal from it). `runs`: history rows are enough, no run is loaded for it. */
export function directorates(runs) {
  const out = {};
  for (const s of knownServices(runs)) if (s.directorate) out[s.key] = s.directorate;
  return out;
}

const slug = (prefix, n) => `${prefix}-${n}`;

/** The first-use proposal: project «DEMO», one group per directorate (index order of first appearance), services by key. */
export function propose(services) {
  const groups = [];
  for (const s of services) {
    if (!s.directorate) continue;
    let g = groups.find((x) => x.name === s.directorate);
    if (!g) groups.push((g = { id: slug('g', groups.length + 1), name: s.directorate, services: [] }));
    g.services.push(s.key);
  }
  return { v: 1, updated: nowIso(), projects: [{ id: 'p-demo', name: 'DEMO', groups }] };
}

function where(doc, key) {
  for (const p of doc?.projects || []) for (const g of p.groups) if (g.services.includes(key)) return { project: p, group: g };
  return null;
}

// ---------------------------------------------------------------- the two tools
export function getHierarchy(loaded) {
  const doc = readHierarchy();
  const svcs = knownServices(loaded.map(({ run }) => run));
  const filedKeys = new Set();
  for (const p of doc?.projects || []) for (const g of p.groups) for (const k of g.services) filedKeys.add(k);
  const services = svcs.map((s) => {
    const w = where(doc, s.key);
    return { ...s, project: w ? w.project.name : null, group: w ? w.group.name : null, status: statusOf(doc, s.key, s.run) };
  });
  // services filed by an agent before any run exists
  for (const k of filedKeys) if (!svcs.find((s) => s.key === k)) {
    const w = where(doc, k);
    services.push({ key: k, name_ar: doc.names?.[k] || '', run: null, directorate: directorateOf(doc.names?.[k]), project: w.project.name, group: w.group.name, status: statusOf(doc, k, null) });
  }
  return { exists: !!doc, file: file(), hierarchy: doc, services, ...(doc ? {} : { proposal: propose(svcs) }) };
}

const nextId = (doc, prefix) => {
  const used = new Set(doc.projects.flatMap((p) => [p.id, ...p.groups.map((g) => g.id)]));
  let n = 1; while (used.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
};
// Exact first, then the folded name: another spelling of a project or a group files into the one that exists.
const sameName = (a, b) => fold(a).toLowerCase() === fold(b).toLowerCase();
const findByName = (list, name) => list.find((x) => x.name === name.trim() || x.id === name.trim()) || list.find((x) => sameName(x.name, name));

/**
 * set_hierarchy. Two forms:
 *   { hierarchy }                                    replace the whole document (validated)
 *   { key, group: "<name or id>" | null, project?, name_ar? }   file one service (group and project are created by name when missing;
 *                                                    project defaults to the only project, or «DEMO»); group null moves it to Ungrouped
 */
export function setHierarchy(input = {}) {
  if (input.hierarchy) {
    const prev = readHierarchy();
    const doc = input.hierarchy.tasks || !prev?.tasks ? input.hierarchy : { ...input.hierarchy, tasks: prev.tasks };
    return { ok: true, ...summary(writeHierarchy(doc)) };
  }
  const key = String(input.key || '').trim();
  if (!key) throw new HierarchyError('bad_input', 'give either hierarchy, or key with group');
  if (!('group' in input)) throw new HierarchyError('bad_input', 'group is required (a name or id, or null for Ungrouped)');
  const doc = JSON.parse(JSON.stringify(readHierarchy() || { v: 1, projects: [] }));
  const own = directorateOf(input.name_ar || doc.names?.[key]);
  if (input.group === 'auto') {
    const w = where(doc, key);
    if (w || !own) return { ok: true, key, project: w?.project.name ?? null, group: w?.group.name ?? null, ...summary(doc) };
    input = { ...input, group: own };
  }
  for (const p of doc.projects) for (const g of p.groups) g.services = g.services.filter((k) => k !== key);
  let placed = null;
  if (input.group != null) {
    const gname = String(input.group).trim();
    if (!okName(gname)) throw new HierarchyError('bad_input', 'group name must be 1-120 characters');
    let proj = null;
    if (input.project) {
      proj = findByName(doc.projects, String(input.project));
      if (!proj) { if (!okName(String(input.project))) throw new HierarchyError('bad_input', 'project name must be 1-120 characters'); doc.projects.push((proj = { id: nextId(doc, 'p'), name: String(input.project).trim(), groups: [] })); }
    }
    let grp = proj ? findByName(proj.groups, gname) : null;
    if (!grp && !proj) for (const p of doc.projects) { const g = findByName(p.groups, gname); if (g) { grp = g; proj = p; break; } }
    if (!proj) {
      proj = doc.projects.length === 1 ? doc.projects[0] : findByName(doc.projects, 'DEMO');
      if (!proj) doc.projects.push((proj = { id: nextId(doc, 'p'), name: 'DEMO', groups: [] }));
    }
    // a directorate typed in other words goes to the service's own directorate group, never to a new one
    if (!grp && own && /^مديرية\s/.test(gname)) grp = findByName(proj.groups, own);
    if (!grp) proj.groups.push((grp = { id: nextId(doc, 'g'), name: gname, services: [] }));
    grp.services.push(key);
    placed = { project: proj.name, group: grp.name };
  }
  if (input.name_ar) doc.names = { ...(doc.names || {}), [key]: String(input.name_ar) };
  const saved = writeHierarchy(doc);
  return { ok: true, key, ...(placed || { project: null, group: null }), ...summary(saved) };
}

/** active | done | blocked | deleted. A status set on an older run lapses once the ticket has a newer run (`latest`). */
function statusOf(doc, key, latest) {
  const t = doc?.tasks?.[key];
  if (!t || !TASK_STATUSES.includes(t.status)) return 'active';
  return t.run && latest && latest !== t.run && latest > t.run ? 'active' : t.status;
}

/**
 * set_review_status {key, status: active|done|blocked|deleted, run?}: the Review task menu. run defaults to the ticket's newest run;
 * active clears the mark. Hides the ticket from the Active list only: no run, review or decision is touched.
 */
export function setReviewStatus(input, loaded) {
  const key = String(input.key || '').trim();
  const status = String(input.status || '');
  if (!key) throw new HierarchyError('bad_input', 'key is required');
  if (status !== 'active' && !TASK_STATUSES.includes(status)) throw new HierarchyError('bad_input', 'status must be active, done, blocked or deleted');
  const known = knownServices(loaded.map(({ run }) => run)).find((s) => s.key === key);
  const doc = JSON.parse(JSON.stringify(readHierarchy() || { v: 1, projects: [] }));
  if (!known && !where(doc, key) && !doc.names?.[key]) throw new HierarchyError('unknown_service', `no ticket ${key} in any run`);
  doc.tasks = doc.tasks || {};
  if (status === 'active') delete doc.tasks[key];
  else doc.tasks[key] = { status, run: String(input.run || known?.run || ''), at: nowIso() };
  const saved = writeHierarchy(doc);
  return { ok: true, key, status, run: saved.tasks?.[key]?.run || null };
}

function summary(doc) {
  return { updated: doc.updated, projects: doc.projects.length, groups: doc.projects.reduce((n, p) => n + p.groups.length, 0) };
}
