// Personal-data migrations (docs/UPDATING.md). Run by firstRun(), so on every NJ-QA.exe start, every setup and after every update.
// Rules: an ordered list; each step is idempotent (running it twice changes nothing the second time), copies a file to
// LOCAL/backups/migrations/<time>/ before changing it, and never deletes user data. Readers keep accepting every older version.
import fs from 'node:fs';
import path from 'node:path';
import { roots } from './paths.mjs';
import { readJson, atomicWrite, nowIso, sendToRecycleBin, isObj } from './util.mjs';
import { importLessons, refreshSeedLessons, mergeSeedHits } from './lessons.mjs';
import { installBundle } from './bundle.mjs';

/** The schema version each personal file is written in today. Readers accept this version and every older one. */
export const SCHEMAS = {
  'settings.local.json': 1,          // {v, lang, theme, notify, browser?, sound?{on, volume, types, quiet, dnd, updated}}
  'profile.json': 1,                 // {v, name_ar, name_en, photo?, updated}
  'credentials/local.json': 2,       // v2 {groups, values}; v1 {values} still read (mcp/lib/creds-model.js)
  'hierarchy.json': 1,               // {v, updated, projects, names?}
  'projects/<id>/project.json': 2,   // NJ-QA 2 {v, id, name, type, platforms, preset?, created}
  'decisions/<run>/<KEY>.json': 1,   // {v, run, service, review_ms, items}
  'notifications.jsonl': 1,          // one {v, id, ...} per line
  'lessons/lessons.jsonl': 1,        // NJ-QA 2: append-only {v, id, rev, rule, why, scope, source, created, at, status}; the last record of an id wins (mcp/lib/lessons.mjs)
  'runs/** + LOCAL/live/*.js': 1,    // the data contract (docs/ARCHITECTURE.md section 3)
};

const stamp = () => nowIso().replace(/[-:]/g, '').replace('T', '-');

function context({ home, data, local }) {
  const at = stamp(), changed = [];
  const backupRoot = path.join(local, 'backups', 'migrations', at);
  const ctx = {
    home, data, local, changed,
    /** copies a file into this run's backup folder (its path under DATA, or home/<rel> for a file from the tool folder) */
    backup(file) {
      if (!fs.existsSync(file)) return;
      const rel = path.relative(data, file).startsWith('..') ? path.join('home', path.relative(home, file)) : path.relative(data, file);
      const to = path.join(backupRoot, rel);
      if (fs.existsSync(to)) return;   // first copy of this run is the original
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(file, to);
    },
    /** backs the file up, then writes the object (atomic) */
    writeJson(file, obj, why) {
      ctx.backup(file);
      atomicWrite(file, JSON.stringify(obj, null, 2) + '\n');
      changed.push({ file: path.relative(data, file), why });
    },
    /** moves a file out of the tool folder into the backup folder (copy, then remove the tool-folder copy; the copy is kept) */
    stash(file, why) {
      ctx.backup(file);
      fs.rmSync(file, { force: true });
      changed.push({ file: path.join('<tool folder>', path.relative(home, file)), why });
    },
    backupRoot,
  };
  return ctx;
}

// ------------------------------------------------------------------ the steps, oldest first; append new ones at the end
const SKELETON = (o) => !isObj(o) || Object.keys(o).every((k) => k === 'v' || (isObj(o[k]) && !Object.keys(o[k]).length));

/** BRIEF-era layout kept personal files inside the tool folder (HOME/data/..., now HOME/defaults for the shipped files). They belong in DATA. */
function moveOutOfHome(ctx) {
  const pairs = [['credentials/local.json'], ['settings.local.json'], ['profile.json'], ['hierarchy.json'], ['notifications.jsonl'], ['decisions'], ['runs']];
  const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  for (const [rel] of pairs) {
    const from = path.join(ctx.home, 'data', rel);
    if (!fs.existsSync(from)) continue;
    const isDir = fs.statSync(from).isDirectory();
    const list = isDir ? files(from) : [from];
    for (const f of list) {
      const to = path.join(ctx.data, rel, path.relative(from, f));
      const cur = fs.existsSync(to) ? (to.endsWith('.json') ? readJson(to, null) : true) : null;
      if (cur === null || (to.endsWith('.json') && SKELETON(cur))) {   // nothing (or only an empty skeleton) in DATA: the tool-folder copy wins
        ctx.backup(to);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(f, to);
      }
      ctx.stash(f, 'moved out of the tool folder' + (cur !== null && !SKELETON(cur) ? ' (the data folder already had its own; the old copy is in the backup)' : ''));
    }
    if (isDir) { try { fs.rmSync(from, { recursive: true }); } catch { /* not empty: something new appeared, leave it */ } }
  }
}

/** Every personal JSON file names its schema version (`v`). A file without one is the oldest shape of its kind. */
function addVersion(ctx) {
  const one = (file, v) => {
    const o = readJson(file, null);
    if (isObj(o) && typeof o.v !== 'number') ctx.writeJson(file, { v: typeof v === 'function' ? v(o) : v, ...o }, 'schema version added');
  };
  one(path.join(ctx.data, 'settings.local.json'), 1);
  one(path.join(ctx.data, 'profile.json'), 1);
  one(path.join(ctx.data, 'hierarchy.json'), 1);
  one(path.join(ctx.data, 'credentials', 'local.json'), (o) => (isObj(o.groups) ? 2 : 1));
  const dec = path.join(ctx.data, 'decisions');
  for (const run of fs.existsSync(dec) ? fs.readdirSync(dec, { withFileTypes: true }) : []) {
    if (!run.isDirectory()) continue;
    for (const f of fs.readdirSync(path.join(dec, run.name))) if (f.endsWith('.json')) one(path.join(dec, run.name, f), 1);
  }
}

/** «احترام «عدم الإزعاج» في ويندوز» is on by default. A saved sound block without the switch gets it on;
 *  a user's explicit `dnd: false` stays. (No block at all already means on: hub sound.js and watch.mjs default to true.) */
function dndOn(ctx) {
  const file = path.join(ctx.data, 'settings.local.json');
  const o = readJson(file, null);
  if (isObj(o) && isObj(o.sound) && typeof o.sound.dnd !== 'boolean') ctx.writeJson(file, { ...o, sound: { ...o.sound, dnd: true } }, 'Do Not Disturb respected (default on)');
}

/** the tool folder's `data\` (shipped defaults) was renamed `defaults\`, because two folders called "data" made people
 *  connect the wrong one. An old install keeps a `data\` with nothing personal in it once step 1 has run (the updater removes the
 *  files the old manifest listed; desktop.ini is protected and stays). When it holds only shipped files it goes to the Recycle Bin;
 *  anything else in it stays where it is. */
const SHIPPED = ['settings.json', 'desktop.ini', 'credentials/defaults.json', 'credentials/defaults.js'];
function recycleDir(p) {
  const r = sendToRecycleBin(p);
  if (r.status !== 0) throw new Error('could not move the old data folder to the Recycle Bin: ' + String(r.stderr || r.error).slice(0, 200));
}
function recycleOldDataDir(ctx) {
  const dir = path.join(ctx.home, 'data');
  if (process.platform !== 'win32' || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return;
  const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]));
  const left = files(dir).map((f) => path.relative(dir, f).split(path.sep).join('/').toLowerCase());
  // 1.0.6 puts a folder icon (desktop.ini) in every shipped folder, credentials\ included: any desktop.ini counts as shipped
  if (left.some((f) => !SHIPPED.includes(f) && !f.endsWith('desktop.ini'))) return;   // something else lives there: not ours to remove
  recycleDir(dir);
  ctx.changed.push({ file: path.join('<tool folder>', 'data'), why: 'old folder of shipped defaults (now defaults) sent to the Recycle Bin' });
}

/** NJ-QA 2: projects become first-class (projects/<id>/project.json). Each project of the 1.0 tree (hierarchy.json) gets one, as a
 *  web project on the one project portal preset; run folders keep no work.json and read as demo-portal. Writes only missing files. */
function projectsFromTree(ctx) {
  const h = readJson(path.join(ctx.data, 'hierarchy.json'), null);
  for (const p of (isObj(h) && Array.isArray(h.projects) ? h.projects : [])) {
    const id = String(p.id || p.name || '').replace(/[^A-Za-z0-9._-]/g, '_');
    if (!id) continue;
    const file = path.join(ctx.data, 'projects', id, 'project.json');
    if (fs.existsSync(file)) continue;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    atomicWrite(file, JSON.stringify({ v: 2, id, name: p.name || id, type: 'web', platforms: ['web'], preset: 'demo-portal', from: 'hierarchy.json', created: nowIso() }, null, 1) + '\n');
    ctx.changed.push({ file: path.relative(ctx.data, file), why: 'NJ-QA 2: the project from the 1.0 tree' });
  }
}

/** NJ-QA 2: the learning of 1.0 and of the owner's sessions is carried into the durable store (DATA/lessons/lessons.jsonl): the shipped session seed,
 *  the lessons.jsonl of every 1.0 run (read only) and 1.0's references/lessons.md. Only appends, deduplicated by normalised rule text, so a second run
 *  adds nothing and a lesson the owner retired is never brought back. */
function lessonsCarryOver(ctx) {
  const r = importLessons({ data: ctx.data, home: ctx.home, from10: ctx.data, tool: ctx.home });
  if (r.added) ctx.changed.push({ file: path.join('lessons', 'lessons.jsonl'), why: `NJ-QA 2: ${r.added} lesson(s) carried over from 1.0 and the sessions` });
  const u = refreshSeedLessons({ data: ctx.data, home: ctx.home });   // a newer version's newer text of a lesson already here
  if (u) ctx.changed.push({ file: path.join('lessons', 'lessons.jsonl'), why: `${u} shipped lesson(s) updated to the newer text of this version` });
  const h = mergeSeedHits({ data: ctx.data, home: ctx.home });   // the shipped counter is added to this install's own, never replacing it
  if (h) ctx.changed.push({ file: path.join('lessons', 'hits.jsonl'), why: `${h} shipped lesson hit(s) added to the counter` });
}

/** NJ-QA 2.0.9: an exported package carries bundle/ (the owner's active lessons + what the tool learned: mcp/lib/bundle.mjs). Brought in after the seed
 *  (so a shipped lesson stays active); lessons deduplicated, knowledge merged newest-wins, nothing of the receiver's own deleted (2.0.29: the owner's Review an older bundle planted is moved to DATA/backup/imported-review, once); a second run adds nothing and logs nothing. */
function bundleCarryOver(ctx) {
  const r = installBundle({ data: ctx.data, home: ctx.home });
  const n = r.lessons.new + r.lessons.merged + r.estimates + r.projects + r.knowledge + r.retracted;
  if (n) ctx.changed.push({ file: 'bundle', why: `package bundle: lessons ${r.lessons.new} new / ${r.lessons.merged} merged / ${r.lessons.skipped} already here; knowledge: ${r.estimates} estimate row(s), ${r.projects} project(s), ${r.knowledge} learned item(s); another install's Review removed: ${r.retracted} item(s), copies in DATA/backup/imported-review` });
  for (const e of r.errors) throw new Error(`bundle ${e}`);
}

export const MIGRATIONS = [
  { id: '1.0.3-1', title: 'personal files inside the tool folder move to the data folder', run: moveOutOfHome },
  { id: '1.0.3-2', title: 'every personal JSON file carries its schema version', run: addVersion },
  { id: '1.0.3-3', title: 'Respect Windows Do Not Disturb: on unless the user turned it off', run: dndOn },
  { id: '1.0.3-4', title: 'the old data folder inside the tool folder (shipped defaults only) goes to the Recycle Bin; defaults replaces it', run: recycleOldDataDir },
  { id: '2.0-1', title: 'NJ-QA 2: each project of the 1.0 tree becomes projects/<id>/project.json (DEMO portal preset)', run: projectsFromTree },
  { id: '2.0-2', title: 'NJ-QA 2: the 1.0 lessons and the session lessons are carried into DATA/lessons (durable, scoped, deduplicated)', run: lessonsCarryOver },
  { id: '2.0-3', title: 'NJ-QA 2.0.9: the package bundle (active lessons + learned knowledge) is imported, deduplicated, newest wins; never the owner Review (2.0.29)', run: bundleCarryOver },
];

/** Runs every step (each is a no-op when there is nothing to do). -> { changed: [{file, why, step}], backup|null, errors[] } */
export function migrate({ home = roots().home, data = roots().data, local = roots().local, steps = MIGRATIONS } = {}) {
  const ctx = context({ home, data, local });
  const errors = [];
  for (const m of steps) {
    const before = ctx.changed.length;
    try { m.run(ctx); } catch (e) { errors.push({ step: m.id, error: String(e?.message || e) }); }
    for (const c of ctx.changed.slice(before)) c.step = m.id;
  }
  if (ctx.changed.length || errors.length) {
    try {
      fs.mkdirSync(path.join(local, 'logs'), { recursive: true });
      fs.appendFileSync(path.join(local, 'logs', 'migrate.log'), [...ctx.changed.map((c) => `${nowIso()} ${c.step} ${c.file}: ${c.why}`), ...errors.map((e) => `${nowIso()} ${e.step} ERROR ${e.error}`)].join('\n') + '\n');
    } catch { /* logging is best effort */ }
  }
  return { changed: ctx.changed, backup: ctx.changed.length ? ctx.backupRoot : null, errors };
}
