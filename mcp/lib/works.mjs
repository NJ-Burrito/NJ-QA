// NJ-QA 2 work model (docs/2.0/03-ARCHITECTURE.md sections 1-2): any project, any type. A "work" is what 1.0 called a service: one
// folder runs/<run>/<work>/ with an optional work.json {v:2, id, project, type, platforms[], name, preset, lifecycle}. A folder without
// work.json is a 1.0 one project run and reads as preset demo-portal, so every 1.0 run renders as before. Presets are data (presets/<id>/preset.json).
import path from 'node:path';
import fs from 'node:fs';
import { roots, safeId, joinInside } from './paths.mjs';
import { readJson, atomicWrite, nowIso, msOf, exists, isDir, listDir, appendLine, sendToRecycleBinAsync } from './util.mjs';
import { InputError } from './ledger.mjs';
import { kickDailyMail } from './daily-mail.mjs';

export const TYPES = ['web', 'saas', 'mobile', 'desktop', 'cli', 'skill', 'library', 'document', 'media', 'idea', 'other'];
export const PLATFORMS = ['web', 'windows', 'macos', 'linux', 'android', 'ios'];
const LIFECYCLE = ['active', 'finished', 'archived'];
export const WORK_ACTIONS = ['finish', 'archive', 'restore', 'delete'];
const LEGACY_PRESET = 'demo-portal';

// ------------------------------------------------------------------ presets
let cache = null;
export function presets() {
  if (cache) return cache;
  const dir = path.join(roots().home, 'presets');
  cache = listDir(dir).filter((e) => e.isDirectory()).map((e) => readJson(path.join(dir, e.name, 'preset.json'), null)).filter((p) => p && p.id);
  return cache;
}
export const presetById = (id) => presets().find((p) => p.id === id) || null;
/** The preset a type falls to when none is named: one whose types list it, else its main type, else generic. */
export function presetFor(type) {
  const all = presets();
  return all.find((p) => p.id !== LEGACY_PRESET && (p.types || [p.type]).includes(type)) || all.find((p) => p.id === 'generic') || null;
}

// ------------------------------------------------------------------ reading
/** work.json of a work folder, completed with the 1.0 defaults; never null. */
export function readWork(dir, key = path.basename(dir)) {
  const w = readJson(path.join(dir, 'work.json'), null);
  if (!w || typeof w !== 'object') return { v: 1, id: key, legacy: true, preset: LEGACY_PRESET, type: 'web', platforms: ['web'], project: 'DEMO', lifecycle: 'active' };
  const p = presetById(w.preset) || presetFor(w.type);
  return { v: 2, id: key, project: w.project || '', type: TYPES.includes(w.type) ? w.type : 'other', platforms: (w.platforms || []).filter((x) => PLATFORMS.includes(x)),
    name: w.name || key, ...(w.target ? { target: w.target } : {}), preset: p?.id || 'generic', lifecycle: LIFECYCLE.includes(w.lifecycle) ? w.lifecycle : 'active', created: w.created, ...(w.finished ? { finished: w.finished } : {}), ...(w.archived ? { archived: w.archived } : {}) };
}

// ------------------------------------------------------------------ creating
const today = () => nowIso().slice(0, 10);
const slug = (s) => String(s || '').trim().replace(/\s+/g, '-').replace(/[^A-Za-z0-9._-]/g, '_').replace(/^[-_.]+|[-_.]+$/g, '').slice(0, 60);

/** New project (projects/<id>/project.json), idempotent by id. */
function ensureProject({ id, name, type, platforms = [] }) {
  const pid = slug(id || name);
  if (!pid) throw new InputError('project name is required', 'bad_project');
  const f = path.join(roots().data, 'projects', pid, 'project.json');
  const cur = readJson(f, null);
  if (cur) return cur;
  const doc = { v: 2, id: pid, name: name || pid, type: TYPES.includes(type) ? type : 'other', platforms: platforms.filter((x) => PLATFORMS.includes(x)), created: nowIso() };
  fs.mkdirSync(path.dirname(f), { recursive: true });
  atomicWrite(f, JSON.stringify(doc, null, 1) + '\n');
  return doc;
}
export function listProjects() {
  const dir = path.join(roots().data, 'projects');
  return listDir(dir).filter((e) => e.isDirectory()).map((e) => readJson(path.join(dir, e.name, 'project.json'), null)).filter(Boolean);
}

/** «➕ start another»: a new work in a project. run defaults to today's date (a future-dated run id makes tokens.py drop today's records). */
export function createWork({ project, name, type, platforms = [], preset, run, id, target }) {
  if (!name || !String(name).trim()) throw new InputError('name is required', 'bad_name');
  if (!TYPES.includes(type)) throw new InputError(`type must be one of ${TYPES.join(', ')}`, 'bad_type');
  if (preset && !presetById(preset)) throw new InputError(`unknown preset ${preset}`, 'bad_preset');
  const proj = ensureProject({ name: project || name, type, platforms });
  let runId; try { runId = safeId(run || today()); } catch { throw new InputError('run id must be letters, digits . _ - and not start with a dot', 'bad_input'); }
  let key = slug(id || name) || 'work';
  const runDir = path.join(roots().runs, runId);
  for (let i = 2; exists(path.join(runDir, key)); i++) key = `${slug(id || name)}-${i}`;
  const dir = path.join(runDir, key);
  fs.mkdirSync(dir, { recursive: true });
  if (!exists(path.join(runDir, 'run.json'))) atomicWrite(path.join(runDir, 'run.json'), JSON.stringify({ title: `NJ-QA ${runId}`, date: runId.slice(0, 10) }) + '\n');
  const p = presetById(preset) || presetFor(type);
  const where = String(target || '').trim().slice(0, 500);   // «الموقع»: the URL, folder, file or command the leader starts from
  const doc = { v: 2, id: key, project: proj.id, name: String(name).trim(), ...(where ? { target: where } : {}), type, platforms: platforms.filter((x) => PLATFORMS.includes(x)), preset: p?.id || 'generic', lifecycle: 'active', created: nowIso() };
  atomicWrite(path.join(dir, 'work.json'), JSON.stringify(doc, null, 1) + '\n');
  appendLine(path.join(dir, 'ledger.jsonl'), { ev: 'work-created', at: nowIso(), preset: doc.preset, type });
  kickDailyMail({ force: true });   // the project's daily report draft starts with its work
  return { ok: true, run: runId, key, dir, work: doc };
}

// ------------------------------------------------------------------ lifecycle
// A lease holds until lease-end or lease-expired, and never past its deadline + 2 min (the grace lease-enforce gives before it stops the
// agent). two judge leases of an earlier ticket had no lease-end (no watcher ran to enforce them), so «إنهاء» and «حذف» stayed
// refused hours after the agents were gone.
const LEASE_GRACE_MS = 2 * 60 * 1000;
/** The lease-start events (not the Batch Monitor's) still holding at `now`, from a ledger's events. */
export function liveLeases(events, now = msOf(nowIso())) {
  const open = new Map();
  for (const e of events) { if (e.ev === 'lease-start') open.set(e.agent, e); else if (e.ev === 'lease-end' || e.ev === 'lease-expired') open.delete(e.agent); }
  const alive = (e) => { const d = msOf(e.deadline); return !Number.isFinite(d) || d + LEASE_GRACE_MS > now; };
  return [...open.values()].filter((e) => e.role !== 'monitor' && alive(e));
}
function openLeases(dir) {
  const events = [];
  for (const line of (exists(path.join(dir, 'ledger.jsonl')) ? fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8').split(/\r?\n/) : [])) { try { events.push(JSON.parse(line)); } catch { /* partial line */ } }
  return liveLeases(events).map((e) => e.agent);
}

/** Off the thread (sendToRecycleBinAsync): resolves once the folder is in the Recycle Bin, rejects when it is still there. */
export async function recycle(p) {
  if (process.env.NJQA_RECYCLE_DRYRUN) { fs.renameSync(p, p + '.recycled'); return; }   // tests: no Recycle Bin traffic
  const r = await sendToRecycleBinAsync(p);
  if (r.status !== 0 || exists(p)) throw new InputError('could not move the work to the Recycle Bin: ' + String(r.stderr || r.error || '').slice(0, 200), 'recycle_failed');
}

/** finish | archive | restore | delete one work. Refused while an agent holds a lease (stop it first: service_control stop).
 *  delete moves the folder to the Recycle Bin (never a permanent delete) and needs confirm:true plus the work's key typed back; it returns a
 *  promise (the move runs off the thread), while every refusal still throws at once. */
export function workAction({ run, key, action, confirm, confirm_key, by = 'the owner' }) {
  if (!WORK_ACTIONS.includes(action)) throw new InputError(`action must be one of ${WORK_ACTIONS.join(', ')}`, 'bad_action');
  let dir; try { dir = joinInside(roots().runs, safeId(run), safeId(key)); } catch { throw new InputError(`no work ${key} in run ${run}`, 'unknown_service'); }   // F-04: ".." is not an id
  if (!isDir(dir)) throw new InputError(`no work ${key} in run ${run}`, 'unknown_service');
  const busy = openLeases(dir);
  if (busy.length && action !== 'restore') throw new InputError(`${key} has agents working (${busy.join(', ')}): stop it first`, 'busy');
  if (action === 'delete') {
    if (confirm !== true || confirm_key !== key) throw new InputError(`delete needs confirm:true and confirm_key "${key}"`, 'confirm_required');
    return recycle(dir).then(() => ({ ok: true, action, run, key, recycled: true }));
  }
  const cur = readJson(path.join(dir, 'work.json'), null) || { v: 2, id: key, preset: LEGACY_PRESET, type: 'web', platforms: ['web'], project: 'DEMO' };
  const at = nowIso();
  const next = action === 'finish' ? { lifecycle: 'finished', finished: at } : action === 'archive' ? { lifecycle: 'archived', archived: at } : { lifecycle: 'active' };
  const doc = { ...cur, ...next };
  if (action === 'restore') { delete doc.archived; }
  atomicWrite(path.join(dir, 'work.json'), JSON.stringify(doc, null, 1) + '\n');
  appendLine(path.join(dir, 'ledger.jsonl'), { ev: 'hub.work', action, by, at });
  return { ok: true, action, run, key, lifecycle: doc.lifecycle, at };
}
