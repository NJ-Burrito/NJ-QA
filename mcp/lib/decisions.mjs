// Decisions (docs/ARCHITECTURE.md 3.8): DATA/decisions/<run>/<KEY>.json. Read-merge-write, last writer wins per item by ts.
import path from 'node:path';
import { roots, safeId } from './paths.mjs';
import { readJson, atomicWrite, nowIso } from './util.mjs';
import { DECISIONS, DECISION_KINDS, NEEDS_NOTE } from './verdicts.mjs';

const decisionsFile = (run, key) => path.join(roots().decisions, safeId(run), `${safeId(key)}.json`);

export function readDecisions(run, key) {
  const d = readJson(decisionsFile(run, key), null);
  if (!d || typeof d !== 'object' || typeof d.items !== 'object') return null;
  return d;
}

export const itemKey = (kind, id) => `${kind}:${id}`;

export class DecisionError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/**
 * Apply one decision write. input = { kind, id, decision?, note?, edits?, answer?, who? }.
 * Rules (section 4): edit/reject/question need a note; `answer` is only for an item whose decision is question;
 * the item must exist in `known` (the ids of the service's review) when that list is given.
 */
export function applyDecision(existing, run, key, input, known) {
  const { kind, id } = input;
  if (!DECISION_KINDS.includes(kind)) throw new DecisionError('bad_kind', `kind must be one of ${DECISION_KINDS.join(', ')}`);
  if (typeof id !== 'string' || !id) throw new DecisionError('bad_id', 'id is required');
  if (known && !known[kind]?.has(id)) throw new DecisionError('unknown_item', `no ${kind} ${id} in the review of ${key}`);
  const ts = nowIso();
  const who = input.who || 'mcp';
  const doc = existing || { v: 1, run, service: key, review_ms: 0, items: {} };
  const k = itemKey(kind, id);
  const prev = doc.items[k] || { kind, id, decision: null, note: '', edits: {}, who, ts, history: [] };
  const hasDecision = Object.prototype.hasOwnProperty.call(input, 'decision');
  if (input.answer !== undefined) {
    if (hasDecision && input.decision !== 'question') throw new DecisionError('answer_not_question', 'answer goes only with a question');
    if (prev.decision !== 'question') throw new DecisionError('answer_not_question', `${k} is not a question item; an answer is refused`);
    if (typeof input.answer !== 'string' || !input.answer.trim()) throw new DecisionError('bad_answer', 'answer must be non-empty text');
    prev.answer = { text: input.answer, who, ts };
    prev.ts = ts;
    doc.items[k] = prev;
    return { doc, ts };
  }
  if (!hasDecision) throw new DecisionError('bad_input', 'decision (or answer) is required');
  const decision = input.decision;
  if (decision !== null && !DECISIONS.includes(decision)) throw new DecisionError('bad_decision', `decision must be one of ${DECISIONS.join(', ')} or null`);
  const note = typeof input.note === 'string' ? input.note : '';
  if (NEEDS_NOTE.includes(decision) && !note.trim()) throw new DecisionError('note_required', `${decision} needs a note`);
  const history = [...(prev.history || []), { decision: prev.decision, note: prev.note, who: prev.who, ts: prev.ts }].filter((h) => h.decision || h.note).slice(-20);
  doc.items[k] = {
    kind, id, decision, note: decision === 'approve' ? note : note, edits: input.edits && typeof input.edits === 'object' ? input.edits : {},
    ...(decision === 'question' && prev.decision === 'question' && prev.answer && prev.note === note ? { answer: prev.answer } : {}),
    who, ts, history,
  };
  return { doc, ts };
}

export function writeDecisions(run, key, doc) {
  atomicWrite(decisionsFile(run, key), JSON.stringify(doc, null, 1) + '\n');
}

/** An item the hub counts as decided: a decision other than question, or a question that is still open does not count. */
export const isDecided = (d) => !!d && ['approve', 'edit', 'reject'].includes(d.decision);
export const isOpenQuestion = (d) => !!d && d.decision === 'question' && !d.answer;
