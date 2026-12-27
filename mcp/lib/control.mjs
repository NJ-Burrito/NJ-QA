// Pause / resume / stop of one service, the service estimate, and guard acknowledgements (docs/ARCHITECTURE.md section 15).
// The hub (through the bridge), the MCP tools and the CLI all call these functions; nj_qa.py writes the same files for the crew
// (control.json, estimate.json, the same ledger events). Every write ends with a reprojection so the hub shows it at once.
import path from 'node:path';
import fs from 'node:fs';
import { roots, safeId, joinInside } from './paths.mjs';
import { readJson, readJsonl, nowIso, isoOfMs, msOf, atomicWrite, exists, listDir } from './util.mjs';
import { InputError, serviceDir, appendEvent } from './ledger.mjs';
import { projectAll, loadRun, readControl, TEST_PARTS, automatorOn } from './project.mjs';
import { stampHeartbeat } from './live-write.mjs';
import { GUARD_KEYS, CREW_ROLES } from './verdicts.mjs';
import { readSettings } from './userdata.mjs';
import { liveLeases } from './works.mjs';
import { toast } from './notify.mjs';

export const CONTROL_ACTIONS = ['pause', 'resume', 'stop'];
export const RESUME_NEED = 'needs-nader-resume.md';
const STOP_NEED = 'needs-nader-stop.md';
const DONE_PHASES = ['paused', 'partial', 'complete'];

/* each write here re-projected every run in place
   (3-6 s for 62 runs) before it answered, on the bridge's only thread. The bridge sets a reprojector that answers first and projects
   this one run in its child process; the MCP server and the CLI keep projecting in place (projectAll also stamps the heartbeat). */
const inPlace = (run) => { projectAll({ runId: run }); };
let reproject = inPlace;
export const setReprojector = (fn) => { reproject = fn || inPlace; };

const lastPhase = (events) => [...events].reverse().find((e) => e.ev === 'hub.phase')?.phase;

/** Agents (not the Batch Monitor) with a lease that still holds: not ended, not expired, not past its deadline + grace (works.mjs). */
const openLeases = (events) => liveLeases(events);

function langOf() {
  return readSettings().lang === 'en' ? 'en' : 'ar';
}

/** A Windows notification for the director's attention. Its dry-run / unavailable line goes to stderr, because an MCP server's stdout is the protocol.
 *  Never throws. */
function toastDirector(run, key, name, text) {
  try {
    const n = { v: 1, id: `control:${run}/${key}/${nowIso()}`, type: 'info', at: nowIso(), run, service: key, prio: 2, toast: true,
      params: { svc: name, key, text }, target: { tab: 'live', run, service: key } };
    return toast(n, { out: (l) => process.stderr.write(l + '\n') });
  } catch { return false; }
}

const WORDS = {
  ar: { pause: 'أُوقف العمل مؤقتاً', resume: 'طُلب استئناف العمل', stop: 'طُلب إيقاف العمل' },
  en: { pause: 'Work paused', resume: 'Resume requested', stop: 'Stop requested' },
};

/** pause | resume | stop one service. Needs confirm:true (the hub asks first). Returns what the writer did. */
export async function setControl({ run, key, action, confirm, by, reason }) {
  if (!CONTROL_ACTIONS.includes(action)) throw new InputError(`action must be one of ${CONTROL_ACTIONS.join(', ')}`);
  if (confirm !== true) throw new InputError('confirm:true is required: this stops or restarts the work on a ticket', 'confirm_required');
  const dir = serviceDir(run, key);
  const events = readJsonl(path.join(dir, 'ledger.jsonl')).filter((e) => typeof e.ev === 'string');
  const phase = lastPhase(events);
  const prior = readControl(dir);
  const halted = prior && prior.action !== 'resume';
  if (action === 'resume' && !halted && !['paused', 'partial'].includes(phase)) throw new InputError(`${key} is not paused or stopped`, 'not_paused');
  if (action !== 'resume' && phase === 'complete') throw new InputError(`${key} is complete: nothing to ${action}`, 'complete');
  if (action !== 'resume' && prior?.action === action) return { ok: true, noop: true, action, at: prior.at };

  const doc = { v: 1, action, at: nowIso(), by: by || 'the owner', ...(reason ? { reason } : {}) };
  atomicWrite(path.join(dir, 'control.json'), JSON.stringify(doc, null, 1) + '\n');
  appendEvent(run, key, { ev: 'hub.control', action, by: doc.by, ...(reason ? { reason } : {}) });

  const name = readJson(path.join(dir, 'service.json'), {})?.name_ar || key;
  const lang = langOf();
  const pending = openLeases(events).map((e) => e.agent);
  const needFile = (file, body) => atomicWrite(path.join(dir, file), body);
  const stale = (file) => { const f = path.join(dir, file); if (exists(f)) fs.renameSync(f, f.replace(/\.md$/, '.stale.md')); };
  let director = false;
  if (action === 'resume') {
    stale(STOP_NEED);
    // «كتابة ما يراه نادر» for him; the director's instruction rides in a comment the hub never shows (nj_qa.py set_control writes the same)
    needFile(RESUME_NEED, `**Window:** Director (Claude session)\n**At:** ${doc.at}\n\n⏯️ وصل طلب استئناف العمل على «${name}» (${key}).\n👉 لا شيء مطلوب منك: يعيد فريد تشغيل بونانزا لتكمل من حيث توقّف.\n⏭️ يكمل كل عضو من الفريق من آخر ما حفظه.\n<!-- director: Resume requested (${doc.by}). Restart the leader for ${key}: give it PAUSED.md and handoffs/*.md, then run \`nj_qa.py resume-ack --run ${dir}\`. -->\n`);
    // the test mode is asked again on every resume (nj_qa.py ask_mode writes the same); the leader's lease waits for it
    needFile('needs-nader-mode.md', `**Window:** Director (Claude session)\n**At:** ${doc.at}\n\n🧭 اختر نوع الاختبار لخدمة «${name}» (${key}) قبل أن يبدأ العمل من جديد.\n👉 اختر من بطاقة الخدمة: ⚡ اختبار سريع · 🧪 اختبار عادي · 🔍 التنقيب · 🤖 الأتمتة.\n⚡ السريع يعمل وحده: الملاحظات فقط، بلا حصاد ولا تنقيب ولا أتمتة.\n<!-- director: ask the owner the test mode with ONE multi-select AskUserQuestion (resume) of exactly four options: ⚡ Fast mode · 🧪 Normal testing · 🔍 Scavenging · 🤖 Automation (⚡ runs alone; \`nj_qa.py ask-mode\` gives the recommendation), then \`nj_qa.py mode --run ${dir} --parts ...\`. -->\n`);
    appendEvent(run, key, { ev: 'mode-asked', why: 'resume' });
    director = true;
  } else {
    stale(RESUME_NEED);
    // a stop with nobody left to write the partial review needs the director too
    if (action === 'stop' && !pending.length) {
      needFile(STOP_NEED, `**Window:** Director (Claude session)\n**At:** ${doc.at}\n\n⏹️ أُنهي العمل على «${name}» (${key}) ولا أحد من الفريق يعمل عليها الآن.\n👉 لا شيء مطلوب منك: يشغّل فريد بونانزا لتكتب مراجعة جزئية بما اكتمل.\n⏭️ تصلك المراجعة الجزئية لتقرّر فيها.\n<!-- director: Stop requested (${doc.by}) and no leader is running. Start a leader for ${key} to write the partial review from PAUSED.md and handoffs/*.md, phase partial. -->\n`);
      director = true;
    }
  }
  if (director) await toastDirector(run, key, name, `${WORDS[lang][action]}: «${name}»`);
  reproject(run);
  return { ok: true, action, at: doc.at, pending, director_notified: director };
}

// ------------------------------------------------------------------ closing needs without a decision
const NEED_ID_RE = /^[\w.-]+(?:\/[\w.-]+)*$/;
const dismissLine = (by, at) => `\n**Dismissed:** ${by} closed this at ${at} without a decision. Do not wait for it: carry on without it and record it as not decided.\n`;

/** Close one open needs-nader file without a decision: needs-nader-<topic>.md -> .answered.md plus a «Dismissed» line, so the agent
 *  waiting on it moves on and the hub stops counting it. id is the need id the hub shows (<KEY>/[<folder>/]<topic>). A Review question
 *  (question/...) is not a file: the hub withdraws it by clearing the decision. */
export function dismissNeed({ run, key, id, by, project = true }) {
  const dir = serviceDir(run, key);
  const rest = String(id || '').startsWith(key + '/') ? String(id).slice(key.length + 1) : String(id || '');
  if (!NEED_ID_RE.test(rest) || rest.split('/').includes('..')) throw new InputError(`bad need id ${id}`, 'bad_need');
  const parts = rest.split('/'), topic = parts.pop();
  const file = path.join(dir, ...parts, `needs-nader-${topic}.md`);
  if (!exists(file)) {
    // already closed (the hub's list was older than the file, or a second click): the goal is reached, so it is no error;
    // refresh the hub so the stale card goes away. Only a need that never existed is refused.
    const done = listDir(path.dirname(file)).some((e) => e.name.startsWith(`needs-nader-${topic}.`) && /\.(answered|answer|stale)(-\d+)?(\.|$)/.test(e.name.slice(12 + topic.length)));
    if (!done) throw new InputError(`need ${id} is not open`, 'not_open');
    if (project) reproject(run);
    return { ok: true, id, already: true };
  }
  const at = nowIso(), who = by || 'the owner';
  atomicWrite(file.replace(/\.md$/, '.answered.md'), fs.readFileSync(file, 'utf8') + dismissLine(who, at));
  fs.unlinkSync(file);
  appendEvent(run, key, { ev: 'hub.dismiss', need: rest, by: who });
  if (project) reproject(run);   // root cause: without this the hub kept showing the closed need and the next click said «not open»
  return { ok: true, id, at };
}

const openNeedFiles = (dir, rel = '') => listDir(path.join(dir, rel)).flatMap((e) => e.isDirectory()
  ? openNeedFiles(dir, rel ? `${rel}/${e.name}` : e.name)
  : /^needs-nader-(.+?)\.md$/.test(e.name) && !/\.(answered|answer|stale)(-\d+)?(\.|$)/.test(e.name.slice(12)) ? [`${rel ? rel + '/' : ''}${e.name.slice(12, -3)}`] : []);

/** A deleted ticket (Review task «deleted»): the work on it ends everywhere. In every run of the ticket, agents with an open lease get a
 *  stop (control.json, as the card's ⏹️, but no director need: nobody writes a partial review for a deleted ticket) and every open
 *  needs-nader file is dismissed. Runs, reviews and decisions stay. Never throws for one bad run. */
export function retireTicket({ key, by }) {
  const who = by || 'the owner', out = { ok: true, key, stopped: [], dismissed: 0 };
  let sid; try { sid = safeId(key); } catch (e) { throw new InputError(`invalid ticket key: ${JSON.stringify(String(key ?? '').slice(0, 40))}`, 'bad_path'); }   // review 26: the key becomes a folder name below
  for (const r of listDir(roots().runs).filter((e) => e.isDirectory())) {
    const run = r.name, dir = joinInside(roots().runs, run, sid);
    if (!exists(dir)) continue;
    try {
      const events = readJsonl(path.join(dir, 'ledger.jsonl')).filter((e) => typeof e.ev === 'string');
      const prior = readControl(dir);
      if (openLeases(events).length && lastPhase(events) !== 'complete' && prior?.action !== 'stop') {
        atomicWrite(path.join(dir, 'control.json'), JSON.stringify({ v: 1, action: 'stop', at: nowIso(), by: who, reason: 'ticket deleted' }, null, 1) + '\n');
        appendEvent(run, key, { ev: 'hub.control', action: 'stop', by: who, reason: 'ticket deleted' });
        out.stopped.push(run);
      }
      for (const n of openNeedFiles(dir)) { dismissNeed({ run, key, id: n, by: who, project: false }); out.dismissed++; }
      reproject(run);
    } catch (e) { (out.errors = out.errors || []).push(`${run}: ${e.message}`); }
  }
  stampHeartbeat({});
  return out;
}

/** Acknowledge the current warn/fail of a guard: the chip stays coloured (the fact is unchanged) but shows who saw it. */
export function ackGuard({ run, key, guard, note, by }) {
  if (!GUARD_KEYS.includes(guard)) throw new InputError(`guard must be one of ${GUARD_KEYS.join(', ')}`);
  const loaded = loadRun(run);
  const s = loaded.run.services.find((x) => x.key === key);
  if (!s) throw new InputError(`no service ${key} in run ${run}`, 'unknown_service');
  const g = s.guards[guard];
  if (!['warn', 'fail'].includes(g.state)) throw new InputError(`${guard} is ${g.state}: there is nothing to acknowledge`, 'nothing_to_acknowledge');
  appendEvent(run, key, { ev: 'hub.ack', guard, for_at: g.at || '', by: by || 'the owner', ...(note ? { note } : {}) });
  reproject(run);
  return { ok: true, guard, state: g.state };
}

// ------------------------------------------------------------------ the test mode
const SHORT = { full: TEST_PARTS, notes: ['notes'], scavenge: ['scavenge'], script: ['script'], fast: ['notes'] };
/** The test mode of one service: a set of parts (notes, scavenge, script; at least one), chosen once after the ticket harvest, before any tester or
 *  scavenger starts. `mode` is the short form (full = all three; notes | scavenge | script = that part alone). mode.json keeps the crew parts as one
 *  word (notes | scavenge | full = both | script = neither); the script part is written to the automator's on-demand switch, the one thing its gate reads. */
export function setMode({ run, key, mode, parts, by }) {
  // ⚡ fast runs alone (mode "fast", or parts ["fast"]); nj_qa.py mode refuses the same mixes with the same words
  const fast = mode === 'fast' || (Array.isArray(parts) && parts.includes('fast'));
  const others = Array.isArray(parts) ? parts.filter((p) => p !== 'fast') : [];
  if (fast && others.length) throw new InputError(others.includes('script') ? 'the script part needs a normal run, so it does not combine with fast mode' : '⚡ fast runs alone (no harvest, no scavenging, no script)');
  const want = fast ? ['notes'] : Array.isArray(parts) && parts.length ? TEST_PARTS.filter((p) => parts.includes(p)) : SHORT[mode];
  if (!want?.length || (Array.isArray(parts) && !fast && parts.some((p) => !TEST_PARTS.includes(p)))) throw new InputError(`give parts: one or more of ${TEST_PARTS.join(', ')} (or mode: ${Object.keys(SHORT).join(' | ')})`);
  const who = String(process.env.NJ_QA_ROLE || '').trim().toLowerCase();
  if (CREW_ROLES.includes(who)) throw new InputError(`only the owner or the director chooses the test mode; role '${who}' never does`, 'crew_role');
  const dir = serviceDir(run, key);
  const events = readJsonl(path.join(dir, 'ledger.jsonl')).filter((e) => typeof e.ev === 'string');
  // re-chosen at every start and resume, never while testers or scavengers run (nj_qa.py mode is the twin)
  if (openLeases(events).some((e) => ['tester', 'fast', 'scavenger'].includes(e.role))) throw new InputError(`${key}: testers or scavengers are running; the mode is chosen before they start (on every start or resume)`, 'started');
  const script = want.includes('script');
  if (script && !onDemandRegistry().automator) throw new InputError('the script part needs the automator in skills/nj-qa/ondemand.json', 'bad_role');
  const word = fast ? 'fast' : want.includes('notes') && want.includes('scavenge') ? 'full' : want.includes('notes') ? 'notes' : want.includes('scavenge') ? 'scavenge' : 'script';
  const prev = readJson(path.join(dir, 'mode.json'), null);
  const sticky = fast && prev?.mode === 'fast' && prev.leader_required ? { leader_required: true, leader_reason: prev.leader_reason } : {};   // an escalation sticks while the mode stays fast
  const doc = { v: 1, mode: word, ...(fast ? { parts: ['notes'], speed: 'fast' } : {}), at: nowIso(), by: by || 'the owner', ...sticky };
  atomicWrite(path.join(dir, 'mode.json'), JSON.stringify(doc, null, 1) + '\n');
  if (script !== automatorOn(dir)) writeOnDemand(dir, run, key, 'automator', script, doc.by);
  appendEvent(run, key, { ev: 'hub.mode', mode: word, parts: want, by: doc.by });
  const need = path.join(dir, 'needs-nader-mode.md');
  if (exists(need)) { // asked again on every start/resume: never overwrite an earlier answer
    let n = 1, dst = need.replace(/\.md$/, '.answered.md');
    while (exists(dst)) dst = need.replace(/\.md$/, `.answered-${++n}.md`);
    fs.renameSync(need, dst);
  }
  reproject(run);
  return { ok: true, mode: word, parts: want, ...(fast ? { speed: 'fast' } : {}), at: doc.at };
}

// ------------------------------------------------------------------ the browser mode
export const BROWSER_MODES = ['headed', 'headless'];
/** headed | headless for every Chrome an agent of this service opens (engine/lib/browser-mode.ts reads <S>/browser.json; missing = headed).
 *  No mode: just reads it. Same lock as the test mode: the owner or the director, never a crew role. Reaches only browsers opened after it. */
export function setBrowserMode({ run, key, mode, by }) {
  const dir = serviceDir(run, key);
  if (mode === undefined) return { ok: true, mode: readJson(path.join(dir, 'browser.json'), null)?.mode === 'headless' ? 'headless' : 'headed' };
  if (!BROWSER_MODES.includes(mode)) throw new InputError('mode must be headed or headless');
  const who = String(process.env.NJ_QA_ROLE || '').trim().toLowerCase();
  if (CREW_ROLES.includes(who)) throw new InputError(`only the owner or the director chooses the browser mode; role '${who}' never does`, 'crew_role');
  const doc = { mode, at: nowIso(), by: by || 'the owner' };
  atomicWrite(path.join(dir, 'browser.json'), JSON.stringify(doc, null, 1) + '\n');
  appendEvent(run, key, { ev: 'hub.browser', mode, by: doc.by });
  reproject(run);
  return { ok: true, mode, at: doc.at };
}

// ------------------------------------------------------------------ the on-demand switch
/** Agents that never run in a normal crew run (security, regression): skills/nj-qa/ondemand.json is the registry, <work>/ondemand.json the per-work
 *  switch (default OFF). nj_qa.py lease-start and the role's own entry command refuse a role that is OFF, whatever anyone told the leader. */
function onDemandRegistry() {
  return readJson(path.join(roots().home, 'skills', 'nj-qa', 'ondemand.json'), null)?.roles || {};
}
function getOnDemand({ run, key }) {
  const dir = serviceDir(run, key);
  const have = readJson(path.join(dir, 'ondemand.json'), null)?.roles || {};
  return { ok: true, run, key, roles: Object.entries(onDemandRegistry()).map(([role, spec]) => ({
    role, name: spec.name, name_ar: spec.name_ar, emoji: spec.emoji, label_en: spec.label_en, label_ar: spec.label_ar, why_en: spec.why_en, why_ar: spec.why_ar,
    on: have[role]?.on === true, at: have[role]?.at || null, by: have[role]?.by || null })) };
}
function writeOnDemand(dir, run, key, role, on, by) {   // setMode writes the automator's switch through this too: the script part and the switch are one fact
  const cur = readJson(path.join(dir, 'ondemand.json'), null)?.roles || {};
  cur[role] = { on, at: nowIso(), by };
  atomicWrite(path.join(dir, 'ondemand.json'), JSON.stringify({ v: 1, roles: cur }, null, 1) + '\n');
  appendEvent(run, key, { ev: 'hub.ondemand', role, on, by });
}
/** Switch one on-demand role ON or OFF for one work. Only the owner (hub, MCP) or the director calls this; the crew's own commands refuse it. */
export function setOnDemand({ run, key, role, on, by }) {
  if (typeof on !== 'boolean') return getOnDemand({ run, key });
  const reg = onDemandRegistry();
  if (!reg[role]) throw new InputError(`role must be one of ${Object.keys(reg).join(', ') || '(none registered)'}`, 'bad_role');
  const dir = serviceDir(run, key);
  if (role === 'automator' && !on && readJson(path.join(dir, 'mode.json'), null)?.mode === 'script') throw new InputError(`${key}: the script is this run's only part (mode script) and a run needs at least one: choose another mode first`, 'last_part');
  writeOnDemand(dir, run, key, role, on, by || 'the owner');
  reproject(run);
  return getOnDemand({ run, key });
}

// ------------------------------------------------------------------ the estimate
function parseFinish(text) {
  const t = String(text || '').trim();
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (m) {
    const d = new Date(); d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    if (d < new Date()) d.setDate(d.getDate() + 1);
    return isoOfMs(d.getTime());
  }
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) throw new InputError('finish must be HH:MM or an ISO time');
  return t;
}

/** The leader's estimate (the CLI twin is `nj_qa.py estimate`): finish clock and thousands of tokens per model. */
export function setEstimate({ run, key, finish, opus_k = 0, sonnet_k = 0, haiku_k = 0, basis, by }) {
  const dir = serviceDir(run, key);
  const t = { opus: Math.round(opus_k), sonnet: Math.round(sonnet_k), haiku: Math.round(haiku_k) };
  if (Object.values(t).some((v) => !Number.isFinite(v) || v < 0)) throw new InputError('opus_k, sonnet_k and haiku_k are thousands of tokens, 0 or more');
  const doc = { v: 1, at: nowIso(), by: by || 'leader', finish_at: parseFinish(finish), tokens_k: { ...t, total: t.opus + t.sonnet + t.haiku }, ...(basis ? { basis } : {}) };
  atomicWrite(path.join(dir, 'estimate.json'), JSON.stringify(doc, null, 1) + '\n');
  appendEvent(run, key, { ev: 'estimate', by: doc.by, finish_at: doc.finish_at, total_k: doc.tokens_k.total });
  reproject(run);
  return { ok: true, finish_at: doc.finish_at, tokens_k: doc.tokens_k };
}

const STAMP_EVERY_MS = 5 * 60000;
const ceil50 = (k) => Math.ceil(k / 50) * 50;

/** What the Batch Monitor's watcher does on every wake: tokens spent past the estimate raise it (15 % headroom, rounded to 50k), and a
 *  finish time that has come while workers are still running moves to the latest WORKER lease deadline plus 15 minutes (never the leader's).
 *  The per-round re-estimate is nj_qa.py's (estimate.py, at every round start and end); this is the safety net between rounds. The first slip keeps the
 *  original in `orig`. A paused, stopped or finished service keeps its numbers. Writes only on a change or every 5 minutes.
 *  Returns true when estimate.json changed. */
export function refreshEstimate(runId, key, nowMs = Date.now()) {
  const dir = serviceDir(runId, key);
  const file = path.join(dir, 'estimate.json');
  const e = readJson(file, null);
  if (!e || !e.finish_at || !e.tokens_k) return false;
  const events = readJsonl(path.join(dir, 'ledger.jsonl')).filter((x) => typeof x.ev === 'string');
  if (DONE_PHASES.includes(lastPhase(events)) || (readControl(dir) && readControl(dir).action !== 'resume' && !openLeases(events).length)) return false;
  const next = { ...e, tokens_k: { ...e.tokens_k } };
  const orig = e.orig || { finish_at: e.finish_at, tokens_k: { ...e.tokens_k } };
  let slipped = false, late = false, costly = false;
  const tk = readJson(path.join(roots().runs, runId, 'tokens.json'), null)?.services?.[key];
  for (const m of ['opus', 'sonnet', 'haiku']) {
    let spent = 0;
    for (const models of Object.values(tk?.roles || {})) spent += models[m]?.fresh || 0;
    spent = Math.round(spent / 1000);
    if (spent > (next.tokens_k[m] || 0)) { next.tokens_k[m] = ceil50(spent * 1.15); slipped = costly = true; }
  }
  next.tokens_k.total = next.tokens_k.opus + next.tokens_k.sonnet + next.tokens_k.haiku;
  const leases = openLeases(events);
  if (leases.length && nowMs > msOf(e.finish_at) - 5 * 60000) {
    // workers only: the leader's own lease is hours long and says nothing about when the crew finishes
    const latest = Math.max(nowMs, ...leases.filter((l) => l.role !== 'leader').map((l) => msOf(l.deadline) || 0));
    // the leader's wrap-up after the last worker: 15 min for a review, 5 for a script-only run
    const tail = readJson(path.join(dir, 'mode.json'), null)?.mode === 'script' ? 5 : 15;
    const fin = isoOfMs(latest + tail * 60000);
    if (fin > e.finish_at) { next.finish_at = fin; slipped = late = true; }
  }
  if (slipped) {
    next.orig = orig;
    // the range (estimate v2, nj_qa.py estimate.py) follows: likely = the new finish, worst and the token ceiling never below it
    if (e.range) next.range = { ...e.range, likely_at: next.finish_at, ...(e.range.worst_at < next.finish_at ? { worst_at: next.finish_at } : {}) };
    if (e.tokens_range_k) next.tokens_range_k = { ...e.tokens_range_k, likely: next.tokens_k.total, worst: Math.max(e.tokens_range_k.worst || 0, next.tokens_k.total) };
    // one line in plain words for the owner (no lease, wave, lane, calibration)
    const why = [...(late ? [['ما زال العمل جارياً بعد الموعد المتوقع', 'work is still running past the expected time']] : []),
      ...(costly ? [['الاستهلاك أعلى من المتوقع', 'the spend is higher than planned']] : [])];
    next.why = { ar: why.map((w) => w[0]).join('، و'), en: why.map((w) => w[1]).join('; ') };
    next.why_at = nowIso();
  }
  const stampDue = !e.refreshed_at || nowMs - msOf(e.refreshed_at) >= STAMP_EVERY_MS;
  if (!slipped && !stampDue) return false;
  next.refreshed_at = nowIso();
  next.refreshed_by = 'monitor';
  atomicWrite(file, JSON.stringify(next, null, 1) + '\n');
  return slipped;
}
