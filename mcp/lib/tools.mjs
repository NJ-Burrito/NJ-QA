// The MCP tools: the ten of section 4 + notifications + the hub-parity tools of hubtools.mjs (data folder, picker, profile, settings, credentials, updates, the open window) (docs/ARCHITECTURE.md section 4). The CLI calls the same functions. Every output passes redact().
import path from 'node:path';
import fs from 'node:fs';
import { confineOut } from './folders.mjs';
import { roots, safeId } from './paths.mjs';
import { DATA_FILE } from './data-files.mjs';
import { readJson, nowIso, msOf, atomicWrite, S } from './util.mjs';
import { loadAll, loadRun, listRuns, projectAll, historyRow, TEST_MODES, TEST_PARTS } from './project.mjs';
import { readDecisions, applyDecision, writeDecisions, itemKey, DecisionError, isOpenQuestion } from './decisions.mjs';
import { readLive, stampHeartbeat } from './live-write.mjs';
import { redact } from './creds.mjs';
import { credentialsListing } from './creds-sets.mjs';
import { DECISIONS, DECISION_KINDS, GUARD_KEYS } from './verdicts.mjs';
import { getHierarchy, setHierarchy, setReviewStatus } from './hierarchy.mjs';
import { notifyTools } from './notify-tools.mjs';
import { toolVersion } from './version.mjs';
import { hubTools } from './hubtools.mjs';
import { setControl, ackGuard, setEstimate, setMode, setBrowserMode, dismissNeed, retireTicket, setOnDemand, CONTROL_ACTIONS, BROWSER_MODES } from './control.mjs';
import { dailyMailTools } from './daily-mail.mjs';
import { createWork, workAction, presets, presetById, readWork, listProjects, TYPES, PLATFORMS, WORK_ACTIONS } from './works.mjs';
import { sourceTools } from './sourcetools.mjs';
import { wbTools } from './wbtools.mjs';
import { writeFiling } from './fileas.mjs';
import { inboxTools } from './inbox.mjs';

class ToolError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}


function runOf(id) {
  let sid = null; try { sid = safeId(id); } catch { /* refused below as an unknown run */ }
  if (!sid || !listRuns().includes(sid)) throw new ToolError('unknown_run', `no run ${id}`);
  return loadRun(sid);
}

function partOf(loaded, key) {
  const part = loaded.parts.find((p) => p.svc.key === key);
  if (!part) throw new ToolError('unknown_service', `no service ${key} in run ${loaded.runId}`);
  return part;
}

function monitorAlive() {
  const at = readLive('heartbeat')?.data?.monitor?.alive_at;
  return !!at && msOf(nowIso()) - msOf(at) <= 90000;
}

function hubStatus() {
  const all = loadAll();
  const runs = all.map(({ run }) => ({ id: run.id, active: run.active, services: run.services.map((s) => ({ key: s.key, name_ar: s.name_ar, state: s.state, guards: s.guards })) }));
  return {
    version: toolVersion(), roots: roots(), runs, monitor_alive: monitorAlive(),
    open_needs: all.reduce((n, { run }) => n + run.needs.filter((x) => x.state === 'open').length, 0),
    open_walls: all.reduce((n, { run }) => n + (run.active ? run.walls.filter((w) => w.state === 'open').length : 0), 0),
    undecided: all.reduce((n, { run }) => n + run.services.reduce((m, s) => m + (s.decision_counts?.undecided || 0), 0), 0),
  };
}

function listRunsTool({ limit = 20 } = {}) {
  return loadAll().map(({ run }) => historyRow(run)).sort((a, b) => (a.date + a.id < b.date + b.id ? 1 : -1)).slice(0, limit)
    .map((h) => ({ id: h.id, date: h.date, services: h.services, kpis: h.kpis }));
}

function getService({ run, key, part }) {
  const loaded = runOf(run);
  const p = partOf(loaded, key);
  const agents = loaded.run.agents.filter((a) => a.service === key);
  const walls = loaded.run.walls.filter((w) => w.service === key);
  const rv = p.reviewLive?.review;
  switch (part) {
    case 'summary': return { service: p.svc, guards: p.svc.guards };
    case 'notes': return { notes: rv?.notes || [] };
    case 'findings': return { findings: rv?.findings || [] };
    case 'tickets': return { tickets: rv?.tickets || [] };
    case 'agents': return { agents };
    case 'walls': return { walls };
    default: return { service: p.svc, review: rv || null, agents, walls, needs: p.needs, lessons: p.lessons };
  }
}

function readDecisionsTool({ run, key, kind, decision }) {
  const loaded = runOf(run);
  const p = partOf(loaded, key);
  const doc = readDecisions(loaded.runId, key);
  const rv = p.review;
  const title = (k, id) => k === 'note' ? rv?.notes?.find((n) => n.id === id) : k === 'finding' ? rv?.findings?.find((f) => f.id === id) : rv?.tickets?.find((t) => t.id === id);
  return Object.values(doc?.items || {})
    .filter((d) => (!kind || d.kind === kind) && (!decision || d.decision === decision))
    .map((d) => {
      const it = title(d.kind, d.id);
      return { ...d, title: it?.title || it?.summary || '', ...(d.kind === 'note' && it ? { verdict: it.verdict } : {}), ...(d.decision === 'question' ? { open: isOpenQuestion(d) } : {}) };
    })
    .sort((a, b) => (itemKey(a.kind, a.id) < itemKey(b.kind, b.id) ? -1 : 1));
}

function setDecision(input) {
  const { run, key } = input;
  const loaded = runOf(run);
  const p = partOf(loaded, key);
  const rv = p.review;
  const known = rv ? { note: new Set(rv.notes.map((n) => n.id)), finding: new Set((rv.findings || []).map((f) => f.id)), ticket: new Set((rv.tickets || []).map((t) => t.id)) } : null;
  // a note a patched script reached is never approved (QA-08): the hub hides the button, the data layer refuses too
  if (input.kind === 'note' && input.decision === 'approve' && rv?.notes?.find((n) => n.id === input.id)?.tampered) throw new ToolError('patched_note', `${input.id} was reached by a patched script (tampered); it cannot be approved`);
  let out;
  try { out = applyDecision(readDecisions(loaded.runId, key), loaded.runId, key, input, known); }
  catch (e) { if (e instanceof DecisionError) throw new ToolError(e.code, e.message); throw e; }
  writeDecisions(loaded.runId, key, out.doc);
  afterWrite(loaded.runId);
  return { ok: true, ts: out.ts };
}

/** Apply a ticket's edited fields the way read_decisions.py did: text fields replace, expected/actual become a one-line list. */
function applyEdits(ticket, edits) {
  const t = { ...ticket };
  for (const [f, v] of Object.entries(edits || {})) {
    if (typeof v !== 'string') continue;
    t[f] = ['expected', 'actual', 'problem', 'steps'].includes(f) ? [v] : v;
  }
  return t;
}

export function exportDecisions({ run, key, format, out }) {
  const loaded = runOf(run);
  const p = partOf(loaded, key);
  const doc = readDecisions(loaded.runId, key) || { v: 1, run: loaded.runId, service: key, review_ms: 0, items: {} };
  const dir = path.join(roots().data, 'exports');
  // NJ-QA 2: "filed" follows the work's preset (jira-bug -> bugs-approved; markdown-issue -> .md issues; report -> one .md report)
  if (format === 'filed' || format === 'issues-md' || format === 'report-md') {
    const work = { ...readWork(path.join(roots().runs, loaded.runId, safeId(key)), key), key };
    const fileAs = format === 'issues-md' ? 'markdown-issue' : format === 'report-md' ? 'report' : (presetById(work.preset)?.file_as || 'jira-bug');
    if (fileAs !== 'jira-bug') {
      const dec = (id) => doc.items[`ticket:${id}`];
      const tickets = (p.review?.tickets || []).filter((t) => ['approve', 'edit'].includes(dec(t.id)?.decision)).map((t) => redact({ ...applyEdits(t, dec(t.id).edits), decision_note: dec(t.id).note }));
      return { ...writeFiling({ fileAs, dir: confineOut(out) || dir, base: `${loaded.runId}-${safeId(key)}`, review: redact(p.review), work, decisions: doc, tickets }), file_as: fileAs };
    }
    format = 'bugs-approved';
  }
  const file = confineOut(out) || path.join(dir, `${loaded.runId}-${safeId(key)}-${format === 'json' ? 'decisions' : 'bugs-approved'}.json`);
  let payload = doc;
  if (format === 'bugs-approved') {
    const rv = p.review;
    const dec = (id) => doc.items[`ticket:${id}`];
    payload = {
      v: 1, run: loaded.runId, service: key, label: rv?.label, tickets: (rv?.tickets || [])
        .filter((t) => ['approve', 'edit'].includes(dec(t.id)?.decision))
        .map((t) => ({ ...applyEdits(t, dec(t.id).edits), decision: dec(t.id).decision, decision_note: dec(t.id).note })),
    };
    // the owner approved a finding the leader had merged, so it had no Bug draft and the export came out
    // empty. An approved finding with no draft ticket now travels too, so the director can write its Bug and file it with --approved.
    const drafted = new Set((rv?.tickets || []).flatMap((t) => [t.id, t.finding, ...(t.findings || [])]).filter(Boolean));
    const fdec = (id) => doc.items[`finding:${id}`];
    payload.findings = (rv?.findings || [])
      .filter((f) => ['approve', 'edit'].includes(fdec(f.id)?.decision) && !f.draft && !drafted.has(f.id))
      .map((f) => ({ ...applyEdits(f, fdec(f.id).edits), decision: fdec(f.id).decision, decision_note: fdec(f.id).note, needs_draft: true }));
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  atomicWrite(file, JSON.stringify(redact(payload), null, 1) + '\n');
  return { path: file };
}

/** The user's profile (DATA/profile.json, written by the hub's Profile tab): names per language; the photo only on request. */
export function getProfile({ photo = false } = {}) {
  const p = readJson(path.join(roots().data, DATA_FILE.profile), null);
  if (!p || typeof p !== 'object') return { exists: false, name_ar: '', name_en: '', has_photo: false };
  const out = { exists: true, name_ar: p.name_ar || '', name_en: p.name_en || '', has_photo: !!p.photo, updated: p.updated || null };
  if (photo && p.photo) out.photo = p.photo;
  return out;
}

/** After a write tool: reproject the run and stamp the heartbeat. */
function afterWrite(runId) {
  projectAll({ runId });
  stampHeartbeat({ mcp_last_call_at: nowIso() });
}


/** get_credentials: one project's wired sets and free sets (secrets masked) and every project's id and name. */
function credentialsOf(a) {
  return redact(credentialsListing(a.project, a.group, { removed: a.removed === true }));
}

/** Every result of a tool list passes `redact` (a promise is redacted when it settles). */
const withRedact = (list) => list.map((t) => ({ ...t, handler: (a) => { const r = t.handler(a); return r && typeof r.then === 'function' ? r.then(redact) : redact(r); } }));

export const TOOLS = [
  { name: 'hub_status', description: 'NJ-QA hub overview: version, roots, every run with its services, their state and four guards (preflight, preview_check, tamper, budget), whether the Batch Monitor is alive, and counts of open needs, open walls and undecided items.',
    inputSchema: { type: 'object', properties: {} }, handler: () => redact(hubStatus()) },
  { name: 'list_runs', description: 'Past and current runs, newest first: id, date, services, and the six KPIs.',
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1 } } }, handler: (a) => redact(listRunsTool(a)) },
  { name: 'get_service', description: 'One service of a run: its state, guards, routes, verdict counts and funnel (part=summary), its notes, findings, Bug drafts (tickets), agents or walls, or everything when part is omitted. Credentials are redacted.',
    inputSchema: { type: 'object', required: ['run', 'key'], properties: { run: S(), key: S(), part: S({ enum: ['summary', 'notes', 'findings', 'tickets', 'agents', 'walls'] }) } }, handler: (a) => redact(getService(a)) },
  { name: 'read_decisions', description: "the owner's decisions on a service (note:, finding:, ticket: items) with each item's title and verdict. decision=question lists the open questions for the leader or director to answer.",
    inputSchema: { type: 'object', required: ['run', 'key'], properties: { run: S(), key: S(), kind: S({ enum: DECISION_KINDS }), decision: S({ enum: DECISIONS }) } }, handler: (a) => redact(readDecisionsTool(a)) },
  { name: 'set_decision', description: 'Write a decision on a note, finding or ticket (approve, edit, reject or question; edit, reject and question need a note), or an answer to a question item. Last writer wins per item.',
    inputSchema: { type: 'object', required: ['run', 'key', 'kind', 'id'], properties: { run: S(), key: S(), kind: S({ enum: DECISION_KINDS }), id: S(), decision: { type: ['string', 'null'], enum: [...DECISIONS, null] }, note: S(), edits: { type: 'object' }, answer: S(), who: S() } }, handler: (a) => setDecision(a) },
  { name: 'get_profile', description: "The user's profile from the hub: display name in Arabic (name_ar) and English (name_en), emoji included. Address the user by the name for your report's language. photo=true adds the avatar as a data URL.",
    inputSchema: { type: 'object', properties: { photo: { type: 'boolean' } } }, handler: (a) => getProfile(a) },
  { name: 'get_hierarchy', description: "The user's service hierarchy (Project → Group (group) → Service → Ticket, DATA/hierarchy.json; a service is the tickets sharing one Arabic service name) and every known ticket with its project, group, process diagram directorate and Review task status (active, done, blocked, deleted). Before any hierarchy exists it also returns `proposal` (project DEMO, one group per directorate). Use it to see where a new service belongs.",
    inputSchema: { type: 'object', properties: {} }, handler: () => getHierarchy(loadAll()) },
  { name: 'set_hierarchy', description: 'File one service: {key, group, project?, name_ar?} puts the service key under the group (name or id; created when missing, in the given project or the only/«DEMO» project); group null moves it to Ungrouped. Or {hierarchy} replaces the whole document. The hub picks the change up at once (newest wins).',
    inputSchema: { type: 'object', properties: { key: S(), group: { type: ['string', 'null'] }, project: S(), name_ar: S(), hierarchy: { type: 'object' } } },
    handler: (a) => { const r = setHierarchy(a); stampHeartbeat({ mcp_last_call_at: nowIso() }); return r; } },
  { name: 'set_review_status', description: "Manage a Review task (one ticket) as the hub's task menu does: status done, blocked or deleted hides it from the Active list, and it shows only under its own status filter; active brings it back. A newer run of the ticket brings it back to Active by itself. Nothing is removed: runs, reviews and decisions stay. run defaults to the ticket's newest run. get_hierarchy lists each ticket's status.",
    inputSchema: { type: 'object', required: ['key', 'status'], properties: { key: S(), status: S({ enum: ['active', 'done', 'blocked', 'deleted'] }), run: S() } },
    handler: (a) => { const r = setReviewStatus(a, loadAll()); if (r.status === 'deleted') r.retired = retireTicket({ key: r.key, by: a.who }); stampHeartbeat({ mcp_last_call_at: nowIso() }); return r; } },
  { name: 'get_credentials', description: "Credentials of one project (project: id or name; default NJQA_PROJECT, else the run's project, else DEMO) as `groups` (wired sets: sanad, backoffice, portal, payment, licences, flowable, site, api, jira, azure, email, mattermost; accounts in the user's order: n, id, title, role primary|backup, enabled, source, fields) and `sets` (the user's own sets: id, type, title, notes, access, entries with notes, rows {key, label, kind, value, has_value, file}). `notes` holds the wired sets' notes. group: a wired id or a set id. removed:true adds soft-deleted ones. Secret rows and files come back as ••••; scripts read real values with creds.py.",
    inputSchema: { type: 'object', properties: { group: S(), project: S(), removed: { type: 'boolean' } } }, handler: (a) => credentialsOf(a) },
  { name: 'export_decisions', description: 'Export a work\'s decisions: json (the decisions file), bugs-approved (approved and edited Bug drafts, edits applied, for Jira), filed (whatever the work\'s preset files: Jira drafts for DEMO, one .md per approved defect for local projects, one .md report for exploratory works), issues-md or report-md. Local files only. Returns the path.',
    inputSchema: { type: 'object', required: ['run', 'key', 'format'], properties: { run: S(), key: S(), format: S({ enum: ['json', 'bugs-approved', 'filed', 'issues-md', 'report-md'] }), out: S() } }, handler: (a) => exportDecisions(a) },
  // the service card: pause / resume / stop, guard acknowledgements, the estimate (docs/ARCHITECTURE.md section 15)
  { name: 'service_control', description: 'Pause, resume or stop the work on one ticket (service) of a run, as the card buttons do. Writes control.json and a ledger event. Every agent sees it at its next `nj_qa.py lease-left`, saves its evidence, writes handoffs/<agent>.md, ends its lease and finishes; the leader then writes PAUSED.md (pause) or a partial review (stop). resume tells the director (Windows notification + needs-nader-resume.md) to restart the leader. Needs confirm:true.',
    inputSchema: { type: 'object', required: ['run', 'key', 'action', 'confirm'], properties: { run: S(), key: S(), action: S({ enum: CONTROL_ACTIONS }), confirm: { type: 'boolean' }, reason: S(), who: S() } },
    handler: (a) => setControl({ ...a, by: a.who }) },
  { name: 'dismiss_need', description: 'Close one open need (needs-nader-<topic>.md) without a decision, as the ✖️ on the hub’s «needs you» strip does: the file becomes .answered.md with a «Dismissed» line, so the waiting agent carries on without it. id is the need id (<KEY>/[<folder>/]<topic>). A Review question is withdrawn with set_decision (decision null) instead. Deleting a ticket (set_review_status deleted) also stops its running work and dismisses all its needs.',
    inputSchema: { type: 'object', required: ['run', 'key', 'id'], properties: { run: S(), key: S(), id: S(), who: S() } },
    handler: (a) => dismissNeed({ ...a, by: a.who }) },
  { name: 'set_test_mode', description: "The test mode of one ticket, as the card's four options: fast (mode fast or parts [fast]: notes only, no harvest, no scavengers, Faddi tests; alone), notes (normal, fresh harvest), scavenge (unowned process diagram branches), script (Sani's package: the automator's on-demand switch, written here). parts: any of notes, scavenge, script; mode: fast | full (all three, old) | notes | scavenge | script. Returns {mode, parts}. Only the owner or the director; refused once a tester or scavenger started. CLI twin: nj_qa.py mode.",
    inputSchema: { type: 'object', required: ['run', 'key'], properties: { run: S(), key: S(), parts: { type: 'array', items: S({ enum: ['fast', ...TEST_PARTS] }) }, mode: S({ enum: TEST_MODES }), who: S() } },
    handler: (a) => setMode({ ...a, by: a.who }) },
  { name: 'set_browser_mode', description: "The browser mode of one ticket (service), as the service card's HEADED / HEADLESS toggle: headed (default; today's hidden window, at the back) or headless (the same Chrome with --headless=new; passing the portal's reCAPTCHA is unproven). Without mode it reads it. Applies to browsers opened after it. Only the owner or the director. CLI twin: nj_qa.py browser.",
    inputSchema: { type: 'object', required: ['run', 'key'], properties: { run: S(), key: S(), mode: S({ enum: BROWSER_MODES }), who: S() } },
    handler: (a) => setBrowserMode({ ...a, by: a.who }) },
  { name: 'set_on_demand', description: "The on-demand switch of one work, as the work card's «🛡️ تشغيل عند الطلب» sheet does. Some agents never run in a normal crew run and are OFF by default: security (Awn, a passive security pass on the staging service), regression (Hafiz, a re-run of the notes the previous review left open) and automator (Sani, the service's e2e automation package built from this run's fresh process diagram). Give role and on:true|false to switch one; give neither to just read the state of every on-demand role (name, label, on, who, when). Only the owner or the director switches; the crew's own commands refuse it. nj_qa.py lease-start and the role's own entry command refuse an agent whose switch is OFF.",
    inputSchema: { type: 'object', required: ['run', 'key'], properties: { run: S(), key: S(), role: S(), on: { type: 'boolean' }, who: S() } },
    handler: (a) => setOnDemand({ ...a, by: a.who }) },
  { name: 'ack_guard', description: 'Acknowledge the current warning or failure of a service guard (preflight, preview_check, tamper, budget), as the guard chip detail does. The chip keeps its colour, the fact is unchanged; it shows who saw it. A new warning needs a new acknowledgement.',
    inputSchema: { type: 'object', required: ['run', 'key', 'guard'], properties: { run: S(), key: S(), guard: S({ enum: GUARD_KEYS }), note: S(), who: S() } },
    handler: (a) => ackGuard({ ...a, by: a.who }) },
  { name: 'set_estimate', description: "Write a service's estimate shown on its card: finish clock (HH:MM or ISO) and thousands of tokens per model (opus_k, sonnet_k, haiku_k). The leader writes it at plan time; the Batch Monitor's watcher raises it when the spend or the clock passes it. CLI twin: nj_qa.py estimate.",
    inputSchema: { type: 'object', required: ['run', 'key', 'finish'], properties: { run: S(), key: S(), finish: S(), opus_k: { type: 'number', minimum: 0 }, sonnet_k: { type: 'number', minimum: 0 }, haiku_k: { type: 'number', minimum: 0 }, basis: S(), who: S() } },
    handler: (a) => setEstimate({ ...a, by: a.who }) },
  // NJ-QA 2: any project, any type (docs/2.0/03-ARCHITECTURE.md sections 1-2); the «الآن» card actions
  { name: 'presets_list', description: 'The testing presets (one per kind of project: DEMO portal, website/SaaS, Claude skill/plugin, document, desktop/CLI, generic): id, type, emoji, Arabic and English label, the unit that gets a verdict (note, case, check, finding), its verdicts, and whether it is fully tested or exploratory.',
    inputSchema: { type: 'object', properties: {} }, handler: () => ({ presets: presets() }) },
  { name: 'projects_list', description: 'Every project in the data folder (projects/<id>/project.json): id, name, type, platforms.',
    inputSchema: { type: 'object', properties: {} }, handler: () => ({ projects: listProjects() }) },
  { name: 'work_new', description: 'Start another work (the ➕ on «الآن»): a new work of any type in a project (the project is created when new). type: web, saas, mobile, desktop, cli, skill, library, document, media, idea, other; platforms: web, windows, macos, linux, android, ios. preset defaults to the one for the type. target: where the work lives (a URL for web/SaaS, a folder, file, installer or command otherwise). The run defaults to today. Returns run, key and the folder; a leader then takes it from there.',
    inputSchema: { type: 'object', required: ['name', 'type'], properties: { project: S(), name: S(), type: S({ enum: TYPES }), platforms: { type: 'array', items: S({ enum: PLATFORMS }) }, preset: S(), target: S(), run: S(), id: S() } },
    handler: (a) => { const r = createWork(a); projectAll({ runId: r.run }); return r; } },
  { name: 'work_action', description: 'Keep «الآن» clean, as the card buttons do: finish (✅ done, moves to History), archive (🗄️ hidden from «الآن» and Review until restored), restore, delete (🗑️ the work folder goes to the Recycle Bin, never a permanent delete; needs confirm:true and confirm_key = the work key). Refused while an agent holds a lease: stop it first with service_control. Stop / continue are service_control stop / resume.',
    inputSchema: { type: 'object', required: ['run', 'key', 'action'], properties: { run: S(), key: S(), action: S({ enum: WORK_ACTIONS }), confirm: { type: 'boolean' }, confirm_key: S(), who: S() } },
    handler: async (a) => { const r = await workAction({ ...a, by: a.who }); projectAll({ runId: a.run }); return r; } },
  // notifications (docs/NOTIFICATIONS.md): list with read state, mark read
  ...notifyTools().map((t) => ({ ...t, handler: (a) => { const r = redact(t.handler(a)); if (t.name === 'mark_notifications_read' && r.marked) stampHeartbeat({ mcp_last_call_at: nowIso() }); return r; } })),
  // the Outlook Classic inbox watch (Jira mails as Wafi's trigger; read-only)
  ...withRedact(inboxTools()),
  // the daily project report mail: status, settings, refresh a draft, send it
  ...withRedact(dailyMailTools()),
  // the source panel (E2): add, extract, list
  ...withRedact(sourceTools()),
  // the Workbench (docs/2.0/04-WORKBENCH.md): chat, explorer + editor, extensions, connections, About
  ...withRedact(wbTools()),
  // every other action of the hub (docs/MCP-PARITY.md)
  ...withRedact(hubTools()),
];
