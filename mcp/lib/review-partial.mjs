// The Review of a service that has no review.json yet («why every time I want to preview a ticket on nj-qa I can't ... add a status
// that it's still under processing»). Reads what a run folder already holds before the leader publishes: plan.json / notes.json (the notes), the testers'
// report.json (verdict + evidence per note, as each tester finishes), the `judge` and `estimate` ledger events, and the last review-ready / review-blocked.
// Pure function: project.mjs passes what it already read and the evidence-url helper. Returns the `progress` block and the draft note cards of the partial review.

const scav = (x) => /^scav/.test(x.agent) || /^scavenge/.test(x.report?.route || '');
const clip = (s, n) => { s = typeof s === 'string' ? s : ''; return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const LIVE = ['intake', 'planning', 'preflight', 'testing'];
export const LIVE_STATES = LIVE;

/** stage: intake | planning | preflight | testing | judging | publishing | blocked | paused | <svc state>. */
export function partialOf({ plan, notesDoc, reports, events, agents, state, estimate, evidence }) {
  const listed = (plan?.notes || []).length ? plan.notes : (notesDoc?.notes || []);
  const routes = plan?.routes || [];
  const openAgent = (type) => agents.filter((a) => (type === 'tester' ? ['tester', 'fast'] : [type]).includes(a.type) && a.lease && !['done', 'timeout', 'blocked'].includes(a.status));
  const openRoutes = new Set(openAgent('tester').map((a) => a.route).filter(Boolean));

  // the latest verdict per note from the testers' reports (a later report, by agent name, wins)
  const landed = new Map();
  for (const r of reports.filter((x) => !scav(x))) for (const n of r.report.notes || []) if (n && n.id && n.verdict) landed.set(n.id, { n, route: r.report.route });
  // the judge's latest word per route
  const judge = new Map();
  for (const e of events) if (e.ev === 'judge' && e.route) judge.set(e.route, e);
  const judged = (route) => judge.get(route)?.ok === true;

  const routeOf = (id) => listed.find((n) => n.id === id)?.route || landed.get(id)?.route || '';
  const ids = [...new Set([...listed.map((n) => n.id), ...landed.keys()])];
  const byRoute = new Map();
  for (const id of ids) { const r = routeOf(id); byRoute.set(r, [...(byRoute.get(r) || []), id]); }

  const routeRows = routes.map((rt) => {
    const mine = byRoute.get(rt.id) || [];
    const reported = mine.filter((id) => landed.has(id)).length;
    const st = judged(rt.id) ? 'judged' : mine.length && reported === mine.length ? 'reported' : openRoutes.has(rt.id) ? 'running' : reported ? 'reported' : 'pending';
    return { id: rt.id, title: clip(rt.title, 160), state: st, notes: mine.length, reported };
  });

  const lastRv = [...events].reverse().find((e) => ['review-ready', 'review-blocked'].includes(e.ev));
  const problems = lastRv?.ev === 'review-blocked' ? lastRv.problems || [] : [];
  const judging = openAgent('judge').length > 0 || (judge.size > 0 && !openAgent('tester').length);
  let stage;
  if (lastRv?.ev === 'review-blocked') stage = 'blocked';
  else if (state === 'paused') stage = 'paused';
  else if (lastRv?.ev === 'review-ready' || state === 'reviewing') stage = 'publishing';
  else if (['intake', 'planning', 'preflight'].includes(state)) stage = openRoutes.size ? 'testing' : state;   // a leader may leave the phase at «planning» while testers already work
  else if (state === 'testing') stage = judging ? 'judging' : 'testing';
  else stage = state;

  const est = [...events].reverse().find((e) => e.ev === 'estimate' && e.finish_at);
  const draft = ids.map((id) => {
    const p = listed.find((n) => n.id === id) || {}, l = landed.get(id), route = routeOf(id);
    const rr = routeRows.find((x) => x.id === route);
    const state2 = l ? (judged(route) ? 'judged' : 'reported') : rr?.state === 'running' ? 'testing' : 'pending';
    return {
      id, title: clip(p.title || p.key || l?.n?.title, 240), route, ...(p.stage_order != null ? { stage_order: p.stage_order } : {}), ...(p.side ? { side: p.side } : {}),
      draft: true, state: state2,
      ...(l ? { verdict: l.n.verdict, seen: clip(l.n.seen, 500), ...(l.n.interpretation ? { interpretation: clip(l.n.interpretation, 400) } : {}),
        evidence: (Array.isArray(l.n.evidence) ? l.n.evidence : []).slice(0, 4).map(evidence) } : {}),
    };
  }).sort((a, b) => (a.stage_order ?? 99) - (b.stage_order ?? 99) || (a.id < b.id ? -1 : 1));

  const verdicts = {};
  for (const { n } of landed.values()) verdicts[n.verdict] = (verdicts[n.verdict] || 0) + 1;
  const progress = {
    stage, state, notes_total: ids.length, notes_reported: landed.size, verdicts,
    routes_total: routeRows.length, routes_done: routeRows.filter((r) => ['reported', 'judged'].includes(r.state)).length,
    routes_running: routeRows.filter((r) => r.state === 'running').map((r) => r.id), routes: routeRows,
    ...(events[0]?.at ? { started: events[0].at } : {}),
    ...(est ? { estimate: { finish_at: est.finish_at, ...(est.worst_at ? { worst_at: est.worst_at } : {}), ...(est.total_k ? { total_k: est.total_k } : {}) } }
      : estimate?.finish_at ? { estimate: { finish_at: estimate.finish_at } } : {}),
    ...(problems.length ? { problems } : {}),
  };
  return { progress, draft_notes: draft, problems };
}

// ------------------------------------------------------------------ a re-test of a published review
// A service that already has review.json and a leader/tester lease-start after its last review-ready is being re-tested: the old review stays as it is
//, the hub puts the «قيد المعالجة» banner above it and marks only the notes being retested. Which notes: the notes of the
// tester leases started since, plus any note in a report.json written since. Returns null when no re-test is running.
import fs from 'node:fs';
import path from 'node:path';

const msOf = (s) => { const t = new Date(s).getTime(); return Number.isFinite(t) ? t : 0; };

export function retestOf({ events, agents, reports, state, estimate, evidence }) {
  const iReady = events.map((e) => e.ev).lastIndexOf('review-ready');
  if (iReady < 0) return null;
  const since = events[iReady].at, after = events.slice(iReady + 1);
  const leases = after.filter((e) => e.ev === 'lease-start' && ['leader', 'tester', 'fast'].includes(e.role));
  if (!leases.length) return null;
  const blocked = [...after].reverse().find((e) => e.ev === 'review-blocked');
  const testerLeases = leases.filter((e) => ['tester', 'fast'].includes(e.role));
  const open = (type) => agents.filter((a) => (type === 'tester' ? ['tester', 'fast'] : [type]).includes(a.type) && a.lease && !['done', 'timeout', 'blocked'].includes(a.status));
  const openNotes = new Set(open('tester').flatMap((a) => a.notes || []));
  const judge = new Map();
  for (const e of after) if (e.ev === 'judge' && e.route) judge.set(e.route, e);

  const fresh = new Map();   // note id -> {n, route}: only reports written after the last publish
  for (const r of reports.filter((x) => !scav(x))) {
    let m = 0; try { m = fs.statSync(r.file).mtimeMs; } catch { /* gone */ }
    if (m <= msOf(since)) continue;
    for (const n of r.report.notes || []) if (n && n.id && n.verdict) fresh.set(n.id, { n, route: r.report.route, file: r.file });
  }
  const ids = [...new Set([...testerLeases.flatMap((e) => e.notes || []), ...fresh.keys()])];
  const routeOfId = (id) => fresh.get(id)?.route || testerLeases.find((e) => (e.notes || []).includes(id))?.route || '';
  const notes = {};
  for (const id of ids) {
    const f = fresh.get(id), route = routeOfId(id);
    notes[id] = { state: f ? (judge.get(route)?.ok === true ? 'judged' : 'reported') : openNotes.has(id) ? 'testing' : 'pending', route,
      ...(f ? { verdict: f.n.verdict, seen: clip(f.n.seen, 500), ...(f.n.interpretation ? { interpretation: clip(f.n.interpretation, 400) } : {}),
        evidence: (Array.isArray(f.n.evidence) ? f.n.evidence : []).slice(0, 4).map((e) => evidence(inReport(f.file, e))) } : {}) };
  }
  const routeIds = [...new Set(testerLeases.map((e) => e.route).filter((r) => r && !/^scav/.test(r)))];
  const routes = routeIds.map((id) => {
    const mine = ids.filter((x) => notes[x].route === id), done = mine.filter((x) => ['reported', 'judged'].includes(notes[x].state)).length;
    return { id, state: judge.get(id)?.ok ? 'judged' : mine.length && done === mine.length ? 'reported' : mine.some((x) => notes[x].state === 'testing') ? 'running' : 'pending', notes: mine.length, reported: done };
  });
  let stage;
  if (blocked) stage = 'blocked';
  else if (state === 'paused') stage = 'paused';
  else if (open('judge').length || judge.size) stage = open('tester').length ? 'testing' : 'judging';
  else if (state === 'reviewing') stage = 'publishing';
  else stage = testerLeases.length ? 'testing' : 'planning';
  const est = [...events].reverse().find((e) => e.ev === 'estimate' && e.finish_at && e.at > since);
  const verdicts = {};
  for (const x of Object.values(notes)) if (x.verdict) verdicts[x.verdict] = (verdicts[x.verdict] || 0) + 1;
  const problems = blocked?.problems || [];
  const progress = {
    retest: true, stage, state, notes_total: ids.length, notes_reported: Object.values(notes).filter((x) => x.verdict).length, verdicts,
    routes_total: routes.length, routes_done: routes.filter((r) => ['reported', 'judged'].includes(r.state)).length, routes_running: routes.filter((r) => r.state === 'running').map((r) => r.id), routes,
    started: leases[0].at,
    ...(est ? { estimate: { finish_at: est.finish_at, ...(est.worst_at ? { worst_at: est.worst_at } : {}) } } : estimate?.finish_at > leases[0].at ? { estimate: { finish_at: estimate.finish_at } } : {}),   // an estimate older than this round is the last round's
    ...(problems.length ? { problems } : {}),
  };
  return { progress, retest: { since, notes } };
}

// a report may list a picture by its bare name or relative to its own folder
// (reports/<agent>/x.png, ev/x.png); the hub resolves evidence from the service folder, so point such a path at the report's folder.
export function inReport(file, ev) {
  const p = typeof ev === 'string' ? ev : ev && ev.path;
  if (!p || !file || /^evidence\//.test(p) || path.isAbsolute(p)) return ev;
  const svc = path.dirname(path.dirname(path.dirname(file))), abs = path.join(path.dirname(file), p);
  if (!fs.existsSync(abs) || fs.existsSync(path.join(svc, p))) return ev;
  const rel = path.relative(svc, abs).split(path.sep).join('/');
  return typeof ev === 'string' ? rel : { ...ev, path: rel };
}
