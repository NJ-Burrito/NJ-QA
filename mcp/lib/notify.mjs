// Notifications (docs/NOTIFICATIONS.md): ONE derivation from the projected runs, so the hub's center, the watcher's Windows toast and
// MCP agree. Types, strings and sounds come from hub/js/core/notify-types.js (read here through vm). Ids are stable, so everything
// dedupes by id. Read state lives in DATA/notifications.jsonl (the hub writes it through the folder handle, MCP here), newest
// `updated` wins per id, capped at 500 lines with one rotation file.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawn } from 'node:child_process';
import { roots } from './paths.mjs';
import { DATA_FILE } from './data-files.mjs';
import { readSettings } from './userdata.mjs';
import { ROOTS } from './roots.mjs';
import { readJson, readText, atomicWrite, nowIso, msOf, exists, appendLine } from './util.mjs';
import { writeLive } from './live-write.mjs';
import { mailNotes } from './inbox.mjs';

let typesCache = null;
/** The shared registry (ORDER, TYPES, SOUNDS, STRINGS, text(), href()). */
export function types() {
  if (typesCache) return typesCache;
  const src = fs.readFileSync(path.join(roots().home, 'hub', 'js', 'core', 'notify-types.js'), 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(src, sandbox, { filename: 'notify-types.js' });
  typesCache = sandbox.window.NJQA_NOTIFY_TYPES;
  return typesCache;
}

const LIVE_CAP = 256 * 1024;
export const KEEP = 300;          // derived notifications kept (newest first)
export const FILE_CAP = 500;      // lines in notifications.jsonl before the oldest move to notifications.1.jsonl

const clip = (s, n = 160) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const hash = (s) => { let h = 5381; for (const c of String(s)) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
const agentOfWhere = (where) => { const m = /AGENT:\s*([\w.-]+)/i.exec(String(where || '')); return m ? m[1] : undefined; };

/** Every notification the runs imply, newest first, at most KEEP. `loaded` = [{run, parts}] from project.loadRun. */
export function derive(loaded) { return mergeNotes([[...collect(loaded).values()]]); }

/** The notifications ONE loaded run implies (no mail, no cap): a caller may keep them while the run's files do not change. */
export function deriveRun(l) { return [...collect([l]).values()]; }

function collect(loaded) {
  const T = types();
  const out = new Map();
  for (const { run, parts } of loaded) {
    const R = run.id;
    const svcOf = (k) => run.services.find((s) => s.key === k);
    const name = (k) => svcOf(k)?.name_ar || k || '';
    const add = (o) => {
      const sp = T.spec(o);
      if (out.has(o.id)) return;
      const params = Object.fromEntries(Object.entries(o.params || {}).filter(([, v]) => v !== undefined && v !== null && v !== ''));
      out.set(o.id, { v: 1, id: o.id, type: o.type, ...(o.variant ? { variant: o.variant } : {}), at: o.at || run.date || '', run: R,
        ...(o.service ? { service: o.service } : {}), prio: sp.prio, toast: !!sp.toast, ...(o.open !== undefined ? { open: o.open } : {}), params, target: o.target });
    };
    // needs: an OTP, or an agent asking for data or an answer; a Review question once the leader answered it
    for (const n of run.needs || []) {
      if (n.kind === 'question') {
        if (n.state !== 'answered') continue;
        const [kind, ...rest] = String(n.topic || '').split(':');
        const id = rest.join(':');
        add({ id: `answer:${R}/${n.id}`, type: 'question', variant: 'answered', at: n.at, service: n.service, open: false,
          params: { svc: name(n.service), key: n.service, item: id || n.topic, text: clip(n.answer) },
          target: { tab: 'review', run: R, service: n.service, ...(['note', 'finding', 'ticket'].includes(kind) && id ? { [kind]: id } : {}) } });
        continue;
      }
      const agent = agentOfWhere(n.where);
      add({ id: `need:${R}/${n.id}`, type: n.kind === 'otp' ? 'otp' : 'question', at: n.at, service: n.service, open: n.state === 'open',
        params: { svc: name(n.service), key: n.service, where: n.where, agent, text: clip(n.text) },
        target: { tab: 'live', run: R, service: n.service, need: n.id } });
    }
    for (const w of run.walls || []) {
      add({ id: `wall:${R}/${w.id}`, type: 'wall', at: w.at, service: w.service, open: w.state === 'open',
        params: { svc: name(w.service), key: w.service, agent: w.agent, text: clip(w.headline || String(w.error || w.where || '').split('\n')[0]) },
        target: { tab: 'live', run: R, service: w.service, wall: w.id } });
    }
    for (const a of run.agents || []) {
      if (a.lease && (a.overdue || a.status === 'timeout')) {
        add({ id: `lease:${R}/${a.service || ''}/${a.name}/${a.lease.start}`, type: 'lease', at: a.lease.deadline, service: a.service,
          params: { svc: name(a.service), key: a.service, agent: a.name, text: String(a.lease.deadline || '').slice(11, 16) },
          target: { tab: 'live', run: R, service: a.service, agent: a.name } });
      }
      if (a.status === 'blocked') {
        const at = a.last?.at || a.lease?.start || run.date;
        add({ id: `error:${R}/${a.service || ''}/${a.name}/${at}`, type: 'error', at, service: a.service,
          params: { svc: name(a.service), key: a.service, agent: a.name, text: clip(a.last?.text) },
          target: { tab: 'live', run: R, service: a.service, agent: a.name } });
      }
    }
    for (const s of run.services || []) {
      const part = parts.find((p) => p.svc.key === s.key);
      const g = s.guards || {};
      const svcAt = (s.work_at !== undefined ? s.work_at : s.last_at) || run.date;   // work_at: an owner's finish / dismiss must not bring «انتهت الخدمة» back as new
      if (g.budget && ['warn', 'fail'].includes(g.budget.state)) {
        const stop = g.budget.state === 'fail';
        const k = g.budget.msg?.p?.k, budget = g.budget.msg?.p?.budget;
        add({ id: `budget:${R}/${s.key}/${stop ? 'stop' : 'warn'}/${g.budget.at || ''}`, type: 'budget', ...(stop ? { variant: 'stop' } : {}), at: g.budget.at || svcAt, service: s.key,
          params: { svc: s.name_ar, key: s.key, k, budget }, target: { tab: 'live', run: R, service: s.key } });
      }
      for (const gk of ['preflight', 'preview_check', 'tamper']) {
        const gv = g[gk];
        if (!gv || gv.state !== 'fail') continue;
        add({ id: `guard:${R}/${s.key}/${gk}/${gv.at || ''}`, type: 'guard', at: gv.at || svcAt, service: s.key,
          params: { svc: s.name_ar, key: s.key, guard: gk, text: clip(gv.text) },
          target: gk === 'preflight' ? { tab: 'live', run: R, service: s.key } : { tab: 'review', run: R, service: s.key } });
      }
      const undecided = s.decision_counts?.undecided || 0;
      if (g.preview_check?.state === 'ok') {
        add({ id: `preview:${R}/${s.key}/${g.preview_check.at || ''}`, type: 'preview', at: g.preview_check.at || svcAt, service: s.key,
          params: { svc: s.name_ar, key: s.key, n: undecided }, target: { tab: 'review', run: R, service: s.key } });
      }
      if (['complete', 'partial'].includes(s.state)) {
        add({ id: `done:${R}/${s.key}/${s.state}`, type: 'done', at: svcAt, service: s.key,
          params: { svc: s.name_ar, key: s.key, state: s.state, n: undecided }, target: { tab: 'review', run: R, service: s.key } });
      }
      if (s.learn?.state === 'done') {   // quiet (variant learn: never a toast): the background learner finished
        add({ id: `learn:${R}/${s.key}/${s.learn.at}`, type: 'info', variant: 'learn', at: s.learn.at, service: s.key,
          params: { svc: s.name_ar, key: s.key, n: s.learn.new }, target: { tab: 'live', run: R, service: s.key } });
      }
      const fAt = g.preview_check?.at || svcAt;
      for (const f of part?.review?.findings || []) {
        if (f.leader?.decision === 'dropped') continue;
        add({ id: `finding:${R}/${s.key}/${f.id}`, type: 'finding', at: fAt, service: s.key,
          params: { svc: s.name_ar, key: s.key, item: f.id, text: clip(f.title) }, target: { tab: 'review', run: R, service: s.key, finding: f.id } });
      }
    }
    for (const b of run.batches || []) {
      if (!b.ended) continue;
      add({ id: `batch:${R}/${b.n}`, type: 'done', variant: 'batch', at: b.ended, params: { n: b.n, run: R }, target: { tab: 'live', run: R, batch: b.n } });
    }
    for (const e of run.feed || []) {
      if (e.kind !== 'headline' || !e.text) continue;
      add({ id: `info:${R}/${e.service || ''}/${e.at}/${hash(e.text)}`, type: 'info', at: e.at, service: e.service,
        params: { svc: name(e.service), key: e.service, text: clip(e.text, 200) }, target: { tab: 'live', run: R, ...(e.service ? { service: e.service } : {}) } });
    }
  }
  return out;
}

/** Per-run lists (deriveRun) -> the one list: first id wins, the inbox watch's mail joins, newest first, at most KEEP. */
export function mergeNotes(lists) {
  const out = new Map();
  for (const l of lists) for (const n of l) if (!out.has(n.id)) out.set(n.id, n);
  try { for (const n of mailNotes()) if (!out.has(n.id)) out.set(n.id, n); } catch { /* the inbox watch is optional */ }
  return [...out.values()].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, KEEP);
}

/** LOCAL/live/notifications.js; returns its rev. */
export function writeNotificationsLive(loaded, items = derive(loaded)) {
  const read = {};
  for (const r of readRecords().values()) if (r.read) read[r.id] = r.read;
  try { pushNew(items); } catch { /* a toast never stops a projection */ }
  return writeLive('notifications', 'notifications', 'main', { items, read }, LIVE_CAP);
}

// ------------------------------------------------------------------ DATA/notifications.jsonl (read state, history)
const fileOf = (n = '') => path.join(roots().data, `notifications${n}.jsonl`);

/** Records by id from the jsonl (newest `updated` wins; a partial line is skipped). */
export function readRecords() {
  const map = new Map();
  for (const line of String(readText(fileOf(), '') || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    let r; try { r = JSON.parse(line); } catch { continue; }
    if (!r || typeof r.id !== 'string') continue;
    if (r.id.startsWith('mail:')) { r.type = 'mail'; delete r.variant; }   // emails kept before they had their own type
    const prev = map.get(r.id);
    if (!prev || String(r.updated || '') >= String(prev.updated || '')) map.set(r.id, r);
  }
  return map;
}

/** One line per notification, newest `at` first; past FILE_CAP the oldest move to notifications.1.jsonl (replaced). */
export function writeRecords(map) {
  const all = [...map.values()].sort((a, b) => (String(a.at) < String(b.at) ? 1 : String(a.at) > String(b.at) ? -1 : a.id < b.id ? -1 : 1));
  const keep = all.slice(0, FILE_CAP), over = all.slice(FILE_CAP);
  if (over.length) atomicWrite(fileOf('.1'), over.map((r) => JSON.stringify(r)).join('\n') + '\n');
  atomicWrite(fileOf(), keep.map((r) => JSON.stringify(r)).join('\n') + (keep.length ? '\n' : ''));
}

export function profileName(lang) {
  const p = readJson(path.join(roots().data, DATA_FILE.profile), null) || {};
  return String(p[`name_${lang}`] || p[`name_${lang === 'ar' ? 'en' : 'ar'}`] || '').trim();
}


// ------------------------------------------------------------------ Windows toast (Action Center), docs/NOTIFICATIONS.md section 9
const hm = (iso) => String(iso || '').slice(11, 16);
export const settingsAll = () => {
  const r = roots();
  return { ...(readJson(path.join(r.home, 'defaults', 'settings.json'), {}) || {}), ...readSettings() };
};

/** The sound a toast may play: master, per type, quiet hours, the crew (settings.local.json "sound", written by Settings in the hub). null = silent. */
export function soundFor(type, st = settingsAll(), n = null) {
  const T = types();
  const s = st.sound || {};
  let name = T.TYPES[type]?.sound || type;
  const rec = T.SOUNDS[name];
  if (!rec || s.on === false) return null;
  const on = s.types && typeof s.types[type] === 'boolean' ? s.types[type] : rec.on;
  if (!on) return null;
  const q = s.quiet || {};
  if (q.on && q.from && q.to) {
    const now = hm(nowIso());
    const inside = q.from <= q.to ? now >= q.from && now < q.to : now >= q.from || now < q.to;
    if (inside) return null;
  }
  const c = s.crew || {}, who = T.crewOf ? T.crewOf(n) : null;
  if (who && c.on !== false && c.replace !== false && (c.members || {})[who] !== false) name = `crew-${who}`;
  return { file: path.join(roots().home, 'brand', 'sounds', `${name}.wav`), volume: Number.isFinite(+s.volume) && s.volume !== null ? Math.max(0, Math.min(100, +s.volume)) : 100, dnd: s.dnd !== false };
}

/**
 * ONE native Windows toast for ONE notification, for EVERY type (otp, question, wall, lease, budget, done, preview, guard, finding, error, info) and for
 * anything else that wants the person's eye (pause / resume): it lands in the Windows Action Center under the stable app id NJ-QA.Hub, so it can be
 * tracked there, and a click opens the hub at the target (njqa: deep link).
 *   n    a derived notification {id, type, variant?, params, target}, or a plain {id, type?, title, body, target?}
 *   opts {reminder, title, body, force, wait, claim}   title/body override the registry's words; force ignores the switch (never the platform); wait keeps the
 *        process alive for `done`. Each id toasts ONCE across every process (an exclusive claim file in LOCAL/winpush; a reminder has its own claim), so
 *        give each pause / resume event its own id, or pass claim:false.
 * Respects: the notify switch (settings notify:false = silent), the sound settings for the toast's sound (master, per type, quiet hours, crew, volume)
 * and Windows Do Not Disturb (-RespectDnd: Windows holds the banner itself, the entry still lands in the Action Center).
 * Returns {sent, reason?, dry?, line, done}; `done` resolves with the PowerShell exit code (or null). Never throws.
 * NJQA_TOAST_DRYRUN=1 appends the line to LOCAL/winpush-dryrun.jsonl instead (tests, machines without PowerShell); it never prints, MCP's stdout is its protocol.
 */
/** True when this key was free and is now ours (an exclusive create: two processes never both win). */
function claim(key) {
  const dir = path.join(roots().local, 'winpush');
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, hash(key)), nowIso(), { flag: 'wx' }); return true; } catch { return false; }
}
/** What one toast says and plays: `line` is what a dry run prints, the rest is what tools/toast.ps1 gets. `opts` as pushWindows. */
function toastParts(n, st, opts = {}) {
  const T = types();
  const lang = st.lang === 'en' ? 'en' : 'ar';
  const type = n.type && T.TYPES[n.type] ? n.type : 'info';
  const custom = opts.title || opts.body || n.title || n.body;
  const tx = custom ? { title: opts.title || n.title || '', body: opts.body || n.body || '' } : T.text({ ...n, type }, lang, profileName(lang));
  const sp = T.spec({ ...n, type });
  const title = `${T.emoji(opts.icon || sp.icon)} ${opts.reminder ? T.STRINGS[lang]['nt.reminder'] + ' · ' : ''}${tx.title}`;
  const snd = soundFor(type, st, n);
  const launch = n.target ? ROOTS.proto + ':go?h=' + encodeURIComponent(T.href(n.target)) : '';
  const tag = 'n' + hash(`${n.id || title}${opts.reminder ? '/r' : ''}`);
  return { type, tx, snd, launch, tag, line: { title, message: tx.body, type, id: n.id || '', sound: snd ? path.basename(snd.file) : null, launch, tag } };
}

export function pushWindows(n, opts = {}) {
  const none = (reason) => ({ sent: false, reason, done: Promise.resolve(null) });
  try {
    const st = settingsAll();
    if (st.notify === false && !opts.force) return none('notify-off');
    if (opts.claim !== false && n.id && !claim(n.id + (opts.reminder ? '/r' : ''))) return none('already');
    const { type, tx, snd, launch, tag, line } = toastParts(n, st, opts);
    const title = line.title;
    if (process.env.NJQA_TOAST_DRYRUN) { appendLine(path.join(roots().local, 'winpush-dryrun.jsonl'), line); return { sent: true, dry: true, line, done: Promise.resolve(0) }; }
    if (process.platform !== 'win32') return none('not-windows');
    const script = path.join(roots().home, 'tools', 'toast.ps1');
    if (!exists(script)) return none('no-toast-script');
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Title', title, '-Message', tx.body, '-Tag', tag];
    if (launch) args.push('-Launch', launch);
    if (type === 'otp') args.push('-Long');
    if (snd && exists(snd.file)) { args.push('-Sound', snd.file, '-Volume', String(snd.volume)); if (snd.dnd) args.push('-RespectDnd'); }
    // NOT detached: a detached (console-less) PowerShell exits 0 but shows no toast and writes nothing to the Action Center
    const child = spawn('powershell.exe', args, { stdio: 'ignore', windowsHide: true });
    const done = new Promise((resolve) => { child.on('exit', (c) => resolve(c)); child.on('error', () => resolve(null)); });
    if (!opts.wait) child.unref();   // fire and forget: the process may end before the toast does (a CLI call); wait:true keeps it alive for the exit code
    return { sent: true, line, done };
  } catch (e) { return { ...none('error'), error: String(e.message || e) }; }
}

/** The watcher's and the control tools' toast: the one Windows sender above, plus a line on `out` where a dry run (NJQA_TOAST_DRYRUN: tests, no PowerShell)
 *  or a missing sender is reported. `TOAST {json}` / `TOAST-UNAVAILABLE <why> {json}`. Honours the notify switch. */
export function toast(n, { reminder = false, out = (l) => process.stdout.write(l + '\n') } = {}) {
  const st = settingsAll();
  if (st.notify === false) return false;
  const { tag, ...line } = toastParts(n, st, { reminder }).line;
  if (process.env.NJQA_TOAST_DRYRUN) { out(`TOAST ${JSON.stringify(line)}`); return true; }
  const r = pushWindows(n, { reminder });
  if (!r.sent && r.reason !== 'already') out(`TOAST-UNAVAILABLE ${r.reason} ${JSON.stringify(line)}`);
  return r.sent || r.reason === 'already';
}

const LIVE_MS = 3 * 60 * 1000;     // news: arrived while a watcher was awake (the notifier reacts within seconds). Older than this = missed while nothing ran
const STALE_MS = 60 * 60 * 1000;   // older than this is history, not news: never toasted (taken as seen), it lives in the hub's center
const PUSH_MAX = 8;                // at most this many separate toasts per projection; the rest join the summary

const ARDIGITS = '٠١٢٣٤٥٦٧٨٩';
const arNum = (n) => String(n).replace(/\d/g, (d) => ARDIGITS[d]);
/** «لديك ٥ إشعارات جديدة في NJ-QA» (plain Arabic, the count agreeing with the noun) / "You have 5 new notifications in NJ-QA". */
export function summaryText(n, lang) {
  if (lang === 'en') return `You have ${n} new notifications in NJ-QA`;
  if (n === 2) return 'لديك إشعاران جديدان في NJ-QA';
  return n <= 10 ? `لديك ${arNum(n)} إشعارات جديدة في NJ-QA` : `لديك ${arNum(n)} إشعارًا جديدًا في NJ-QA`;
}

/**
 * ONE toast, ONE sound for a pile of notifications (missed while the notifier was down, or beyond the per-call cap). Each id is claimed first, so
 * nothing in the pile ever toasts again on its own; the sound is the most urgent member's. The items stay in the hub's center. A pile of one is
 * an ordinary toast. Returns the toast result, or null when nothing was left to say.
 */
function pushSummary(list, opts = {}) {
  const st = settingsAll();
  if (st.notify === false && !opts.force) return null;
  const mine = list.filter((n) => claim(n.id));
  if (!mine.length) return null;
  if (mine.length === 1) return pushWindows(mine[0], { claim: false });
  const T = types();
  const lang = st.lang === 'en' ? 'en' : 'ar';
  const top = [...mine].sort((a, b) => (a.prio ?? T.spec(a).prio) - (b.prio ?? T.spec(b).prio))[0];
  const stamp = nowIso();
  return pushWindows({ id: `summary:${stamp}`, type: top.type, params: top.params, title: summaryText(mine.length, lang), body: lang === 'en' ? 'Open NJ-QA to see them.' : 'افتح NJ-QA لرؤيتها.', target: { tab: 'live' } },
    { claim: false, icon: '🔔', force: true });
}

/**
 * The central path: every projection (hub bridge, MCP tool call, CLI, the notifier, the watcher) hands its derived notifications here. Each id is
 * claimed once (pushWindows takes the claim). Open needs only (an answered need is news to nobody), newest first:
 *   - older than STALE_MS: taken as seen, never toasted;
 *   - news (newer than LIVE_MS): a toast each, at most PUSH_MAX;
 *   - missed (between LIVE_MS and STALE_MS) and anything beyond the cap: ONE summary toast with one sound (a pile of one is a normal toast),
 *     so opening the app after it was closed never floods.
 */
export function pushNew(items, opts = {}) {
  if (process.env.NJQA_NO_PUSH) return { pushed: 0 };
  if (process.env.NJQA_NOW && !process.env.NJQA_TOAST_DRYRUN) return { pushed: 0 };   // a test clock without the dry-run switch: never a real toast
  const now = msOf(nowIso()), T0 = types();
  const news = [], missed = [];
  let claimed; try { claimed = new Set(fs.readdirSync(path.join(roots().local, 'winpush'))); } catch { claimed = new Set(); }   // one listing, not a roots() and a stat per item; claim() stays the exclusive gate
  for (const n of items) {
    if (n.id.startsWith('need:') && !n.open) continue;
    if (T0.spec(n).quiet) { claim(n.id); continue; }   // quiet notifications (the learner's) live in the center only
    if (claimed.has(hash(n.id))) continue;
    const age = now - msOf(n.at);
    if (!(age <= STALE_MS)) { claim(n.id); continue; }
    (age <= LIVE_MS ? news : missed).push(n);
  }
  let pushed = 0;
  for (const n of news.slice(0, PUSH_MAX)) if (pushWindows(n).sent) pushed++;
  const pile = [...news.slice(PUSH_MAX), ...missed];
  if (pile.length && pushSummary(pile)?.sent) pushed++;
  try { const dir = path.join(roots().local, 'winpush'); const all = fs.readdirSync(dir); if (all.length > 3000) for (const f of all.slice(0, 1500)) fs.rmSync(path.join(dir, f), { force: true }); } catch { /* housekeeping only */ }
  return { pushed };
}

/** The hub follows a deep link: LOCAL/live/goto.js (the launcher writes it when a toast is clicked while the hub is open). */
export function writeGoto(hash) {
  if (!/^#\/[A-Za-z0-9%._:~\-/]+$/.test(String(hash || ''))) throw Object.assign(new Error('bad hash'), { code: 'bad_input' });
  return writeLive('goto', 'goto', 'main', { hash, at: nowIso(), nonce: Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }, 4096);
}

