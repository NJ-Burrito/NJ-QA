import { readFileSync } from 'node:fs';
// Enumerations of the data contract (docs/ARCHITECTURE.md section 3). mcp/test/contract.test.mjs checks VERDICTS against
// VERDICTS in skills/nj-qa/scripts/nj_qa.py and against the keys of hub/js/core/verdicts.js. The display map (emoji, words,
// colours) lives only in the hub.
export const VERDICTS = ['fixed', 'not-fixed', 'too-new', 'not-delivered', 'blocked', 'dropped', 'no-system-change', 'cannot-test', 'pass', 'fail', 'not-run'];   // the last three: NJ-QA 2 generic presets
export const NEEDS_EVIDENCE = ['fixed', 'not-fixed', 'too-new', 'pass', 'fail'];
export const CRITERION_RESULTS = ['pass', 'fail', 'blocked', 'n/a'];
export const SERVICE_STATES = ['intake', 'planning', 'preflight', 'testing', 'reviewing', 'paused', 'complete', 'partial'];
export const AGENT_TYPES = ['director', 'leader', 'tester', 'fast', 'scavenger', 'harvester', 'monitor', 'other', 'judge', 'scribe', 'regression', 'data', 'security', 'automator', 'maintainer'];   // Adil, Katib, Hafiz, Amin, Awn, then Sani
/** Every role a crew member runs under: skills/nj-qa/crew-roles.json, the one list Python reads too (code, so beside this file, not under NJQA_HOME). */
const ROLES_FILE = JSON.parse(readFileSync(new URL('../../skills/nj-qa/crew-roles.json', import.meta.url), 'utf8'));
export const CREW_ROLES = Object.freeze([...ROLES_FILE.crew]);
/** Crew roles that may still read the owner-only credential sets. */
export const SECRET_READERS = Object.freeze([...ROLES_FILE.secret_readers]);
export const AGENT_STATUSES = ['working', 'sleeping', 'walled', 'reported', 'done', 'timeout', 'blocked'];
export const MODELS = { director: 'opus', leader: 'opus', tester: 'sonnet', fast: 'sonnet', scavenger: 'haiku', harvester: 'haiku', monitor: 'haiku', other: 'sonnet', judge: 'sonnet', scribe: 'sonnet', regression: 'sonnet', data: 'haiku', security: 'sonnet', automator: 'sonnet', maintainer: 'sonnet' };
export const DECISIONS = ['approve', 'edit', 'reject', 'question'];
export const DECISION_KINDS = ['note', 'finding', 'ticket'];
export const NEEDS_NOTE = ['edit', 'reject', 'question'];
export const WALL_STATES = ['open', 'corrected', 'blocked', 'system-defect'];
export const GUARD_KEYS = ['preflight', 'preview_check', 'tamper', 'budget'];
export const BUDGET_K = 3000;   // the built-in per-ticket budget (mcp/lib/userdata.mjs BUDGET_BUILTIN, skills/nj-qa/scripts/budget.py): warn 3.0M, stop 4.0M
export const STOP_K = 4000;

/** The groups of the Review tab (10.2): which verdicts need the owner's decision, which are for information, which wait on others. */
export const DECIDE_VERDICTS = ['fixed', 'not-fixed', 'too-new', 'pass', 'fail'];
export const INFO_VERDICTS = ['not-delivered', 'dropped', 'no-system-change', 'not-run'];
export const WAITING_VERDICTS = ['blocked', 'cannot-test'];
/** Why a blocked / cannot-test note is blocked (Note.block_cause, contract 3.3); written by the leader, read by History. */
export const BLOCK_CAUSES = ['data', 'system', 'tool'];
