// Credentials: shipped defaults overlaid by the user's own file, and the redaction every outgoing string passes through.
// Schema v2: each group holds an ordered list of accounts (the rules live in ./creds-model.js, shared with the hub).
// Same answers as skills/nj-qa/scripts/creds.py; test/redact.test.mjs and test/creds-accounts.test.mjs compare both.
import path from 'node:path';
import { roots } from './paths.mjs';
import { DATA_FILE } from './data-files.mjs';
import { readJson, nowIso } from './util.mjs';
import { fsWrite } from './folders.mjs';
import { unprotectDeep, protectFile, migrateFile, plaintextCount, localFile, available as dpapiAvailable } from './dpapi.mjs';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.join(here, 'creds-schema.json');
export const schema = () => JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
export const model = (() => { const m = { exports: {} }; new Function('module', 'exports', fs.readFileSync(path.join(here, 'creds-model.js'), 'utf8'))(m, m.exports); return m.exports; })();

function keysOf(s = schema()) {
  const o = {};
  for (const g of s.groups) o[g.id] = s.fields.filter((f) => f.group === g.id).map((f) => f.key);
  return o;
}
const secretOf = (s = schema()) => Object.fromEntries(s.fields.filter((f) => f.secret).map((f) => [`${f.group}.${f.key}`, true]));

/** The credentials files as the readers see them: the shipped defaults and the user's local.json with its secrets opened. */
export function files() {
  const r = roots();
  return {
    defaults: process.env.NJQA_NO_DEFAULT_CREDS ? {} : readJson(path.join(r.home, 'defaults', 'credentials', 'defaults.json'), {}) || {},
    local: unprotectDeep(readJson(path.join(r.data, DATA_FILE.credentials), {}) || {}),   // F-09: secret fields are DPAPI-protected at rest (dpapi.mjs)
  };
}

/** The projects the credentials know: one project (the shipped defaults) first, then the user's own, in their order. */
export const projectList = () => model.projects(files().local);
/** Inside a run (NJQA_SERVICE_DIR, or NJQA_RUN + NJQA_KEY) the work's own project as [id, name] (work.json, projects/<id>/project.json);
 *  [] outside a run and for a 1.0 folder (no work.json = one project). Same rule as creds.py _run_project. */
function runProject() {
  const e = process.env, data = roots().data;
  const dir = e.NJQA_SERVICE_DIR || (e.NJQA_RUN && e.NJQA_KEY ? path.resolve(data, 'runs', e.NJQA_RUN, e.NJQA_KEY) : '');
  const pid = dir ? String((readJson(path.join(dir, 'work.json'), null) || {}).project || '').trim() : '';
  if (!pid) return [];
  const name = /^[\w.-]+$/.test(pid) ? String((readJson(path.join(data, 'projects', pid, 'project.json'), null) || {}).name || '').trim() : '';
  return [pid, name];
}
/** The project `sel` names (id or name), else NJQA_PROJECT, else the project of the run this process belongs to, else DEMO;
 *  null when the named or run project is not a credentials project (no accounts, never one project's by mistake). */
export function projectOf(sel) {
  const list = projectList(), s = String(sel ?? '').trim() || String(process.env.NJQA_PROJECT || '').trim();
  if (s) return model.pickProject(list, s);
  const names = runProject().filter(Boolean).map((n) => (n.toLowerCase() === `p-${model.MAIN}` ? model.MAIN : n));   // the 1.0 tree's id of one project
  if (!names.length) return list[0];
  for (const n of names) { const p = model.pickProject(list, n); if (p) return p; }
  return null;
}
const pidOf = (project) => { const p = projectOf(project); return p ? p.id : null; };

/** {defaults, local} of one project: each {group: {accounts, removed}}; a v1 file is read as one account per group.
 *  An unknown project has no accounts at all (never one project's by mistake). */
export function layers(project) {
  const K = keysOf(), f = files(), pid = pidOf(project);
  if (!pid) return { defaults: model.normalize({ v: 2, groups: {} }, K, true), local: {} };
  const pf = model.projectFiles(f.defaults, f.local, pid);
  return { defaults: model.normalize(pf.defaults, K, true), local: model.normalize(pf.local, K, false) };
}

/** {group: [account]} in the user's order; account = {id, title, fields, enabled, source}. */
export function allAccounts(project) {
  const { defaults, local } = layers(project);
  return model.mergeAll(defaults, local, keysOf());
}
const strip = (a) => a && { id: a.id, title: a.title, fields: { ...a.fields }, enabled: a.enabled, source: a.source };
export const accounts = (group, project) => (allAccounts(project)[group] || []).map(strip);
/** The first enabled account of the group, or null. */
export const primary = (group, project) => strip(model.primary(allAccounts(project)[group] || []));
const selOf = (group) => process.env[`NJQA_ACCOUNT_${group.toUpperCase()}`];
/** The account scripts sign in with: NJQA_ACCOUNT_<GROUP> (position, id or title) if set, else the primary. */
export const active = (group, project) => strip(model.active(allAccounts(project)[group] || [], selOf(group)));

/** v1 compat: group.key -> the value of the group's active account (the primary unless NJQA_ACCOUNT_<GROUP> says otherwise). */
export function effective(project) {
  const all = allAccounts(project), out = {};
  for (const f of schema().fields) { const a = model.active(all[f.group] || [], selOf(f.group)); out[`${f.group}.${f.key}`] = a ? a.fields[f.key] : ''; }
  return out;
}

export function get(group, key, fallback = '', project) {
  return effective(project)[`${group}.${key}`] || fallback;
}

/** Names and state only, for the active account: 'set' (the user's own), 'default', 'missing'. Never a value. */
export function status(project) {
  const all = allAccounts(project);
  return schema().fields.map((f) => {
    const name = `${f.group}.${f.key}`, a = model.active(all[f.group] || [], selOf(f.group));
    const v = a ? a.fields[f.key] : '', d = a && a.base ? a.base.fields[f.key] : '';
    return { name, secret: f.secret, state: !v ? 'missing' : v === d ? 'default' : 'set' };
  });
}

/** MCP get_credentials / CLI: accounts by group in order, with titles; secret values masked. */
export function listing(group, project) {
  const s = schema(), pid = pidOf(project);
  // a project other than one project shows only the wired sets it has (a new project shows nothing until a set is added)
  const here = pid && pid !== model.MAIN ? model.presentGroups(files().local, pid, s.groups.map((g) => g.id)) : null;
  return model.listing(allAccounts(project), here ? s.groups.filter((g) => here.includes(g.id)) : s.groups, secretOf(s), group);
}

const MASK = model.MASK;
let cache = { key: '', matchers: [] };

function matchers() {
  const secrets = [...projectList().flatMap((p) => model.secrets(allAccounts(p.id), secretOf())), // every account's secrets, backups and other projects included
    ...model.freeSecrets(files().local)];   // and every secret row of every free set, soft-deleted ones too
  const extra = (process.env.NJQA_REDACT_EXTRA || '').split('\u0001').filter(Boolean); // tests inject a throwaway secret
  const all = [...new Set([...secrets, ...extra])].sort((a, b) => b.length - a.length);
  const key = all.join('\u0000');
  if (cache.key === key) return cache.matchers;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // a short secret (a 4-digit PIN) is masked only as a whole token, a long one anywhere
  const ms = all.map((s) => new RegExp(s.length < 6 ? `(?<![\\w])${esc(s)}(?![\\w])` : esc(s), 'g'));
  cache = { key, matchers: ms };
  return ms;
}

export function redactString(s, ms = matchers()) {
  let out = s;
  for (const re of ms) out = out.replace(re, MASK);
  return out;
}

/* Identifiers are handles, not text: a service key, run id, path or url is sent back to the bridge (pause, finish, archive …) and must stay
   exactly as on disk. Masking one breaks every action on it (a short secret «test» turned the key Business-Wrap-full-test into
   Business-Wrap-full-••••, and every card action answered «no service»). Free text around them is still masked. */
// Fixed-vocabulary fields too.
const ID_FIELD = /^(key|id|ids|run|run_id|runId|service|service_key|slug|path|file|dir|url|href|ref|cwd|home|root|verdict|tester_verdict|kind|state|result|class|decision|status|ev|role)$|_(key|id|path|url|dir|verdict)$/;

/** Deep copy with every secret value replaced by ••••, identifier fields (ID_FIELD) left as they are. The credential files are read once per call, not once per string. */
export function redact(v, ms = matchers(), field = '') {
  if (typeof v === 'string') return ID_FIELD.test(field) ? v : redactString(v, ms);
  if (Array.isArray(v)) return v.map((x) => redact(x, ms, field));
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v)) o[k] = redact(v[k], ms, k);
    return o;
  }
  return v;
}

/** The groups the schema knows: [{id, label_en, label_ar}] and the field keys of one group. */
export const groupKeys = (group) => keysOf()[group] || null;

/**
 * Save one group's ordered account list ({id, title, fields, enabled}) to DATA/credentials/local.json — the same arithmetic as the hub's
 * «Save group» (toLocal against the shipped defaults, v1 mirror), so a save from the hub and one from set_credentials are the same bytes.
 */
export function saveGroup(group, list, project) {
  const K = keysOf(), pid = pidOf(project);
  if (!K[group]) throw Object.assign(new Error(`unknown credentials group ${group}`), { code: 'bad_input' });
  if (!pid) throw Object.assign(new Error(`unknown credentials project ${project}`), { code: 'bad_input' });
  const { defaults, local } = layers(pid);
  const loc = { ...local };
  const diff = model.toLocal(list, defaults[group], K[group]);
  // a project other than one project keeps a wired set even when its last account goes: the set is the user's, and it is shown while its key exists
  if (diff) loc[group] = diff; else if (pid !== model.MAIN && local[group]) loc[group] = { accounts: [], removed: [] }; else delete loc[group];
  const raw = files().local;
  let out;
  if (pid === model.MAIN) {
    const all = model.mergeAll(defaults, loc, K);
    out = model.keepRest(raw, { v: 2, groups: loc, values: model.mirror(all, model.mergeAll(defaults, {}, K), K) });   // projects, sets and anything else the file holds come along
  } else {
    // the main project's part of the file is kept as it is (a v1 file stays readable by v1 readers through `values`)
    out = { ...model.withProjectGroups(raw, pid, loc), v: 2 };
  }
  writeLocal(out);
  return out;
}

/** Before the first node-side write of a day, keep what is on disk: local.json.bak-<date>. A byte copy; a file that still holds a plaintext secret
 *  (the hub writes before the watcher encrypts) is copied with those secrets protected, so a backup never adds a readable secret. */
export function backupLocal() {
  const f = localFile(roots().data);
  if (!fs.existsSync(f)) return null;
  const bak = `${f}.bak-${nowIso().slice(0, 10)}`;
  if (fs.existsSync(bak)) return null;
  const text = fs.readFileSync(f, 'utf8');
  let out = text;
  try { const j = JSON.parse(text.replace(/^\uFEFF/, '')); if (dpapiAvailable() && plaintextCount(j, secretOf())) out = JSON.stringify(protectFile(j, secretOf()), null, 2) + '\n'; } catch { /* not JSON: copied as it is */ }
  fs.writeFileSync(bak, out);
  return bak;
}
/** Write local.json: the backup first, then every secret field (wired by schema, free by row kind) as dpapi:v1:... (F-09, dpapi.mjs). */
export function writeLocal(out) {
  backupLocal();
  return fsWrite({ rel: DATA_FILE.credentials, text: JSON.stringify(protectFile(out, secretOf()), null, 2) + '\n' });
}

/** F-09 migration: protect every secret field still stored as plaintext in DATA/credentials/local.json (the launcher's `launch` step and the watcher call it). */
export const protectLocal = () => migrateFile(localFile(roots().data), secretOf());
export const plaintextSecrets = () => { try { return plaintextCount(readJson(localFile(roots().data), {}) || {}, secretOf()); } catch { return 0; } };

/** Credential projects (the hub's project bar): add {name} -> its id · rename {id, name} · remove {id} (its accounts go with it). one project stays. */
export function editProjects({ action, id, name }) {
  const raw = { v: 2, ...files().local }, list = model.projects(raw), rows = Array.isArray(raw.projects) ? raw.projects.filter((p) => p && p.id && p.id !== model.MAIN) : [];
  const clean = String(name ?? '').trim().slice(0, 80);
  const bad = (m) => Object.assign(new Error(m), { code: 'bad_input' });
  const find = () => { const p = model.pickProject(list, id); if (!p) throw bad(`no credentials project ${id}`); if (p.main) throw bad('DEMO is the main project: it cannot be renamed or removed'); return p; };
  let result;
  if (action === 'add') {
    if (!clean) throw bad('a project needs a name');
    if (list.some((p) => p.name.toLowerCase() === clean.toLowerCase())) throw bad(`a project named ${clean} exists`);
    result = model.projectId(list.slice(1), clean);
    rows.push({ id: result, name: clean, groups: {} });
  } else if (action === 'rename') {
    if (!clean) throw bad('a project needs a name');
    const p = find(); result = p.id;
    rows.forEach((r) => { if (r.id === p.id) r.name = clean; });
  } else if (action === 'remove') {
    const p = find(); result = p.id;
    rows.splice(rows.findIndex((r) => r.id === p.id), 1);
  } else throw bad('action must be add, rename or remove');
  const out = { ...raw, projects: rows };
  if (!rows.length) delete out.projects;
  if (action === 'remove' && out.sets && out.sets[result]) { out.sets = { ...out.sets }; delete out.sets[result]; if (!Object.keys(out.sets).length) delete out.sets; }   // the project's free sets go with it
  writeLocal(out);
  return { ok: true, action, id: result, projects: model.projects(out) };
}
