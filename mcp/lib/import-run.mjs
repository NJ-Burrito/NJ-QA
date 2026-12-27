// import-run: copies a run made before the hub (tester/review-input.json, decisions-from-edge.json) into DATA/runs and converts it
// to the v1 contract (docs/ARCHITECTURE.md section 6). The source folder is only read. What the old files cannot say is flagged
// in review.json `imported.flags` instead of being guessed.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { roots, safeId } from './paths.mjs';
import { readJson, readJsonl, readText, exists, isDir, listDir, walk, atomicWrite, isoOfMs, mtimeMs, appendLine } from './util.mjs';
import { parseTracker } from './parse.mjs';
import { writeDecisions } from './decisions.mjs';

const EMOJI_LEAD = /^[^\p{L}\p{N}]+/u;
const SERIAL = /(?<!\d)\d{11,12}(?!\d)/g;
const SCRIPT_EXT = new Set(['.ts', '.mjs', '.js']);
const PICTURE = /\.(png|jpe?g|webp|gif)$/i;

const python = () => process.env.NJQA_PYTHON || 'python';
const nj = (...args) => path.join(roots().home, 'skills', 'nj-qa', 'scripts', ...args);

function copyFile(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

const caption = (p) => path.basename(p, path.extname(p)).split('__').pop().replace(/[-_]+/g, ' ').trim();
const kindOf = (p) => (/\.(mp4|webm)$/i.test(p) ? 'video' : /\.pdf$/i.test(p) ? 'pdf' : 'shot');

function verdictOf(n, flags) {
  const head = String(n.headline || '');
  switch (n.status) {
    case '✅': return 'fixed';
    case '❌': return head.startsWith('🕓') || /^too-new/i.test(n.action || '') ? 'too-new' : 'not-fixed';
    case '⏳': if (/محجوب/.test(n.title || '')) return 'blocked'; flags.push(`${n.id}: ⏳ without «محجوبة» read as cannot-test`); return 'cannot-test';
    case '🚫': return 'dropped';
    case '🔁': return 'no-system-change';
    default: flags.push(`${n.id}: status ${n.status} has no verdict; set to cannot-test`); return 'cannot-test';
  }
}

function criterionOf(c) {
  const r = String(c.result || '');
  const result = /❌/.test(r) ? 'fail' : /⛔|محجوب/.test(r) ? 'blocked' : /✅/.test(r) ? 'pass' : 'n/a';
  return { text: c.text, result, detail: r };
}

function actionOf(text) {
  const t = String(text || '');
  if (/^too-new/i.test(t)) return { kind: 'retest', text: t.replace(/^too-new:\s*/i, '') };
  if (/إعادة فتح|reopen/i.test(t)) return { kind: 'reopen', text: t };
  if (/^تعليق/.test(t)) return { kind: 'comment', text: t };
  return { kind: 'none', text: t };
}

/** Which old status / Jira facts exist for a note (5494 keeps them in notes.json; numbered items have none). */
function jiraOf(notesJson, id) {
  const arr = Array.isArray(notesJson) ? notesJson : null;
  const e = arr?.find((x) => x.id === id);
  return e ? { status: e.status || '', reporter: e.reporter || '', created: e.created || '' } : undefined;
}

export function importRun(srcRun, opts = {}) {
  const r = roots();
  const src = path.resolve(srcRun);
  if (!isDir(src)) throw new Error(`no such run folder: ${src}`);
  const runId = safeId(opts.runId || path.basename(src));
  const dstRun = path.join(r.runs, runId);
  const flags = [];
  const report = { runId, services: [], flags };
  const services = listDir(src).filter((e) => e.isDirectory() && exists(path.join(src, e.name, 'tester', 'review-input.json'))).map((e) => e.name).sort();
  if (!services.length) throw new Error(`no service with tester/review-input.json under ${src}`);
  fs.mkdirSync(dstRun, { recursive: true });

  for (const f of ['lessons.jsonl']) if (exists(path.join(src, f))) copyFile(path.join(src, f), path.join(dstRun, f));
  const lastAts = [];

  for (const key of services) {
    const S = path.join(src, key);
    const flagStart = flags.length;
    const D = path.join(dstRun, key);
    fs.mkdirSync(D, { recursive: true });
    const ri = readJson(path.join(S, 'tester', 'review-input.json'));
    const notesJson = readJson(path.join(S, 'notes.json'), null);
    const plan = readJson(path.join(S, 'plan.json'), {}) || {};
    const tracker = parseTracker(path.join(S, 'tracker-live.md'));

    // plain files the projector and the gates read
    for (const f of ['ledger.jsonl', 'lessons.jsonl', 'plan.json', 'notes.json', 'tracker-live.md', 'PAUSED.md', 'decisions.md']) {
      if (exists(path.join(S, f))) copyFile(path.join(S, f), path.join(D, f));
    }
    for (const rel of walk(S)) {
      const top = rel.split('/')[0];
      const base = path.basename(rel);
      if (top === 'raw' && rel.endsWith('.json')) copyFile(path.join(S, rel), path.join(D, rel));
      else if ((top === 'scripts' || top === 'reports') && SCRIPT_EXT.has(path.extname(rel))) copyFile(path.join(S, rel), path.join(D, rel));
      else if (top === 'reports' && base === 'report.json') copyFile(path.join(S, rel), path.join(D, rel));
      else if (top === 'reports' && /^needs-nader-.*\.md$/.test(base)) copyFile(path.join(S, rel), path.join(D, rel));
      else if (top === 'walls' && rel.endsWith('.md')) {
        let t = readText(path.join(S, rel), '');
        if (!/^\s*\*\*At\b/im.test(t)) t = t.replace(/\s*$/, '') + `\n**At:** ${isoOfMs(mtimeMs(path.join(S, rel)))}\n`;
        fs.mkdirSync(path.dirname(path.join(D, rel)), { recursive: true });
        fs.writeFileSync(path.join(D, rel), t, 'utf8');
      }
    }
    const events = readJsonl(path.join(D, 'ledger.jsonl'));
    lastAts.push(...events.map((e) => e.at).filter(Boolean));

    // evidence: tester/ev/* plus anything a finding names
    const allPics = new Map();
    for (const rel of walk(S)) if (PICTURE.test(rel) && !rel.startsWith('tester/review.html')) { const b = path.basename(rel); if (!allPics.has(b)) allPics.set(b, rel); }
    const evDir = path.join(D, 'evidence');
    fs.mkdirSync(evDir, { recursive: true });
    for (const e of listDir(path.join(S, 'tester', 'ev'))) if (e.isFile()) copyFile(path.join(S, 'tester', 'ev', e.name), path.join(evDir, e.name));
    const evFor = (given, contextLabel) => {
      const norm = String(given).replace(/\\/g, '/');
      const candidates = [norm, path.join(S, norm.replace(/^\/+/, '')), path.join(S, 'tester', norm.replace(/^\/+/, ''))];
      let found = candidates.find((c) => path.isAbsolute(c) && exists(c) && c.replace(/\\/g, '/').startsWith(S.replace(/\\/g, '/')));
      if (!found && allPics.has(path.basename(norm))) found = path.join(S, allPics.get(path.basename(norm)));
      if (!found) { flags.push(`${key} ${contextLabel}: evidence file not found: ${norm}`); return null; }
      const rel = path.relative(S, found).replace(/\\/g, '/');
      if (rel.startsWith('tester/ev/')) return { path: `evidence/${path.basename(found)}`, caption: caption(found), kind: kindOf(found) };
      const name = rel.replace(/\//g, '__');
      if (!exists(path.join(evDir, name))) copyFile(found, path.join(evDir, name));
      return { path: `evidence/${name}`, caption: caption(found), kind: kindOf(found) };
    };
    const evOf = (p, label) => {
      const rel = String(p).replace(/^ev\//, '');
      if (exists(path.join(evDir, rel))) return { path: `evidence/${rel}`, caption: caption(rel), kind: kindOf(rel) };
      return evFor(p, label);
    };

    // reports: tester verdicts and the build
    const reps = [];
    for (const e of listDir(path.join(S, 'reports'))) {
      if (!e.isDirectory()) continue;
      const rep = readJson(path.join(S, 'reports', e.name, 'report.json'), null);
      if (rep && typeof rep === 'object') reps.push({ agent: e.name, rep });
    }
    const testerVerdict = {};
    for (const { rep } of reps) for (const n of Array.isArray(rep.notes) ? rep.notes : []) if (n && typeof n === 'object' && n.id && n.verdict) testerVerdict[n.id] = n.verdict;
    const builds = reps.map((x) => x.rep.build).filter((b) => typeof b === 'string' && b.trim());
    const build = builds.find((b) => /v\d+\.\d+\.\d+/.test(b)) || builds[0] || '';

    // notes
    const planNote = Object.fromEntries((plan.notes || []).map((n) => [n.id, n]));
    const notes = ri.notes.map((n, i) => {
      const verdict = verdictOf(n, flags);
      const ev = [...(n.image ? [n.image] : []), ...(n.images || []), ...(n._images || [])].filter((x, j, a) => typeof x === 'string' && a.indexOf(x) === j).map((p) => evOf(p, n.id)).filter(Boolean);
      const interp = (n.interp || []).map((x) => ({ who: /القائد/.test(x.who) ? 'leader' : 'tester', text: x.text }));
      const tv = testerVerdict[n.id];
      const out = {
        id: n.id, title: n.title, stage_order: planNote[n.id]?.stage_order ?? i + 1, side: planNote[n.id]?.side || 'applicant',
        route: planNote[n.id]?.route || '', route_note: n.route || undefined,
        headline: String(n.headline || '').replace(EMOJI_LEAD, '').trim(), test_action: n.test_action || '', expected: n.expected || n.required || '', current: n.current || '',
        criteria: (n.criteria || []).map(criterionOf),
        verdict, ...(tv && tv !== verdict && ['fixed', 'not-fixed', 'too-new', 'not-delivered', 'blocked', 'dropped', 'no-system-change', 'cannot-test'].includes(tv) ? { tester_verdict: tv } : {}),
        proposed_action: actionOf(n.action),
        evidence: ev, source: n.source || '', interp, said: n.said || [],
        tickets: [...new Set([...(String(n.route || '').match(SERIAL) || [])])].map((s) => ({ serial: s, desk: tracker.find((t) => t.serial === s)?.desk || '' })),
        build, jira: jiraOf(notesJson, n.id), existing: !!n.existing,
      };
      if (typeof n.override === 'string' && n.override.trim()) {
        out.interp.push({ who: 'leader', text: n.override });
      }
      if (out.tester_verdict && out.tester_verdict !== verdict) {
        const lead = [...interp].reverse().find((x) => x.who === 'leader');
        out.override = { from: out.tester_verdict, to: verdict, reason: typeof n.override === 'string' && n.override.trim() ? n.override : verdict === 'too-new' ? 'delivered less than one working day before the build (time rule)' : lead?.text || 'leader decision (imported)', by: 'leader' };
      }
      if (!out.criteria.length) delete out.criteria;
      if (!out.jira) delete out.jira;
      if (!out.route_note) delete out.route_note;
      return out;
    });

    // tickets
    const noteIds = notes.map((n) => n.id);
    const tickets = ri.tickets.map((t) => {
      const text = [t.summary, ...(t.refs || []).map((x) => x.text), ...(t.problem || [])].join(' ');
      return {
        id: t.id, key: t.key, priority: t.priority, severity: t.severity, defect: t.defect, summary: t.summary,
        problem: t.problem || [], steps: t.steps || [], expected: t.expected || [], actual: t.actual || [], refs: t.refs || [],
        images: (t.images || []).map((im) => { const e = evOf(im.path, `ticket ${t.id}`); return e ? { ...e, caption: im.caption || e.caption } : null; }).filter(Boolean),
        raw: t.raw || '', note_ids: noteIds.filter((id) => new RegExp(`(?<![\\w-])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`).test(text)),
        serials: [...new Set((t.steps || []).concat(t.actual || []).join(' ').match(SERIAL) || [])],
        ...(t.locators ? { locators: t.locators } : {}), ...(t.said?.length ? { said: t.said } : {}), ...(t.meta ? { meta: t.meta } : {}),
      };
    });
    const dataRequest = new Set(tickets.filter((t) => String(t.summary || '').startsWith('طلب بيانات')).map((t) => t.id));
    // Note.block_cause where the old files state it: an explicit field in review-input, else a data-request ticket the leader filed for the note
    for (const n of notes) {
      if (!['blocked', 'cannot-test'].includes(n.verdict)) continue;
      const given = ri.notes.find((x) => x.id === n.id)?.block_cause;
      const cause = ['data', 'system', 'tool'].includes(given) ? given : tickets.some((t) => dataRequest.has(t.id) && t.note_ids.includes(n.id)) ? 'data' : null;
      if (cause) n.block_cause = cause;
    }

    // findings
    const findings = (ri.outside || []).map((o, i) => {
      const lead = String(o.leader || '');
      const decision = /^مستبعد/.test(lead) || /^لم تُعتمد/.test(lead) ? 'dropped' : /^(دمجها|مشمولة)/.test(lead) ? 'merged' : 'kept';
      const cls = o.draft && dataRequest.has(o.draft) ? 'data-request' : /^مستبعد/.test(lead) ? 'not-a-bug' : /^مشمولة/.test(lead) ? 'duplicate' : 'defect';
      return {
        id: `F${i + 1}`, title: o.title, screen: o.screen, agent: o.agent, seen: o.seen, expected: o.expected,
        evidence: (o.evidence || []).map((p) => evFor(p, `finding F${i + 1}`)).filter(Boolean),
        class: cls, leader: { decision, why: lead }, draft: o.draft || null,
      };
    });

    const review = {
      v: 1, run: runId, service: { key, name_ar: ri.service, ...(code(S, notesJson) ? { code: code(S, notesJson) } : {}), ...(ri.task ? { task: ri.task } : {}) },
      state: ri.state === 'filed' ? 'filed' : 'draft', label: ri.label || '', build,
      notes, findings, tickets,
      imported: { from: 'review-input.json', flags: flags.slice(flagStart) },
    };
    fs.writeFileSync(path.join(D, 'review.json'), JSON.stringify(review, null, 1) + '\n', 'utf8');
    fs.writeFileSync(path.join(D, 'service.json'), JSON.stringify({ v: 1, key, name_ar: ri.service, ...(review.service.code ? { code: review.service.code } : {}), ...(ri.task ? { task: ri.task } : {}) }, null, 1) + '\n', 'utf8');

    // decisions: the Edge export -> contract 3.8
    const edge = readJson(path.join(S, 'tester', 'decisions-from-edge.json'), null);
    let reviewMs = 0;
    if (edge) {
      const doc = { v: 1, run: runId, service: key, review_ms: 0, items: {} };
      const stamps = [];
      for (const it of edge.items || []) {
        const kind = it.kind === 't' || it.kind === 'ticket' ? 'ticket' : it.kind === 'f' || it.kind === 'finding' ? 'finding' : 'note';
        const ts = isoOfMs(new Date(it.when).getTime());
        stamps.push(new Date(it.when).getTime());
        let decision = ['approve', 'edit', 'reject'].includes(it.decision) ? it.decision : null;
        if (!decision && (it.note || '').trim()) decision = 'question';
        if (!decision) continue;
        const known = kind === 'note' ? noteIds.includes(it.id) : kind === 'ticket' ? tickets.some((t) => t.id === it.id) : findings.some((f) => f.id === it.id);
        if (!known) { flags.push(`${key}: decision ${kind}:${it.id} matches nothing in the review; dropped`); continue; }
        doc.items[`${kind}:${it.id}`] = { kind, id: it.id, decision, note: it.note || '', edits: it.edits || {}, who: 'nader', ts, history: [] };
      }
      if (stamps.length > 1) reviewMs = Math.max(...stamps) - Math.min(...stamps);
      doc.review_ms = reviewMs;
      writeDecisions(runId, key, doc);
    }

    // the phase the old STATE.md describes
    const phase = exists(path.join(S, 'PAUSED.md')) ? 'paused' : 'complete';
    const at = events.map((e) => e.at).filter(Boolean).sort().pop() || '';
    if (!events.some((e) => e.ev === 'hub.phase')) appendLine(path.join(D, 'ledger.jsonl'), { ev: 'hub.phase', phase, at });
    report.services.push({ key, notes: notes.length, tickets: tickets.length, findings: findings.length, evidence: listDir(evDir).filter((e) => e.isFile()).length, decisions: edge ? Object.keys(readDecisionsItems(runId, key)).length : 0, phase });
  }

  if (opts.title) atomicWrite(path.join(dstRun, 'run.json'), JSON.stringify({ v: 1, title: opts.title, date: /^\d{4}-\d{2}-\d{2}/.test(runId) ? runId.slice(0, 10) : undefined }, null, 1) + '\n');
  if (opts.session) {
    const res = spawnSync(python(), ['-X', 'utf8', nj('tokens.py'), opts.session, '--run', src, ...(opts.until ? ['--until', opts.until] : []), '--json', '--out', path.join(dstRun, 'tokens.json')], { encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1' } });
    if (res.status !== 0) flags.push(`tokens.py failed: ${String(res.stderr || '').slice(0, 200)}`);
    else report.tokens = true;
  }

  // gates: tamper scan, preview check, thumbs, review-ready / review-blocked (the same script the leaders run)
  const nowEnv = { ...process.env, PYTHONUTF8: '1', NJQA_LEGACY_EVIDENCE: '1', NJQA_LEGACY_BRANCHES: '1' }; // an imported run predates the Arabic evidence names and the branch gate: forward only
  if (!nowEnv.NJQA_NOW && opts.pinNow !== false) nowEnv.NJQA_NOW = lastAts.sort().pop();
  for (const s of report.services) {
    const args = ['-X', 'utf8', nj('nj_qa.py'), 'publish', '--run', path.join(dstRun, s.key)];
    if (opts.thumbs === false) args.push('--no-thumbs');
    const res = spawnSync(python(), args, { encoding: 'utf8', env: nowEnv });
    s.publish = { code: res.status, out: String(res.stdout || '').trim().split(/\r?\n/).slice(-6) };
    if (res.status !== 0 && res.status !== 2) flags.push(`${s.key}: publish failed to run: ${String(res.stderr || '').slice(0, 200)}`);
  }
  return report;
}

function code(S, notesJson) {
  for (const e of listDir(S)) { const m = e.name.match(/^S-\d{3}$/); if (m) return m[0]; }
  const m = JSON.stringify(notesJson || '').match(/\bS-\d{3}\b/);
  return m ? m[0] : '';
}

function readDecisionsItems(runId, key) {
  const f = path.join(roots().decisions, runId, `${key}.json`);
  return readJson(f, { items: {} }).items;
}
