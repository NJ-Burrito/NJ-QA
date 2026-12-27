// Writes the crew's own files from the CLI: hub.* ledger events and walls. One whole line per append.
import path from 'node:path';
import fs from 'node:fs';
import { roots, safeId, joinInside } from './paths.mjs';
import { appendLine, nowIso, isDir, listDir } from './util.mjs';
import { AGENT_STATUSES, AGENT_TYPES } from './verdicts.mjs';
import { plainProblems, plainRefusal } from './messages.mjs';

export class InputError extends Error {
  constructor(message, code = 'bad_input') { super(message); this.code = code; }
}

export function serviceDir(run, key) {
  let d; try { d = joinInside(roots().runs, safeId(run), safeId(key)); } catch { throw new InputError(`no service ${key} in run ${run}`, 'unknown_service'); }
  if (!isDir(d)) throw new InputError(`no service ${key} in run ${run}`, 'unknown_service');
  return d;
}

export function appendEvent(run, key, ev) {
  const dir = serviceDir(run, key);
  appendLine(path.join(dir, 'ledger.jsonl'), { ...ev, at: nowIso() });
}

/** kind: headline -> hub.headline {ref, text, detail?}. The Monitor's one plain line per wake.
 *  «كتابة ما يراه نادر»: a headline that breaks the standard is REFUSED (nothing is written) with the exact rewrite rules; technical text goes in `detail`. */
export function postEvent({ run, key, kind, ref, text, detail }) {
  if (kind !== 'headline') throw new InputError('kind must be headline');
  if (typeof text !== 'string' || !text.trim()) throw new InputError('text is required');
  const unclear = plainProblems(text);
  if (unclear.length) throw new InputError(plainRefusal(unclear, 'headline'), 'unclear_text');
  appendEvent(run, key, { ev: 'hub.headline', ...(ref ? { ref } : {}), text, ...(detail ? { detail: String(detail).slice(0, 2000) } : {}) });
  return { ok: true };
}

export function setAgentStatus({ run, key, agent, status, text, type, detail }) {
  if (!agent) throw new InputError('agent is required');
  if (!AGENT_STATUSES.includes(status)) throw new InputError(`status must be one of ${AGENT_STATUSES.join(', ')}`);
  if (type && !AGENT_TYPES.includes(type)) throw new InputError(`type must be one of ${AGENT_TYPES.join(', ')}`);
  const unclear = status === 'blocked' && text ? plainProblems(text) : [];   // a blocked line becomes the owner's «error» notification: refused when unclear
  if (unclear.length) throw new InputError(plainRefusal(unclear, 'status'), 'unclear_text');
  appendEvent(run, key, { ev: 'hub.status', agent, status, text: text || '', ...(detail ? { detail: String(detail).slice(0, 2000) } : {}), ...(type ? { type } : {}) });
  return { ok: true };
}

export function addWall({ run, key, agent, where, error, evidence, tried, suspect, handoff }) {
  if (!agent || !where || !error) throw new InputError('agent, where and error are required');
  const dir = path.join(serviceDir(run, key), 'walls');
  fs.mkdirSync(dir, { recursive: true });
  const prefix = `${safeId(agent)}-`;
  const n = 1 + Math.max(0, ...listDir(dir).map((e) => e.name.startsWith(prefix) ? Number(e.name.slice(prefix.length).replace(/\.md$/, '')) || 0 : 0));
  const id = `${prefix}${n}`;
  const body = [`# Wall ${id}`, '', `**Where:** ${where}`, `**Error:** ${error}`, `**Evidence:** ${Array.isArray(evidence) && evidence.length ? evidence.map((e) => `\`${e}\``).join(', ') : 'none'}`,
    `**Tried:** ${tried || ''}`, `**Suspect:** ${suspect || ''}`, `**Handoff:** ${handoff || ''}`, `**At:** ${nowIso()}`, ''].join('\n');
  const tmp = path.join(dir, `${id}.md.${process.pid}.tmp`);
  fs.writeFileSync(tmp, body, 'utf8');
  fs.renameSync(tmp, path.join(dir, `${id}.md`));
  return { ok: true, id };
}
