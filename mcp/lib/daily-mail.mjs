// The daily project report mail: one Arabic mail per project per day about the project's work. The draft is made
// when the project's work starts (createWork kicks it), the notifier updates it through the day, and the owner sends it when the day is
// done (hub Settings › «التقارير اليومية», or the MCP tool daily_mail {action:'send', confirm:true}). The timer never sends.
// The work itself is skills/nj-qa/scripts/daily_report.py (content, theme, draft, filing); this module holds its config and state.
// Config: DATA/reports/daily/mail.json {cc_all[], nj_rank_registry?, projects:{<name>:{name_ar, theme, cc[], greeting, jira_keys[], feed_cmd}}}
// State:  DATA/reports/daily/<project>/<date>.mail.json {entry_id, created, updated, sent?, cc[], subject}
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { roots } from './paths.mjs';
import { readJson, atomicWrite, nowIso } from './util.mjs';
import { NjqaError } from './messages.mjs';
import { DATA_FILE } from './data-files.mjs';

const TICK_MS = 15 * 60 * 1000;   // the notifier ticks every 60 s; the drafts are refreshed at most every 15 minutes
const python = () => process.env.NJQA_PYTHON || 'python';
const script = () => path.join(roots().home, 'skills', 'nj-qa', 'scripts', 'daily_report.py');
const dir = () => path.join(roots().data, 'reports', 'daily');
const cfgFile = () => path.join(roots().data, DATA_FILE.dailyMail);
const today = () => nowIso().slice(0, 10);
const off = () => !!(process.env.NJQA_NO_DAILY_MAIL || process.env.NODE_TEST_CONTEXT);
export const THEMES = () => readJson(path.join(roots().home, 'skills', 'nj-qa', 'scripts', 'mail_themes.json'), { order: [], themes: {} });
const EMAIL = /^[^@\s;,'"]+@[^@\s;,'"]+\.[^@\s;,'"]+$/;
const bad = (d) => { throw new NjqaError('bad_path', { detail: d }); };
const clip = (s, n) => String(s ?? '').trim().slice(0, n);

/** The config, each project's state today, and the themes (for the hub card and the MCP tool). */
export function dailyMailStatus({ date = today() } = {}) {
  const c = readJson(cfgFile(), {}) || {};
  const projects = Object.entries(c.projects || {}).map(([name, p]) => ({ name, ...p, today: readJson(path.join(dir(), name, `${date}.mail.json`), null) }));
  const t = THEMES();
  return { date, cc_all: c.cc_all || [], projects, themes: t.order.map((id) => ({ id, ar: t.themes[id].ar, band: t.themes[id].band, rule: t.themes[id].rule })),
    auto: readJson(path.join(dir(), 'auto.json'), null) };
}

/** patch: {cc_all?, projects?: {<name>: {on?, name_ar?, theme?, cc?, greeting?}}}: only what is given changes. jira_keys and feed_cmd are kept. */
export function setDailyMail(patch = {}) {
  const t = THEMES();
  const emails = (v, what) => { if (!Array.isArray(v)) bad(`${what} is a list of email addresses`); const out = v.map((x) => clip(x, 120)).filter(Boolean); for (const a of out) if (!EMAIL.test(a)) bad(`${what}: ${a} is not an email address`); return [...new Set(out)]; };
  const c = readJson(cfgFile(), {}) || {};
  c.projects = c.projects || {};
  if (patch.cc_all !== undefined) c.cc_all = emails(patch.cc_all, 'cc_all');
  for (const [name, p] of Object.entries(patch.projects || {})) {
    const key = Object.keys(c.projects).find((k) => k.toLowerCase() === String(name).toLowerCase()) || clip(name, 60);
    if (!key) bad('project name is required');
    const cur = c.projects[key] || { name_ar: key, theme: t.order.find((x) => !Object.values(c.projects).some((q) => q.theme === x)) || t.order[0], cc: [], greeting: '', jira_keys: [], feed_cmd: '', on: true };
    if (p.theme !== undefined && !t.themes[p.theme]) bad(`theme is one of ${t.order.join(', ')}`);
    if (p.on !== undefined && typeof p.on !== 'boolean') bad('on is true or false');
    c.projects[key] = { ...cur, ...(p.on !== undefined ? { on: p.on } : {}), ...(p.name_ar !== undefined ? { name_ar: clip(p.name_ar, 120) || key } : {}), ...(p.theme !== undefined ? { theme: p.theme } : {}),
      ...(p.cc !== undefined ? { cc: emails(p.cc, `${key}.cc`) } : {}), ...(p.greeting !== undefined ? { greeting: clip(p.greeting, 60) } : {}) };
  }
  fs.mkdirSync(dir(), { recursive: true });
  atomicWrite(cfgFile(), JSON.stringify(c, null, 1) + '\n');
  return dailyMailStatus();
}

/** One project now: render and update its draft; send:true sends it (needs confirm:true). -> {ok, out} | throws with the script's words. */
export async function runDailyMail({ project, send = false, confirm = false, date } = {}) {
  if (!project) bad('project is required');
  if (send && confirm !== true) throw new NjqaError('confirm_needed', { detail: 'send:true needs confirm:true (the owner pressed send)' });
  const args = ['-X', 'utf8', script(), '--project', String(project), '--email', ...(send ? ['--send'] : []), ...(date ? ['--date', date] : [])];
  return new Promise((ok, no) => execFile(python(), args, { windowsHide: true, timeout: 400000, encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1' } },
    (e, out, err) => {
      if (e && e.code === 3) return ok({ ok: false, reason: 'outlook_closed' });
      if (e) return no(new NjqaError('failed', { detail: String(err || e.message).trim().split('\n').slice(-3).join(' ') }));
      ok({ ok: true, out: String(out).trim().split('\n').slice(-1)[0], status: dailyMailStatus({ date }) });
    }));
}

/** Detached `daily_report.py --auto` (every project with work today; never sends). Throttled to TICK_MS unless force. Never throws. */
export function kickDailyMail({ force = false } = {}) {
  try {
    if (off() || !fs.existsSync(script())) return { started: false, reason: 'off' };
    const f = path.join(dir(), 'auto.json');
    const st = readJson(f, {}) || {};
    if (!force && st.at && Date.now() - Date.parse(st.at) < TICK_MS) return { started: false, reason: 'throttled' };
    fs.mkdirSync(dir(), { recursive: true });
    atomicWrite(f, JSON.stringify({ at: new Date().toISOString() }) + '\n');
    const c = spawn(python(), ['-X', 'utf8', script(), '--auto'], { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, PYTHONUTF8: '1' } });
    c.on('error', () => {});
    c.unref();
    return { started: true };
  } catch { return { started: false, reason: 'failed' }; }
}

export function dailyMailTools() {
  if (!fs.existsSync(script())) return [];
  return [{ name: 'daily_mail', description: 'The daily project report mail (one Arabic mail per project per day, To you, CC the configured list, its own colour theme; Outlook Classic). '
    + "{action:'status'} config + today's draft per project · {action:'set', cc_all?, projects?:{<name>:{on?, name_ar?, theme?, cc?, greeting?}}} (on:false = no report for that project) · "
    + "{action:'refresh', project} render and update today's draft now · {action:'send', project, confirm:true} send it (only when the owner says the day is done). "
    + 'The notifier refreshes every project with work today every 15 minutes and never sends.',
  inputSchema: { type: 'object', required: ['action'], properties: { action: { type: 'string', enum: ['status', 'set', 'refresh', 'send'] }, project: { type: 'string' }, date: { type: 'string' },
    cc_all: { type: 'array', items: { type: 'string' } }, projects: { type: 'object' }, confirm: { type: 'boolean' } } },
  handler: (a) => (a.action === 'set' ? setDailyMail(a) : a.action === 'refresh' || a.action === 'send'
    ? runDailyMail({ project: a.project, send: a.action === 'send', confirm: a.confirm, date: a.date }) : dailyMailStatus({ date: a.date })) }];
}
