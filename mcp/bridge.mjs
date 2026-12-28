#!/usr/bin/env node
// The NJ-QA bridge: the one small node process between the hub (a static file:// page) and the machine (docs/ARCHITECTURE.md
// «In-app folder picker and the bridge»). It does what a page cannot do and a browser must not be asked to: read and write NJ-QA's own
// folders, hold the folder picker's state, run the updater, and relay commands from the MCP tools to the open hub window.
//   - 127.0.0.1 only, a random port, a per-launch secret token (header x-njqa-token, or ?t= for the event stream);
//   - the page's Origin must be "null" (file://) or absent (node): any web page's Origin is refused, and the Host must be 127.0.0.1:<port>;
//   - the port and token reach the hub through LOCAL/live/bridge.js (a live file, like the rest) and the MCP tools through LOCAL/bridge.json;
//   - it starts with the launcher (cli.mjs launch) and ends by itself: 2 minutes after the last hub window and the last tool call are gone.
// ponytail: one bridge per LOCAL folder, plain http + server-sent events; no websocket, no dependency.
//   node mcp/bridge.mjs [--idle <seconds>] [--grace <seconds>] [--replace]      start (does nothing if one already runs for this LOCAL folder and version)
import './lib/hide-windows.cjs';   // no console window ever pops up (Nader 2026-11-12)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { roots, safeId } from './lib/paths.mjs';
import { ROOTS } from './lib/roots.mjs';
import { atomicWrite, nowIso, samePath } from './lib/util.mjs';
import { isEnded } from './lib/job.mjs';
import { bridgeFile, readBridgeFile } from './lib/bridge-ctl.mjs';
import { DATA_FILE } from './lib/data-files.mjs';
import { NjqaError, errorBody } from './lib/messages.mjs';
import { createPicker } from './lib/picker.mjs';
import { fsRead, fsWrite, fsList, fsMkdir, dataState, assignData, assignFolder, unassignFolder, readAssigned } from './lib/folders.mjs';
import { saveProfile, readProfile, getSettings, setSettings, getBudget, setBudgetLimit } from './lib/userdata.mjs';
import { updateInspect, updateApply, updateStatus, updateScan, statusFile } from './lib/updater.mjs';
import { updateCheck } from './lib/update-online.mjs';
import { exportVersion, exportStatus, exportPlan, exportReveal, exportStatusFile } from './lib/exporter.mjs';
import { refreshFolderIcons, resetFolderIcons } from './lib/firstrun.mjs';
import { toolVersion, codeStamp } from './lib/version.mjs';
import { setControl, ackGuard, setMode, setBrowserMode, dismissNeed, retireTicket, setOnDemand, setReprojector } from './lib/control.mjs';
import { ensureNjqaMcp, njqaMcpState } from './lib/wb-ext.mjs';
import { listSessions } from './lib/mcp-sessions.mjs';
import { mattermostSend } from './lib/mattermost.mjs';
import { backupLocal } from './lib/creds.mjs';
import { freeOp, credentialsListing, revealValue, readFileBytes, previewData } from './lib/creds-sets.mjs';
import { MAX_BODY } from './lib/limits.mjs';
import { writeEnv } from './lib/project.mjs';
import { createWork, workAction } from './lib/works.mjs';
import { listLessons, setLesson } from './lib/lessons.mjs';
import { exportLessons, importLessonsFile, lessonPeople } from './lib/lessons-io.mjs';
import { listKnowledge, setKnowledge, distill as distillKnowledge, distillChanged } from './lib/knowledge.mjs';
import { wbOps } from './lib/wb-ops.mjs';
import { authStatus, authLogin, authLogout } from './lib/claude-auth.mjs';
import { engine as realEngine } from './lib/agent.mjs';
import { dailyMailStatus, setDailyMail, runDailyMail } from './lib/daily-mail.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp' };

// graceMs: a bridge started to REPLACE another (page reload, code change, update) has no window attached yet, and a hub that is hidden or occluded
// does not poll, so it may take long to find the successor; until its first window connects it idles out after graceMs, not idleMs (Nader 2026-11-17).
export async function startBridge({ idleMs = 120000, graceMs = 0, log = () => {}, exit = false, engine = realEngine, termGraceMs = Number(process.env.NJQA_TERM_GRACE_MS) || 8000 } = {}) {   // engine: tests pass a stub (a real chat costs the owner's subscription)
  const R = roots(), token = crypto.randomBytes(24).toString('base64url');
  const code0 = codeStamp(R.home), version0 = toolVersion(R.home);   // what this process was started from: a page refresh hands over only when these moved
  const clients = new Map();   // id -> { res, since, focusAt }
  const pending = new Map();   // ui command id -> { resolve, reject, timer }
  let successor = null, idleNow = Math.max(idleMs, graceMs), lastActivity = Date.now(), lastTick = Date.now(), closing = false, restarting = false, port = 0;
  const emit = (event, data) => { if (event === 'wb' || event === 'wbterm') lastActivity = Date.now(); for (const c of clients.values()) { try { c.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch { /* the client is going */ } } };
  const picker = createPicker({ onChange: (v) => { emit('picker', v); if (v.last?.purpose === 'data' && v.last.outcome === 'chosen') emit('data', dataState()); } });

  // ---------------------------------------------------------------- the operations (the hub's page calls these; the MCP tools use the same functions directly)
  const WRITE_ROOTS = (r) => r === 'data' || /^assigned:/.test(r);
  const fsArgs = (a, write) => { const root = a.root || 'data'; if (write && !WRITE_ROOTS(root)) throw new NjqaError('outside'); return { ...a, root }; };
  const safeName = (n) => String(n || '').replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 120) || 'export.json';
  const wb = wbOps({ engine, emit, termGraceMs });
  // Every projection the bridge starts (the runs watcher, run.reproject after a decision, a card action) runs in a child process, one at a
  // time except an action beside a full pass (below) (2026-12-10, the owner's GIF): on this thread a pass walked all 62 runs (2-6 s) and every page and MCP call waited for it.
  // An action projects only its own run (--quick --only <run>: 62 runs walked took 3 s of the 18.9 s a Finish needed to show), and
  // each pass that ends well emits «projected» so the open pages fetch the new files at once.
  // Resolves true when the pass ended well. `cli.mjs project` takes --quick, --run <id> and --only <a,b>.
  let projQ = Promise.resolve(), sideQ = Promise.resolve(), fullNow = false;
  const overlap = new Set();
  const runChild = (args) => new Promise((ok) => {
    execFile(process.execPath, [path.join(R.home, 'mcp', 'cli.mjs'), 'project', ...args], { windowsHide: true, timeout: 120000, env: process.env }, (err) => {
      if (err) log('project ' + args.join(' ') + ': ' + err.message);
      else emit('projected', { at: Date.now() });   // open pages read the new live files now, not at their next poll (owner 2026-12-10: actions took 3-30 s to show)
      ok(!err);
    });
  });
  const projectChild = (args, onStart, full) => (projQ = projQ.then(() => {
    if (onStart) onStart();
    fullNow = !!full;
    return runChild(args).then((ok) => {
      fullNow = false;
      // what an action projected beside this full pass is projected once more after it: the full pass may have read that run before the action
      if (full && overlap.size) { const runs = [...overlap]; overlap.clear(); projectChild(['--quick', '--only', runs.join(',')]); }
      return ok;
    });
  }));
  // One run's pass for an action. A second action on the same run while that pass still waits in the queue rides on it: ten quick
  // decisions make one or two passes, not ten. control.mjs writes (stop, dismiss, mode, browser, on-demand, guard ack) answer first and come here.
  // While the watcher's full pass runs (the first after a start: 3-20 s on the owner's 62 runs, measured 8 s), an action runs beside it in
  // a second lane instead of waiting behind it (the first Finish after opening the hub took 7.9 s to show).
  const waitingRun = new Map();
  const projectRun = (run) => {
    const id = safeId(String(run)), side = fullNow, k = (side ? 'side:' : '') + id;
    if (side) overlap.add(id);
    if (!waitingRun.has(k)) {
      const start = () => waitingRun.delete(k);
      waitingRun.set(k, side ? (sideQ = sideQ.then(() => { start(); return runChild(['--quick', '--only', id]); })) : projectChild(['--quick', '--only', id], start));
    }
    return waitingRun.get(k);
  };
  setReprojector((run) => { projectRun(run); });
  const wrote = (rel, by) => emit('file', { root: 'data', rel, by: by || 'hub' });   // a data file the hub should reload
  const ops = {
    ...wb.ops,
    // the Claude account of the chat (Settings → بيانات الدخول): CLI status / sign in / sign out, subscription only (lib/claude-auth.mjs)
    'claude.auth.status': () => authStatus(),
    'claude.auth.login': (a) => authLogin({ email: a.email }),
    'claude.auth.logout': (a) => authLogout({ confirm: a.confirm === true }),
    'mattermost.send': (a) => mattermostSend({ text: a.text, channel: a.channel }),   // Settings › Credentials › Mattermost «send a test message»
    // «بريد Jira» › check now: the same look as the MCP tool inbox_jira {scan:true}, in its own process because asking Outlook takes seconds
    'inbox.scan': () => new Promise((ok, no) => execFile(process.execPath, [path.join(R.home, 'mcp', 'cli.mjs'), 'inbox_jira', '--json', '{"scan":true,"limit":1}'], { windowsHide: true, timeout: 130000 },
      (e, o) => { try { if (e) throw e; ok(JSON.parse(o).scan); } catch (x) { no(x); } })),
    // Settings › «التقارير اليومية»: the daily project report mail (lib/daily-mail.mjs); send needs confirm (the owner pressed it)
    'dailymail.get': () => dailyMailStatus(),
    'dailymail.set': (a) => { const r = setDailyMail(a); wrote(DATA_FILE.dailyMail); return r; },
    'dailymail.run': (a) => runDailyMail({ project: a.project, send: a.send === true, confirm: a.confirm === true }),
    'bridge.info': () => info(),
    'bridge.shutdown': () => { setTimeout(() => shutdown('requested'), 60); return { ok: true }; },
    'page.hello': (a, ctx) => { const c = clients.get(ctx.client); if (c) { c.focusAt = a.visible ? Date.now() : c.focusAt; c.visible = !!a.visible; } return { ok: true, clients: clients.size }; },
    notify: (a) => { emit(String(a.event || 'file'), a.data ?? {}); return { ok: true }; },
    'fs.read': (a) => fsRead(fsArgs(a)),
    'fs.write': (a) => { if ((a.root || 'data') === 'data' && a.rel === DATA_FILE.credentials) backupLocal(); const r = fsWrite(fsArgs(a, true)); emit('file', { root: a.root || 'data', rel: a.rel, by: a.by || 'hub' }); return r; },   // the first write of a day keeps local.json.bak-<date>
    // Settings › Credentials: the user's own sets. The hub holds no secret: it asks for the masked listing, sends operations, and reveals one value for 10 seconds on request (mcp/lib/creds-sets.mjs)
    'creds.preview': () => previewData(),
    'creds.sets': (a) => credentialsListing(a.project, a.group, { removed: a.removed === true }),
    'creds.op': (a) => { const r = freeOp(a.project, a); wrote(DATA_FILE.credentials, a.by); return r; },
    'creds.reveal': (a) => revealValue(a.project, a),
    'creds.file.get': (a) => { const f = readFileBytes(a.project, a); if (!/^image\//.test(f.mime)) throw new NjqaError('bad_path', { detail: 'only a picture can be shown' }); return { name: f.name, mime: f.mime, data_url: `data:${f.mime};base64,${f.bytes.toString('base64')}` }; },
    'fs.list': (a) => fsList(fsArgs(a)),
    'fs.mkdir': (a) => fsMkdir(fsArgs(a, true)),
    'data.state': () => dataState(),
    'data.assign': (a) => { const r = assignData(a.path); emit('data', dataState()); return r; },
    'picker.state': () => picker.state(),
    'picker.open': (a) => picker.open({ purpose: a.purpose, path: a.path, by: a.by || 'tool' }),
    'picker.go': (a) => picker.go(a.path),
    'picker.up': () => picker.up(),
    'picker.mkdir': (a) => picker.mkdir(a.name),
    'picker.choose': (a) => picker.choose(a.path),
    'picker.cancel': () => picker.cancel(),
    'image.read': (a) => {   // only the picture the user just chose in the picker
      const want = path.resolve(String(a.path || '')), ok = picker.lastChosen('image');
      if (!ok || ok.toLowerCase() !== want.toLowerCase()) throw new NjqaError('outside');
      const mime = MIME[path.extname(want).toLowerCase()];
      return { name: path.basename(want), mime, data_url: `data:${mime};base64,${fs.readFileSync(want).toString('base64')}` };
    },
    'folder.assign': (a) => { const r = assignFolder(String(a.id), a.path); emit('folders', readAssigned().folders); return r; },
    'folder.unassign': (a) => { const r = unassignFolder(String(a.id)); emit('folders', readAssigned().folders); return r; },
    'folders.get': () => readAssigned(),
    'profile.get': () => readProfile(),
    'profile.set': (a) => { const d = saveProfile(a); wrote(DATA_FILE.profile, a.by); return d; },
    'settings.get': () => getSettings(),
    'settings.set': (a) => { const d = setSettings(a); wrote(DATA_FILE.settings, a.by); return d; },
    // the token budget (docs/BUDGET-CONTRACT.md): the Settings page reads and writes it only through these operations
    'budget.get': () => getBudget(),
    'budget.set_limit': (a) => { const d = setBudgetLimit(a); wrote(DATA_FILE.settings, a.by); return d; },
    'export.write': (a) => { const r = fsWrite({ root: 'data', rel: `exports/${safeName(a.name)}`, text: String(a.text ?? '') }); return { ok: true, path: r.path }; },
    // the service card's buttons (docs/ARCHITECTURE.md section 15): the hub asks Nader first, then calls these with confirm
    'service.control': (a) => setControl({ run: a.run, key: a.key, action: a.action, confirm: a.confirm === true, by: a.by || 'Nader (hub)', reason: a.reason }),
    'need.dismiss': (a) => dismissNeed({ run: a.run, key: a.key, id: a.id, by: a.by || 'Nader (hub)' }),
    'ticket.retire': (a) => retireTicket({ key: a.key, by: a.by || 'Nader (hub)' }),
    'service.mode': (a) => setMode({ run: a.run, key: a.key, mode: a.mode, parts: a.parts, by: a.by || 'Nader (hub)' }),
    'service.browser': (a) => setBrowserMode({ run: a.run, key: a.key, mode: a.mode, by: a.by || 'Nader (hub)' }),   // 2026-11-16: HEADED / HEADLESS per service
    'service.ondemand': (a) => setOnDemand({ run: a.run, key: a.key, role: a.role, on: typeof a.on === 'boolean' ? a.on : undefined, by: a.by || 'Nader (hub)' }),   // 2026-11-13: «تشغيل عند الطلب» (security, regression)
    // 2026-11-11: the hub saves decisions itself (FSA), so it asks for the run's projection to be refreshed; the «الآن» count kept 13 after every item was decided
    'run.reproject': (a) => { let rid; try { rid = safeId(a.run); } catch { throw new NjqaError('bad_path', { detail: 'run' }); } return projectRun(rid).then(() => ({ ok: true })); },   // answered once projected, never on this thread
    // NJ-QA 2 P2: «➕ start another» and the work card's finish / archive / restore / delete (same functions as the MCP tools work_new / work_action)
    'work.new': (a) => { const r = createWork({ project: a.project, name: a.name, type: a.type, platforms: a.platforms || [], preset: a.preset || undefined, run: a.run || undefined, id: a.id || undefined, target: a.target || undefined }); return projectRun(r.run).then(() => r); },
    'work.action': (a) => Promise.resolve(workAction({ run: a.run, key: a.key, action: a.action, confirm: a.confirm === true, confirm_key: a.confirm_key, by: a.by || 'Nader (hub)' })).then((r) => { projectRun(a.run); return r; }),   // delete resolves once the folder is in the Recycle Bin (off this thread, 2026-12-11)   // answer first: the hub polls the live files (2026-11-29 freeze)
    // NJ-QA 2: the «📚 الدروس» panel (same functions as the MCP tools lessons_list / lessons_set)
    'lessons.list': (a) => ({ ...listLessons(a || {}), ...lessonPeople() }),
    // 2026-11-16: «⬇️ تصدير الدروس» / «⬆️ استيراد الدروس» and History's «من أضاف الدروس» (same functions as lessons_export / lessons_import)
    'lessons.export': () => exportLessons({}),
    'lessons.import': (a) => { const r = importLessonsFile({ text: a.text, from_file: a.name, apply: a.apply === true }); if (r.applied) wrote(DATA_FILE.lessons); return r; },
    'lessons.people': () => lessonPeople(),
    // 2026-11-17: «🧠 المعرفة» (same functions as knowledge_list / knowledge_set / knowledge_distill); the hub is the owner path: only here activate, retire and edit work without confirm
    'knowledge.list': (a) => listKnowledge(a || {}),
    'knowledge.set': (a) => { const r = setKnowledge({ project: a.project, id: a.id, action: a.action, statement_ar: a.statement_ar, statement_en: a.statement_en }, { owner: true }); wrote(DATA_FILE.knowledge(r.project)); return r; },
    'knowledge.distill': (a) => { const r = distillKnowledge(a || {}); if (distillChanged(r)) wrote(DATA_FILE.knowledge(r.project)); return r; },
    'lessons.set': (a) => { const r = setLesson({ id: a.id, action: a.action, rule: a.rule, why: a.why, scope: a.scope, by: a.by || 'Nader (hub)' }); wrote(DATA_FILE.lessons); return r; },
    'icons.apply': () => refreshFolderIcons(),   // Settings → «📁 أيقونات المجلدات» · «تطبيق الأيقونات» (same function as the MCP tool folder_icons_apply)
    'icons.reset': () => resetFolderIcons(),   // … · «استعادة الافتراضي» (same function as the MCP tool folder_icons_reset)
    'service.ack': (a) => ackGuard({ run: a.run, key: a.key, guard: a.guard, note: a.note, by: a.by || 'Nader (hub)' }),
    'update.check': (a) => updateCheck({ force: a.force === true }),
    'update.inspect': (a) => updateInspect(a),
    'update.apply': (a) => updateApply(a),
    'update.status': () => updateStatus(),
    'update.scan': () => updateScan(),
    'export.plan': (a) => exportPlan(a),
    'export.start': (a) => exportVersion({ dest: a.dest, confirm: a.confirm === true }),
    'export.status': () => exportStatus(),
    'export.reveal': () => exportReveal(),
    'mcp.connect': () => ensureNjqaMcp(),
    'env.refresh': () => { writeEnv(); return { ok: true }; },   // Settings › health «ربط Claude»: add or repoint the njqa MCP entry to this install
    // Nader 2026-11-15: refreshing the hub page = closing and reopening the tool: a bridge that runs the current files. Nader 2026-12-01: that costs nothing
    // while the bridge's own files are unchanged (it already runs them); only changed code (or a new VERSION) hands over, at once, to a successor the page
    // follows through the `bye` event. Not while an export or update runs, nor while a chat turn or a terminal command runs (a refresh must not kill work);
    // idle chat and terminal tabs go along (wb-handover.json), so they do not hold a refresh back.
    'bridge.reload': () => {
      if (codeStamp(R.home) === code0 && toolVersion(R.home) === version0) return { restarted: false, same: true };
      const settled = (s) => !s.state || s.state === 'idle' || isEnded(s.state);   // nothing running: no job yet, or its status says it is over
      const busy = !settled(exportStatus()) ? 'export' : !settled(updateStatus()) ? 'update' : wb.busy() ? 'workbench' : '';
      if (busy) return { restarted: false, busy, ...(busy === 'workbench' ? { running: wb.running() } : {}) };
      handOver('reloaded by the page', 120);
      return { restarted: true };
    },
    // the three links the hub's header shows (Nader 2026-12-01): this bridge, Claude's registration of the njqa MCP server, and the MCP server processes alive right now
    'link.status': () => linkStatus(),
    // MCP tool -> the open hub window: the page runs the command (hub/js/core/cmd.js) and answers through ui.result
    'ui.run': (a) => new Promise((resolve, reject) => {
      const target = [...clients.entries()].sort((x, y) => (y[1].focusAt || 0) - (x[1].focusAt || 0) || y[1].since - x[1].since)[0];
      if (!target) return reject(new NjqaError('no_page'));
      const id = crypto.randomBytes(6).toString('hex');
      const timer = setTimeout(() => { pending.delete(id); reject(new NjqaError('ui_timeout')); }, Math.min(Number(a.timeout_ms) || 10000, 60000));
      pending.set(id, { resolve, reject, timer });
      try { target[1].res.write(`event: cmd\ndata: ${JSON.stringify({ id, cmd: a.cmd, args: a.args || {} })}\n\n`); } catch { clearTimeout(timer); pending.delete(id); reject(new NjqaError('no_page')); }
    }),
    'ui.result': (a) => {
      const p = pending.get(a.id); if (!p) return { ok: false };
      clearTimeout(p.timer); pending.delete(a.id);
      if (a.ok) p.resolve(a.result ?? {}); else p.reject(Object.assign(new NjqaError('unknown_command', { detail: a.error || '' }), { code: a.code || 'unknown_command' }));
      return { ok: true };
    },
  };
  const linkStatus = () => ({
    ok: true, bridge: { pid: process.pid, port, version: toolVersion(R.home), started, stale: !restarting && codeStamp(R.home) !== code0 },
    mcp: { registered: njqaMcpState(R.home), sessions: listSessions() },
  });
  const info = () => ({ ok: true, pid: process.pid, port, version: toolVersion(R.home), home: R.home, local: R.local, data: roots().data, started, clients: clients.size, pending_commands: pending.size });
  const started = nowIso();

  // ---------------------------------------------------------------- http
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const origin = req.headers.origin;
    const send = (code, body, extra = {}) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...cors, ...extra }); res.end(JSON.stringify(body)); };
    const cors = origin === 'null' ? { 'access-control-allow-origin': 'null', 'access-control-allow-headers': 'content-type,x-njqa-token', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-private-network': 'true', vary: 'Origin' } : {};
    const hostOk = req.headers.host === `127.0.0.1:${port}` || req.headers.host === `localhost:${port}`;
    if (!hostOk) return send(403, { ok: false, error: { code: 'host', message: 'bad host' } });
    if (origin !== undefined && origin !== 'null') return send(403, { ok: false, error: { code: 'origin', message: 'bad origin' } });
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    if (req.method === 'GET' && u.pathname === '/health') return send(200, { ok: true, name: 'njqa-bridge', v: 1, version: toolVersion(R.home) });
    const given = String(req.headers['x-njqa-token'] || u.searchParams.get('t') || '');
    const a = Buffer.from(given), b = Buffer.from(token);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return send(401, { ok: false, error: { code: 'token', message: 'bad token' } });
    lastActivity = Date.now();

    if (req.method === 'GET' && u.pathname === '/events') {
      const id = crypto.randomBytes(5).toString('hex');
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', ...cors });
      clients.set(id, { res, since: Date.now(), focusAt: 0 }); idleNow = idleMs; wb.hubBack();
      res.write(`event: hello\ndata: ${JSON.stringify({ client: id, info: info(), data: dataState(), picker: picker.state(), update: updateStatus(), export: exportStatus(), folders: readAssigned().folders })}\n\n`);
      const ka = setInterval(() => { try { res.write(': keep-alive\n\n'); } catch { /* closed */ } }, 15000);
      req.on('close', () => { clearInterval(ka); clients.delete(id); lastActivity = Date.now(); if (!clients.size) wb.hubGone(); });   // the terminals the hub opened end after a grace period
      return;
    }
    if (req.method === 'POST' && u.pathname === '/rpc') {
      let body = '', size = 0, dead = false;
      req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { dead = true; send(413, { ok: false, error: { code: 'too_big', message: 'request too large' } }); req.destroy(); } else body += c; });
      req.on('end', async () => {
        if (dead) return;
        let msg; try { msg = JSON.parse(body || '{}'); } catch { return send(400, { ok: false, error: { code: 'bad_json', message: 'not JSON' } }); }
        const fn = ops[msg.op];
        if (!fn) return send(200, { ok: false, error: { code: 'unknown_op', message: `unknown op ${msg.op}` } });
        try { send(200, { ok: true, result: await fn(msg.args || {}, { client: msg.client }) }); }
        catch (e) { log(`op ${msg.op}: ${e.message}`); send(200, { ok: false, error: errorBody(e) }); }
      });
      return;
    }
    send(404, { ok: false, error: { code: 'not_found', message: 'no such route' } });
  });

  await new Promise((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', ok); });
  port = server.address().port;

  // ---------------------------------------------------------------- announce: bridge.json for tools, live/bridge.js for the hub
  const liveFile = path.join(R.live, 'bridge.js');
  atomicWrite(bridgeFile(R.local), JSON.stringify({ v: 1, pid: process.pid, port, token, started, version: toolVersion(R.home), code: code0, home: R.home, local: R.local }) + '\n');
  atomicWrite(liveFile, `window.__NJQA_PUSH(${JSON.stringify({ v: 1, kind: 'bridge', id: 'main', rev: Date.now(), at: nowIso(), data: { port, token, pid: process.pid, version: toolVersion(R.home), proto: ROOTS.proto } })});\n`);

  // a fresh bridge from the tool's current files takes over (after an update, a code change, or a page refresh)
  // Nader 2026-11-17: the old bridge ends only once its successor has announced itself (bridge.json with another token). A successor that dies
  // at start (a file mid-edit, a syntax error) used to leave NO bridge and the hub banner «الجسر متوقف»; now the old one stays and tries again on its next tick.
  function handOver(why, delayMs = 1500) {
    if (restarting) return; restarting = true;
    wb.save();   // the successor reads the open chat and terminal tabs at its start, which is before this bridge ends
    const c = spawn(process.execPath, [path.join(R.home, 'mcp', 'bridge.mjs'), '--replace', '--grace', '1800'], { detached: true, stdio: 'ignore', windowsHide: true, env: process.env });
    c.on('error', () => {}); c.unref();
    const t0 = Date.now();
    const poll = setInterval(() => {
      const j = readBridgeFile(R.local), next = j && j.token !== token && j.port && j.token ? { port: j.port, token: j.token } : null;   // null until the successor has announced itself
      if (next) { clearInterval(poll); successor = next; setTimeout(() => shutdown(why), delayMs); }   // the bye event hands the page the successor's port and token: it reconnects without looking for it
      else if (Date.now() - t0 > 20000) { clearInterval(poll); restarting = false; wb.drop(); log(`successor did not start (${why}); staying up`); }
    }, 50);
  }

  // update progress -> the card (a stat every 700 ms; the file only changes while an update runs)
  let lastStatus = '';
  const job0 = updateStatus().job;
  fs.watchFile(statusFile(), { interval: 700 }, () => {
    const s = updateStatus(), j = JSON.stringify(s);
    if (j === lastStatus) return;
    lastStatus = j; emit('update', s); lastActivity = Date.now();
    // an update that finished while this bridge ran has replaced the tool's files: hand over to a bridge started from the new ones
    if (s.state === 'done' && s.ok && s.job && s.job !== job0 && !restarting) {
      handOver('replaced after an update', 3000);
    }
  });

  // export progress -> the Export card (same idea as the update file; nothing replaces the tool, so no hand-over)
  let lastExport = '';
  fs.watchFile(exportStatusFile(), { interval: 700 }, () => {
    const s = exportStatus(), j = JSON.stringify(s);
    if (j === lastExport) return;
    lastExport = j; emit('export', s); lastActivity = Date.now();
  });

  // 2026-12-08 (DEMO-101): a run started with no Batch Monitor never got a card in «الآن» or «المراجعة»: only the monitor's
  // projectAll({quick}) writes every run. The bridge (the hub's own writer, so no race) now watches the runs folder and reprojects
  // at most once every 3 s, never deferred by a flood of writes. Evidence and script files are skipped: they change no card.
  const SKIP_RUN_FILE = /(\.(png|jpe?g|gif|webp|mp4|webm|pdf|zip|7z|log)$)|(^|[\\/])(ev|kit|traces|node_modules|test-results|evidence|RunEvidence)([\\/]|$)/i;
  // 2026-12-10 (owner's GIF: a reloaded hub waited 7-8 s for the bridge): each pass walked all 62 runs (3-6 s, the event loop frozen) and the
  // next one was armed from the pass's START, so a slow pass re-armed at once. Now a pass projects only the runs the watcher named (projectAll
  // `only`; decisions/<run> is watched too, since a decision changes a run's review), the first pass and any event without a file name walk
  // everything, and the 3 s count from the END of a pass. Measured: a pass over the one active run instead of 3-6 s for all of them.
  // The pass itself runs in a child process (`cli.mjs project --quick --only`), never on this thread: loading the active run and writing the
  // live files still took ~0.8 s (more on a busy disk), and a page reloading meanwhile waited for it. One pass at a time; what changed during
  // a pass is projected by the next one.
  let runsWatch = [], rpTimer = null, rpLast = 0, rpAll = true, rpChild = null;
  const rpRuns = new Set();
  const armReproject = () => { if (rpTimer || rpChild || closing) return; rpTimer = setTimeout(reprojectRuns, Math.max(0, 3000 - (Date.now() - rpLast))); rpTimer.unref?.(); };
  const reprojectRuns = () => {
    rpTimer = null;
    if (rpChild || closing) return;
    const only = rpAll ? null : [...rpRuns]; rpRuns.clear(); rpAll = false;
    rpChild = projectChild(['--quick'].concat(only ? ['--only', only.join(',')] : []), null, !only).then((ok) => {
      rpChild = null; rpLast = Date.now();
      if (!ok) rpAll = true;
      if (rpRuns.size || rpAll) armReproject();
    });
  };
  for (const dir of [R.runs, R.decisions]) {
    if (!fs.existsSync(dir)) continue;
    try {
      const w = fs.watch(dir, { recursive: true }, (_ev, f) => {
        if (closing) return;
        if (!f) rpAll = true;
        else if (SKIP_RUN_FILE.test(String(f))) return;
        else rpRuns.add(String(f).split(path.sep).join('/').split('/')[0]);   // Windows names it «run\key\file», the others «run/key/file»
        armReproject();
      });
      w.on('error', (e) => { log('runs watch: ' + e.message); rpAll = true; try { w.close(); } catch { /* sabotage-ok: already closed */ } runsWatch = runsWatch.filter((x) => x !== w); });
      runsWatch.push(w);
    } catch (e) { log('runs watch not started: ' + e.message); }
  }

  // ---------------------------------------------------------------- end by itself
  const timer = setInterval(() => {
    const now = Date.now();
    if (now - lastTick > 30000) lastActivity = now;   // the computer slept: clients reconnect, do not count the gap as idleness
    lastTick = now;
    if (!restarting && (codeStamp(R.home) !== code0 || toolVersion(R.home) !== version0) && !wb.busy()) {   // the tool's code changed (setup, a copy, an edit): hand over like after an update, but never over a running chat turn or terminal command
      handOver('replaced: the code changed', 3000);
      return;
    }
    if (!clients.size && now - lastActivity > idleNow) shutdown('idle');
  }, 5000);
  timer.unref?.();

  function shutdown(why) {
    if (closing) return; closing = true;
    log(`bridge ${why}`);
    wb.stopAll();
    clearInterval(timer); fs.unwatchFile(statusFile()); fs.unwatchFile(exportStatusFile());
    clearTimeout(rpTimer); for (const w of runsWatch) { try { w.close(); } catch { /* sabotage-ok: already closed */ } } try { rpChild?.kill(); } catch { /* sabotage-ok: already ended */ }
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new NjqaError('bridge_down')); }
    for (const c of clients.values()) { try { c.res.write(`event: bye\ndata: ${JSON.stringify(successor ? { next: successor } : {})}\n\n`); c.res.end(); } catch { /* gone */ } }
    // only our own announcement is removed: a newer bridge may already have replaced it
    try { if (readBridgeFile(R.local)?.token === token) fs.rmSync(bridgeFile(R.local), { force: true }); } catch { /* sabotage-ok: nothing to remove */ }
    try { if (fs.readFileSync(liveFile, 'utf8').includes(token)) atomicWrite(liveFile, `window.__NJQA_PUSH({"v":1,"kind":"bridge","id":"main","rev":${Date.now()},"at":"","data":{"down":true,"proto":"${ROOTS.proto}"}});
`); } catch { /* none */ }
    server.close(); server.closeAllConnections?.();
    if (exit) setTimeout(() => process.exit(0), 100).unref?.();
  }
  return { server, port, token, info, shutdown, picker, emit };
}

// ------------------------------------------------------------------ run as a program
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--idle');
  const logFile = path.join(roots().local, 'logs', 'bridge.log');
  const log = (m) => { try { fs.mkdirSync(path.dirname(logFile), { recursive: true }); fs.appendFileSync(logFile, `${nowIso()} [${process.pid}] ${m}\n`); } catch { /* best effort */ } };
  if (!process.argv.includes('--replace')) try {
    const old = readBridgeFile();
    if (!old) throw new Error('no bridge.json');
    // 2026-12-07: ask the old bridge itself; a live PID alone was a VS Code language server that reused the number, so no bridge started
    let alive = false; try { alive = (await (await fetch(`http://127.0.0.1:${old.port}/health`, { signal: AbortSignal.timeout(1500) })).json()).name === 'njqa-bridge'; } catch { /* sabotage-ok: a failed health probe means no bridge runs, so this one starts */ }
    if (alive && old.version === toolVersion(roots().home) && old.code === codeStamp(roots().home) && samePath(old.home, roots().home)) { process.stdout.write(JSON.stringify({ ok: true, running: true, port: old.port, pid: old.pid }) + '\n'); process.exit(0); }   // sabotage-ok: a current bridge already runs: say so and stop (logic unchanged)
  } catch { /* none running */ }
  // tests that start a real bridge process point NJQA_WB_ENGINE at a stub module so no real Claude session starts (hub/test/_wb-engine.mjs)
  const engine = process.env.NJQA_WB_ENGINE ? await import(pathToFileURL(path.resolve(process.env.NJQA_WB_ENGINE)).href) : realEngine;
  const gi = process.argv.indexOf('--grace');
  startBridge({ idleMs: i > 0 ? Number(process.argv[i + 1]) * 1000 : 120000, graceMs: gi > 0 ? Number(process.argv[gi + 1]) * 1000 : 0, log, exit: true, engine }).then((b) => {
    log(`bridge up on 127.0.0.1:${b.port}`);
    process.stdout.write(JSON.stringify({ ok: true, running: false, port: b.port, pid: process.pid }) + '\n');
    for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => b.shutdown(sig));
  }, (e) => { log(`could not start: ${e.stack || e}`); process.stderr.write(JSON.stringify(errorBody(e)) + '\n'); process.exit(1); });
}
