// The watcher the Batch Monitor starts (docs/ARCHITECTURE.md section 5). Deterministic, event driven, no model tokens:
// fs.watch debounced 500 ms -> reproject; a 30 s timer for lease clocks and the heartbeat; tokens.py at most every 120 s after a
// ledger change; a Windows toast for every new notification whose type toasts (docs/NOTIFICATIONS.md: the same derivation as the hub and
// MCP, deduped by id, with the type's own sound; one reminder after 3 minutes for an OTP). It prints one line `WAKE {json}` and exits
// when something needs the Monitor, and it saves what it has already seen so a restart does not repeat itself.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { plaintextSecrets, protectLocal } from './creds.mjs';
import { roots, safeId } from './paths.mjs';
import { readJson, atomicWrite, nowIso, msOf, exists, isDir, listDir, mtimeMs, walk } from './util.mjs';
import { loadRun, projectAll, listRuns, listServices } from './project.mjs';
import { refreshEstimate } from './control.mjs';
import { stampHeartbeat } from './live-write.mjs';
import { derive, types, toast } from './notify.mjs';

const python = () => process.env.NJQA_PYTHON || 'python';
const njScript = (n) => path.join(roots().home, 'skills', 'nj-qa', 'scripts', n);
const say = (line) => process.stdout.write(line + '\n');

// ---------------------------------------------------------------- toast
const toastedFile = () => path.join(roots().local, 'toasted.json');
const readToasted = () => { const t = readJson(toastedFile(), null) || {}; return { ids: t.ids || {}, seen: t.seen || {} }; };
const SEEN_CAP = 2000;
function capSeen(tg) { const k = Object.keys(tg.seen); if (k.length > SEEN_CAP) for (const id of k.slice(0, k.length - SEEN_CAP)) delete tg.seen[id]; }

// ---------------------------------------------------------------- state
const stateFile = (runId, batch) => path.join(roots().local, `watch-${safeId(runId)}-${batch}.json`);

function resolveRun(arg) {
  if (!arg) throw new Error('--run is required');
  { let id = null; try { id = safeId(arg); } catch { /* a path, below */ } if (id && listRuns().includes(id)) return id; }
  if (isDir(arg)) {
    const rel = path.relative(roots().runs, path.resolve(arg));
    if (rel && !rel.startsWith('..') && !rel.includes(path.sep)) return rel;
  }
  throw new Error(`no run ${arg} under ${roots().runs}`);
}

export async function watch({ run, batch = 1, session, services, once = false }) {
  const runId = resolveRun(run);
  const r = roots();
  const runDir = path.join(r.runs, runId);
  fs.mkdirSync(r.live, { recursive: true });
  fs.mkdirSync(r.local, { recursive: true });
  const batchFile = path.join(runDir, `batch-${batch}.json`);
  let batchDoc = readJson(batchFile, null);
  if (!batchDoc) {
    const keys = services ? String(services).split(',') : loadRun(runId).parts.map((p) => p.svc.key);
    batchDoc = { v: 1, n: batch, services: keys, started: nowIso() };
    atomicWrite(batchFile, JSON.stringify(batchDoc, null, 1) + '\n');
  }
  const stopFile = path.join(r.live, `stop-${batch}`);
  const first = !exists(stateFile(runId, batch));
  const st = readJson(stateFile(runId, batch), null) || { walls: [], needs: {}, guards: {}, reports: {}, overdue: [], scripts: {}, control: {} };
  st.scripts = st.scripts || {}; st.control = st.control || {};   // a state file saved before has neither
  let lastTokens = 0;
  let finished = false;

  const save = () => atomicWrite(stateFile(runId, batch), JSON.stringify(st));

  function finish(wake) {
    if (finished) return;
    finished = true;
    for (const w of watchers) try { w.close(); } catch {}
    clearInterval(slow); clearInterval(fast);
    save();
    say(`WAKE ${JSON.stringify({ run: runId, batch, ...wake })}`);
    setTimeout(() => process.exit(0), 20);
  }

  function reportCheck(file) {
    const res = spawnSync(python(), ['-X', 'utf8', njScript('nj_qa.py'), 'report-check', file], { encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1' } });
    return res.status === 2 ? String(res.stdout || '').split(/\r?\n/).find((l) => l.startsWith('REFUSED')) || 'REFUSED' : null;
  }

  function maybeTokens(loaded) {
    if (!session) return;
    // a count every 120 s while a service is working: tokens grow between ledger lines too (a quiet tester still spends)
    if (Date.now() - lastTokens < (Number(process.env.NJQA_TOKENS_EVERY_MS) || 120000)) return;
    lastTokens = Date.now();
    const child = spawn(python(), ['-X', 'utf8', njScript('tokens.py'), session, '--run', runDir, '--json', '--out', path.join(runDir, 'tokens.json')], { stdio: 'ignore', env: { ...process.env, PYTHONUTF8: '1' }, windowsHide: true });
    child.on('exit', () => { if (!finished) tick('tokens'); });
    child.on('error', () => {});
  }

  /** The work of every wake that needs no model: the estimate follows the spend, and the scripts written so far are scanned
   *  for patched traffic (`nj_qa.py tamper-scan --live`: review.json untouched, the ledger hears only about a new result). */
  function monitorWork() {
    const keys = batchDoc.services.length ? batchDoc.services : listServices(runId);
    for (const key of keys) {
      const dir = path.join(runDir, key);
      if (!isDir(dir)) continue;
      try { refreshEstimate(runId, key); } catch { /* an estimate that cannot refresh keeps its last numbers */ }
      const sig = [path.join(dir, 'scripts'), path.join(dir, 'reports')].map((d) => (isDir(d) ? walk(d).filter((f) => /\.(ts|mjs|js)$/.test(f)).map((f) => `${f}:${mtimeMs(path.join(d, f))}`).join('|') : '')).join('#');
      if (st.scripts[key] === sig) continue;
      st.scripts[key] = sig;
      spawnSync(python(), ['-X', 'utf8', njScript('nj_qa.py'), 'tamper-scan', '--live', '--run', dir], { encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1' } });
    }
  }

  /** Reproject, then decide whether the Monitor must wake. Returns nothing; finish() ends the process. */
  function tick(why) {
    if (finished) return;
    try {
      const tg = readToasted();
      batchDoc = readJson(batchFile, null) || batchDoc;   // a service added to the batch while it runs is watched too
      monitorWork();
      try { if (plaintextSecrets()) protectLocal(); } catch { /* F-09: the next tick tries again */ }
      // every run, unchanged ones skipped by signature (a run started without its own Batch Monitor never reached «المراجعة»
      // while another run's watcher was alive, because the watcher projected only its own run)
      projectAll({ quick: true });
      stampHeartbeat({ monitor_alive_at: nowIso() });
      const loaded = loadRun(runId);
      const { run: R, parts } = loaded;
      const batchKeys = new Set(batchDoc.services);
      const wakes = [];

      // walls
      for (const w of R.walls.filter((x) => batchKeys.has(x.service))) {
        if (!st.walls.includes(w.id)) { st.walls.push(w.id); if (!first || why !== 'start') wakes.push({ kind: 'wall', service: w.service, ref: w.id, text: `توقّف ${w.agent} عند عائق لم يتجاوزه` }); }
      }
      // needs (files only; a Review question is for the leader and director, not a wake)
      for (const n of R.needs.filter((x) => x.kind !== 'question' && (!x.service || batchKeys.has(x.service)))) {
        const before = st.needs[n.id];
        st.needs[n.id] = n.state;
        const isNew = before === undefined && (!first || why !== 'start');
        if (n.state === 'open' && before === undefined) {
          // «كتابة ما يراه نادر»: an unclear need is shown at once (marked by parseNeeds); its leader is asked to rewrite it in needs-rewrite.md
          if (n.unclear && n.service) { try { fs.appendFileSync(path.join(runDir, n.service, 'needs-rewrite.md'), `- ${n.id}: ${n.unclear.join('; ')}\n`, 'utf8'); } catch { /* the hub still shows the mark */ } }
          if (isNew) wakes.push({ kind: 'need', service: n.service, ref: n.id, text: `طلب جديد لك: ${n.topic}`, ...(n.unclear ? { unclear: n.unclear } : {}) });
        } else if (before === 'open' && n.state === 'answered') {
          wakes.push({ kind: 'answer', service: n.service, ref: n.id, text: `أُجيب الطلب: ${n.topic}` });
        }
      }
      // toasts: every new notification of this batch whose type toasts, once per id (docs/NOTIFICATIONS.md). On the first start of a
      // batch only open needs are announced; everything older is taken as seen, so a restart or a late start never floods.
      const notes = derive([loaded]).filter((n) => !n.service || batchKeys.has(n.service));
      const T = types();
      for (const n of notes) {
        if (tg.seen[n.id]) continue;
        tg.seen[n.id] = 1;
        const isNeed = n.id.startsWith('need:');
        if (!n.toast || (isNeed && !n.open) || (first && why === 'start' && !isNeed)) continue;
        toast(n);
        if (T.spec(n).remind && n.open) tg.ids[n.id] = { first: nowIso(), reminded: false };
      }
      for (const id of Object.keys(tg.ids)) { const n = notes.find((x) => x.id === id); if (!n || !n.open) delete tg.ids[id]; }
      capSeen(tg);
      atomicWrite(toastedFile(), JSON.stringify(tg));

      // the owner's pause / stop / resume: one wake each, so the Monitor posts a headline
      for (const s of R.services.filter((x) => batchKeys.has(x.key))) {
        const c = s.control, id = c ? `${c.action}@${c.at}` : '';
        if (st.control[s.key] !== id) { st.control[s.key] = id; if (c && !(first && why === 'start')) wakes.push({ kind: 'control', service: s.key, ref: `control-${c.action}`, text: `${c.action === 'pause' ? 'أوقف' : c.action === 'stop' ? 'أنهى' : 'استأنف'} ${!c.by || /^(hub|nader|cli)$/i.test(c.by) ? 'نادر' : c.by} العمل على الخدمة` }); }
      }
      // a lease past its deadline is ended by code, not by the agent's honour (METHOD-FIXES objection 3): every wake asks `nj_qa.py lease-enforce`
      // (it applies its own grace, writes stops/<agent>.stop, logs one lease-expired, ends the registered pid and sweeps orphan Chromes)
      for (const key of new Set(R.agents.filter((x) => batchKeys.has(x.service) && x.lease && msOf(nowIso()) > msOf(x.lease.deadline)).map((x) => x.service))) {
        try { spawnSync(python(), ['-X', 'utf8', njScript('nj_qa.py'), 'lease-enforce', '--run', path.join(runDir, key), '--status', 'apply'], { encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1' }, windowsHide: true }); } catch { /* the next wake asks again */ }
      }
      for (const a of R.agents.filter((x) => batchKeys.has(x.service) && x.overdue && x.lease)) {
        const id = `${a.service}/${a.name}/${a.lease.start}`;
        if (msOf(nowIso()) - msOf(a.lease.deadline) >= 120000 && !st.overdue.includes(id)) { st.overdue.push(id); wakes.push({ kind: 'lease-overdue', service: a.service, ref: a.name, text: `تجاوز ${a.name} الوقت المحدد له` }); }
      }
      for (const p of parts.filter((x) => batchKeys.has(x.svc.key))) {
        const dir = path.join(runDir, p.svc.key, 'reports');
        for (const e of listDir(dir)) {
          const f = path.join(dir, e.name, 'report.json');
          const m = mtimeMs(f);
          if (!m || st.reports[f] === m) continue;
          const seenBefore = f in st.reports;
          st.reports[f] = m;
          if (first && why === 'start' && !seenBefore) continue;
          const refused = reportCheck(f);
          if (refused) wakes.push({ kind: 'report-refused', service: p.svc.key, ref: e.name, text: refused.slice(0, 200) });
        }
      }
      for (const s of R.services.filter((x) => batchKeys.has(x.key))) {
        for (const [g, v] of Object.entries(s.guards)) {
          const k = `${s.key}/${g}`;
          const prev = st.guards[k];
          st.guards[k] = v.state;
          if (prev !== undefined && prev !== v.state && ['warn', 'fail'].includes(v.state)) wakes.push({ kind: 'guard', service: s.key, ref: g, text: `${g} is ${v.state}: ${v.text}`.slice(0, 200) });
        }
      }
      maybeTokens(loaded);
      const stopped = exists(stopFile);
      const batchServices = R.services.filter((x) => batchKeys.has(x.key));
      const done = batchServices.length > 0 && batchServices.every((s) => ['complete', 'partial', 'paused'].includes(s.state));
      if (done) { batchDoc.ended = nowIso(); atomicWrite(batchFile, JSON.stringify(batchDoc, null, 1) + '\n'); projectAll({ runId }); }
      if (stopped) { try { fs.unlinkSync(stopFile); } catch { /* already gone */ } return finish({ kind: 'stop', text: 'stop file found' }); }
      if (wakes.length) { save(); return finish({ ...wakes[0], more: wakes.length - 1 }); }
      if (done) return finish({ kind: 'batch-done', text: 'every service of the batch is complete, partial or paused' });
      save();
    } catch (e) {
      finish({ kind: 'error', text: String(e.message || e).slice(0, 300) });
    }
  }

  // ---- events and timers
  let debounce = null;
  const schedule = (why) => { clearTimeout(debounce); debounce = setTimeout(() => tick(why), 500); };
  const watchers = [];
  const onChange = (_ev, name) => { if (name && /\.(crswap|tmp)$/.test(String(name))) return; if (name && /(^|[\\/])evidence([\\/]|$)/.test(String(name))) return; schedule('fs'); };
  for (const dir of [runDir, path.join(r.decisions, runId)]) {
    if (!isDir(dir)) continue;
    try { watchers.push(fs.watch(dir, { recursive: true }, onChange)); } catch { /* recursive watch unsupported: the 30 s timer still covers */ }
  }
  try { watchers.push(fs.watch(r.live, (_ev, name) => { if (String(name) === `stop-${batch}`) schedule('stop'); })); } catch { /* the timer covers it */ }
  const slow = setInterval(() => tick('timer'), Number(process.env.NJQA_WATCH_TIMER_MS) || 30000);
  const fast = setInterval(() => {
    if (finished) return;
    const tg = readToasted();
    const wait = Number(process.env.NJQA_REMINDER_SECONDS) || 180;
    let changed = false;
    const due = Object.entries(tg.ids).filter(([, v]) => !v.reminded && msOf(nowIso()) - msOf(v.first) >= wait * 1000);
    if (!due.length) return;
    const notes = derive([loadRun(runId)]);
    for (const [id, v] of due) {
      const n = notes.find((x) => x.id === id);
      if (n?.open) { toast(n, { reminder: true }); v.reminded = true; changed = true; }
    }
    if (changed) atomicWrite(toastedFile(), JSON.stringify(tg));
  }, Number(process.env.NJQA_REMINDER_TICK_MS) || 15000);

  // ponytail: WATCHING means the baseline is taken. A Need written while the first pass runs counts as baseline (toasted, no wake);
  // the Monitor starts the watcher before the leaders write, and a restart after a wake compares against the saved state.
  tick('start');
  if (finished) return;
  say(`WATCHING ${JSON.stringify({ run: runId, batch, services: batchDoc.services })}`);
  if (once) return;
  await new Promise(() => {});
}
