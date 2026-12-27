// NJ-QA 2 (E8, S8.2): "file it" follows the work's preset. jira-bug -> the 1.0 bugs-approved JSON (filed by the director's Jira tools);
// markdown-issue -> one .md per approved/edited defect plus an index, for any local project; report -> one .md report of the whole work
// (verdict per item, approved findings), for exploratory presets and ideas. Everything stays local; nothing is sent anywhere.
import fs from 'node:fs';
import path from 'node:path';
import { atomicWrite } from './util.mjs';

const md = (s) => String(s ?? '').replace(/\r\n/g, '\n').trim();
const list = (a) => (Array.isArray(a) ? a : md(a) ? [a] : []).map((x, i) => `${i + 1}. ${md(typeof x === 'string' ? x : x.text || JSON.stringify(x))}`).join('\n');
const slug = (s) => md(s).replace(/[\\/:*?"<>|\r\n]+/g, ' ').replace(/\s+/g, '-').slice(0, 80) || 'issue';

function issueMarkdown(t, work = {}) {
  const lines = [`# ${md(t.summary) || t.id}`, '',
    `**${work.name || work.key || ''}** · ${[work.type, ...(work.platforms || [])].filter(Boolean).join(' · ')}`, '',
    '## Problem', md(t.problem) || '-', '',
    '## Steps', list(t.steps) || '-', '',
    '## Expected', md(t.expected) || '-', '',
    '## Actual', md(t.actual) || '-', ''];
  if ((t.images || []).length) lines.push('## Evidence', ...(t.images || []).map((im) => `- ${typeof im === 'string' ? im : im.file || im.path || im.name}`), '');
  if (md(t.decision_note)) lines.push('## Reviewer note', md(t.decision_note), '');
  return lines.join('\n');
}

function reportMarkdown(review, work = {}, decisions = { items: {} }) {
  const notes = review?.notes || [];
  const count = notes.reduce((m, n) => ({ ...m, [n.verdict]: (m[n.verdict] || 0) + 1 }), {});
  const kept = (review?.findings || []).filter((f) => ['approve', 'edit'].includes(decisions.items?.[`finding:${f.id}`]?.decision));
  return [`# ${work.name || review?.service?.name_ar || work.key}`, '',
    `${[work.type, ...(work.platforms || [])].filter(Boolean).join(' · ')}`, '',
    '## Result', ...Object.entries(count).map(([v, n]) => `- ${v}: ${n}`), '',
    '## Items', ...notes.map((n) => `- **${n.verdict}** · ${md(n.title || n.id)}${md(n.headline) ? ` — ${md(n.headline)}` : ''}`), '',
    '## Findings kept', ...(kept.length ? kept.map((f) => `- ${md(f.title || f.summary || f.id)}`) : ['-']), ''].join('\n');
}

/** Write the preset's filing output under dir; returns { path, files[] }. tickets = approved/edited drafts with edits applied. */
export function writeFiling({ fileAs, dir, base, review, work, decisions, tickets }) {
  if (fileAs === 'markdown-issue') {
    const folder = path.join(dir, `${base}-issues`);
    fs.mkdirSync(folder, { recursive: true });
    const files = tickets.map((t, i) => { const f = path.join(folder, `${String(i + 1).padStart(2, '0')}-${slug(t.summary || t.id)}.md`); atomicWrite(f, issueMarkdown(t, work) + '\n'); return f; });
    const index = path.join(folder, 'README.md');
    atomicWrite(index, [`# Issues: ${work.name || work.key}`, '', ...files.map((f) => `- [${path.basename(f, '.md')}](${encodeURI(path.basename(f))})`), ''].join('\n'));
    return { path: index, files: [index, ...files] };
  }
  const f = path.join(dir, `${base}-report.md`);
  fs.mkdirSync(dir, { recursive: true });
  atomicWrite(f, reportMarkdown(review, work, decisions) + '\n');
  return { path: f, files: [f] };
}
