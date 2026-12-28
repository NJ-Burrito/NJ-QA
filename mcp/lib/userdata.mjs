// The user's own files in DATA that the hub edits: profile.json and settings.local.json. The hub's Profile and Settings tabs save through
// the bridge into these functions' file layer (mcp/lib/folders.mjs), and the MCP tools set_profile / get_settings / set_settings call the same
// ones, so a change made by either is the same bytes on disk. Writes are atomic; every document carries `v` and `updated`
// (newest `updated` wins when the hub's browser copy and the file disagree).
import { fsRead, fsWrite, fsUpdateJson } from './folders.mjs';
import { nowIso } from './util.mjs';
import { NjqaError } from './messages.mjs';
import { safeId } from './paths.mjs';
import { DATA_FILE } from './data-files.mjs';

const PROFILE = DATA_FILE.profile, SETTINGS = DATA_FILE.settings;
const clip = (s, n) => String(s ?? '').trim().slice(0, n);

export function readProfile() {
  const { text } = fsRead({ rel: PROFILE });
  try { const j = JSON.parse(text); return j && typeof j === 'object' ? j : null; } catch { return null; }
}

/** { name_ar, name_en, photo? } -> the saved document. photo: a data URL (image/webp|png|jpeg, <= 400 KB), '' to remove, undefined to keep. */
export function saveProfile(p = {}) {
  const prev = readProfile() || {};
  const doc = { v: 1, name_ar: clip(p.name_ar ?? prev.name_ar, 60), name_en: clip(p.name_en ?? prev.name_en, 60), updated: nowIso() };
  if (!doc.name_ar && !doc.name_en) throw new NjqaError('bad_path', { detail: 'a name in Arabic or English is needed' });
  const photo = p.photo === undefined ? prev.photo : p.photo;
  if (photo) {
    if (typeof photo !== 'string' || !/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(photo) || photo.length > 400 * 1024) throw new NjqaError('bad_path', { detail: 'photo must be a webp, png or jpeg data URL under 400 KB' });
    doc.photo = photo;
  }
  fsWrite({ rel: PROFILE, text: JSON.stringify(doc, null, 2) + '\n' });
  return doc;
}

// ------------------------------------------------------------------ settings.local.json
export const LANGS = ['ar', 'en'], THEMES = ['light', 'dark', 'system'];
const hhmm = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export function readSettings() {
  const { text } = fsRead({ rel: SETTINGS });
  let o = {}; try { o = text ? JSON.parse(text) : {}; } catch { o = {}; }
  return o && typeof o === 'object' ? o : {};
}

/** Settings as the tools show them: language, theme, notifications switch, browser choice and the sound block (sound.js DEFAULTS where unset). */
export function getSettings() {
  const o = readSettings(), s = o.sound && typeof o.sound === 'object' ? o.sound : {};
  return {
    lang: LANGS.includes(o.lang) ? o.lang : 'ar', theme: THEMES.includes(o.theme) ? o.theme : 'system', notify: o.notify !== false, tray: o.tray !== false, updates: o.updates !== false,
    browser: typeof o.browser === 'string' ? o.browser : null,
    sound: {
      on: s.on !== false, volume: Number.isFinite(+s.volume) && s.volume !== '' && s.volume != null ? Math.max(0, Math.min(100, Math.round(+s.volume))) : 100,
      types: s.types && typeof s.types === 'object' ? s.types : {}, dnd: s.dnd !== false,
      quiet: { on: !!s.quiet?.on, from: hhmm(s.quiet?.from) ? s.quiet.from : '22:00', to: hhmm(s.quiet?.to) ? s.quiet.to : '07:00' },
      crew: { on: s.crew?.on !== false, replace: s.crew?.replace !== false, members: s.crew?.members && typeof s.crew.members === 'object' ? s.crew.members : {} },
    },
    inbox: { source: o.inbox?.source === 'off' ? 'off' : 'outlook_classic', jira_sender: String(o.inbox?.jira_sender || ''), me: String(o.inbox?.me || '') },
    updated: typeof o.updated === 'string' ? o.updated : null,
  };
}

/** patch: { lang?, theme?, notify?, browser?, sound?: { on?, volume?, dnd?, types?, quiet?, crew? } } — only what is given changes; anything else in the file stays. */
export function setSettings(patch = {}) {
  const bad = (d) => { throw new NjqaError('bad_path', { detail: d }); };
  if (patch.lang !== undefined && !LANGS.includes(patch.lang)) bad('lang must be ar or en');
  if (patch.theme !== undefined && !THEMES.includes(patch.theme)) bad('theme must be light, dark or system');
  if (patch.notify !== undefined && typeof patch.notify !== 'boolean') bad('notify must be true or false');
  if (patch.tray !== undefined && typeof patch.tray !== 'boolean') bad('tray must be true or false');
  if (patch.updates !== undefined && typeof patch.updates !== 'boolean') bad('updates must be true or false');
  if (patch.browser !== undefined && !/^[a-z][a-z0-9_-]{0,30}$/.test(String(patch.browser))) bad('browser must be a browser id like chrome');
  const sp = patch.sound;
  if (sp !== undefined) {
    if (!sp || typeof sp !== 'object') bad('sound must be an object');
    if (sp.volume !== undefined && !(Number.isFinite(+sp.volume) && +sp.volume >= 0 && +sp.volume <= 100)) bad('sound.volume is 0 to 100');
    if (sp.quiet?.from !== undefined && !hhmm(sp.quiet.from)) bad('sound.quiet.from is HH:MM');
    if (sp.quiet?.to !== undefined && !hhmm(sp.quiet.to)) bad('sound.quiet.to is HH:MM');
  }
  const ib = patch.inbox;
  if (ib !== undefined) {
    if (!ib || typeof ib !== 'object') bad('inbox must be an object');
    if (ib.source !== undefined && !['outlook_classic', 'off'].includes(ib.source)) bad('inbox.source is outlook_classic or off');
    if (ib.jira_sender && !/^[^@\s'"]+@[^@\s'"]+$/.test(ib.jira_sender)) bad('inbox.jira_sender is an email address');
  }
  const stamp = nowIso();
  fsUpdateJson({ rel: SETTINGS }, (o) => {
    o.v = 1;
    if (ib) { o.inbox = { ...o.inbox }; for (const k of ['source', 'jira_sender', 'me']) if (ib[k] !== undefined) o.inbox[k] = clip(ib[k], 120); }
    for (const k of ['lang', 'theme', 'notify', 'tray', 'updates']) if (patch[k] !== undefined) o[k] = patch[k];
    if (patch.browser !== undefined) o.browser = String(patch.browser);
    if (sp) {
      const s = (o.sound && typeof o.sound === 'object') ? o.sound : {};
      if (sp.on !== undefined) s.on = !!sp.on;
      if (sp.volume !== undefined) s.volume = Math.round(+sp.volume);
      if (sp.dnd !== undefined) s.dnd = !!sp.dnd;
      if (sp.types) { s.types = { ...(s.types || {}) }; for (const [k, v] of Object.entries(sp.types)) if (/^[a-z][a-z0-9_-]{0,30}$/.test(k)) s.types[k] = !!v; }
      if (sp.quiet) s.quiet = { on: !!(sp.quiet.on ?? s.quiet?.on), from: sp.quiet.from ?? s.quiet?.from ?? '22:00', to: sp.quiet.to ?? s.quiet?.to ?? '07:00' };
      if (sp.crew) {
        const c = s.crew && typeof s.crew === 'object' ? s.crew : {};
        s.crew = { on: sp.crew.on !== undefined ? !!sp.crew.on : c.on !== false, replace: sp.crew.replace !== undefined ? !!sp.crew.replace : c.replace !== false, members: { ...(c.members || {}) } };
        if (sp.crew.members) for (const [k, v] of Object.entries(sp.crew.members)) if (/^[a-z][a-z0-9_-]{0,30}$/.test(k)) s.crew.members[k] = !!v;
      }
      s.updated = stamp; o.sound = s;
    }
    o.updated = stamp;
    return o;
  });
  return getSettings();
}


// ------------------------------------------------------------------ the token budget (docs/BUDGET-CONTRACT.md)
// settings.local.json  budget: { default: {warn_k, stop_k}, per_task: { <work or ticket id>: {warn_k, stop_k} } }, in thousands of fresh tokens per service.
// skills/nj-qa/scripts/budget.py reads the same block (per task, else default, else the built-in 3000/4000): keep the two in step.
export const BUDGET_BUILTIN = Object.freeze({ warn_k: 3000, stop_k: 4000 });   // per ticket, 4M by default; warn at 75% of the limit
const BUDGET_LIMITS = Object.freeze({ stop_min: 100, stop_max: 20000 });
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** null when {warn_k, stop_k} is a valid pair, else the reason: integers, warn below stop, stop 100..20000 (thousands). */
function budgetPairProblem(p) {
  if (!p || typeof p !== 'object') return 'give warn_k and stop_k';
  const { warn_k: w, stop_k: s } = p;
  if (!Number.isInteger(w) || !Number.isInteger(s)) return 'warn_k and stop_k must be whole numbers (thousands of tokens)';
  if (s < BUDGET_LIMITS.stop_min || s > BUDGET_LIMITS.stop_max) return `stop_k must be ${BUDGET_LIMITS.stop_min} to ${BUDGET_LIMITS.stop_max}`;
  if (w < 1 || w >= s) return 'warn_k must be at least 1 and below stop_k';
  return null;
}
function budgetPair(p) {
  const why = budgetPairProblem(p);
  if (why) throw new NjqaError('bad_path', { detail: why });
  return { warn_k: p.warn_k, stop_k: p.stop_k };
}
/** A work or ticket id through safeId (a bad one throws bad_path); the names an object would treat as its own are refused too. */
function budgetId(id) {
  const s = safeId(id);
  if (BAD_KEYS.has(s)) throw new NjqaError('bad_path', { detail: 'invalid id' });
  return s;
}
const pairOf = (p) => (p && budgetPairProblem(p) === null ? { warn_k: p.warn_k, stop_k: p.stop_k } : null);   // a hand-edited bad entry is ignored, never half-used
function readBudget() {
  const b = readSettings().budget, per = b && typeof b === 'object' && b.per_task && typeof b.per_task === 'object' ? b.per_task : {};
  const tasks = {};
  for (const k of Object.keys(per)) { const p = pairOf(per[k]); if (p && !BAD_KEYS.has(k)) tasks[k] = p; }
  return { default: pairOf(b && typeof b === 'object' ? b.default : null), per_task: tasks };
}

/** { builtin, default: {warn_k, stop_k, source}, per_task, limits, updated }: what the Settings page shows. */
export function getBudget() {
  const b = readBudget(), upd = readSettings().budget?.updated;
  return { unit: 'thousand fresh tokens per service', builtin: { ...BUDGET_BUILTIN }, default: b.default ? { ...b.default, source: 'settings' } : { ...BUDGET_BUILTIN, source: 'built-in' },
    per_task: b.per_task, limits: { ...BUDGET_LIMITS }, updated: typeof upd === 'string' ? upd : null };
}
/** The budget one work runs under: its own, else the default, else the built-in. */
export function effectiveBudget(id) {
  const b = readBudget();
  let key = null; try { key = budgetId(id); } catch { /* no such id: the default applies */ }
  if (key && b.per_task[key]) return { ...b.per_task[key], source: 'task' };
  return b.default ? { ...b.default, source: 'default' } : { ...BUDGET_BUILTIN, source: 'built-in' };
}
function writeBudget(fn) {
  const stamp = nowIso();
  fsUpdateJson({ rel: SETTINGS }, (o) => {
    o.v = 1;
    const b = o.budget && typeof o.budget === 'object' ? o.budget : {};
    b.per_task = b.per_task && typeof b.per_task === 'object' ? b.per_task : {};
    fn(b); b.updated = stamp; o.budget = b; o.updated = stamp;
    return o;
  });
  return getBudget();
}
export function setBudgetDefault(a = {}) { const n = budgetPair(a); return writeBudget((b) => { b.default = n; }); }
/** The Settings card's one number: the per-ticket limit in millions (0.5 steps, 0.5 to 20). Saved as the default {warn_k: 75% of it, stop_k: it}. */
export function setBudgetLimit(a = {}) {
  const m = a.limit_m;
  if (typeof m !== 'number' || !Number.isFinite(m) || m < 0.5 || m > BUDGET_LIMITS.stop_max / 1000 || Math.round(m * 2) !== m * 2) throw new NjqaError('bad_path', { detail: 'limit_m must be 0.5 to 20 in steps of 0.5 (millions of fresh tokens per ticket)' });
  return setBudgetDefault({ warn_k: Math.floor(m * 750), stop_k: m * 1000 });
}
