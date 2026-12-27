// What the Review shows for the AUTOMATION SCRIPT part of a service, and for the parts of a run that have only partly landed.
// Read straight from the run folder every time the projector runs (the watcher re-projects on any file change), so the Review updates as soon as a
// part lands: a notes verdict, a scavenger finding, the automator's handover. Nothing here writes a file; review.json is never touched.
// Shape (additive, docs/ARCHITECTURE.md 3.4): review.automation = { state, ready, running, check, routes[], tickets[], proven[], not_proven[], tfs, files }
//                                              review.parts      = [{ id: 'notes'|'scavenge'|'script', state: 'none'|'running'|'partial'|'done', ... }]
import fs from 'node:fs';
import path from 'node:path';
import { within } from './paths.mjs';

const read = (f) => { try { return fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'); } catch { return null; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const SKIP = new Set(['node_modules', 'evidence', 'lib', 'test-results']);
const subdirs = (p) => { try { return fs.readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory() && !SKIP.has(e.name)).map((e) => e.name).sort(); } catch { return []; } };

/** Every file the automation block reads (the projector's signature includes them): handover.md and the package README(s). */
export function automationFiles(dir) {
  const base = path.join(dir, 'automation');
  const out = [path.join(base, 'handover.md')];
  const pk = path.join(base, 'NJ-QA');
  if (isDir(pk)) for (const d1 of subdirs(pk)) for (const d2 of subdirs(path.join(pk, d1))) out.push(path.join(pk, d1, d2, `${d2}.README.md`));
  return out.filter((f) => fs.existsSync(f));
}

const plain = (s) => String(s || '').replace(/`/g, '').replace(/\*\*/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
const MARK = { '✅': '✅', '🟡': '⚪', '❌': '❌', '⚪': '⚪' };

/** `## heading` sections of a markdown text -> [{ head, lines[] }] */
function sections(text) {
  const out = []; let cur = null;
  for (const line of String(text || '').split('\n')) {
    if (/^##\s/.test(line)) { cur = { head: line.replace(/^##\s+/, '').trim(), lines: [] }; out.push(cur); } else if (cur) cur.lines.push(line);
  }
  return out;
}
const bullets = (lines) => lines.filter((l) => /^- /.test(l)).map((l) => plain(l.slice(2))).filter(Boolean);
const markOf = (t) => { const m = Object.keys(MARK).find((e) => t.startsWith(e)); return m ? [MARK[m], t.slice(m.length).trim()] : ['⚪', t]; };

/** The README's «Last proving run» table -> [{ route, tickets[], status, date, time, serial, result }] */
function routesOf(text) {
  const lines = String(text || '').split('\n');
  const i = lines.findIndex((l) => /Last proving run/i.test(l));
  if (i < 0) return [];
  const rows = [];
  for (const l of lines.slice(i + 1)) {
    if (!/^\s*\|/.test(l)) { if (rows.length) break; continue; }
    const c = l.trim().replace(/^\||\|$/g, '').split('|').map((x) => plain(x));
    if (c.length < 7 || /^[-\s:]+$/.test(c[0]) || /^Route$/i.test(c[0])) continue;
    rows.push({ route: c[0], tickets: [...new Set(c[1].match(/\b\d{9,}\b/g) || [])], status: c[2], date: c[3], time: c[4], serial: c[5], result: c[6] });
  }
  return rows;
}

/** The check.mjs result line of the handover: `CHECK PASS · Code · not final · 0 failure(s), 1 note(s)` */
function checkOf(handover) {
  const m = /check\.mjs:\s*`?(CHECK (PASS|FAIL)[^`\n]*)/i.exec(handover || '');
  if (!m) return { state: 'none' };
  const f = /(\d+) failure/.exec(m[1]), n = /(\d+) note/.exec(m[1]);
  return { state: m[2].toUpperCase() === 'PASS' ? 'pass' : 'fail', final: !/not final/i.test(m[1]), failures: f ? +f[1] : 0, notes: n ? +n[1] : 0,
    final_fails: /--final`?\s+FAILS/i.test(handover || ''), text: plain(m[1]) };
}

/** git: ledger events `tfs-pushed {branch, sha}` (skills/nj-qa/automation/tfs_push.py logs one per branch; the newest per branch counts) or a
 *  `git:` line in handover.md (not «git target:»). -> { state: 'pushed'|'not-pushed', pushes: [{ branch, sha, at }], text? } */
function tfsOf(handover, events) {
  const byBranch = new Map();
  for (const e of events) if (e.ev === 'tfs-pushed') byBranch.set(String(e.branch || ''), { branch: String(e.branch || ''), sha: String(e.sha || e.commit || '').slice(0, 12), at: e.at });
  const m = /^[\s>*-]*TFS:\s*(.+)$/im.exec(handover || '');
  const text = m ? plain(m[1]) : '';
  if (byBranch.size) return { state: 'pushed', pushes: [...byBranch.values()], ...(text ? { text } : {}) };
  const sha = /\b[0-9a-f]{7,40}\b/i.exec(text);
  if (text && /\b(pushed|commit)\b/i.test(text) && !/\b(not|no|failed|refused)\b/i.test(text)) return { state: 'pushed', pushes: [{ branch: '', sha: sha ? sha[0].slice(0, 12) : '', at: '' }], text };
  return { state: 'not-pushed', pushes: [], ...(text ? { text } : {}) };
}

// ------------------------------------------------------------------ runs (EVIDENCE-PROPOSALS P10, hub side)
// The package writes one run.json per route per run (skills/nj-qa/automation/template/lib/run-index.ts); the hub only reads.
// Raw copy:       <NJ-QA>/<DirectorateEn>/<Code>/evidence/<route>[-<env>]/<label>/
// Published copy: <NJ-QA>/RunEvidence/<env>/<DirectorateEn>/<Code>/<stamp>_<kind>/<Rn>/ (template v30; before it RunEvidence/<DirectorateEn>/<Code>/<stamp>_<kind>[_<env>]/<Rn>/)
// A run made before template v23 has no `summary` (shown from `passed`); one made before run.json has only RUN.md (a link, nothing more).
const RUNS_PER_ROUTE = 5;
const NOT_RUN_DIRS = new Set(['RunEvidence', 'evidence', 'lib', 'node_modules', 'test-results']);
const dirs = (p) => { try { return fs.readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort(); } catch { return []; } };
const STAMP = /(\d{4}-\d\d-\d\d)[ _](\d\d)\.(\d\d)/;

/** Every run folder of the package: [{ abs, copy: 'raw'|'published' }] (a folder counts when it holds run.json or RUN.md). */
function runFolders(pk) {
  const out = [];
  const add = (abs, copy) => { if (fs.existsSync(path.join(abs, 'run.json')) || fs.existsSync(path.join(abs, 'RUN.md'))) out.push({ abs, copy }); };
  for (const d1 of dirs(pk).filter((n) => !NOT_RUN_DIRS.has(n))) for (const d2 of dirs(path.join(pk, d1))) {
    const ev = path.join(pk, d1, d2, 'evidence');
    for (const r of dirs(ev)) for (const l of dirs(path.join(ev, r))) add(path.join(ev, r, l), 'raw');
  }
  const pub = path.join(pk, 'RunEvidence');
  // template v30: RunEvidence/<env>/<DirectorateEn>/<Code>/… (an environment folder is lower case); before v30 no env level
  const svcs = dirs(pub).flatMap((d) => (/^[a-z][a-z0-9-]*$/.test(d) ? dirs(path.join(pub, d)).map((x) => path.join(d, x)) : [d])).flatMap((d1) => dirs(path.join(pub, d1)).map((d2) => path.join(pub, d1, d2)));
  for (const svc of svcs) for (const st of dirs(svc)) for (const r of dirs(path.join(svc, st))) add(path.join(svc, st, r), 'published');
  return out;
}

/** run.json and RUN.md of every run: the projector's signature includes them, so a run that lands re-projects the Review. */
export function runFiles(dir) {
  const pk = path.join(dir, 'automation', 'NJ-QA');
  return runFolders(pk).flatMap((f) => ['run.json', 'RUN.md'].map((n) => path.join(f.abs, n))).filter((f) => fs.existsSync(f));
}

const jsonCache = new Map();   // ponytail: a run.json holds every checkpoint's network record (MBs); parsed once per (path, mtime, size), only runsOf's fields kept
function readRunJson(f) {
  try {
    const st = fs.statSync(f), k = `${st.mtimeMs}:${st.size}`, c = jsonCache.get(f);
    if (c && c.k === k) return c.v;
    const { summary, label, route, routeName, passed, index, env, version } = JSON.parse(fs.readFileSync(f, 'utf8')) || {};
    const v = { summary, label, route, routeName, passed, index, env, version };
    jsonCache.set(f, { k, v });
    return v;
  } catch { return null; }
}
const txt = (x, n) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const num = (x) => (Number.isFinite(x) ? x : 0);

/** The runs of the package -> [{ route, route_name, total, runs[] }], newest first per route. `urlOf(abs)` returns a file URL for a file that exists
 *  inside the service folder, else undefined (project.mjs `inside`): a path an agent wrote that leaves the folder never becomes a link. */
function runsOf(dir, urlOf) {
  const pk = path.join(dir, 'automation', 'NJ-QA');
  /** a path written in run.json: relative to the run folder, forward slashes; refused when absolute or when it leaves the NJ-QA folder */
  const link = (base, rel) => {
    if (typeof rel !== 'string' || !rel || path.isAbsolute(rel) || /^[a-z]+:/i.test(rel)) return undefined;
    const abs = path.resolve(base, rel);
    return within(pk, abs) ? urlOf(abs) : undefined;
  };
  const seen = new Map();
  for (const f of runFolders(pk)) {
    const j = readRunJson(path.join(f.abs, 'run.json')), sm = j && j.summary && typeof j.summary === 'object' ? j.summary : null;
    const name = path.basename(f.abs), parent = path.basename(path.dirname(f.abs));
    const label = txt(j && j.label, 200) || (f.copy === 'published' ? parent : name);
    const route = txt(j && j.route, 20) || (/^R\d+/i.exec(f.copy === 'published' ? name : parent) || [''])[0];
    if (!route) continue;
    const m = STAMP.exec(label) || STAMP.exec(name) || STAMP.exec(parent);
    const key = `${route}|${label}`;
    if (seen.has(key) && seen.get(key).copy === 'raw') continue;   // the same run kept in both copies: the raw one (it holds its own index.html) wins
    const state = sm && ['passed', 'blocked', 'stopped'].includes(sm.state) ? sm.state : j && j.passed === true ? 'passed' : 'unknown';
    const fl = sm && sm.failure && typeof sm.failure === 'object' ? sm.failure : null;
    const idx = typeof (j && j.index) === 'string' && j.index ? j.index : f.copy === 'published' ? '../index.html' : 'index.html';
    const proof = sm ? link(f.abs, sm.proof) : undefined;
    seen.set(key, {
      route, route_name: txt(j && j.routeName, 200), label, at: m ? `${m[1]} ${m[2]}:${m[3]}` : '', env: txt(j && j.env, 20), version: txt(j && j.version, 80), copy: f.copy,
      state, legacy: !sm, result: sm ? txt(sm.result, 300) : '',
      ...(sm ? { counts: { checkpoints: num(sm.checkpoints), failed: num(sm.failed), pictures: num(sm.pictures), pdfs: num(sm.pdfs), videos: num(sm.videos), netFailed: num(sm.netFailed), consoleErrors: num(sm.consoleErrors), ms: num(sm.ms) } } : {}),
      tickets: Array.isArray(sm && sm.tickets) ? sm.tickets.map((x) => txt(String(x), 40)).filter(Boolean).slice(0, 8) : [],
      ...(sm && sm.startedAt ? { started: txt(sm.startedAt, 40) } : {}), ...(sm && sm.endedAt ? { ended: txt(sm.endedAt, 40) } : {}),
      ...(fl ? { failure: { id: txt(fl.id, 20), title: txt(fl.title, 200), ticket: txt(fl.ticket, 40), wording: txt(fl.wording, 400), serverSaid: txt(fl.serverSaid, 300),
        picture_url: link(f.abs, fl.picture), video_url: link(f.abs, fl.video), md_url: link(f.abs, fl.md) } } : {}),
      ...(proof ? { proof_url: proof } : {}),
      index_url: link(f.abs, idx), md_url: link(f.abs, 'RUN.md'),
    });
  }
  const byRoute = new Map();
  for (const r of seen.values()) { if (!byRoute.has(r.route)) byRoute.set(r.route, []); byRoute.get(r.route).push(r); }
  return [...byRoute.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map(([route, list]) => {
    list.sort((a, b) => (b.at || '').localeCompare(a.at || '') || b.label.localeCompare(a.label));
    return { route, route_name: (list.find((x) => x.route_name) || {}).route_name || '', total: list.length, runs: list.slice(0, RUNS_PER_ROUTE) };
  });
}

/** -> the automation block, or null when this service has no automation work yet. `running`: an automator lease is open. */
export function automationOf(dir, events, { running = false, urlOf = () => undefined } = {}) {
  const files = automationFiles(dir);
  if (!files.length) return null;
  const hf = path.join(dir, 'automation', 'handover.md');
  const handover = read(hf) || '';
  const rf = files.find((f) => f.endsWith('.README.md'));
  const readme = rf ? read(rf) || '' : '';
  const secs = sections(readme);
  const st = secs.find((s) => /Status|الحالة/.test(s.head)), np = secs.find((s) => /Not proven|ما لم يُثبَت/.test(s.head));
  const proven = st ? bullets(st.lines).map(markOf).map(([mark, text]) => ({ mark, text })) : [];
  const not_proven = np ? bullets(np.lines) : [];
  const routes = routesOf(readme);
  const tickets = [...new Set(routes.flatMap((r) => r.tickets))];
  const ho = [...events].reverse().find((e) => e.ev === 'handover-ready');
  const rel = (f) => path.relative(dir, f).split(path.sep).join('/');
  return {
    v: 1, state: running ? 'running' : ho ? 'ready' : 'partial', ready: !!ho, running: !!running,
    ...(ho ? { ready_at: ho.at } : {}),
    check: checkOf(handover), tfs: tfsOf(handover, events), routes, tickets, proven, not_proven, runs: runsOf(dir, urlOf),
    files: { handover: rel(hf), ...(rf ? { readme: rel(rf), package: rel(path.dirname(rf)) } : {}) },
  };
}

/** The parts of the run as far as they have landed, from the testers' and scavengers' report.json files and the automation block.
 *  Only the parts the mode runs. state: none (nothing yet) | running (a lease is open) | partial (some landed, nobody working) | done. */
export function partsOf({ modeParts, plan, reports, agents, review, automation }) {
  const open = (type) => agents.some((a) => (type === 'tester' ? ['tester', 'fast'] : [type]).includes(a.type) && a.lease && !['done', 'timeout', 'blocked'].includes(a.status));
  const scav = (x) => /^scav/.test(x.agent) || /^scavenge/.test(x.report.route || '');
  const parts = [];
  const want = new Set(modeParts || []);
  if (want.has('notes')) {
    const seen = new Map();
    for (const r of reports.filter((x) => !scav(x))) for (const n of r.report.notes || []) if (n && n.id && n.verdict) seen.set(n.id, n.verdict);
    const verdicts = {};
    for (const v of seen.values()) verdicts[v] = (verdicts[v] || 0) + 1;
    parts.push({ id: 'notes', state: review ? 'done' : open('tester') ? 'running' : seen.size ? 'partial' : 'none', total: review?.notes?.length ?? (plan?.notes || []).length, tested: review ? review.notes.length : seen.size, verdicts });
  }
  if (want.has('scavenge')) {
    const found = reports.filter(scav).reduce((a, r) => a + (Array.isArray(r.report.findings) ? r.report.findings.length : 0), 0);
    parts.push({ id: 'scavenge', state: review ? 'done' : open('scavenger') ? 'running' : found ? 'partial' : 'none', found: review?.findings?.length ?? found });
  }
  if (want.has('script') || automation) {
    parts.push({ id: 'script', state: !automation ? (open('automator') ? 'running' : 'none') : automation.running ? 'running' : automation.ready ? 'done' : 'partial' });
  }
  return parts;
}
