// Knowledge: a short, verified rule distilled from SEVERAL lessons of the same project and topic. A lesson is one incident's rule;
// knowledge is what several of them agree on, written once, approved by the owner, and given to agents ahead of the single lessons.
//
//   DATA/knowledge/<project-slug>/knowledge.jsonl   append-only, one record per line; a change is a NEW record with the same id and rev+1, the highest
//                                                   rev wins, nothing is ever deleted or rewritten.
//   record {v:1, id:"K-<10 hex>", rev, project, topic, statement_ar, statement_en, sources:[lesson ids], confidence, status: draft|active|retired,
//           stale?, merged_into?, created, updated, by:{id,name_ar,name_en}, note?}
//   project  the project's NAME ("DEMO"); an id ("p-demo") or any case resolves to it (resolveProject). A project never sees another's knowledge:
//            every read and write takes a project, agents read only NJQA_PROJECT's (default one project). A lesson's project = its scope.project (what an edit changes), else its
//            `project` field, else one project (old lines are never rewritten: the default is applied on read).
//   confidence  the active source lessons + their hits (what the evidence weighs now).
//   distill  deterministic, no model call (ponytail: the draft text is the strongest lesson's rule; Claude rewrites it with knowledge_set `rewrite`):
//            per project and topic (a lesson's topic, else its service, else its type, else «عام»), the active lessons no knowledge entry covers yet,
//            3 or more -> a DRAFT of up to 6 sources (most hits, then newest); drafts whose sources overlap by half or more merge into the older one;
//            a source lesson that was retired marks its entry `stale` and lowers its confidence. An entry the owner retired still counts as covering
//            its sources, so a rejected draft does not come back.
//   approval only the owner activates, retires or edits (the hub's buttons, through the bridge); an agent may only `rewrite` a draft's text.
// skills/nj-qa/scripts/knowledge_store.py reads the same files for the brief (the active entries of the run's project).
import path from 'node:path';
import crypto from 'node:crypto';
import { roots } from './paths.mjs';
import { DATA_FILE } from './data-files.mjs';
import { readJson, readJsonl, listDir, appendLine, nowIso } from './util.mjs';
import { InputError } from './ledger.mjs';
import { norm, scrub, listLessons } from './lessons.mjs';
import { whoAmI } from './lessons-io.mjs';

export const STATUSES = ['draft', 'active', 'retired'];
export const SET_ACTIONS = ['rewrite', 'activate', 'retire', 'edit'];
export const OWNER_ACTIONS = ['activate', 'retire', 'edit'];
const MIN_LESSONS = 3;          // lessons on one topic before a draft appears
export const MAX_SOURCES = 6;          // sources of one draft: one idea, not a heap
const GENERAL = 'عام';
export const FORMAT = 'njqa-knowledge';
export const LIMITS = { bytes: 5 * 1024 * 1024, records: 5000, statement: 600, topic: 120, sources: 200 };
const ID = /^K-[0-9a-f]{10}$/;
const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const TOOL = { id: 'tool', name_ar: 'الأداة', name_en: 'NJ-QA' };

// ------------------------------------------------------------------ projects
/** name/id (lower case) -> the project's name, from DATA/projects/<id>/project.json; one project is always known. */
export function projectIndex(data = roots().data) {
  const m = new Map([['demo', 'DEMO'], ['p-demo', 'DEMO']]);
  const dir = path.join(data, 'projects');
  for (const e of listDir(dir).filter((x) => x.isDirectory())) {
    const p = readJson(path.join(dir, e.name, 'project.json'), null);
    if (!p || typeof p !== 'object') continue;
    const name = oneLine(p.name || p.id || e.name);
    for (const k of [p.id, e.name, name]) if (k) m.set(oneLine(k).toLowerCase(), name);
  }
  return m;
}
/** The project `sel` names (id or name, any case; empty = NJQA_PROJECT, else one project) as its name; a name nobody registered stays as typed. */
export function resolveProject(sel, data = roots().data, idx = projectIndex(data)) {
  const s = oneLine(sel) || oneLine(process.env.NJQA_PROJECT) || 'DEMO';
  return idx.get(s.toLowerCase()) || s;
}
/** The folder name of a project: lower case, every run of characters other than letters, digits, . _ - is one hyphen (knowledge_store.py does the same). */
export const projectSlug = (project) => String(project ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}_.-]+/gu, '-').replace(/^-+|-+$/g, '') || 'general';
export const knowledgeFile = (project, data = roots().data) => path.join(data, DATA_FILE.knowledge(projectSlug(project)));
const lessonProject = (l, idx) => resolveProject(l.scope?.project || l.project || 'DEMO', undefined, idx);
const topicOf = (l) => oneLine(l.topic || l.scope?.service || l.scope?.type) || GENERAL;

// ------------------------------------------------------------------ reading
/** id -> the latest record (the highest rev; a later line wins a tie) of one project. */
export function foldKnowledge(project, data = roots().data) {
  const P = resolveProject(project, data), out = new Map();
  for (const e of readJsonl(knowledgeFile(P, data))) {
    if (!ID.test(String(e.id || '')) || !STATUSES.includes(e.status) || projectSlug(resolveProject(e.project, data)) !== projectSlug(P)) continue;
    const old = out.get(e.id);
    if (!old || (e.rev || 1) >= (old.rev || 1)) out.set(e.id, e);
  }
  return out;
}

/** Every project that can hold knowledge: the registered ones, those with a knowledge folder and those named by a lesson. one project first. */
function knowledgeProjects(data = roots().data) {
  const names = new Set(projectIndex(data).values());
  const idx = projectIndex(data);
  for (const e of listDir(path.join(data, 'knowledge')).filter((x) => x.isDirectory())) {
    const r = readJsonl(path.join(data, DATA_FILE.knowledge(e.name))).find((x) => x.project);
    if (r) names.add(resolveProject(r.project, data, idx));
  }
  for (const l of listLessons({}, data).lessons) names.add(lessonProject(l, idx));
  return ['DEMO', ...[...names].filter((n) => n !== 'DEMO').sort((a, b) => a.localeCompare(b))];
}

const lessonsOf = (P, data) => {
  const idx = projectIndex(data);
  const key = projectSlug(P);
  return listLessons({}, data).lessons.filter((l) => projectSlug(lessonProject(l, idx)) === key);
};

/** The entries of one project (newest first within a topic: highest confidence first), each with its source lessons.
 *  -> {project, projects, entries, counts{active,draft,retired,stale,total}, topics} (counts and topics cover every entry of the project). */
export function listKnowledge({ project, status, data = roots().data } = {}) {
  const P = resolveProject(project, data), byId = new Map(lessonsOf(P, data).map((l) => [l.id, l]));
  const all = [...foldKnowledge(P, data).values()];
  const counts = { active: 0, draft: 0, retired: 0, stale: 0, total: all.length };
  for (const k of all) { counts[k.status]++; if (k.stale && k.status !== 'retired') counts.stale++; }
  const entries = all.filter((k) => !status || k.status === status)
    .sort((a, b) => (a.topic < b.topic ? -1 : a.topic > b.topic ? 1 : (b.confidence || 0) - (a.confidence || 0) || (a.id < b.id ? -1 : 1)))
    .map((k) => ({ ...k, sources_detail: (k.sources || []).map((id) => { const l = byId.get(id); return l ? { id, rule: l.rule, status: l.status, hits: l.hits || 0 } : { id, rule: '', status: 'missing', hits: 0 }; }) }));
  return { project: all[0]?.project || P, projects: knowledgeProjects(data), entries, counts, topics: [...new Set(all.map((k) => k.topic))].sort() };
}

// ------------------------------------------------------------------ distill
const short = (rule) => { const t = scrub(oneLine(rule)); return t.length <= 240 ? t : t.slice(0, 240).replace(/\s+\S*$/, '') + '…'; };
const ARABIC = /[؀-ۿ]/;
const when = (l) => String(l.created || l.at || '');
const strength = (a, b) => (b.hits || 0) - (a.hits || 0) || (when(a) < when(b) ? 1 : when(a) > when(b) ? -1 : 0) || (a.id < b.id ? -1 : 1);   // most hits, then newest
const kid = (project, topic, sources) => 'K-' + crypto.createHash('sha1').update(`${project}|${norm(topic)}|${[...sources].sort().join(',')}`, 'utf8').digest('hex').slice(0, 10);
const weigh = (k, byId) => { const live = (k.sources || []).map((id) => byId.get(id)).filter((l) => l && l.status === 'active'); return live.length + live.reduce((n, l) => n + (l.hits || 0), 0); };

/** Did a distill result change a file? One answer for the bridge op and the MCP tool: a refreshed confidence is written too. */
export const distillChanged = (r) => !!(r.created.length || r.merged.length || r.stale.length || r.refreshed.length);

/** Grow and purify one project's knowledge. Idempotent: a second run writes nothing. No model call. -> {project, created[ids], merged[{id, into}], stale[ids], refreshed[ids]} */
export function distill({ project, data = roots().data } = {}) {
  const P = resolveProject(project, data), file = knowledgeFile(P, data);
  const lessons = lessonsOf(P, data), byId = new Map(lessons.map((l) => [l.id, l]));
  const cur = foldKnowledge(P, data), at = nowIso(), out = { project: P, created: [], merged: [], stale: [], refreshed: [] };
  const put = (rec) => { cur.set(rec.id, rec); appendLine(file, rec); };
  const bump = (k, patch) => put({ ...k, ...patch, rev: (k.rev || 1) + 1, updated: nowIso() });

  // 1 purify: a retired source marks its entry stale and lowers its confidence; a restored one clears it
  for (const k of [...cur.values()].filter((x) => x.status !== 'retired')) {
    const stale = (k.sources || []).some((id) => byId.get(id)?.status === 'retired'), confidence = weigh(k, byId);
    if (stale === !!k.stale && confidence === k.confidence) continue;
    if (stale && !k.stale) out.stale.push(k.id); else out.refreshed.push(k.id);
    bump(k, { stale, confidence });
  }

  // 2 grow: the active lessons no entry covers (a retired entry still covers: the owner said no)
  const covered = new Set([...cur.values()].flatMap((k) => k.sources || []));
  const topics = new Map();
  for (const l of lessons.filter((x) => x.status === 'active' && !covered.has(x.id))) topics.set(topicOf(l), [...(topics.get(topicOf(l)) || []), l]);
  for (const [topic, group] of [...topics.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    let rest = [...group].sort(strength);
    while (rest.length >= MIN_LESSONS) {
      const pick = rest.slice(0, MAX_SOURCES); rest = rest.slice(MAX_SOURCES);
      const lead = pick[0], sources = pick.map((l) => l.id).sort(), arabic = ARABIC.test(lead.rule);
      const rec = { v: 1, id: kid(P, topic, sources), rev: 1, project: P, topic, statement_ar: arabic ? short(lead.rule) : '', statement_en: arabic ? '' : short(lead.rule), sources,
        confidence: 0, status: 'draft', created: at, updated: at, by: TOOL, note: arabic ? 'drafted from the strongest lesson; needs an English twin' : 'drafted from the strongest lesson; needs the Arabic wording' };
      rec.confidence = weigh(rec, byId);
      if (cur.has(rec.id)) continue;
      put(rec); out.created.push(rec.id);
    }
  }

  // 3 purify: drafts that share half of their sources (of the smaller one) are one idea: the older keeps it, the newer is retired as merged
  const drafts = () => [...cur.values()].filter((k) => k.status === 'draft').sort((a, b) => (a.created < b.created ? -1 : a.created > b.created ? 1 : a.id < b.id ? -1 : 1));
  for (let again = true; again;) {
    again = false;
    const ds = drafts();
    for (let i = 0; i < ds.length && !again; i++) for (let j = i + 1; j < ds.length && !again; j++) {
      const a = ds[i], b = ds[j], sa = new Set(a.sources), shared = b.sources.filter((id) => sa.has(id)).length;
      if (!shared || shared / Math.min(a.sources.length, b.sources.length) < 0.5) continue;
      const sources = [...new Set([...a.sources, ...b.sources])].sort();
      bump(a, { sources, confidence: weigh({ sources }, byId) });
      bump(b, { status: 'retired', merged_into: a.id, note: `merged into ${a.id}` });
      out.merged.push({ id: b.id, into: a.id }); again = true;
    }
  }
  return out;
}

// ------------------------------------------------------------------ the owner's and the agents' writes
const ownerBy = (data) => { const w = whoAmI({ data }); return { id: w.id, name_ar: w.name_ar, name_en: w.name_en }; };
/** rewrite (a DRAFT's text only: the one thing an agent may do) | activate (draft or retired -> active) | retire | edit (text, any state).
 *  activate, retire and edit are the owner's: `owner:true` comes only from the hub's bridge, or from an MCP call the owner confirmed.
 *  A change is a new record, same id, rev+1; the sources and the creation date stay. -> the record. */
export function setKnowledge({ project, id, action, statement_ar, statement_en, who }, { data = roots().data, owner = false } = {}) {
  if (!SET_ACTIONS.includes(action)) throw new InputError(`action must be one of ${SET_ACTIONS.join(', ')}`, 'bad_action');
  if (OWNER_ACTIONS.includes(action) && !owner) throw new InputError(`${action} is the owner's: only the owner presses it in the hub (agents may only rewrite a draft)`, 'owner_only');
  const P = resolveProject(project, data), old = foldKnowledge(P, data).get(String(id));
  if (!old) throw new InputError(`no knowledge ${id} in project ${P}`, 'unknown_knowledge');
  const next = { ...old, rev: (old.rev || 1) + 1, updated: nowIso(), by: owner ? ownerBy(data) : { id: 'agent', name_ar: oneLine(who) || 'وكيل', name_en: oneLine(who) || 'agent' } };
  const text = () => {
    if (statement_ar === undefined && statement_en === undefined) throw new InputError(`${action} needs statement_ar or statement_en`, 'bad_input');
    for (const [k, v] of [['statement_ar', statement_ar], ['statement_en', statement_en]]) if (v !== undefined) next[k] = scrub(oneLine(v)).slice(0, LIMITS.statement);
    if (!next.statement_ar && !next.statement_en) throw new InputError('the statement cannot be empty', 'bad_input');
    delete next.note;
  };
  if (action === 'rewrite') { if (old.status !== 'draft') throw new InputError('only a draft can be rewritten by an agent', 'bad_state'); text(); }
  else if (action === 'edit') text();
  else if (action === 'activate') {
    if (old.status === 'active') throw new InputError('already active', 'bad_state');
    if (!old.statement_ar && !old.statement_en) throw new InputError('a statement is needed before activating', 'bad_input');
    next.status = 'active'; delete next.merged_into;
  } else { if (old.status === 'retired') throw new InputError('already retired', 'bad_state'); next.status = 'retired'; }
  appendLine(knowledgeFile(P, data), next);
  return next;
}

// ------------------------------------------------------------------ export / import (the lead connects these to the tool-export bundle)
/** {format, v, exported_at, projects:{name:[record]}}: the latest record of every entry, of one project or of all. The store is only read. */
export function exportKnowledge(project, data = roots().data) {
  const names = project ? [resolveProject(project, data)] : knowledgeProjects(data), projects = {};
  for (const P of names) { const recs = [...foldKnowledge(P, data).values()].sort((a, b) => (a.id < b.id ? -1 : 1)); if (recs.length) projects[recs[0].project] = recs; }
  return { format: FORMAT, v: 1, exported_at: nowIso(), projects };
}

const check = (r, P) => {
  if (!r || typeof r !== 'object' || !ID.test(String(r.id || '')) || !STATUSES.includes(r.status)) return null;
  const s = (x, n) => scrub(oneLine(x)).slice(0, n), src = Array.isArray(r.sources) ? r.sources.slice(0, LIMITS.sources).map((x) => oneLine(x).slice(0, 60)).filter(Boolean) : [];
  const rec = { v: 1, id: r.id, rev: Number.isInteger(r.rev) && r.rev > 0 ? r.rev : 1, project: P, topic: s(r.topic, LIMITS.topic) || GENERAL, statement_ar: s(r.statement_ar, LIMITS.statement), statement_en: s(r.statement_en, LIMITS.statement),
    sources: src, confidence: Number.isFinite(r.confidence) ? Math.max(0, Math.floor(r.confidence)) : 0, status: r.status, created: s(r.created, 40) || nowIso(), updated: s(r.updated, 40) || s(r.created, 40) || nowIso(),
    by: r.by && typeof r.by === 'object' ? { id: s(r.by.id, 40), name_ar: s(r.by.name_ar, 60), name_en: s(r.by.name_en, 60) } : TOOL };
  if (r.stale) rec.stale = true;
  if (r.merged_into && ID.test(String(r.merged_into))) rec.merged_into = r.merged_into;
  if (r.note) rec.note = s(r.note, 200);
  return rec;
};
/** Merge an exported object into this data folder: per entry the newest rev (a tie: the later `updated`) wins; the same file twice adds nothing; a
 *  project's entries stay in that project; nothing is deleted. Status travels as it was approved on the exporting install. -> {added, updated, skipped} */
export function importKnowledge(obj, { data = roots().data } = {}) {
  if (!obj || typeof obj !== 'object' || obj.format !== FORMAT || !obj.projects || typeof obj.projects !== 'object') throw new InputError('this is not an NJ-QA knowledge file', 'bad_knowledge_file');
  if (!Number.isInteger(obj.v) || obj.v > 1) throw new InputError('the knowledge file is from a newer NJ-QA; update first', 'knowledge_file_newer');
  const sum = { added: 0, updated: 0, skipped: 0 }, idx = projectIndex(data);
  let n = 0;
  for (const [name, recs] of Object.entries(obj.projects)) {
    const P = resolveProject(name, data, idx);
    if (!oneLine(name) || !Array.isArray(recs)) continue;
    const cur = foldKnowledge(P, data);
    for (const raw of recs) {
      if (++n > LIMITS.records) throw new InputError(`more than ${LIMITS.records} entries`, 'knowledge_file_too_big');
      const rec = check(raw, P);
      if (!rec) { sum.skipped++; continue; }
      const old = cur.get(rec.id);
      if (old && (old.rev > rec.rev || (old.rev === rec.rev && String(old.updated) >= String(rec.updated)))) { sum.skipped++; continue; }
      appendLine(knowledgeFile(P, data), rec); cur.set(rec.id, rec);
      sum[old ? 'updated' : 'added']++;
    }
  }
  return sum;
}
