// The projector: run files -> LOCAL/live/*.js (docs/ARCHITECTURE.md sections 2 and 3). One implementation; the watcher, the MCP
// server after a write tool, and the launcher (`project --all --quick`) all call it. Reads DATA/runs and DATA/decisions only.
import { njqaMcpState } from './wb-ext.mjs';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { roots, fileUrl, within, CONTRACT_VERSION } from './paths.mjs';
import { readJson, readJsonl, exists, listDir, nowIso, msOf, mtimeMs, sortBy, atomicWrite } from './util.mjs';
import { parseWall, parseNeeds, parseTracker, parseLessons, reportsOf } from './parse.mjs';
import { automationOf, automationFiles, runFiles, partsOf } from './automation-review.mjs';
import { readDecisions, isDecided } from './decisions.mjs';
import { writeLive, writeHeartbeat, currentRevs, runFileName, reviewFileName, CAPS, readLive, liveRev } from './live-write.mjs';
import * as V from './verdicts.mjs';
import { firstRunInfo } from './firstrun.mjs';
import { toolVersion, codeStamp } from './version.mjs';
import { directorates, readHierarchy, FILE as HIERARCHY_FILE } from './hierarchy.mjs';
import { writeNotificationsLive, deriveRun, mergeNotes } from './notify.mjs';
import { storyOf } from './story.mjs';
import { readWork, presets } from './works.mjs';
import { realish } from './folders.mjs';
import { partialOf, retestOf, LIVE_STATES } from './review-partial.mjs';

const SERIAL_IN = /(?<!\d)\d{11,12}(?!\d)/;
const sum = (a) => a.reduce((x, y) => x + y, 0);
const round1 = (n) => Math.round(n * 10) / 10;

// ------------------------------------------------------------------ discovery
/** The time of the last ledger event that is not an owner's hub press (hub.* rows carry `by`). */
export function workAt(events) { for (let i = events.length - 1; i >= 0; i--) { const e = events[i]; if (!(e.by && /^hub\./.test(e.ev || ''))) return e.at; } return undefined; }

export function listRuns() {
  return sortBy(listDir(roots().runs).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name), (x) => x);
}

export function listServices(runId) {
  const dir = path.join(roots().runs, runId);
  return listDir(dir)
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .filter((k) => ['ledger.jsonl', 'plan.json', 'review.json', 'notes.json', 'service.json', 'work.json'].some((f) => exists(path.join(dir, k, f))))
    .sort();
}

// ------------------------------------------------------------------ small derivations
const guessType = (name) => {
  const n = String(name).toLowerCase();
  if (/^dir/.test(n)) return 'director';
  if (/^lead/.test(n)) return 'leader';
  if (/^(mon|batch)/.test(n)) return 'monitor';
  if (/^(t-|tester)/.test(n)) return 'tester';
  if (/^(fast|faddi)/.test(n)) return 'fast';   // Faddi, the silver agent that runs a fast test
  if (/^scav/.test(n)) return 'scavenger';
  if (/^harv/.test(n)) return 'harvester';
  if (/^(adil|judge)/.test(n)) return 'judge';
  if (/^(katib|scribe)/.test(n)) return 'scribe';
  if (/^(hafiz|regress)/.test(n)) return 'regression';
  if (/^(amin|data)/.test(n)) return 'data';
  if (/^(awn|secur)/.test(n)) return 'security';
  if (/^(sani|automat)/.test(n)) return 'automator';
  if (/^(wafi|maint)/.test(n)) return 'maintainer';
  return 'other';
};

function eventText(e) {
  switch (e.ev) {
    case 'lease-start': return `${e.agent} started${e.route ? ` · route ${e.route}` : ''}${e.notes?.length ? ` · ${e.notes.length} notes` : ''}`;
    case 'lease-end': return `${e.agent} ended: ${e.status}${e.no_progress ? ` (no progress${e.reason ? `: ${e.reason}` : ''})` : ''}`;
    case 'preflight': return `Preflight ${e.status}${e.serial ? `: request ${e.serial}` : ''}`;
    case 'sendback': return `${e.agent} sent back once`;
    case 'hub.status': return `${e.agent}: ${e.status}${e.text ? ` — ${e.text}` : ''}`;
    case 'hub.headline': return e.text || '';
    case 'hub.phase': return `Phase: ${e.phase}`;
    case 'wave-start': return `Wave ${e.n} begins`;
    case 'wall-close': return `Wall ${e.wall} closed: ${e.outcome}`;
    case 'tamper-scan': return `Patch scan: ${e.hits?.length || 0} hits`;
    case 'review-ready': return 'Review ready';
    case 'review-blocked': return `Review blocked: ${e.problems?.length || 0} problems`;
    case 'handover-ready': return 'Automation handover ready (script only: no review)';
    case 'hub.control': return `${e.by || 'Someone'} ${{ pause: 'paused', resume: 'resumed', stop: 'stopped' }[e.action] || e.action} the service${e.reason ? `: ${e.reason}` : ''}`;
    case 'hub.ack': return `${e.by || 'Someone'} acknowledged the ${e.guard} guard`;
    case 'hub.dismiss': return `${e.by || 'Someone'} closed a need without a decision: ${e.need}`;
    case 'estimate': return `Estimate (${e.by || 'leader'}): finish ${String(e.finish_at || '').slice(11, 16)}, ~${e.total_k ?? '?'}k tokens`;
    case 'learn-start': return 'NJ-QA started learning from this task (in the background)';
    case 'learn-done': return `NJ-QA learned from this task: ${e.new ?? 0} new lessons, ${e.updated ?? 0} updated, ${e.drafts ?? 0} knowledge drafts`;
    case 'learn-failed': return `Learning from this task failed (the task is not affected): ${e.error || ''}`;
    case 'resume-started': return 'The director restarted the leader after a resume';
    default: return e.text || e.ev;
  }
}

/** The same line as a message key + params (additive, contract v1): the hub words it in the reader's language; `text` stays English. */
function eventMsg(e) {
  const p = { agent: e.agent || '', route: e.route || '', n: e.notes?.length || 0, status: e.status || '', serial: e.serial || '', phase: e.phase || '', wall: e.wall || '', outcome: e.outcome || '' };
  switch (e.ev) {
    case 'lease-start': return { k: 'lease-start' + (e.route ? '.r' : '') + (e.notes?.length ? '.n' : ''), p };
    case 'lease-end': return e.no_progress ? null : { k: 'lease-end', p };
    case 'preflight': return { k: 'preflight' + (e.serial ? '.s' : ''), p };
    case 'sendback': return { k: 'sendback', p };
    case 'hub.phase': return { k: 'phase', p };
    case 'wave-start': return { k: 'wave-start', p: { n: e.n } };
    case 'wall-close': return { k: 'wall-close', p };
    case 'tamper-scan': return { k: 'tamper-scan', p: { n: e.hits?.length || 0 } };
    case 'review-ready': return { k: 'review-ready', p };
    case 'review-blocked': return { k: 'review-blocked', p: { n: e.problems?.length || 0 } };
    case 'handover-ready': return { k: 'handover-ready', p };
    default: return null;
  }
}
const withMsg = (o, m) => (m ? { ...o, msg: m } : o);

const eventKind = (e) => (e.ev === 'hub.headline' ? 'headline' : e.ev.replace(/^hub\./, ''));

function agentsOf(events, walls, reports, now, key) {
  const map = new Map();
  const get = (name, type) => {
    if (!map.has(name)) map.set(name, { name, type: type || guessType(name), character: '', model: '', service: key, notes: [], status: 'working', _open: false });
    return map.get(name);
  };
  for (const e of events) {
    if (e.ev === 'lease-start') {
      const a = get(e.agent, V.AGENT_TYPES.includes(e.role) ? e.role : guessType(e.agent));
      a.type = V.AGENT_TYPES.includes(e.role) ? e.role : a.type;
      a.route = e.route || undefined; a.notes = e.notes || [];
      a.lease = { start: e.at, deadline: e.deadline };
      a.status = 'working'; a._open = true; a.last = withMsg({ at: e.at, text: eventText(e) }, eventMsg(e));
    } else if (e.ev === 'lease-end') {
      const a = get(e.agent);
      a.status = V.AGENT_STATUSES.includes(e.status) ? e.status : 'done'; a._open = false; a.last = withMsg({ at: e.at, text: eventText(e) }, eventMsg(e));
    } else if (e.ev === 'hub.status') {
      const a = get(e.agent, V.AGENT_TYPES.includes(e.type) ? e.type : undefined);
      if (V.AGENT_TYPES.includes(e.type)) a.type = e.type;
      if (V.AGENT_STATUSES.includes(e.status)) a.status = e.status;
      a.last = { at: e.at, text: e.text || e.status };
    } else if (e.ev === 'sendback') {
      const a = get(e.agent); a.last = withMsg({ at: e.at, text: eventText(e) }, eventMsg(e));
    } else if (e.ev === 'hub.headline' && e.text && map.has(String(e.ref || '').split('/').pop()) && /report refused/i.test(e.text)) {
      map.get(String(e.ref).split('/').pop()).refused = true;   // the Monitor's «report refused» headline: the agent's refused mood
    }
  }
  const reported = new Set(reports.map((r) => r.agent));
  const walled = new Set(walls.filter((w) => w.state === 'open').map((w) => w.agent));
  for (const a of map.values()) {
    if (a._open && a.lease) {
      const left = msOf(a.lease.deadline) - msOf(now);
      if (left <= 0) a.status = 'timeout';
      else { a.minutes_left = Math.ceil(left / 60000); if (a.status === 'working' && walled.has(a.name)) a.status = 'walled'; else if (a.status === 'working' && reported.has(a.name)) a.status = 'reported'; }
    }
    a.character = a.type; a.model = V.MODELS[a.type] || 'sonnet';
  }
  return [...map.values()].map((a) => {
    const { _open, ...rest } = a;
    return { ...rest, overdue: _open && a.status === 'timeout' ? true : undefined };
  });
}

function wavesOf(events, agents, key) {
  const starts = events.filter((e) => e.ev === 'lease-start');
  const explicit = events.filter((e) => e.ev === 'wave-start');
  const groups = [];
  if (explicit.length) {
    explicit.forEach((w, i) => {
      const from = msOf(w.at), to = i + 1 < explicit.length ? msOf(explicit[i + 1].at) : Infinity;
      groups.push({ n: w.n, started: w.at, agents: starts.filter((s) => msOf(s.at) >= from && msOf(s.at) < to).map((s) => s.agent) });
    });
  } else {
    for (const s of starts) {
      const last = groups[groups.length - 1];
      if (last && msOf(s.at) - last._last <= 120000) { last.agents.push(s.agent); last._last = msOf(s.at); }
      else groups.push({ n: groups.length + 1, started: s.at, agents: [s.agent], _last: msOf(s.at) });
    }
  }
  return groups.map((g) => {
    const mine = g.agents.map((n) => agents.find((a) => a.name === n)).filter(Boolean);
    const ended = events.filter((e) => e.ev === 'lease-end' && g.agents.includes(e.agent));
    const allEnded = g.agents.length > 0 && g.agents.every((n) => ended.some((e) => e.agent === n));
    return { id: `${key}-w${g.n}`, service: key, n: g.n, started: g.started, ...(allEnded ? { ended: ended.map((e) => e.at).sort().pop() } : {}), agents: [...new Set(g.agents)] };
  });
}

// ------------------------------------------------------------------ guards
const HEADLINE_REFS = { preflight: ['preflight'], preview_check: ['preview', 'preview-check', 'preview_check', 'review'], tamper: ['tamper', 'tamper-scan', 'patch-scan'], budget: ['budget', 'tokens'] };

/** inside by the text of the path AND by the real path (review 20: a junction or symlink under the service folder must not lead a link out of it) */
/* a realpath per evidence file was a quarter of a one-run pass. Inside one projectAll
   pass each folder is resolved once and only a file that is itself a link (a symlink or a junction) gets its own realpath; lstat costs a
   tenth of a realpath on Windows. Outside a pass nothing is cached, so a folder swapped for a junction later is always seen. */
let realDirs = null;
const realDir = (d) => { if (!realDirs) return realish(d); let r = realDirs.get(d); if (r === undefined) realDirs.set(d, (r = realish(d))); return r; };
const realOf = (p) => { let st = null; try { st = fs.lstatSync(p); } catch { /* not there: judged by where it would land, as realish does */ } return !realDirs || (st && st.isSymbolicLink()) ? realish(p) : path.join(realDir(path.dirname(p)), path.basename(p)); };
const inside = (base, p) => within(base, p) && within(realDir(path.resolve(base)), realOf(path.resolve(p)));

/** One file the guard rests on: {path (relative to the service folder), url}, or undefined when it does not exist. */
function guardFile(dir, rel, base = dir) {
  const abs = path.resolve(dir, rel);
  if (!inside(base, abs)) return undefined;   // F-13: a path an agent wrote (up and out of the folder) never becomes a link outside the service folder
  return rel && exists(abs) ? { path: rel.replace(/\\/g, '/'), url: fileUrl(abs) } : undefined;
}

function guardsOf(events, tracker, tokensService, review, tokens, ctx = {}) {
  const dir = ctx.dir || '.';
  const last = (names) => [...events].reverse().find((e) => names.includes(e.ev));
  const pre = last(['preflight']);
  let preflight = ctx.fast ? { state: 'none', text: 'Fast mode: no preflight', msg: { k: 'g.pre.fast', p: {} } }   // fast goes straight to Faddi
    : { state: 'none', text: 'No preflight recorded yet', msg: { k: 'g.pre.none', p: {} } };
  if (pre) {
    const serial = pre.serial || (pre.evidence || '').match(SERIAL_IN)?.[0];
    const inTracker = serial && tracker.some((t) => t.serial === serial);
    if (pre.status === 'pass') preflight = serial ? (inTracker ? { state: 'ok', text: `Request ${serial} filed`, msg: { k: 'g.pre.ok', p: { serial } } } : { state: 'warn', text: `Request ${serial} is not in tracker-live.md`, msg: { k: 'g.pre.notTracked', p: { serial } } }) : { state: 'fail', text: 'Pass recorded without a serial', msg: { k: 'g.pre.noSerial', p: {} } };
    else if (pre.status === 'form-only') preflight = { state: 'warn', text: `Form checks only: ${pre.evidence || ''}`.trim(), msg: { k: 'g.pre.formOnly', p: { what: pre.evidence || '' } } };
    else preflight = { state: 'fail', text: String(pre.evidence || 'Preflight failed') };
    preflight.at = pre.at; preflight.ref = 'ledger: preflight';
    preflight.file = guardFile(dir, preflight.state === 'warn' && serial && !inTracker ? 'tracker-live.md' : exists(path.join(dir, 'preflight.log')) ? 'preflight.log' : 'tracker-live.md');
    if (serial) preflight.serial = serial;
  }
  const rv = last(['review-ready', 'review-blocked', 'handover-ready']);   // handover-ready: a script-only run's publish (no review.json; the output is the automator's handover)
  let preview_check = { state: 'none', text: 'Preview check not run yet', msg: { k: 'g.pv.none', p: {} } };
  if (rv?.ev === 'review-ready') preview_check = { state: 'ok', text: `Review ready (${rv.notes ?? review?.notes?.length ?? 0} notes)`, msg: { k: 'g.pv.ok', p: { n: rv.notes ?? review?.notes?.length ?? 0 } }, at: rv.at, ref: 'ledger: review-ready' };
  else if (rv?.ev === 'handover-ready') preview_check = { state: 'ok', text: 'Automation handover ready (script only: no review)', msg: { k: 'g.pv.handover', p: {} }, at: rv.at, ref: 'ledger: handover-ready', file: guardFile(dir, 'automation/handover.md') };
  else if (rv) preview_check = { state: 'fail', text: (rv.problems || []).join(' · ') || 'Review blocked', problems: rv.problems || [], at: rv.at, ref: 'ledger: review-blocked' };
  else if (!['complete', 'partial'].includes(ctx.state)) preview_check = { state: 'none', waiting: true, text: 'Waits for review: the check runs when the leader publishes the preview', msg: { k: 'g.pv.wait', p: {} } };
  if ((review || rv) && rv?.ev !== 'handover-ready') preview_check.file = guardFile(dir, 'review.json');
  const ts = last(['tamper-scan']);
  let tamper = { state: 'none', text: 'Patch scan not run yet', msg: { k: 'g.ts.none', p: {} } };
  if (ts) {
    const hits = ts.hits || [];
    tamper = hits.length ? { state: 'fail', text: `${hits.length} hits, first ${hits[0].file}:${hits[0].line} (${hits[0].pattern})`, msg: { k: 'g.ts.fail', p: { n: hits.length, where: `${hits[0].file}:${hits[0].line}`, pattern: hits[0].pattern } }, at: ts.at, ref: `${hits[0].file}:${hits[0].line}`, file: guardFile(dir, hits[0].file), hits: hits.slice(0, 5).map((h) => `${h.file}:${h.line} (${h.pattern})`) } : { state: 'ok', text: '0 hits in scripts', msg: { k: 'g.ts.ok', p: {} }, at: ts.at, ref: 'ledger: tamper-scan' };
    if (ts.live) tamper.live = true;
  }
  let budget = { state: 'none', text: 'Tokens not measured yet', msg: { k: 'g.bd.none', p: {} } };
  if (tokensService) {
    const k = Math.round(tokensService.total.fresh / 1000);
    const text = tokensService.state === 'stop' ? `STOP: ${k}k fresh tokens, at the ${tokens.stop_k}k stop` : tokensService.state === 'warn' ? `${k}k fresh tokens, past ${tokens.budget_k}k` : `${k}k of ${tokens.budget_k}k fresh tokens`;
    budget = { state: tokensService.state === 'stop' ? 'fail' : tokensService.state === 'warn' ? 'warn' : 'ok', text, msg: { k: 'g.bd.' + (tokensService.state === 'stop' ? 'stop' : tokensService.state === 'warn' ? 'warn' : 'ok'), p: { k, budget: tokens.budget_k, stop: tokens.stop_k } }, at: tokens.at || undefined, ref: 'tokens.json' };
  } else if (tokens.at) budget.cause = 'no-agents';   // the Monitor counted, and found no agent of this service in the session yet
  if (tokens.at) budget.file = guardFile(dir, '../tokens.json', path.dirname(path.resolve(dir)));   // the run's own file, one level up
  const guards = { preflight, preview_check, tamper, budget };
  for (const [name, g] of Object.entries(guards)) {
    const related = events.filter((e) => e.ev === 'hub.headline' && e.text && HEADLINE_REFS[name].includes(String(e.ref || '').split('/').pop())).slice(-3).map((e) => ({ at: e.at, text: e.text }));
    if (related.length) g.related = related;
    const ack = [...events].reverse().find((e) => e.ev === 'hub.ack' && e.guard === name);
    if (ack && ack.for_at === (g.at || '') && ['warn', 'fail'].includes(g.state)) g.acked = { at: ack.at, by: ack.by || '', ...(ack.note ? { note: ack.note } : {}) };
  }
  return guards;
}

// ------------------------------------------------------------------ review
const evidenceUrl = (serviceDir, rel) => { const abs = path.join(serviceDir, String(rel)); return inside(serviceDir, abs) ? fileUrl(abs) : undefined; };   // F-13

function withUrls(serviceDir, ev) {
  if (typeof ev === 'string' && ev) ev = { path: ev };   // a leader may list evidence as bare paths
  if (!ev || typeof ev !== 'object') return ev;
  const o = { ...ev };
  if (o.path) o.url = evidenceUrl(serviceDir, o.path);
  const thumb = o.thumb || (o.path ? `evidence/thumbs/${path.basename(o.path, path.extname(o.path))}.webp` : '');
  if (thumb && exists(path.join(serviceDir, thumb))) { o.thumb = thumb; o.thumb_url = evidenceUrl(serviceDir, thumb); }
  return o;
}

function normReview(rv, serviceDir) {
  const n = JSON.parse(JSON.stringify(rv));
  for (const note of n.notes || []) {
    note.evidence = (note.evidence || []).map((e) => withUrls(serviceDir, e));
    // the contract says said: string[] and interp: {who,text}[], but
    // leaders wrote said as one string since and the card's fold threw on .forEach. Every reader gets the contract shape.
    if (note.said != null && !Array.isArray(note.said)) note.said = String(note.said).trim() ? [String(note.said)] : [];
    if (note.interp != null && !Array.isArray(note.interp)) note.interp = typeof note.interp === 'string' ? [{ who: 'leader', text: note.interp }] : [];
    if ('block_cause' in note && !(V.WAITING_VERDICTS.includes(note.verdict) && V.BLOCK_CAUSES.includes(note.block_cause))) delete note.block_cause;
  }
  for (const f of n.findings || []) f.evidence = (f.evidence || []).map((e) => withUrls(serviceDir, e));
  for (const t of n.tickets || []) t.images = (t.images || []).map((e) => withUrls(serviceDir, e));
  for (const e of n.existing || []) if (e.image && typeof e.image === 'object') e.image = withUrls(serviceDir, e.image);
  return n;
}

function funnelOf(reports, review, decisions) {
  const found = reports.length ? sum(reports.map((r) => (Array.isArray(r.report.findings) ? r.report.findings.length : 0))) : (review?.findings?.length || 0);
  const kept = (review?.tickets || []).filter((t) => !String(t.summary || t.defect || '').startsWith('طلب بيانات'));
  const dec = (id) => decisions?.items?.[`ticket:${id}`]?.decision;
  const approved = kept.filter((t) => ['approve', 'edit'].includes(dec(t.id))).length;
  const rejected = kept.filter((t) => dec(t.id) === 'reject').length;
  const questioned = kept.filter((t) => dec(t.id) === 'question').length;
  return { found, kept: kept.length, approved, rejected, questioned, undecided: kept.length - approved - rejected - questioned };
}

/** Items that need the owner's decision (10.2 group one) and how many have one. */
function decisionCounts(review, decisions) {
  if (!review) return { need: 0, decided: 0, undecided: 0 };
  const ids = [
    ...(review.notes || []).filter((n) => V.DECIDE_VERDICTS.includes(n.verdict) && !n.tampered).map((n) => `note:${n.id}`),
    ...(review.findings || []).filter((f) => f.leader?.decision !== 'dropped' && !f.draft).map((f) => `finding:${f.id}`),
    ...(review.tickets || []).map((t) => `ticket:${t.id}`),
  ];
  const decided = ids.filter((k) => isDecided(decisions?.items?.[k])).length;
  return { need: ids.length, decided, undecided: ids.length - decided };
}

// ------------------------------------------------------------------ test mode
export const TEST_MODES = ['notes', 'full', 'scavenge', 'script', 'fast'];   // mode.json's word names the CREW parts: notes | scavenge | full (both) | script (neither)
export const TEST_PARTS = ['notes', 'scavenge', 'script'];   // the mode is a set of parts
const CREW_PARTS = { notes: ['notes'], scavenge: ['scavenge'], full: ['notes', 'scavenge'], script: [], fast: ['notes'] };   // fast reads as notes to every old reader
/** The script part is the automator's on-demand switch (<S>/ondemand.json), never a second copy in mode.json. */
export const automatorOn = (dir) => readJson(path.join(dir, 'ondemand.json'), null)?.roles?.automator?.on === true;
/** {mode, mode_parts} from mode.json + the automator's switch, or {mode_pending:true} while the director's question (needs-nader-mode.md) is open.
 *  Neither for a run from before the choice existed: those ran notes + scavenge. */
function modeOf(dir) {
  const m = readJson(path.join(dir, 'mode.json'), null);
  if (m && TEST_MODES.includes(m.mode)) return { mode: m.mode, mode_parts: [...CREW_PARTS[m.mode], ...(automatorOn(dir) ? ['script'] : [])], mode_by: m.by || '', mode_at: m.at || '', ...(m.mode === 'fast' ? { fast: fastOf(dir, m) } : {}) };
  return exists(path.join(dir, 'needs-nader-mode.md')) ? { mode_pending: true, ...fastHint(dir) } : {};
}
/** ⚡ fast. The card's badge: {leaderless, why[], harvest{state,run?,date?}}.
 *  leaderless is null until the first command wrote fast.json; an escalation (mode.json leader_required) always means a leader. */
export function fastOf(dir, m) {
  const f = readJson(path.join(dir, 'fast.json'), null) || {};
  const escalated = m.leader_required === true;   // a leader was asked for: the work is never leaderless then
  const written = typeof f.leaderless === 'boolean' ? f.leaderless : null;
  return { leaderless: !escalated && written, ...(escalated ? { escalated: m.leader_reason || 'a leader was asked for' } : {}),
    why: Array.isArray(f.why) ? f.why : [], harvest: f.harvest || { state: 'none' } };
}
/** While the mode question is open: whether ⚡ is recommended and the one Arabic reason line (written by `nj_qa.py ask-mode`). */
function fastHint(dir) {
  const f = readJson(path.join(dir, 'fast.json'), null);
  return f?.recommended === true ? { fast_recommended: true, fast_reason: String(f.reason_ar || '') } : {};
}

// ------------------------------------------------------------------ control and estimate (docs/ARCHITECTURE.md section 15)
export const readControl = (dir) => { const c = readJson(path.join(dir, 'control.json'), null); return c && ['pause', 'resume', 'stop'].includes(c.action) ? c : null; };

/** the owner's pause / stop / resume of one service: who still has to hand off, which handoffs exist, whether a resume waits for the director. */
function controlOf(dir, agents, state) {
  const c = readControl(dir);
  if (!c) return null;
  const pending = agents.filter((a) => a.lease && ['working', 'sleeping', 'walled', 'reported'].includes(a.status) && a.type !== 'monitor').map((a) => a.name);
  const handoffs = listDir(path.join(dir, 'handoffs')).filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => e.name.slice(0, -3)).sort();
  return {
    action: c.action, at: c.at, by: c.by || '', ...(c.reason ? { reason: c.reason } : {}),
    ...(c.action !== 'resume' ? { pending, handoffs, settled: ['paused', 'partial', 'complete'].includes(state) } : { waiting: exists(path.join(dir, 'needs-nader-resume.md')) }),
  };
}

/** The card's estimate: the leader's (or plan-check's) estimate.json, the tokens spent per model, and where the estimate has slipped. */
/** The background learner: {state: running|done|failed, at, new, updated, drafts}; a start with no end after 30 min is failed. null = never ran. */
function learnOf(events, now) {
  const e = [...events].reverse().find((x) => ['learn-start', 'learn-done', 'learn-failed'].includes(x.ev));
  if (!e) return null;
  if (e.ev === 'learn-done') return { state: 'done', at: e.at, new: e.new ?? 0, updated: e.updated ?? 0, drafts: e.drafts ?? 0 };
  if (e.ev === 'learn-failed') return { state: 'failed', at: e.at };
  return { state: msOf(now) - msOf(e.at) > 30 * 60 * 1000 ? 'failed' : 'running', at: e.at };
}

function estimateOf(dir, tokensService, state, now) {
  const e = readJson(path.join(dir, 'estimate.json'), null);
  if (!e || !e.finish_at || !e.tokens_k) return null;
  const spent = { opus: 0, sonnet: 0, haiku: 0 };
  for (const models of Object.values(tokensService?.roles || {})) for (const [m, v] of Object.entries(models)) if (m in spent) spent[m] += v.fresh || 0;
  const spent_k = Object.fromEntries(Object.entries(spent).map(([m, v]) => [m, Math.round(v / 1000)]));
  spent_k.total = spent_k.opus + spent_k.sonnet + spent_k.haiku;
  const live = !['complete', 'partial', 'paused'].includes(state);
  const slipped = { ...(live && msOf(now) > msOf(e.finish_at) ? { finish: true } : {}), ...(['opus', 'sonnet', 'haiku', 'total'].some((m) => spent_k[m] > (e.tokens_k[m] || 0)) ? { tokens: true } : {}) };
  return {
    by: e.by || '', at: e.at, finish_at: e.finish_at, tokens_k: e.tokens_k, spent_k, ...(e.basis ? { basis: e.basis } : {}),
    ...(e.refreshed_at ? { refreshed_at: e.refreshed_at } : {}), ...(e.orig ? { orig: e.orig } : {}), ...(Object.keys(slipped).length ? { slipped } : {}),
    // estimate v2: the range, the owner's waits, the budget against the worst case, why it moved
    ...Object.fromEntries(['range', 'tokens_range_k', 'waits_min', 'after_decision_min', 'budget', 'why', 'why_at'].filter((f) => e[f] != null).map((f) => [f, e[f]])),
  };
}

// ------------------------------------------------------------------ service
function loadService(runId, key, tokens, now) {
  const r = roots();
  const dir = path.join(r.runs, runId, key);
  const runDir = path.join(r.runs, runId);
  const events = readJsonl(path.join(dir, 'ledger.jsonl')).filter((e) => typeof e.ev === 'string');
  const plan = readJson(path.join(dir, 'plan.json'), {}) || {};
  const rvRaw = readJson(path.join(dir, 'review.json'), null);
  const review = rvRaw && rvRaw.v ? rvRaw : null;
  const meta = readJson(path.join(dir, 'service.json'), {}) || {};
  const work = readWork(dir, key);   // NJ-QA 2: type, platforms, preset, lifecycle (1.0 folders read as demo-portal)
  const decisions = readDecisions(runId, key);
  const reports = reportsOf(dir);
  const tracker = parseTracker(path.join(dir, 'tracker-live.md'));

  // walls, with state and headline from the ledger
  const closes = new Map(events.filter((e) => e.ev === 'wall-close').map((e) => [e.wall, e.outcome]));
  const heads = new Map(events.filter((e) => e.ev === 'hub.headline' && e.ref).map((e) => [e.ref, e.text]));
  const walls = listDir(path.join(dir, 'walls')).filter((e) => e.isFile() && e.name.endsWith('.md'))
    .map((e) => parseWall(path.join(dir, 'walls', e.name), key))
    .map((w) => ({ ...w, evidence_items: w.evidence.filter((p) => exists(path.join(dir, p))).map((p) => withUrls(dir, { path: p, caption: path.basename(p, path.extname(p)).replace(/-/g, ' ') })), ...(heads.has(w.id) ? { headline: heads.get(w.id) } : {}), state: closes.get(w.id) && V.WALL_STATES.includes(closes.get(w.id)) ? closes.get(w.id) : 'open' }));
  walls.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1));

  const needs = parseNeeds(dir, key);
  for (const [k, d] of Object.entries(decisions?.items || {})) {
    if (d.decision !== 'question') continue;
    needs.push({ id: `question/${key}/${k}`, service: key, topic: k, kind: 'question', text: d.note || '', where: 'Review', at: d.ts || '', state: d.answer ? 'answered' : 'open', ...(d.answer ? { answer: d.answer.text } : {}) });
  }

  const agents = agentsOf(events, walls, reports, now, key);
  const waves = wavesOf(events, agents, key);
  const lessons = parseLessons([path.join(dir, 'lessons.jsonl'), path.join(runDir, 'lessons.jsonl')], key);
  const tokensService = tokens.services?.[key];

  const verdicts = Object.fromEntries(V.VERDICTS.map((v) => [v, 0]));
  for (const n of review?.notes || []) if (n.verdict in verdicts) verdicts[n.verdict] += 1;

  // phase
  const phase = [...events].reverse().find((e) => e.ev === 'hub.phase')?.phase;
  const open = agents.some((a) => a.lease && !['done', 'timeout', 'blocked'].includes(a.status) && a.type !== 'monitor');
  let state = V.SERVICE_STATES.includes(phase) ? phase : null;
  if (!state) state = exists(path.join(dir, 'PAUSED.md')) ? 'paused' : open ? 'testing' : review ? (review.state === 'filed' ? 'complete' : 'reviewing') : events.some((e) => e.ev === 'preflight') ? 'preflight' : plan.routes ? 'planning' : 'intake';

  const noteIdsByRoute = (rid) => (plan.notes || []).filter((n) => n.route === rid).sort((a, b) => a.stage_order - b.stage_order || (a.id < b.id ? -1 : 1)).map((n) => n.id);
  const routes = (plan.routes || []).map((rt) => ({
    id: rt.id, title: rt.title || '', ...(rt.ticket_end ? { ticket_end: rt.ticket_end } : {}), notes: noteIdsByRoute(rt.id),
    agents: [...new Set(events.filter((e) => e.ev === 'lease-start' && e.route === rt.id).map((e) => e.agent))],
  }));

  const guards = guardsOf(events, tracker, tokensService, review, tokens, { dir, state, fast: readJson(path.join(dir, 'mode.json'), null)?.mode === 'fast' });
  const control = controlOf(dir, agents, state);
  const estimate = estimateOf(dir, tokensService, state, now);

  // a service the leader has not published yet is still reported: its stage, notes as cards, verdicts as the testers land them
  const pr = review || exists(path.join(dir, 'review.json')) ? null : partialOf({ plan, notesDoc: readJson(path.join(dir, 'notes.json'), null), reports, events, agents, state, estimate, evidence: (e) => withUrls(dir, e) });
  const rt = review ? retestOf({ events, agents, reports, state, estimate, evidence: (e) => withUrls(dir, e) }) : null;   // a re-test of a published review
  const phaseAt = LIVE_STATES.includes(state) ? [...events].reverse().find((e) => e.ev === 'hub.phase')?.at : undefined;
  const dc = decisionCounts(review, decisions);
  const svc = {
    key, name_ar: review?.service?.name_ar || meta.name_ar || readHierarchy()?.names?.[key] || (work.legacy ? key : work.name),  // before a review the name filed in the tree
    ...(review?.service?.code || meta.code ? { code: review?.service?.code || meta.code } : {}),
    ...((review?.service?.task || meta.task) ? { task: review?.service?.task || meta.task } : {}),
    state, guards, routes, verdicts, funnel: funnelOf(reports, review, decisions),
    ...(pr ? { draft: { stage: pr.progress.stage, notes_total: pr.progress.notes_total, notes_reported: pr.progress.notes_reported, verdicts: pr.progress.verdicts } } : {}),
    ...(pr || rt ? { stage: (pr || rt).progress.stage } : {}),   // the stage the Review banner shows; the tree pill follows it
    ...(phaseAt ? { phase_at: phaseAt } : {}),   // when the live phase began: a «done» mark older than this lapses in the hub (a re-test in the same run)
    tickets_filed: tracker.map((t) => ({ serial: t.serial, route: t.route, desk: t.desk })),
    started: events[0]?.at || undefined, last_at: events.length ? events[events.length - 1].at : undefined,
    ...(events.length && workAt(events) !== events[events.length - 1].at ? { work_at: workAt(events) || null } : {}),   // the last event of the work itself: an owner's press (finish, dismiss, ack…) does not re-date «انتهت الخدمة»
    decision_counts: dc, notes_total: review?.notes?.length ?? (plan.notes || []).length,
    ...(control ? { control } : {}), ...(estimate ? { estimate } : {}),
    ...(learnOf(events, now) ? { learn: learnOf(events, now) } : {}),
    ...modeOf(dir),
    ...(readJson(path.join(dir, 'browser.json'), null)?.mode === 'headless' ? { browser: 'headless' } : {}),   // missing = headed (the card's default)
    work: { project: work.project, type: work.type, platforms: work.platforms, preset: work.preset, lifecycle: work.lifecycle, ...(work.legacy ? { legacy: true } : { name: work.name }) },
  };

  const feed = events.map((e) => withMsg({ at: e.at || '', service: key, kind: eventKind(e), text: eventText(e), ...(e.ref ? { ref: e.ref } : e.agent ? { ref: e.agent } : {}) }, eventMsg(e)));
  for (const w of walls) { const what = (w.error || w.where).split('\n')[0].slice(0, 140); feed.push({ at: w.at, service: key, kind: 'wall', text: `${w.agent} hit a wall: ${what}`, msg: { k: 'wall', p: { agent: w.agent, what } }, ref: w.id }); }
  for (const n of needs.filter((x) => x.kind !== 'question')) feed.push({ at: n.at, service: key, kind: 'need', text: `Needs you: ${n.topic}`, ref: n.id });

  // The Review reports every part of the work as it lands: the automation script (handover + package README), and the notes and
  // scavenging results that exist so far. A service with a review.json gets them as additive `automation` / `parts`; a service with none (a script-only
  // run, or a run still testing) gets a partial review (`partial: true`, no notes) instead of the «not published yet» placeholder.
  const automation = automationOf(dir, events, { running: agents.some((a) => a.type === 'automator' && a.lease && !['done', 'timeout', 'blocked'].includes(a.status)), urlOf: (abs) => (inside(dir, abs) && exists(abs) ? fileUrl(abs) : undefined) });
  const modeParts = svc.mode_parts || [];
  const parts = automation || (!review && reports.length) ? partsOf({ modeParts, plan, reports, agents, review, automation }) : [];
  const extra = { ...(automation ? { automation } : {}), ...(parts.length ? { parts } : {}) };
  const lastReview = [...events].reverse().find((e) => ['review-ready', 'review-blocked'].includes(e.ev));
  const reviewLive = review ? {
    review: { ...normReview(review, dir), ...extra, ...(rt ? { progress: rt.progress, retest: rt.retest } : {}) }, decisions, guards,
    problems: lastReview?.ev === 'review-blocked' ? lastReview.problems || [] : [],
  } : exists(path.join(dir, 'review.json')) ? null : {   // a review.json that is mid-write or broken keeps the last good file, never a draft over it
    review: { v: 1, partial: true, run: runId, service: { key, name_ar: svc.name_ar, ...(svc.code ? { code: svc.code } : {}), ...(svc.task ? { task: svc.task } : {}) }, state: 'draft', notes: [], findings: [], tickets: [], progress: pr.progress, draft_notes: pr.draft_notes, ...extra },
    decisions: null, guards, problems: pr.problems,
  };

  return { svc, agents, waves, walls, needs, lessons, feed, reviewLive, review, decisions, events };
}

// ------------------------------------------------------------------ run
const EMPTY_TOKENS = { at: null, budget_k: V.BUDGET_K, stop_k: V.STOP_K, services: {}, director: {} };

export function loadRun(runId) {
  const r = roots();
  const runDir = path.join(r.runs, runId);
  const now = nowIso();
  const tk = readJson(path.join(runDir, 'tokens.json'), null);
  const tokens = tk && tk.services ? { ...EMPTY_TOKENS, ...tk } : EMPTY_TOKENS;
  const meta = readJson(path.join(runDir, 'run.json'), {}) || {};
  const keys = listServices(runId);
  const parts = keys.map((k) => loadService(runId, k, tokens, now));

  const batches = listDir(runDir).filter((e) => e.isFile() && /^batch-\d+\.json$/.test(e.name)).map((e) => readJson(path.join(runDir, e.name), null)).filter(Boolean).sort((a, b) => a.n - b.n);
  const runLessons = parseLessons([path.join(runDir, 'lessons.jsonl'), ...keys.map((k) => path.join(runDir, k, 'lessons.jsonl'))], '');
  // lessons already carry their service; a rule recorded for both services appears once
  const needs = [...parseNeeds(runDir, '', { rootOnly: true }), ...parts.flatMap((p) => p.needs)];

  const feedAll = sortBy(parts.flatMap((p) => p.feed), 'at', 'service').slice(-200);
  const allAgents = parts.flatMap((p) => p.agents);
  const openLease = allAgents.some((a) => a.lease && ['working', 'sleeping', 'walled', 'reported'].includes(a.status) && a.type !== 'monitor');
  // root cause: only the Batch Monitor writes `ended`; a batch that finished while no monitor ran stayed «open» for days and kept
  // its run (and its works) showing as in progress. An unended batch now counts only while one of its works is still live (not finished or archived).
  const settled = (k) => ['finished', 'archived'].includes(parts.find((p) => p.svc.key === k)?.svc.work?.lifecycle);
  const batchOpen = batches.some((b) => !b.ended && !(b.services || []).every(settled));
  const active = openLease || batchOpen;
  // NJ-QA 2 (P2): works a person started with ➕ stay on «الآن» until finished (open_works), archived ones under their chip (archived_works).
  // Only written when > 0, so a 1.0 run projects exactly as before. The loader reads both from the history row.
  const openWorks = parts.filter((p) => p.svc.work && !p.svc.work.legacy && p.svc.work.lifecycle === 'active').length;
  const archivedWorks = parts.filter((p) => p.svc.work?.lifecycle === 'archived').length;

  const date = meta.date || (/^\d{4}-\d{2}-\d{2}/.test(runId) ? runId.slice(0, 10) : (parts.flatMap((p) => p.events.map((e) => e.at)).filter(Boolean).sort()[0] || '').slice(0, 10));
  const run = {
    id: runId, date, title: meta.title || `NJ-QA run ${runId}`, active,
    ...(openWorks ? { open_works: openWorks } : {}), ...(archivedWorks ? { archived_works: archivedWorks } : {}),
    services: parts.map((p) => p.svc), waves: parts.flatMap((p) => p.waves), agents: allAgents,
    walls: parts.flatMap((p) => p.walls), needs, lessons: runLessons, batches,
    tokens: { at: tokens.at, budget_k: tokens.budget_k, stop_k: tokens.stop_k, services: tokens.services || {}, director: tokens.director || {} },
    feed: feedAll, kpis: {},
  };
  run.kpis = kpisOf(run, parts);
  return { run, parts, runId };
}

function kpisOf(run, parts) {
  const notes = parts.flatMap((p) => p.review?.notes || []);
  const inScope = notes.filter((n) => !V.INFO_VERDICTS.includes(n.verdict));
  const resolved = inScope.filter((n) => n.verdict === 'fixed' || n.verdict === 'not-fixed');
  const blocked = inScope.filter((n) => V.WAITING_VERDICTS.includes(n.verdict));
  const kept = sum(run.services.map((s) => s.funnel.kept));
  const approved = sum(run.services.map((s) => s.funnel.approved));
  const tokenSvc = Object.values(run.tokens.services || {});
  const mins = parts.map((p) => p.decisions?.review_ms || 0).filter((x) => x > 0);
  const k = (id, value, target, cmp, unit) => ({
    id, value, target, cmp, unit,
    state: value == null ? 'na' : (cmp === '<=' ? value <= target : value >= target) ? 'ok' : 'warn',
  });
  return {
    tokens_per_service: k('tokens_per_service', tokenSvc.length ? Math.round(sum(tokenSvc.map((t) => t.total.fresh)) / tokenSvc.length) : null, 2500000, '<=', 'tokens'),
    resolved_share: k('resolved_share', inScope.length ? round1((100 * resolved.length) / inScope.length) : null, 90, '>=', '%'),
    blocked_share: k('blocked_share', inScope.length ? round1((100 * blocked.length) / inScope.length) : null, 5, '<=', '%'),
    funnel_kept_approved: k('funnel_kept_approved', kept ? round1((100 * approved) / kept) : null, 30, '>=', '%'),
    nader_minutes: k('nader_minutes', mins.length ? round1(sum(mins) / mins.length / 60000) : null, 30, '<=', 'min'),
    repeat_lessons: k('repeat_lessons', sum(run.lessons.map((l) => l.repeats)), 0, '<=', 'count'),
  };
}

export function historyRow(run) {
  const verdicts = Object.fromEntries(V.VERDICTS.map((v) => [v, sum(run.services.map((s) => s.verdicts[v]))]));
  const undecided = sum(run.services.map((s) => s.decision_counts?.undecided || 0));
  return {
    id: run.id, date: run.date, title: run.title, active: run.active,
    ...(run.open_works ? { open_works: run.open_works } : {}), ...(run.archived_works ? { archived_works: run.archived_works } : {}),
    services: run.services.map((s) => ({ key: s.key, name_ar: s.name_ar })), verdicts, undecided,
    funnel: Object.fromEntries(['found', 'kept', 'approved', 'rejected', 'questioned', 'undecided'].map((f) => [f, sum(run.services.map((s) => s.funnel[f]))])),
    kpis: run.kpis,
  };
}

// ------------------------------------------------------------------ env
function envData() {
  const r = roots();
  const claudeJson = readJson(path.join(process.env.USERPROFILE || os.homedir(), '.claude.json'), null);
  const mcp = !!claudeJson?.mcpServers?.njqa && njqaMcpState(r.home) === 'ok';   // registered AND pointing at this install
  // facts setup gathered (python, uv, chrome, claude) and the browsers NJ-QA.exe found (LOCAL/browsers.json)
  const facts = readJson(path.join(r.local, '.setup-state.json'), {})?.facts || {};
  const br = readJson(path.join(r.local, 'browsers.json'), null);
  return {
    ...facts, version: toolVersion(r.home), contract: CONTRACT_VERSION, node: process.versions.node,
    user: process.env.USERNAME || os.userInfo().username, mcp_registered: mcp,
    roots: { home: r.home, local: r.local, data: r.data }, data_connected: exists(path.join(r.data, '.njqa-data')),
    browsers: br?.list || [], launch: br?.launch || null, first_run: firstRunInfo({ home: r.home, data: r.data }),
    // ponytail: env is capped at 4 KB; ~40 services fit. Move to its own live file if a team files hundreds.
    directorates: directorates(readLive('history')?.data?.runs || []),   // the history file the projector just wrote: loading every run for this froze the bridge for 3-27 s
    presets: presets().map((p) => ({ id: p.id, type: p.type, types: p.types, emoji: p.emoji, label: p.label, item: p.item, verdicts: p.verdicts, status: p.status })),
  };
}

export function writeEnv() {
  return writeLive('env', 'env', 'main', envData(), CAPS.env);
}

// ------------------------------------------------------------------ write everything
/**
 * Project the runs to LOCAL/live. opts: { runId?, quick?, only? }. `quick` skips runs whose source files have not changed since the last
 * projection (stamps in LOCAL/live/.stamps.json). `only` (run ids, the bridge's runs watcher): the runs whose files are known to have changed;
 * every other run with a digest for its last stamp is reused without walking its files. Returns { revs, runs }.
 */
const RUN_CACHE = new Map();   // runId -> { sig, loaded }: unchanged inactive runs are not re-read
/** True while the clock alone can change what a run projects to: an open lease's deadline passes (a Batch Monitor's lease does not make the run `active`). */
const timeBound = (run) => run.active || run.agents.some((a) => a.minutes_left !== undefined);

// What the history and the notifications need from a run, kept instead of the run: { sig, row, notes, bound }. The notifier (every minute) and a
// quick launch reuse it while the run's signature is unchanged. A launch is a new process, so LOCAL/run-digests.json carries it across
//.
const DIGESTS = new Map();
const digestFile = () => path.join(roots().local, 'run-digests.json');
// the code derives the notes (version + code stamp) and a service's name comes from the hierarchy file: a change in either drops the cache
const digestKey = () => `${toolVersion()}:${codeStamp()}:${mtimeMs(path.join(roots().data, HIERARCHY_FILE))}`;
const digestOk = (x) => x && typeof x.sig === 'string' && x.row && Array.isArray(x.notes) && x.notes.every((n) => n && typeof n.id === 'string');
const digestOf = (id, sig) => { const d = DIGESTS.get(id); return d && d.sig === sig && !d.bound ? d : null; };
function digestRun(id, sig, loaded) {
  const d = { sig, row: { ...historyRow(loaded.run), story: storyOf(loaded) }, notes: deriveRun(loaded), bound: timeBound(loaded.run) };
  DIGESTS.set(id, d);
  return d;
}
/** The digest of run `id`: from memory when its files did not change, else loaded (and kept). */
export const digestFor = (id, sig = signature(id)) => digestOf(id, sig) || digestRun(id, sig, loadRun(id));
function loadDigests() {
  const d = readJson(digestFile(), null);
  if (d && d.key === digestKey() && d.runs && typeof d.runs === 'object') for (const [id, x] of Object.entries(d.runs)) if (!DIGESTS.has(id) && digestOk(x)) DIGESTS.set(id, x);
}
function saveDigests(ids) {
  const runs = {};
  for (const id of ids) { const d = DIGESTS.get(id); if (d && !d.bound) runs[id] = d; }
  atomicWrite(digestFile(), JSON.stringify({ key: digestKey(), runs }));
}

export function projectAll(opts = {}) {
  realDirs = new Map();
  try { return projectPass(opts); } finally { realDirs = null; }
}

function projectPass(opts) {
  const r = roots();
  fs.mkdirSync(r.live, { recursive: true });
  const stampFile = path.join(r.live, '.stamps.json');
  const stamps = opts.quick ? readJson(stampFile, {}) || {} : {};
  const next = readJson(stampFile, {}) || {};
  const ids = listRuns();
  const rows = [], lists = [];
  let reloaded = false;
  if (opts.quick || opts.runId) loadDigests();
  /* signature() walks every file of a run, and the bridge ran this
     loop for all 62 runs (35k files, 3.2 s on the owner's disk, ~6 s under a live run) every 3 s while a run was writing, so its event loop
     was frozen most of the time. Narrowed: a run not named in `only` whose last stamp has a digest (finished, nothing time-bound: digestOf
     returns none for a bound run) is reused as it is. Bound runs and runs with no digest are walked as before. */
  const only = opts.only ? new Set(opts.only) : null;   // never implied by runId: a card action still re-reads any other run that changed (project-cache.test)
  // loading all 40 runs took ~14 s inside the bridge's RPC, so every card
  // action blocked the bridge until the page gave up and restarted it. A finished run whose files did not change is reused from memory.
  for (const id of ids) {
    if (only && !only.has(id)) {
      const st = (opts.quick ? stamps : next)[id], dg = st && digestOf(id, st);
      if (dg && liveRev(runFileName(id)) !== null) { rows.push(dg.row); lists.push(dg.notes); continue; }
    }
    const sig = signature(id);
    const kept = (opts.quick || opts.runId) && id !== opts.runId && (opts.quick ? stamps : next)[id] === sig && digestOf(id, sig);   // one run's change never re-reads the others
    if (kept && liveRev(runFileName(id)) !== null) { rows.push(kept.row); lists.push(kept.notes); continue; }   // nothing to write, nothing to load
    const hit = RUN_CACHE.get(id);
    const loaded = hit && hit.sig === sig && !timeBound(hit.loaded.run) && id !== opts.runId ? hit.loaded : loadRun(id);
    RUN_CACHE.set(id, { sig, loaded });
    const d = digestRun(id, sig, loaded);
    reloaded = true;
    rows.push(d.row);
    lists.push(d.notes);
    if (opts.runId && opts.runId !== id) continue;
    const unchanged = opts.quick && stamps[id] === sig && !loaded.run.active && readLive(runFileName(id));
    next[id] = sig;
    if (unchanged) continue;
    for (const p of loaded.parts) {
      if (!p.reviewLive) continue;
      const rev = writeLive(reviewFileName(id, p.svc.key), 'review', `${id}/${p.svc.key}`, p.reviewLive, CAPS.review);
      p.svc.reviewRev = rev;
      if (p.decisions) p.svc.decisionsRev = rev; // decisions ride in the review file
    }
    writeLive(runFileName(id), 'run', id, loaded.run, CAPS.run);
  }
  writeLive('history', 'history', 'all', { runs: sortBy(rows, (x) => x.date, (x) => x.id).reverse() }, CAPS.history);
  writeNotificationsLive([], mergeNotes(lists));   // docs/NOTIFICATIONS.md: one derivation for the hub, the toast and MCP
  if (!exists(path.join(r.live, 'env.js'))) writeEnv();
  atomicWrite(stampFile, JSON.stringify(next));
  if (opts.quick && reloaded) saveDigests(ids);
  const revs = currentRevs();
  writeHeartbeat(revs);
  return { revs, runs: ids };
}

/** Cheap signature of a run's source files: count, newest mtime, total size of what the projector reads. */
export function signature(runId) {
  const r = roots();
  let n = 0, newest = 0, bytes = 0;
  const visit = (dir, depth) => {
    for (const e of listDir(dir)) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (depth < 3 && !['evidence', 'harvest', 'raw', 'scripts', 'kit'].includes(e.name)) visit(p, depth + 1); }
      else { try { const s = fs.statSync(p); n++; bytes += s.size; newest = Math.max(newest, s.mtimeMs); } catch { /* gone */ } }
    }
  };
  visit(path.join(r.runs, runId), 0);
  for (const k of listServices(runId)) for (const f of [...automationFiles(path.join(r.runs, runId, k)), ...runFiles(path.join(r.runs, runId, k))]) { try { const st = fs.statSync(f); n++; bytes += st.size; newest = Math.max(newest, st.mtimeMs); } catch { /* gone */ } }   // the package README sits deeper than visit() goes
  const dec = path.join(r.decisions, runId);
  visit(dec, 1);
  return `${n}:${Math.round(newest)}:${bytes}`;
}

/** Everything a read tool needs without writing: runs with their parts. */
export function loadAll() {
  return listRuns().map((id) => loadRun(id));
}
