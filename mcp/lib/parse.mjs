// Readers for the files the crew writes by hand (walls, needs-nader, tracker-live, lessons). Tolerant: a malformed file
// gives a thinner object, never an exception.
import path from 'node:path';
import fs from 'node:fs';
import { listDir, readText, readJsonl, walk, isoOfMs, mtimeMs } from './util.mjs';
import { plainProblems, splitDetail, UNCLEAR_MARK } from './messages.mjs';

const WALL_LABELS = ['Where', 'Error', 'Evidence', 'Tried', 'Suspect', 'Handoff'];
const LABEL_RE = new RegExp(`^\\s*(?:#{1,6}\\s*)?(?:\\*\\*)?(${WALL_LABELS.join('|')}|At)(?:\\*\\*)?\\s*:?\\s*(?:\\*\\*)?\\s*(.*)$`, 'i');

/** walls/<agent>-<n>.md -> Wall (docs/ARCHITECTURE.md 3.6). State comes from the ledger's wall-close, not from here. */
export function parseWall(file, service) {
  const stem = path.basename(file, '.md');
  const m = stem.match(/^(.*)-(\d+)$/);
  const text = readText(file, '');
  const sections = {};
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    const lm = line.match(LABEL_RE);
    if (lm && (line.includes(':') || /^\s*#/.test(line)) && (lm[1].toLowerCase() !== 'at' || /^\s*\*\*At\b/i.test(line))) {
      cur = lm[1][0].toUpperCase() + lm[1].slice(1).toLowerCase();
      sections[cur] = lm[2] ? [lm[2]] : [];
    } else if (cur) sections[cur].push(line);
  }
  const body = (k) => (sections[k] || []).join('\n').trim();
  const evidenceText = body('Evidence');
  const evidence = /^(none|-|—|n\/a)\b/i.test(evidenceText) ? [] : [...evidenceText.matchAll(/`([^`]+)`|((?:[\p{L}\p{M}\p{N}_.-]+\/)+[\p{L}\p{M}\p{N}_.-]+\.(?:png|jpg|jpeg|webp|mp4|webm|pdf|md|json|txt|ts))/gu)].map((x) => x[1] || x[2]);
  return {
    id: stem, service, agent: m ? m[1] : stem, n: m ? Number(m[2]) : 1,
    where: body('Where'), error: body('Error'), evidence: [...new Set(evidence)],
    tried: body('Tried'), suspect: body('Suspect'), handoff: body('Handoff'),
    state: 'open', at: body('At') || isoOfMs(mtimeMs(file)),
  };
}

// a need answered twice is saved as needs-nader-<topic>.answered-2.md (and a hub close adds .answered): every trailing
// .answered/.answer/.stale with an optional -N counts, so such a file is never shown again as a new open need («اختر نوع الاختبار» came back)
const NEED_RE = /^needs-nader-(.+?)((?:\.(?:answered|answer|stale)(?:-\d+)?)*)\.md$/;
const suffixOf = (s) => (!s ? '' : /\.stale/.test(s) ? 'stale' : /\.answered/.test(s) ? 'answered' : 'answer');

function needKind(topic) {
  const t = topic.toLowerCase();
  if (t.startsWith('otp')) return 'otp';
  if (/(data|account|licen[cs]e|credential|external)/.test(t)) return 'data';
  if (/question|ask|decide|mode/.test(t)) return 'question';   // needs-nader-mode.md: the test mode after the harvest
  return 'other';
}

/** All needs-nader-<topic>(.answered|.answer).md under dir -> Need[]. A .stale.md is ignored. */
export function parseNeeds(dir, service, opts = {}) {
  const byKey = new Map();
  // needs are written in the service folder and under reports/ only; walking the rest (43,000 folders of test evidence) kept the bridge busy for a minute
  const files = listDir(dir).filter((e) => !e.isDirectory()).map((e) => e.name).sort();
  for (const rel of opts.rootOnly ? files : [...files, ...walk(dir, 'reports')]) {
    const m = path.basename(rel).match(NEED_RE);
    if (!m) continue;
    const [, topic, sfx] = m;
    const suffix = suffixOf(sfx);
    if (suffix === 'stale') continue;
    const folder = path.posix.dirname(rel);
    const key = `${folder}/${topic}`;
    const e = byKey.get(key) || { rel: folder, topic };
    const file = path.join(dir, rel);
    if (!suffix) { e.file = file; e.text = readText(file, ''); }
    else if (suffix === 'answered') { e.answeredFile = file; }
    else { e.answerFile = file; }
    byKey.set(key, e);
  }
  const out = [];
  for (const [, e] of [...byKey].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const src = e.file || e.answeredFile || e.answerFile;
    const raw = e.text ?? readText(src, '');
    const { plain, detail: det } = splitDetail(raw);   // «التفاصيل التقنية:» and what follows is technical text: shown collapsed, never as the headline
    const lines = (r) => r.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);   // <!-- … -->: a line for the director, not for the owner
    const text = lines(plain);
    const tidy = (ls) => ls.filter((l) => !/^\*\*(At|Where|Window)\b/i.test(l)).join(' ').replace(/[*#`]/g, '').slice(0, 600);
    let clean = tidy(text);
    const whereLine = text.map((l) => l.match(/^\*{0,2}(?:Window|Where)\*{0,2}\s*:\s*\*{0,2}\s*(.+)$/i)).find(Boolean);
    const atLine = text.map((l) => l.match(/^\*{0,2}At\*{0,2}\s*:\s*\*{0,2}\s*(\S+)/i)).find(Boolean);
    const agent = e.rel.startsWith('reports/') ? e.rel.split('/')[1] : '';
    const answered = !!(e.answeredFile || e.answerFile);
    // «كتابة ما يراه نادر»: an open need that breaks the standard is still shown at once (an OTP never waits), marked, and the watcher asks for a rewrite
    const unclear = !answered && e.file ? plainProblems(raw, { need: true }) : [];
    // an already-stored need that fails the lint still shows (an OTP never waits): the hub swaps in an Arabic headline and keeps this text collapsed
    const detail = unclear.length ? tidy(lines(raw)) : det ? tidy(lines(det)) : '';
    if (unclear.length) clean = UNCLEAR_MARK + clean;
    const answerText = e.answerFile ? readText(e.answerFile, '').trim() : e.answeredFile ? readText(e.answeredFile, '').trim().slice(0, 600) : undefined;
    out.push({
      id: `${service ? service + '/' : ''}${e.rel === '.' ? '' : e.rel + '/'}${e.topic}`,
      service: service || undefined, topic: e.topic, kind: needKind(e.topic), text: clean,
      where: whereLine ? whereLine[1].trim() : agent ? `AGENT: ${agent}` : undefined,
      at: atLine ? atLine[1] : isoOfMs(mtimeMs(src)),
      state: answered ? 'answered' : 'open', ...(answered ? { answer: answerText } : {}), ...(unclear.length ? { unclear } : {}), ...(detail ? { detail } : {}),
    });
  }
  return out;
}

/** tracker-live.md rows -> unique serials, the last row of each wins. A request serial is 11 or 12 digits on one project (S-094 files
 *  100000000001), 5 on one project (67684). Rows may be markdown table rows (leading «|»); a header row naming its columns (serial, route, type/combination,
 *  desk) decides which cell is which, else the order `serial | route | combination | desk`. */
export function parseTracker(file) {
  const rows = new Map();
  let col = { route: 1, combination: 2, desk: 3 };
  for (const line of readText(file, '').split(/\r?\n/)) {
    const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    if (cells.length < 2) continue;
    if (/^serial$/i.test(cells[0])) {
      const at = (re, d) => { const i = cells.findIndex((c) => re.test(c)); return i > 0 ? i : d; };
      col = { route: at(/route/i, 1), combination: at(/combination|type|نوع/i, 2), desk: at(/desk|مكتب/i, 3) };
      continue;
    }
    if (!/^\d{5,12}$/.test(cells[0])) continue;   // its request numbers are 5 digits (67684); one project's 11-12
    const route = (cells[col.route] || '').split(/[\s(:]/)[0];
    rows.set(cells[0], { serial: cells[0], route, combination: cells[col.combination] || '', desk: cells[col.desk] || '' });
  }
  return [...rows.values()];
}

/** lessons.jsonl lines; {repeat_of} lines count a REPEAT against their rule. */
export function parseLessons(files, service) {
  const byRule = new Map();
  const order = [];
  for (const f of files) {
    for (const e of readJsonl(f)) {
      if (typeof e.rule !== 'string') continue;
      if (e.repeat_of) { const l = byRule.get(e.rule); if (l) l.repeats += 1; continue; }
      if (!byRule.has(e.rule)) {
        byRule.set(e.rule, { rule: e.rule, cause: e.cause || 'tooling', evidence: e.evidence || undefined, service: e.service || service, at: e.at || '', repeats: 0 });
        order.push(e.rule);
      }
    }
  }
  return order.map((r) => byRule.get(r));
}

export function reportsOf(dir) {
  const out = [];
  const base = path.join(dir, 'reports');
  let names = [];
  try { names = fs.readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort(); } catch { /* none */ }
  for (const n of names) {
    const f = path.join(base, n, 'report.json');
    let rep = null;
    try { rep = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* none */ }
    if (rep && typeof rep === 'object') out.push({ agent: n, report: rep, file: f });
  }
  return out;
}
