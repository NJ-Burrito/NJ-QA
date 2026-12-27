// Durable lessons (docs/2.0/checkpoints/learning.md): what the tool learned in earlier runs and sessions, kept in the DATA folder so a new
// run inherits it. The hub's «📚 الدروس / Lessons» panel, the MCP tools lessons_list / lessons_set and the CLI `lessons-import` use these
// functions; skills/nj-qa/scripts/lessons_store.py reads and appends the same files for the crew (mcp/test/lessons.test.mjs proves norm() and
// lessonId() give the same answer in both languages).
//
//   DATA/lessons/lessons.jsonl   append-only. One record per line: {v:1, id, rev, rule, why, scope{project?,preset?,type?,service?,role?},
//                                source{kind,ref}, created, at, status, by?, project?}. `project` (the lesson's project, default one project when
//                                a line has none) is what knowledge (mcp/lib/knowledge.mjs) groups by; a scope.project wins over it. A change is a NEW record with the same id; the last one wins.
//                                A line is never deleted or rewritten (retiring is a record). status: active | candidate | retired.
//   DATA/lessons/hits.jsonl      one line per print to an agent {at, run, agent, role, ids}: the source of hits and last_used.
//   <tool>/lessons/seed-session.jsonl   the testing-method lessons of the owner's sessions, checked in so a coworker's install has them too.
import path from 'node:path';
import crypto from 'node:crypto';
import { roots } from './paths.mjs';
import { readJsonl, readText, appendLine, nowIso, listDir } from './util.mjs';
import { InputError } from './ledger.mjs';
import { redactString } from './creds.mjs';
import { CREW_ROLES } from './verdicts.mjs';
import { DATA_FILE } from './data-files.mjs';

export const SCOPE_KEYS = ['project', 'preset', 'type', 'service', 'role'];
export const STATUSES = ['active', 'candidate', 'retired'];
export const KINDS = ['run', 'decision', 'wall', 'session', 'import-1.0'];
export const SET_ACTIONS = ['accept', 'edit', 'retire', 'restore'];
/** The crew roles a lesson can be scoped to: the ones that do the testing work (not the monitor, the catch-all or the maintainer). */
export const ROLES = CREW_ROLES.filter((r) => !['monitor', 'other', 'maintainer'].includes(r));

// ------------------------------------------------------------------ the shared text rules (the Python side has the same two functions)
const TASHKEEL = /[ً-ْـ]/g;
/** NFKC, lower case, Arabic diacritics and tatweel dropped, every run of non-letter non-digit characters is one space. */
export const norm = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(TASHKEEL, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const lessonId = (rule) => 'L-' + crypto.createHash('sha1').update(norm(rule), 'utf8').digest('hex').slice(0, 10);
const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** A lesson never carries a credential or a personal value (the owner's rule): every secret of the credential files is masked, then an email, a
 *  10-digit number (a national ID or a phone), a «password: value» pair and the staging back-office user name are replaced. A 11-12 digit request
 *  serial is not personal and stays. The Python writer has the same regular expressions (lessons_store.scrub). */
export const SCRUBS = [[/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '<email>'], [/(?<!\d)(?:07\d{8}|\d{10})(?!\d)/g, '<number>'], [/\b(password|passwd|pwd|pin|otp|token)\s*[:=]\s*\S+/gi, '$1: <hidden>'], [/\bTU\d\b/g, 'the back-office account']];
export function scrub(s) {
  let t = String(s ?? '');
  try { t = redactString(t); } catch { /* no credential files to read */ }
  for (const [re, to] of SCRUBS) t = t.replace(re, to);
  return t;
}

export const storeFile = (data = roots().data) => path.join(data, DATA_FILE.lessons);
const hitsFile = (data = roots().data) => path.join(data, 'lessons', 'hits.jsonl');

// ------------------------------------------------------------------ reading
/** id -> the latest record of that lesson. */
export function foldStore(data = roots().data) {
  const out = new Map();
  for (const e of readJsonl(storeFile(data))) if (e.id && typeof e.rule === 'string') out.set(e.id, e);
  return out;
}

function hitsByLesson(data) {
  const n = new Map(), last = new Map();
  for (const h of readJsonl(hitsFile(data))) for (const id of h.ids || []) { n.set(id, (n.get(id) || 0) + 1); if (String(h.at || '') > (last.get(id) || '')) last.set(id, String(h.at || '')); }
  return { n, last };
}

const scopeText = (l) => SCOPE_KEYS.map((k) => l.scope?.[k]).filter(Boolean).join(' ');

/** The lessons, newest first, with hits and last_used. Filters (all optional, AND): status, source (kind), project/preset/type/service/role
 *  (a lesson matches when it names that value; scope:'none' = lessons with no scope at all), q (text in the rule, why or scope).
 *  -> { lessons, counts{active,candidate,retired,total}, by_source{kind:n}, scopes[] } where the counts and the sources are over ALL lessons. */
export function listLessons(f = {}, data = roots().data) {
  const { n, last } = hitsByLesson(data);
  const all = [...foldStore(data).values()].map((x) => ({ ...x, hits: n.get(x.id) || 0, last_used: last.get(x.id) || null }))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? -1 : 1));
  const counts = { active: 0, candidate: 0, retired: 0, total: all.length }, by_source = {}, scopes = new Set();
  for (const l of all) {
    counts[l.status] = (counts[l.status] || 0) + 1;
    by_source[l.source?.kind || 'run'] = (by_source[l.source?.kind || 'run'] || 0) + 1;
    for (const k of SCOPE_KEYS) if (l.scope?.[k]) scopes.add(`${k}:${l.scope[k]}`);
  }
  const q = norm(f.q || '');
  let lessons = all.filter((l) => (!f.status || l.status === f.status) && (!f.source || (l.source?.kind || 'run') === f.source)
    && SCOPE_KEYS.every((k) => !f[k] || String(l.scope?.[k] || '').toLowerCase() === String(f[k]).toLowerCase())
    && (f.scope !== 'none' || !scopeText(l))
    && (!q || norm(`${l.rule} ${l.why} ${scopeText(l)} ${l.id}`).includes(q)));
  if (f.limit) lessons = lessons.slice(0, Number(f.limit));
  return { lessons, counts, by_source, scopes: [...scopes].sort() };
}

// ------------------------------------------------------------------ writing
function cleanScope(s) {
  const out = {};
  for (const k of SCOPE_KEYS) {
    const v = oneLine(s?.[k]);
    if (!v) continue;
    if (k === 'role' && !ROLES.includes(v)) throw new InputError(`role must be one of ${ROLES.join(', ')}`, 'bad_scope');
    out[k] = v;
  }
  return out;
}

/** A new lesson unless one with this id or the same normalised rule exists (in any status, so a retired lesson is not brought back by a re-import).
 *  `seen` (a Map of id -> record, optional) lets a dry run or an import batch do the same check without the file. -> the record or null. */
export function addIfNew({ rule, why, scope, source, status = 'active', id, created, by }, data = roots().data, { dry = false, seen } = {}) {
  rule = scrub(oneLine(rule));
  if (!rule) return null;
  const cur = seen || foldStore(data);
  const lid = id || lessonId(rule);
  const key = norm(rule);
  if (cur.has(lid) || [...cur.values()].some((x) => norm(x.rule) === key)) return null;
  const at = nowIso();
  const sc = cleanScope(scope);
  const rec = { v: 1, id: lid, rev: 1, rule, why: scrub(oneLine(why)), project: sc.project || 'DEMO', scope: sc, source: { kind: source?.kind || 'run', ref: oneLine(source?.ref) }, created: created || at, at, status, ...(by ? { by } : {}) };
  cur.set(lid, rec);
  if (!dry) appendLine(storeFile(data), rec);
  return rec;
}

/** accept (candidate -> active) | edit (rule, why, scope: a new record, same id) | retire | restore (retired -> active). The record keeps its source and
 *  creation date; rev goes up by one. Nothing is deleted. */
export function setLesson({ id, action, rule, why, scope, by = 'the owner' }, data = roots().data) {
  if (!SET_ACTIONS.includes(action)) throw new InputError(`action must be one of ${SET_ACTIONS.join(', ')}`, 'bad_action');
  const cur = foldStore(data), old = cur.get(String(id));
  if (!old) throw new InputError(`no lesson ${id}`, 'unknown_lesson');
  const next = { ...old, rev: (old.rev || 1) + 1, at: nowIso(), by };
  if (action === 'accept') { if (old.status !== 'candidate') throw new InputError('only a candidate can be accepted', 'bad_state'); next.status = 'active'; }
  else if (action === 'retire') { if (old.status === 'retired') throw new InputError('already retired', 'bad_state'); next.status = 'retired'; }
  else if (action === 'restore') { if (old.status !== 'retired') throw new InputError('only a retired lesson can be restored', 'bad_state'); next.status = 'active'; }
  else {
    if (rule === undefined && why === undefined && scope === undefined) throw new InputError('edit needs a rule, a why or a scope', 'bad_input');
    if (rule !== undefined) {
      next.rule = oneLine(rule);
      if (!next.rule) throw new InputError('the rule cannot be empty', 'bad_input');
      if ([...cur.values()].some((x) => x.id !== old.id && norm(x.rule) === norm(next.rule))) throw new InputError('another lesson already says this', 'duplicate');
    }
    if (why !== undefined) next.why = oneLine(why);
    if (scope !== undefined) next.scope = cleanScope(scope);
  }
  appendLine(storeFile(data), next);
  return next;
}

// ------------------------------------------------------------------ the carry-over (migration 2.0-2 and `lessons-import`)
/** The testing-method lessons of the owner's sessions, shipped with the tool. */
export const seedFile = (home = roots().home) => path.join(home, 'lessons', 'seed-session.jsonl');
export function readSeed(home = roots().home) {
  return readJsonl(seedFile(home)).filter((e) => typeof e.rule === 'string' && e.rule.trim());
}

const DEMO_SCOPE = { project: 'DEMO', preset: 'demo-portal' };
// sections of the 1.0 lessons.md about how agents work, not about the one project portal: no scope
const GLOBAL_MD_SECTIONS = [/running as an agent/i];
const clean = (s) => oneLine(String(s).replace(/\*\*/g, '').replace(/`/g, ''));

/** references/lessons.md -> [{rule, why, scope, ref}]. Every bullet is one lesson; «Not a bug» rulings and corrections get the same prefix
 *  the `learn` command gives its durable lesson, so the same ruling is one lesson, not two. A trailing «(date, run key)» is dropped. */
export function parseLessonsMd(text) {
  const out = [];
  let h2 = '', h3 = '', cur = null;
  const flush = () => { if (cur) { out.push(cur); cur = null; } };
  for (const raw of String(text).split(/\r?\n/)) {
    let m;
    if ((m = /^##\s+(.+)$/.exec(raw))) { flush(); h2 = m[1].trim(); h3 = ''; continue; }
    if (/^#\s/.test(raw)) { flush(); continue; }
    if ((m = /^\*\*(.+?)\*\*\s*$/.exec(raw))) { flush(); h3 = m[1].trim(); continue; }
    if ((m = /^\s*-\s+(.*)$/.exec(raw))) { flush(); cur = { text: m[1], h2, h3 }; continue; }
    if (cur && /^\s+\S/.test(raw)) cur.text += ' ' + raw.trim();
    else if (!raw.trim()) flush();
  }
  flush();
  return out.map((b) => {
    let t = clean(b.text).replace(/\s*\((?:\d{4}-\d{2}-\d{2}),[^)]*\)\.?$/, '').trim();
    const ruling = /^not a bug/i.test(b.h2), fix = /corrections to bug drafts/i.test(b.h2);
    if (ruling) t = 'Not a bug: ' + t; else if (fix) t = 'Bug draft correction: ' + t;
    const heads = [b.h2, b.h3].filter(Boolean).join(' · ');
    return { rule: t, why: `From the NJ-QA 1.0 lessons file, section «${heads || 'top'}»; the reason is part of the text.`, scope: GLOBAL_MD_SECTIONS.some((r) => r.test(b.h2) || r.test(b.h3)) ? {} : DEMO_SCOPE, ref: `lessons.md · ${heads || 'top'}` };
  }).filter((x) => x.rule.length > 8 && x.rule !== 'old');
}

/** Every lessons.jsonl of the 1.0 runs (a 2.0 line carries v:2 and is not imported: it reaches the store by promotion or by the owner). */
function runLessonLines(from10) {
  const out = [];
  for (const r of listDir(path.join(from10, 'runs')).filter((e) => e.isDirectory())) {
    const files = [[path.join(from10, 'runs', r.name, 'lessons.jsonl'), r.name]];
    for (const w of listDir(path.join(from10, 'runs', r.name)).filter((e) => e.isDirectory())) files.push([path.join(from10, 'runs', r.name, w.name, 'lessons.jsonl'), `${r.name}/${w.name}`]);
    for (const [f, ref] of files) for (const e of readJsonl(f)) if (typeof e.rule === 'string' && !e.repeat_of && !(e.v >= 2)) out.push({ ...e, ref });
  }
  return out;
}

/** Idempotent carry-over into `data`: the shipped session seed, the 1.0 runs' lessons.jsonl (read only) and the 1.0 references/lessons.md.
 *  Deduplicated by normalised rule text (a lesson already in the store, retired ones included, is a duplicate). dry:true writes nothing.
 *  -> { dry, sources:{ key:{read, added, duplicates} }, added, duplicates } */
/** The lesson counter travels with an export: the owner's hits ship as lessons/seed-hits.jsonl and are ADDED to each install's own
 *  hits.jsonl, never replacing or removing a line, so the counts sum. A hit is one line {at, role, ids}; the same line is never added twice. */
const seedHitsFile = (home = roots().home) => path.join(home, 'lessons', 'seed-hits.jsonl');
const hitKey = (h) => `${h.at || ''}|${h.role || ''}|${(h.ids || []).join(',')}`;
/** Export side: the owner's hits merged into the copy's seed-hits (agent and run names left out). Returns how many were added. */
export function packHits(top, data) {
  const file = seedHitsFile(top), have = new Set(readJsonl(file).map(hitKey));
  let n = 0;
  for (const h of readJsonl(hitsFile(data))) {
    if (!Array.isArray(h.ids) || !h.ids.length) continue;
    const line = { at: h.at, role: h.role, ids: h.ids, from: 'shipped' };
    if (have.has(hitKey(line))) continue;
    have.add(hitKey(line)); appendLine(file, line); n++;
  }
  return n;
}
/** Install side, every start: the shipped hits not yet in this install's counter are appended. Returns how many. */
export function mergeSeedHits({ data = roots().data, home = roots().home } = {}) {
  const have = new Set(readJsonl(hitsFile(data)).map(hitKey));
  let n = 0;
  for (const h of readJsonl(seedHitsFile(home))) {
    if (!Array.isArray(h.ids) || have.has(hitKey(h))) continue;
    have.add(hitKey(h)); appendLine(hitsFile(data), h); n++;
  }
  return n;
}

/** A newer tool version ships a newer text of a lesson this install already has (same id): take it, unless this user edited or retired that lesson
 *  here (an edit carries `by`). Appends a new revision, nothing is deleted. Returns how many were updated. */
export function refreshSeedLessons({ data = roots().data, home = roots().home } = {}) {
  const cur = foldStore(data);
  let n = 0;
  for (const e of readSeed(home)) {
    const x = cur.get(e.id);
    if (!x || x.by || x.status === 'retired') continue;
    const rule = scrub(oneLine(e.rule)), why = scrub(oneLine(e.why));
    if (rule === x.rule && why === (x.why || '')) continue;
    appendLine(storeFile(data), { ...x, rule, why, scope: cleanScope(e.scope), rev: (x.rev || 1) + 1, at: nowIso() });
    n++;
  }
  return n;
}

export function importLessons({ data = roots().data, home = roots().home, from10 = data, tool = home, dry = false } = {}) {
  const seen = foldStore(data);
  const sources = {};
  const take = (key, items) => {
    const s = sources[key] = { read: 0, added: 0, duplicates: 0 };
    for (const it of items) {
      s.read++;
      const rec = addIfNew(it, data, { dry, seen });
      if (rec) s.added++; else s.duplicates++;
    }
  };
  take('session seed', readSeed(home).map((e) => ({ rule: e.rule, why: e.why, scope: e.scope, source: e.source || { kind: 'session', ref: 'seed-session.jsonl' }, id: e.id, created: e.created || e.at })));
  take('1.0 runs (lessons.jsonl)', runLessonLines(from10).map((e) => ({ rule: e.rule, why: e.why || `A rule of NJ-QA 1.0 run ${e.ref}${e.cause ? ` (cause: ${e.cause})` : ''}.`, scope: DEMO_SCOPE, source: { kind: 'import-1.0', ref: e.ref }, created: e.at })));
  const md = readText(path.join(tool, 'skills', 'nj-qa', 'references', 'lessons.md'), '');
  take('1.0 lessons.md', parseLessonsMd(md).map((x) => ({ rule: x.rule, why: x.why, scope: x.scope, source: { kind: 'import-1.0', ref: x.ref } })));
  const added = Object.values(sources).reduce((n, s) => n + s.added, 0), duplicates = Object.values(sources).reduce((n, s) => n + s.duplicates, 0);
  return { dry, data, sources, added, duplicates };
}
