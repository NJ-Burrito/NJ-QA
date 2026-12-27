// The knowledge bundle. Both exports (tools/export-version.mjs and
// tools/pack.ps1 through tools/make-bundle.mjs) write TWO files into the staged package:
//   bundle/lessons.njqa-lessons.json   the owner's ACTIVE lessons, the lessons-io format (attribution by name; no photo, no install id)
//   bundle/knowledge.json              {format:"njqa-knowledge", v:1, exported_at, tool_version, decisions, estimates, hierarchy, projects, knowledge?}
// and every install / update / first start (mcp/lib/migrate.mjs step 2.0-3, so setup, update.mjs and the hub's first run all pass it) brings them in:
// lessons through importLessonsFile (deduped, a second run adds nothing), knowledge merged without overwriting the receiver's newer entries; nothing of the receiver's own is deleted.
// Knowledge = what the tool learned that is not a lesson: the estimate calibration history and each project's project.json. Never: credentials, settings.local.json,
// profile.json, runs, notifications, state, and NEVER the owner's Review: no decisions and no ticket tree / ticket names, because every ticket in the
// receiver's hierarchy shows as an «active» row in their «المراجعة» and colleagues found work they never did waiting for them. Only `retract` travels: the owner's
// ticket keys and run ids, so an install that took an older bundle removes exactly those (reviewRetract below), never a ticket it has a run of its own for.
import fs from 'node:fs';
import path from 'node:path';
import { roots, safeId } from './paths.mjs';
import { plainIconIni } from './roots.mjs';
import { readJson, readText, atomicWrite, nowIso, isObj } from './util.mjs';
import { exportLessons, importLessonsFile } from './lessons-io.mjs';
import { readVersion } from './version.mjs';
import { validate as validateHierarchy } from './hierarchy.mjs';
import { exportKnowledge, importKnowledge } from './knowledge.mjs';   // the per-project Knowledge store (DATA/knowledge/<project>/knowledge.jsonl) joins the bundle under "knowledge"

export const FORMAT = 'njqa-knowledge';
export const FORMAT_V = 1;
const BUNDLE_DIR = 'bundle';
const LESSONS_FILE = 'lessons.njqa-lessons.json';
const KNOWLEDGE_FILE = 'knowledge.json';

const INI = ['[.ShellClassInfo]', 'IconResource=..' + String.fromCharCode(92) + 'brand' + String.fromCharCode(92) + 'folder-icons' + String.fromCharCode(92) + 'folder-nj-qa.ico,0', '[NJ-QA]', 'Owner=njqa', ''].join(String.fromCharCode(13, 10));

const ruling = (it) => isObj(it) && it.decision && (it.decision !== 'approve' || String(it.note || '').trim() || it.answer);

function decisionsOf(data) {
  const out = {}, root = path.join(data, 'decisions');
  let runs = []; try { runs = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()); } catch { /* none */ }
  for (const r of runs) {
    for (const f of fs.readdirSync(path.join(root, r.name)).filter((n) => n.endsWith('.json'))) {
      const d = readJson(path.join(root, r.name, f), null);
      if (!isObj(d) || !isObj(d.items)) continue;
      const items = Object.fromEntries(Object.entries(d.items).filter(([, it]) => ruling(it)));
      if (Object.keys(items).length) out[`${r.name}/${f.replace(/\.json$/, '')}`] = { run: d.run || r.name, service: d.service || f.replace(/\.json$/, ''), items };
    }
  }
  return out;
}

const projectsOf = (data) => {
  const out = {}, root = path.join(data, 'projects');
  let ds = []; try { ds = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()); } catch { /* none */ }
  for (const d of ds) { const p = readJson(path.join(root, d.name, 'project.json'), null); if (isObj(p)) out[d.name] = p; }
  return out;
};

/** The knowledge document of a data folder (read only). */
function buildKnowledge({ data = roots().data, home = roots().home } = {}) {
  const h = readJson(path.join(data, 'hierarchy.json'), null);
  let hierarchy = null;
  if (h) { try { const v = validateHierarchy(h); hierarchy = { projects: v.projects, ...(v.names ? { names: v.names } : {}) }; } catch { /* a tree the hub could not show is not shipped */ } }
  const est = readJson(path.join(data, 'estimate-rates.json'), null);
  const doc = { format: FORMAT, v: FORMAT_V, exported_at: nowIso(), tool_version: readVersion(home, ''),
    estimates: Array.isArray(est?.history) ? est.history : [], projects: projectsOf(data),
    retract: { tickets: [...new Set([...(hierarchy?.projects || []).flatMap((p) => p.groups.flatMap((g) => g.services)), ...Object.keys(hierarchy?.names || {})])].sort(),
      runs: Object.values(decisionsOf(data)).map((d) => d.run).filter((r, i, a) => a.indexOf(r) === i).sort() } };
  try { doc.knowledge = exportKnowledge(undefined, data); } catch { /* the store is optional */ }
  return doc;
}

/** Export side: writes bundle/ into the staged tool copy `top`. -> counts */
export function writeBundle(top, { data = roots().data, home = roots().home } = {}) {
  const dir = path.join(top, BUNDLE_DIR);
  fs.mkdirSync(dir, { recursive: true });
  // a package folder carries the tool's folder icon like every other (same depth as lessons/; the first run on the receiver flags it)
  const ini = path.join(home, 'lessons', 'desktop.ini');
  fs.writeFileSync(path.join(dir, 'desktop.ini'), fs.existsSync(ini) ? plainIconIni(fs.readFileSync(ini)) : INI);
  const lessonsFile = path.join(dir, LESSONS_FILE);
  fs.rmSync(lessonsFile, { force: true });
  const l = exportLessons({ data, home, out: lessonsFile, statuses: ['active'], plain: true });
  const k = buildKnowledge({ data, home });
  fs.writeFileSync(path.join(dir, KNOWLEDGE_FILE), JSON.stringify(k, null, 1) + '\n', 'utf8');
  return { lessons: l.lessons, estimates: k.estimates.length, projects: Object.keys(k.projects).length, retract: k.retract.tickets.length + k.retract.runs.length };
}

// ---------------------------------------------------------------- install side
const newer = (a, b) => String(a || '') > String(b || '');

function mergeEstimates(inc, data) {
  if (!Array.isArray(inc) || !inc.length) return 0;
  const file = path.join(data, 'estimate-rates.json'), cur = readJson(file, {}), doc = isObj(cur) ? cur : {};
  const hist = Array.isArray(doc.history) ? doc.history : [], at = new Map(hist.map((r, i) => [`${r.run}|${r.service}`, i]));
  let n = 0;
  for (const r of inc) {
    if (!isObj(r) || !r.run || !r.service) continue;
    const k = `${r.run}|${r.service}`;
    if (!at.has(k)) { at.set(k, hist.length); hist.push(r); n++; } else if (newer(r.at, hist[at.get(k)].at)) { hist[at.get(k)] = r; n++; }
  }
  if (n) { hist.sort((a, b) => String(a.at || '').localeCompare(String(b.at || ''))); atomicWrite(file, JSON.stringify({ ...doc, history: hist }, null, 1) + '\n'); }
  return n;
}

function mergeProjects(inc, data) {
  let n = 0;
  for (const [id, p] of Object.entries(isObj(inc) ? inc : {})) {
    let file; try { file = path.join(data, 'projects', safeId(id), 'project.json'); } catch { continue; }
    if (fs.existsSync(file) || !isObj(p)) continue;
    atomicWrite(file, JSON.stringify(p, null, 1) + '\n'); n++;
  }
  return n;
}

/** The owner's tickets an older bundle merged into this install: each retract ticket key leaves the tree, its name and its task mark, and each
 *  retract run's decisions folder moves to DATA/backup/imported-review/<run>/, but only where this install has no run of its own (DATA/runs/<run> or any
 *  DATA/runs/<x>/<key>). Once per install (DATA/backup/imported-review/done.json records the pass), so a ticket the receiver files later stays. -> count */
function reviewRetract(know, data) {
  const rt = isObj(know?.retract) ? know.retract : null, tickets = Array.isArray(rt?.tickets) ? rt.tickets.map(String) : [], runs = Array.isArray(rt?.runs) ? rt.runs.map(String) : [];
  if (!tickets.length && !runs.length) return 0;
  const bk = path.join(data, 'backup', 'imported-review'), doneFile = path.join(bk, 'done.json'), done = readJson(doneFile, {}) || {};
  const stampOf = String(know.exported_at || '');
  if (Object.keys(done).length) return 0;   // one pass per install: from 2.0.29 nothing plants the owner's tickets, so a later package must not touch a ticket filed by hand
  const dirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; } };
  const ownRuns = new Set(dirs(path.join(data, 'runs'))), ownKeys = new Set([...ownRuns].flatMap((x) => dirs(path.join(data, 'runs', x))));
  let n = 0;
  const hf = path.join(data, 'hierarchy.json'), h = readJson(hf, null);
  if (isObj(h) && Array.isArray(h.projects)) {
    const gone = new Set(tickets.filter((k) => !ownKeys.has(k)));
    let changed = false;
    // a group the retract empties goes too, and a project left without groups (a group or project that was already empty stays: its id may be the receiver's own seed)
    for (const p of h.projects) {
      const had = (p.groups || []).length;
      p.groups = (p.groups || []).filter((g) => { const keep = (g.services || []).filter((k) => !gone.has(k)); if (keep.length === (g.services || []).length) return true; n += g.services.length - keep.length; g.services = keep; changed = true; return keep.length > 0; });
      p.dropped = had > 0 && !p.groups.length;
    }
    h.projects = h.projects.filter((p) => !p.dropped).map(({ dropped, ...p }) => p);
    for (const m of ['names', 'tasks']) if (isObj(h[m])) for (const k of Object.keys(h[m])) if (gone.has(k)) { delete h[m][k]; changed = true; if (m === 'names') n++; }
    if (changed) { fs.mkdirSync(bk, { recursive: true }); fs.copyFileSync(hf, path.join(bk, `hierarchy.before-${nowIso().replace(/[-:]/g, '').slice(0, 15)}.json`)); atomicWrite(hf, JSON.stringify({ ...h, updated: nowIso() }, null, 2) + '\n'); }
  }
  for (const run of runs) {
    let id; try { id = safeId(run); } catch { continue; }
    const from = path.join(data, 'decisions', id);
    if (ownRuns.has(id) || !fs.existsSync(from)) continue;
    const to = path.join(bk, id);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.cpSync(from, to, { recursive: true });   // copied first: nothing is lost if the move stops half way
    fs.rmSync(from, { recursive: true, force: true });
    n++;
  }
  fs.mkdirSync(bk, { recursive: true });
  atomicWrite(doneFile, JSON.stringify({ ...done, [stampOf]: nowIso() }, null, 1) + '\n');
  return n;
}

/** Install side: the bundle in `home` into `data`. Idempotent; never deletes. -> {found, lessons:{new,merged,skipped}, decisions, estimates, hierarchy, projects, knowledge, errors[]} */
export function installBundle({ data = roots().data, home = roots().home } = {}) {
  const dir = path.join(home, BUNDLE_DIR), r = { found: false, lessons: { new: 0, merged: 0, skipped: 0 }, decisions: 0, estimates: 0, hierarchy: 0, projects: 0, knowledge: 0, retracted: 0, errors: [] };
  const lessons = readText(path.join(dir, LESSONS_FILE), null), know = readJson(path.join(dir, KNOWLEDGE_FILE), null);
  if (lessons == null && !know) return r;
  r.found = true;
  if (lessons != null) {
    try { const x = importLessonsFile({ text: lessons, from_file: LESSONS_FILE, apply: true, data, home }); r.lessons = { new: x.new, merged: x.merged, skipped: x.skipped }; }
    catch (e) { r.errors.push(`lessons: ${e.message}`); }
  }
  if (isObj(know) && know.format === FORMAT && Number.isInteger(know.v) && know.v <= FORMAT_V) {
    // decisions and hierarchy of an older bundle are ignored
    for (const [name, fn] of [['estimates', () => mergeEstimates(know.estimates, data)], ['projects', () => mergeProjects(know.projects, data)], ['retracted', () => reviewRetract(know, data)],
      ['knowledge', () => (know.knowledge ? Number(importKnowledge(know.knowledge, { data })?.added ?? 0) || 0 : 0)]]) {
      try { r[name] = fn(); } catch (e) { r.errors.push(`${name}: ${e.message}`); }
    }
  } else if (know) r.errors.push('knowledge.json: unknown format or a newer version; update NJ-QA first');
  return r;
}
