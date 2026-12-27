// Workbench W-P3 + W-P4 + W7: what Claude can use (skills, plugins, agents, MCP servers), the connection cards, and the About list.
// It reads and writes only the USER-level Claude config the Agent SDK reads: ~/.claude/skills/<name>/, ~/.claude/agents, and the top-level
// "mcpServers" of ~/.claude.json (backed up first, into ~/.claude/njqa-backups, and refused when the file cannot be parsed). It never reads, prints
// or copies ~/.claude/.credentials.json or a token: server env values and header values are written but never returned.
// NJQA_CLAUDE_HOME points the whole thing at another folder (tests); the default is the user's profile folder.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NjqaError } from './messages.mjs';
import { setWb, wbSettings } from './wb-files.mjs';
import { atomicWrite, isDir, readJson } from './util.mjs';
import { roots } from './paths.mjs';
import { readVersion } from './version.mjs';
import { ROOTS } from './roots.mjs';
import { recycle } from './works.mjs';

export const claudeHome = () => process.env.NJQA_CLAUDE_HOME || os.homedir();
const dirs = () => ({ dot: path.join(claudeHome(), '.claude'), json: path.join(claudeHome(), '.claude.json') });
const bad = (detail) => new NjqaError('wb_bad', { detail });
const NAME = /^[A-Za-z0-9][\w.-]{0,59}$/;

/** name + description from the first lines of a SKILL.md / agent .md (simple front matter, no YAML library). */
function front(file) {
  let t = ''; try { t = fs.readFileSync(file, 'utf8').slice(0, 4000); } catch { return {}; }
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(t); if (!m) return {};
  const get = (k) => { const r = new RegExp('^' + k + ':\\s*(.*)$', 'm').exec(m[1]); return r ? r[1].replace(/^["'>|-]+\s*/, '').replace(/["']$/, '').trim() : ''; };
  return { name: get('name'), description: get('description').slice(0, 220) };
}

// ------------------------------------------------------------------ skills, agents, plugins (read)
function listSkills() {
  const base = path.join(dirs().dot, 'skills');
  if (!isDir(base)) return [];
  return fs.readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory() || e.isSymbolicLink()).map((e) => {
    const f = path.join(base, e.name, 'SKILL.md');
    let link = false; try { link = fs.lstatSync(path.join(base, e.name)).isSymbolicLink(); } catch { /* gone */ }
    return { id: e.name, ...front(f), has_file: fs.existsSync(f), link };
  }).filter((s) => s.has_file).sort((a, b) => a.id.localeCompare(b.id));
}
function listAgents() {
  const base = path.join(dirs().dot, 'agents');
  if (!isDir(base)) return [];
  return fs.readdirSync(base, { withFileTypes: true }).filter((e) => e.isFile() && /\.md$/i.test(e.name)).map((e) => ({ id: e.name.replace(/\.md$/i, ''), ...front(path.join(base, e.name)) })).sort((a, b) => a.id.localeCompare(b.id));
}
function listPlugins() {
  const inst = readJson(path.join(dirs().dot, 'plugins', 'installed_plugins.json'), null) || {};
  const set = readJson(path.join(dirs().dot, 'settings.json'), null) || {};
  const en = set.enabledPlugins && typeof set.enabledPlugins === 'object' ? set.enabledPlugins : {};
  const rows = Object.entries(inst.plugins && typeof inst.plugins === 'object' ? inst.plugins : {}).map(([id, v]) => ({ id, version: Array.isArray(v) ? (v[0]?.version || '') : '', enabled: en[id] !== false, source: 'installed' }));
  const mine = (wbSettings().plugins || []).filter((p) => typeof p === 'string').map((p) => ({ id: readJson(path.join(p, '.claude-plugin', 'plugin.json'), null)?.name || path.basename(p), path: p, version: readJson(path.join(p, '.claude-plugin', 'plugin.json'), null)?.version || '', enabled: true, source: 'local' }));
  return [...rows, ...mine].sort((a, b) => a.id.localeCompare(b.id));
}

// ------------------------------------------------------------------ MCP servers: the user-level file
function readMcpFile() {
  const f = dirs().json;
  if (!fs.existsSync(f)) return { obj: {}, exists: false };
  let obj; try { obj = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { throw bad('~/.claude.json cannot be parsed, so NJ-QA will not touch it'); }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw bad('~/.claude.json is not an object');
  return { obj, exists: true };
}
let seq = 0;
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').replace('.', '').replace('Z', '') + '-' + (++seq);
/** Copy the file aside, then write the new text; one backup per change. */
function writeMcpFile(obj) {
  const { json, dot } = dirs();
  let backup = null;
  if (fs.existsSync(json)) { backup = path.join(dot, 'njqa-backups', `claude.json-${stamp()}-${process.pid}.bak`); fs.mkdirSync(path.dirname(backup), { recursive: true }); fs.copyFileSync(json, backup); }
  atomicWrite(json, JSON.stringify(obj, null, 2) + '\n');
  return backup;
}
const safe = (name, c) => {   // what a listing may show: never an env value or a header value
  const o = { type: c.type || (c.url ? 'http' : 'stdio') };
  if (c.command) { o.command = String(c.command); o.args = Array.isArray(c.args) ? c.args.map(String).map((a) => (/^(sk|ghp|github_pat|xox)[-_]/i.test(a) ? '…' : a)) : []; }
  if (c.url) o.url = String(c.url);
  if (c.env && typeof c.env === 'object') o.env_keys = Object.keys(c.env);
  if (c.headers && typeof c.headers === 'object') o.header_keys = Object.keys(c.headers);
  return { name, ...o };
};
const communityNames = () => (Array.isArray(wbSettings().community) ? wbSettings().community : []).filter((x) => typeof x === 'string');
export const communityList = communityNames;

function mcpList(status = null) {
  let cfg = {}; try { cfg = readMcpFile().obj.mcpServers || {}; } catch { cfg = {}; }
  const st = new Map((status || []).map((s) => [s.name, s]));
  const rows = Object.entries(cfg).map(([name, c]) => ({ ...safe(name, c || {}), community: communityNames().includes(name), scope: 'user', status: st.get(name)?.status || (status ? 'unknown' : 'unread'), error: st.get(name)?.error || '', tools: st.get(name)?.tools ?? null }));
  for (const s of status || []) if (!(s.name in cfg)) rows.push({ name: s.name, type: '', scope: s.scope || s.source || 'other', status: s.status, error: s.error || '', tools: s.tools ?? null, community: communityNames().includes(s.name), external: true });
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

const BANNED_CMD = /^(npx|npx\.cmd|cmd|cmd\.exe|powershell|powershell\.exe|pwsh)$/i;
export function mcpAdd(a) {
  const name = String(a.name || '').trim();
  if (!NAME.test(name)) throw bad('a name of letters, digits . _ - (up to 60)');
  const type = a.type === 'http' ? 'http' : a.type === 'stdio' || !a.type ? 'stdio' : null;
  if (!type) throw bad('type is stdio or http');
  let cfg;
  if (type === 'http') {
    let u; try { u = new URL(String(a.url || '')); } catch { throw bad('a full https:// address'); }
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && /^(127\.0\.0\.1|localhost)$/.test(u.hostname))) throw bad('https only (http only for this computer)');
    cfg = { type: 'http', url: u.href };
    if (a.headers && typeof a.headers === 'object') { const h = {}; for (const [k, v] of Object.entries(a.headers)) if (/^[\w-]{1,60}$/.test(k) && typeof v === 'string' && v) h[k] = v; if (Object.keys(h).length) cfg.headers = h; }
  } else {
    const cmd = String(a.command || '').trim();
    if (!cmd) throw bad('a command (a program, or node with a file)');
    if (BANNED_CMD.test(path.basename(cmd))) throw bad('no npx / cmd / shell wrappers: they open console windows. Use node <file> or the installed program');
    cfg = { type: 'stdio', command: cmd, args: Array.isArray(a.args) ? a.args.map(String) : [] };
    if (a.env && typeof a.env === 'object') { const e = {}; for (const [k, v] of Object.entries(a.env)) if (/^[A-Za-z_][A-Za-z0-9_]{0,60}$/.test(k) && typeof v === 'string') e[k] = v; if (Object.keys(e).length) cfg.env = e; }
  }
  const { obj } = readMcpFile();
  obj.mcpServers = obj.mcpServers && typeof obj.mcpServers === 'object' ? obj.mcpServers : {};
  if (obj.mcpServers[name]) throw new NjqaError('wb_exists', { detail: name });
  obj.mcpServers[name] = cfg;
  const backup = writeMcpFile(obj);
  if (a.community !== false) setWb((w) => { w.community = [...new Set([...(w.community || []), name])]; });
  return { ok: true, name, backup: backup ? path.basename(backup) : null, server: safe(name, cfg), community: a.community !== false };
}

export function mcpRemove({ name }) {
  const { obj } = readMcpFile();
  if (!obj.mcpServers || !(name in obj.mcpServers)) throw new NjqaError('wb_unknown', { detail: String(name) });
  delete obj.mcpServers[name];
  const backup = writeMcpFile(obj);
  setWb((w) => { w.community = (w.community || []).filter((x) => x !== name); });
  return { ok: true, name, backup: backup ? path.basename(backup) : null };
}

// ------------------------------------------------------------------ skills and plugins: add / remove
export function skillAdd({ path: src }) {
  const from = path.resolve(String(src || ''));
  if (!isDir(from) || !fs.existsSync(path.join(from, 'SKILL.md'))) throw bad('choose a folder that holds a SKILL.md');
  const name = path.basename(from);
  if (!NAME.test(name)) throw bad('the folder name must be letters, digits . _ -');
  const to = path.join(dirs().dot, 'skills', name);
  if (fs.existsSync(to)) throw new NjqaError('wb_exists', { detail: name });
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true, errorOnExist: true, filter: (p) => !/[\\/](\.git|node_modules)([\\/]|$)/.test(p) });
  return { ok: true, id: name };
}
export function skillRemove({ name }) {
  if (!NAME.test(String(name))) throw bad('skill name');
  const p = path.join(dirs().dot, 'skills', String(name));
  let st; try { st = fs.lstatSync(p); } catch { throw new NjqaError('wb_unknown', { detail: String(name) }); }
  if (st.isSymbolicLink()) throw bad('this skill is a link to another folder; remove the link yourself so the folder it points to is not touched');
  return recycle(p).then(() => ({ ok: true, id: String(name), recycled: true }));   // the Recycle Bin, never a permanent delete; off the thread
}
export function pluginAdd({ path: p }) {
  const abs = path.resolve(String(p || ''));
  if (!isDir(abs) || !fs.existsSync(path.join(abs, '.claude-plugin', 'plugin.json'))) throw bad('choose a plugin folder (it holds .claude-plugin/plugin.json)');
  if ((wbSettings().plugins || []).some((x) => String(x).toLowerCase() === abs.toLowerCase())) throw new NjqaError('wb_exists', { detail: abs });
  setWb((w) => { w.plugins = [...(w.plugins || []), abs]; });
  return { ok: true, path: abs };
}
export function pluginRemove({ path: p }) {
  const abs = path.resolve(String(p || ''));
  if (!(wbSettings().plugins || []).some((x) => String(x).toLowerCase() === abs.toLowerCase())) throw new NjqaError('wb_unknown', { detail: abs });
  setWb((w) => { w.plugins = (w.plugins || []).filter((x) => String(x).toLowerCase() !== abs.toLowerCase()); });
  return { ok: true, path: abs, note: 'the plugin folder itself is not touched' };
}

export function extensionsList(status = null) {
  return { skills: listSkills(), agents: listAgents(), plugins: listPlugins(), mcp: mcpList(status), claude_dir_exists: isDir(dirs().dot) };
}

// ------------------------------------------------------------------ W-P4: connection cards (a friendly front for one MCP server entry each)
const CARDS = [
  { id: 'folders', icon: '📁', kind: 'built-in', en: 'Folders', ar: 'المجلدات', desc_en: "The folders you add in the Files panel. Claude can read and edit inside them; every edit asks you first.", desc_ar: 'المجلدات التي تضيفها في لوحة الملفات. يقرأ Claude ويعدّل داخلها، وكل تعديل يسألك أولاً.', server: null, licence: 'NJ-QA (own file API)' },
  { id: 'github', icon: '🐙', kind: 'official', en: 'GitHub', ar: 'GitHub', desc_en: 'Repositories, issues and pull requests, through GitHub\'s own remote MCP server.', desc_ar: 'المستودعات والمشكلات وطلبات الدمج عبر خادم MCP الرسمي من GitHub.', server: 'github', template: { type: 'http', url: 'https://api.githubcopilot.com/mcp/' }, publisher: 'GitHub', licence: 'MIT (github/github-mcp-server)', token_hint: 'Authorization' },
  { id: 'jira', icon: '🎫', kind: 'official', en: 'Jira (Atlassian)', ar: 'Jira (أتلاسيان)', desc_en: "Jira and Confluence, through Atlassian's own remote MCP server (beta).", desc_ar: 'Jira وConfluence عبر خادم MCP الرسمي من أتلاسيان (تجريبي).', server: 'atlassian', template: { type: 'http', url: 'https://mcp.atlassian.com/v1/mcp' }, publisher: 'Atlassian', licence: 'Atlassian terms (no open licence file confirmed)' },
  { id: 'slack', icon: '💬', kind: 'official', en: 'Slack', ar: 'Slack', desc_en: "Channels and messages, through Slack's own MCP server. Slack only allows directory-published or internal apps.", desc_ar: 'القنوات والرسائل عبر خادم MCP الرسمي من Slack. يسمح Slack بالتطبيقات المنشورة في دليله أو الداخلية فقط.', server: 'slack', template: { type: 'http', url: 'https://mcp.slack.com/mcp' }, publisher: 'Slack', licence: 'Slack terms (no open licence file confirmed)' },
  { id: 'windows', icon: '🖥️', kind: 'community', en: 'Windows desktop apps', ar: 'تطبيقات سطح المكتب (Windows)', desc_en: 'Lets Claude see and drive Windows apps. A community server: it asks you on every single call. Install it once with: uv tool install windows-mcp', desc_ar: 'يتيح لـ Claude رؤية تطبيقات Windows والتحكم بها. خادم مجتمعي: يسألك عند كل استدعاء. ثبّته مرة بالأمر: uv tool install windows-mcp', server: 'windows-mcp', template: { type: 'stdio', command: 'windows-mcp', args: [] }, publisher: 'CursorTouch (community)', licence: 'MIT per its README (LICENSE file not checked here)' },
  { id: 'outlook', icon: '📧', kind: 'community', en: 'Outlook', ar: 'Outlook', desc_en: 'There is no official Outlook MCP server. The claude.ai Microsoft 365 connector appears here when your Claude account has it. Otherwise add a community server yourself.', desc_ar: 'لا يوجد خادم MCP رسمي لـ Outlook. يظهر هنا موصّل Microsoft 365 من claude.ai إن كان في حسابك. وإلا فأضف خادماً مجتمعياً بنفسك.', server: null, match: /outlook|microsoft ?365/i, publisher: 'Microsoft (connector) / community', licence: 'Microsoft terms; community servers: their own' },
];

export function connectionsList(status = null) {
  let cfg = {}; try { cfg = readMcpFile().obj.mcpServers || {}; } catch { cfg = {}; }
  const st = status ? new Map(status.map((s) => [s.name, s])) : null;
  return CARDS.map((c) => {
    const out = { id: c.id, icon: c.icon, kind: c.kind, en: c.en, ar: c.ar, desc_en: c.desc_en, desc_ar: c.desc_ar, publisher: c.publisher || '', licence: c.licence || '', addable: !!c.template, token_hint: c.token_hint || '' };
    if (c.id === 'folders') return { ...out, state: 'built-in', count: (Array.isArray(wbSettings().folders) ? wbSettings().folders : []).length };
    const name = c.server && c.server in cfg ? c.server : null;
    const s = st ? (c.match ? [...st.values()].find((x) => c.match.test(x.name)) : st.get(c.server)) : null;
    const present = !!name || !!s;
    const state = !present ? 'not-added' : !st ? 'unread' : !s ? 'unknown' : s.status;
    return { ...out, server: name || s?.name || c.server || '', state, error: s?.error || '', community: c.kind === 'community' || (name && communityNames().includes(name)) };
  });
}
/** Add a card's server (the card's own template). A community card is forced into per-call approval. */
export function connectionAdd({ id, token }) {
  const c = CARDS.find((x) => x.id === id);
  if (!c || !c.template) throw bad(`no addable connection ${id}`);
  const a = { name: c.server, ...c.template, community: c.kind === 'community' };
  if (token && c.token_hint && c.template.type === 'http') a.headers = { [c.token_hint]: /^bearer /i.test(token) ? token : `Bearer ${token}` };
  return mcpAdd(a);
}
export function connectionRemove({ id }) {
  const c = CARDS.find((x) => x.id === id);
  if (!c || !c.server) throw bad(`no removable connection ${id}`);
  return mcpRemove({ name: c.server });
}

// ------------------------------------------------------------------ W7: About, every third-party part with owner, version and licence as written
const readText = (f) => { try { return fs.readFileSync(f, 'utf8').trim(); } catch { return null; } };
export function aboutList() {
  const R = roots();
  const vendorVer = (d) => (readText(path.join(R.home, 'hub', 'vendor', d, 'VERSION.txt')) || '').split(/\s+/)[1] || '';
  const sdkDir = path.join(R.home, 'engine', 'node_modules', '@anthropic-ai', 'claude-agent-sdk');
  const sdkPkg = readJson(path.join(sdkDir, 'package.json'), null);
  const sdkLicence = readText(path.join(sdkDir, 'LICENSE.md'));
  const monacoVer = (readText(path.join(R.home, 'hub', 'vendor', 'monaco', 'VERSION.txt')) || '').match(/monaco-editor\s+([\d.]+)/)?.[1] || '';
  const none = 'Not installed on this computer: run setup (npm ci in the engine folder), then this shows the licence file as shipped.';
  const parts = [
    { id: 'name', name: 'NJ-QA, powered by Claude', owner: 'the owner Alzghoul', version: readVersion(R.home, ''), licence_name: 'The tool itself', licence: 'NJ-QA is the owner\'s own work. The parts below belong to their owners, under their own licences, used unmodified.' },
    { id: 'sdk', name: 'Claude Agent SDK', owner: 'Anthropic PBC', version: sdkPkg?.version || '', licence_name: 'Anthropic Legal Agreements', licence: sdkLicence || none, url: 'https://code.claude.com/docs/en/legal-and-compliance' },
    { id: 'claude', name: 'Claude (the unmodified claude program the chat drives)', owner: 'Anthropic PBC', version: sdkPkg?.claudeCodeVersion || '', licence_name: 'Anthropic Legal Agreements', licence: sdkLicence || none, url: 'https://code.claude.com/docs/en/legal-and-compliance' },
    { id: 'monaco', name: 'Monaco Editor', owner: 'Microsoft Corporation', version: monacoVer, licence_name: 'MIT', licence: readText(path.join(R.home, 'hub', 'vendor', 'monaco', 'LICENSE.txt')) || none, url: 'https://github.com/microsoft/monaco-editor' },
    { id: 'marked', name: 'marked (Markdown renderer)', owner: 'MarkedJS and Christopher Jeffrey', version: vendorVer('marked'), licence_name: 'MIT', licence: readText(path.join(R.home, 'hub', 'vendor', 'marked', 'LICENSE.txt')) || none, url: 'https://github.com/markedjs/marked' },
    { id: 'dompurify', name: 'DOMPurify (HTML sanitiser for the Markdown)', owner: 'Cure53 and other contributors', version: vendorVer('dompurify'), licence_name: 'Apache-2.0 OR MPL-2.0 (used under Apache-2.0)', licence: [readText(path.join(R.home, 'hub', 'vendor', 'dompurify', 'LICENSE.txt')), readText(path.join(R.home, 'hub', 'vendor', 'dompurify', 'LICENSE-MPL.txt'))].filter(Boolean).join('\n\n----\n\n') || none, url: 'https://github.com/cure53/DOMPurify' },
    { id: 'echarts', name: 'Apache ECharts + ZRender', owner: 'The Apache Software Foundation', version: '6.1.0', licence_name: 'Apache-2.0', licence: (readText(path.join(R.home, 'hub', 'vendor', 'LICENSE-echarts.txt')) || none).slice(0, 4000), url: 'https://echarts.apache.org' },
    { id: 'nj-font', name: 'NJ-Font', owner: 'NJ-Burrito', version: '', licence_name: 'SIL Open Font License 1.1', licence: readText(path.join(R.home, 'brand', 'nj-font', 'OFL.txt')) || none, url: 'https://github.com/NJ-Burrito/NJ-Font' },
  ];
  for (const c of CARDS.filter((x) => x.publisher)) parts.push({ id: 'mcp-' + c.id, name: `${c.en} MCP server`, owner: c.publisher, version: '', licence_name: c.kind === 'community' ? 'Community server' : 'Official server', licence: c.licence, url: '' });
  let cfg = {}; try { cfg = readMcpFile().obj.mcpServers || {}; } catch { /* none */ }
  const known = new Set(CARDS.map((c) => c.server).filter(Boolean));
  for (const name of Object.keys(cfg).filter((n) => !known.has(n))) parts.push({ id: 'mcp-user-' + name, name: `${name} (MCP server you added)`, owner: '(see the publisher of this server)', version: '', licence_name: 'Its own licence', licence: 'Each MCP server carries its own licence; NJ-QA does not ship or change it.' });
  return { name: 'NJ-QA, powered by Claude', parts };
}

// ------------------------------------------------------------------ NJ-QA's own MCP server in Claude Code
/** The entry Claude Code (VS Code and the CLI) needs to reach THIS install: node (absolute when known) + this folder's mcp/server.mjs, user scope. */
function njqaMcpEntry(home = roots().home) {
  return { type: 'stdio', command: path.isAbsolute(process.execPath) ? process.execPath : 'node', args: [path.join(home, 'mcp', 'server.mjs')] };
}
/** Is ~/.claude.json's njqa entry pointing at this install? -> 'ok' | 'stale' (another folder or node) | 'missing' | 'unreadable'. */
export function njqaMcpState(home = roots().home) {
  let obj; try { obj = readMcpFile().obj; } catch { return 'unreadable'; }
  const cur = obj.mcpServers?.[ROOTS.id];
  if (!cur) return 'missing';
  const want = njqaMcpEntry(home);
  const sameArg = Array.isArray(cur.args) && cur.args.length === 1 && path.resolve(cur.args[0]).toLowerCase() === want.args[0].toLowerCase();
  const sameNode = cur.command === 'node' || (typeof cur.command === 'string' && fs.existsSync(cur.command));
  return sameArg && sameNode ? 'ok' : 'stale';
}
/** Every start, setup, update and the Settings button: add or repoint the njqa entry to this install (backup first; other servers untouched).
 *  -> { state: 'ok'|'added'|'updated'|'unreadable', backup?, restart_claude? } */
export function ensureNjqaMcp(home = roots().home) {
  const st = njqaMcpState(home);
  if (st === 'ok' || st === 'unreadable') return { state: st };
  const { obj } = readMcpFile();
  obj.mcpServers = obj.mcpServers && typeof obj.mcpServers === 'object' ? obj.mcpServers : {};
  obj.mcpServers[ROOTS.id] = njqaMcpEntry(home);
  const backup = writeMcpFile(obj);
  return { state: st === 'missing' ? 'added' : 'updated', backup: backup ? path.basename(backup) : null, restart_claude: true };
}
