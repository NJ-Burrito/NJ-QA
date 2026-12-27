// Workbench W-P1: the chat. One session per hub chat tab, kept in the bridge process. The engine (mcp/lib/agent.mjs, the Claude Agent SDK on the
// owner's own login) streams SDK messages; this file turns them into a small log the hub draws, and holds every tool request as an
// Allow / Deny card until a person clicks. Nothing is auto-allowed here: canUseTool is only asked when the SDK's permission mode
// (default / acceptEdits / plan) and the owner's own rules did not already decide, and community servers are forced to ask on every call.
// The engine is injected (tests pass a stub; a real chat costs the owner's subscription).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { NjqaError } from './messages.mjs';
import { foldersGet, locate, resolveWb, wbSettings, setWb, fsReadWb } from './wb-files.mjs';
import { claudeHome } from './wb-ext.mjs';
import { recycle } from './works.mjs';
import { roots } from './paths.mjs';
import { machineLevel, decide, destructive, SHELL_TOOLS } from './wb-machine.mjs';
import { readJson, writeJson } from './wb-cache.mjs';

export const MODES = ['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions'];   // the SDK's PermissionMode values the chat offers (dontAsk is left out: it would deny instead of asking)
export const MODELS = ['', 'haiku', 'sonnet', 'opus'];
const EFFORTS = ['', 'low', 'medium', 'high', 'xhigh', 'max'];   // the SDK's EffortLevel; '' = the SDK default

/** The NJ-QA crew the chat can run as (the agent map): agents/*.md of this install, by frontmatter name. -> [{ name, description, model, tools, prompt }] */
let crewCache = null;
function crewAgents() {
  if (crewCache) return crewCache;
  const dir = path.join(roots().home, 'agents'), out = [];
  let files = []; try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort(); } catch { /* no agents folder: Claude alone */ }
  for (const f of files) {
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(fs.readFileSync(path.join(dir, f), 'utf8')); if (!m) continue;
    const fm = (k) => (new RegExp('^' + k + ':[ \\t]*(.+)$', 'm').exec(m[1]) || [])[1]?.trim() || '';
    const name = fm('name'); if (!/^[\w-]{1,60}$/.test(name)) continue;
    out.push({ name, description: fm('description'), model: fm('model'), tools: fm('tools').split(',').map((x) => x.trim()).filter(Boolean), prompt: m[2].trim() });
  }
  return (crewCache = out);
}
const EDIT_TOOLS = /^(Write|Edit|MultiEdit|NotebookEdit)$/;
const MAX_TEXT = 6000, MAX_BEFORE = 2 * 1024 * 1024;
const clip = (s, n = MAX_TEXT) => { s = typeof s === 'string' ? s : JSON.stringify(s ?? ''); return s.length > n ? s.slice(0, n) + '…' : s; };
const bad = (detail) => new NjqaError('wb_bad', { detail });

const IMG_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'], MAX_FILES = 5, MAX_FILE_CHARS = 100000, MAX_IMAGES = 3, MAX_B64 = 7000000;
const ATTACH_MARK = '\n\n[Attached files]\n';
const stripAttach = (text) => (typeof text === 'string' ? text.split(ATTACH_MARK)[0] : text);
/** one line that sums up a tool call (the collapsed header of its card) */
const briefOf = (input) => { const i = input && typeof input === 'object' ? input : {}; const v = i.file_path ?? i.path ?? i.command ?? i.cmd ?? i.pattern ?? i.url ?? i.query ?? i.skill ?? i.description ?? i.prompt; return typeof v === 'string' ? v.replace(/\s+/g, ' ').slice(0, 120) : ''; };
/** a file edit that asks for permission -> what the hub draws as a diff: hunks [{o: old text, n: new text}] (a Write over an existing file inside an added folder carries the old file) */
function editOf(name, input) {
  const f = input?.file_path; if (!EDIT_TOOLS.test(name) || typeof f !== 'string') return null;
  const c = (x) => (typeof x === 'string' ? x.slice(0, 20000) : '');
  if (name === 'Edit') return { file: f, kind: 'edit', hunks: [{ o: c(input.old_string), n: c(input.new_string) }] };
  if (name === 'MultiEdit') return { file: f, kind: 'edit', hunks: (Array.isArray(input.edits) ? input.edits : []).slice(0, 20).map((e) => ({ o: c(e?.old_string), n: c(e?.new_string) })) };
  if (name === 'Write') {
    let old = null; try { const loc = locate(f); if (loc) { const st = fs.statSync(loc.abs); if (st.isFile() && st.size <= 200000) old = fs.readFileSync(loc.abs, 'utf8'); } } catch { /* a new file, or outside the added folders */ }
    return { file: f, kind: 'write', hunks: [{ o: old === null ? '' : c(old), n: c(input.content), created: old === null }] };
  }
  return null;
}
// The @ picker: a fuzzy search over the files of the added folders (junctions are not followed, sign-in files and build folders are left out).
const IGNORED = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', '__pycache__', 'venv']);
const SECRET_NAME = /^(\.credentials\.json|\.claude\.json)$/i;
let fileIdx = null;
function fileIndex() {
  if (fileIdx && Date.now() - fileIdx.at < 15000) return fileIdx.list;
  const list = [];
  for (const f of foldersGet()) {
    if (!f.exists) continue;
    const q = [['', 0]];
    while (q.length && list.length < 6000) {
      const [rel, d] = q.shift(); let ents = [];
      try { ents = fs.readdirSync(path.join(f.path, rel), { withFileTypes: true }); } catch { continue; }
      for (const e of ents) {
        if (SECRET_NAME.test(e.name)) continue;
        if (e.isDirectory()) { if (d < 8 && !e.name.startsWith('.') && !IGNORED.has(e.name)) q.push([rel ? rel + '/' + e.name : e.name, d + 1]); }
        else if (e.isFile()) list.push({ folder: f.id, folderName: f.name, rel: rel ? rel + '/' + e.name : e.name, name: e.name });
      }
    }
  }
  fileIdx = { at: Date.now(), list }; return list;
}
function score(it, q) {
  const n = it.name.toLowerCase(), r = it.rel.toLowerCase();
  if (n === q) return 1000; if (n.startsWith(q)) return 800 - n.length; if (n.includes(q)) return 600 - n.length; if (r.includes(q)) return 400 - r.length;
  let i = 0, run = 0, best = 0;
  for (const ch of r) { if (ch === q[i]) { i++; run++; best += run; } else run = 0; if (i === q.length) return 100 + best - r.length; }
  return -1;
}
export function fileSearch({ q = '', limit = 12 } = {}) {
  q = String(q).toLowerCase().trim().replace(/\\/g, '/'); limit = Math.min(Math.max(parseInt(limit, 10) || 12, 1), 50);
  const all = fileIndex();
  const hits = q ? all.map((it) => [score(it, q), it]).filter((x) => x[0] >= 0).sort((a, b) => b[0] - a[0]).map((x) => x[1]) : all.slice().sort((a, b) => a.rel.split('/').length - b.rel.split('/').length || a.rel.localeCompare(b.rel));
  return { items: hits.slice(0, limit), total: all.length };
}
const CLAUDE_MODEL = /^(default|opus|sonnet|haiku|claude-)/i;
const modelOk = (m, known) => m === '' || MODELS.includes(m) || known.includes(m) || /^claude-[\w.-]{1,60}(\[1m\])?$/.test(m);

/** engine: { chat(o), mcpStatus(o), sessions(o), sessionMessages(o) } (mcp/lib/agent.mjs shape). emit(event, data) tells the hub. */
export function createChats({ engine, emit, communityNames = () => [], terms = null }) {
  const tabs = new Map();
  const before = new Map();   // absolute path -> the text before Claude's first edit this session (null: the file was new)
  const seen = { skills: [], commands: [], windows: new Map() };   // what the SDK reported in its init message; the context window per model
  const CAPS_FILE = 'wb-cache-caps.json', saved = readJson(CAPS_FILE);
  let capsCache = saved && Array.isArray(saved.v?.models) ? saved : null, capsInflight = null;   // { at: when the SDK answered, tried: last attempt, v }: the last good answer survives a restart and is served at once

  /* the three choices of a chat tab (model, effort, agent) outlive the bridge: kept in the Workbench settings, read back when the tab is first used */
  const pickOf = (id) => { const p = (wbSettings().chatPick || {})[id] || {}; return { model: typeof p.model === 'string' && modelOk(p.model, []) ? p.model : '', effort: EFFORTS.includes(p.effort) ? p.effort : '', agent: crewAgents().some((a) => a.name === p.agent) ? p.agent : '' }; };
  const keepPick = (t) => { try { setWb((w) => { w.chatPick = { ...(w.chatPick || {}), [t.id]: { model: t.model, effort: t.effort, agent: t.agent } }; }); } catch { /* the choice still holds for this run */ } };
  const pick = (t, { model, effort, agent }) => {
    if (model !== undefined) { if (!modelOk(model, (capsCache?.v.models || []).map((m) => m.value))) throw bad(`model is one of ${MODELS.filter(Boolean).join(', ')} or a claude-… id`); t.model = model; }
    if (effort !== undefined) { if (!EFFORTS.includes(effort)) throw bad(`effort is one of ${EFFORTS.filter(Boolean).join(', ')} or "" for the default`); t.effort = effort; }
    if (agent !== undefined) { if (agent !== '' && !crewAgents().some((a) => a.name === agent)) throw bad('agent is "" (Claude) or a name from workbench_chat_caps'); t.agent = agent; }
    if (model !== undefined || effort !== undefined || agent !== undefined) keepPick(t);
  };
  const tabOf = (id) => {
    id = String(id || 'main');
    if (!/^[\w-]{1,40}$/.test(id)) throw bad('tab id');
    if (!tabs.has(id)) tabs.set(id, mk(id));
    return tabs.get(id);
  };
  const mk = (id, o = {}) => ({ id, state: 'idle', sessionId: null, cwd: null, mode: 'default', model: '', effort: '', agent: '', ...pickOf(id), log: [], seq: 0, pending: new Map(), ac: null, toolItem: new Map(), usage: null, ...o });
  const push = (t, ev) => { t.seq++; emit('wb', { tab: t.id, seq: t.seq, ...ev }); };
  const add = (t, item) => { item.i = t.log.length; t.log.push(item); push(t, { op: 'add', item }); return item; };
  const upd = (t, item, patch) => { Object.assign(item, patch); push(t, { op: 'upd', i: item.i, patch }); };
  const meta = (t) => push(t, { op: 'meta', meta: metaOf(t) });
  const metaOf = (t) => ({ state: t.state, sessionId: t.sessionId, cwd: t.cwd, mode: t.mode, model: t.model, effort: t.effort, agent: t.agent, machine: machineLevel(), usage: t.usage || null });

  // ---------------------------------------------------------------- SDK messages -> log items
  function openOf(t, kind) { const l = t.log[t.log.length - 1]; return l && l.t === kind && l.open ? l : null; }
  const openText = (t) => openOf(t, 'text');
  const closeThink = (t) => { const o = openOf(t, 'thinking'); if (o) upd(t, o, { open: false }); };
  function ingest(t, m, history = false) {
    if (m.parent_tool_use_id) return;   // a sub-agent's chatter stays out of the log
    if (m.type === 'system' && m.subtype === 'init') {
      t.sessionId = m.session_id || t.sessionId;
      if (Array.isArray(m.skills)) seen.skills = m.skills.filter((x) => typeof x === 'string').slice(0, 300);
      if (Array.isArray(m.slash_commands)) seen.commands = m.slash_commands.filter((x) => typeof x === 'string').slice(0, 300);
      meta(t); return;
    }
    if (m.type === 'stream_event') {
      const e = m.event || {};
      if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta' && e.delta.text) {
        closeThink(t);
        const o = openText(t) || add(t, { t: 'text', text: '', open: true });
        o.text += e.delta.text; push(t, { op: 'delta', i: o.i, text: e.delta.text });
      } else if (e.type === 'content_block_delta' && e.delta?.type === 'thinking_delta' && e.delta.thinking) {
        const o = openOf(t, 'thinking') || add(t, { t: 'thinking', text: '', open: true });
        o.text += e.delta.thinking; push(t, { op: 'delta', i: o.i, text: e.delta.thinking });
      }
      return;
    }
    if (m.type === 'assistant') {
      const u = m.message?.usage;
      if (u && !history) { const used = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0); if (used) { t.usage = { used, window: seen.windows.get(m.message?.model) || t.usage?.window || null, model: m.message?.model || '' }; meta(t); } }
      for (const b of m.message?.content || []) {
        if (b.type === 'thinking' && b.thinking) {
          const o = openOf(t, 'thinking');
          if (o) upd(t, o, { text: b.thinking, open: false }); else add(t, { t: 'thinking', text: clip(b.thinking, 20000), open: false });
        } else if (b.type === 'text' && b.text) {
          closeThink(t);
          const o = openText(t);
          if (o) upd(t, o, { text: b.text, open: false }); else add(t, { t: 'text', text: b.text, open: false });
        } else if (b.type === 'tool_use') {
          const o = openText(t); if (o) upd(t, o, { open: false }); closeThink(t);
          const it = add(t, { t: 'tool', id: b.id, name: b.name, brief: briefOf(b.input), input: clip(b.input, 1500), status: history ? 'done' : 'running' });
          t.toolItem.set(b.id, { it, input: b.input });
          if (!history && terms && SHELL_TOOLS.test(b.name)) terms.claudeStart(t.id, b.id, b.input?.command ?? b.input?.cmd, t.cwd);   // the read-only «Claude» terminal tab
        }
      }
      return;
    }
    if (m.type === 'user') {
      const c = m.message?.content;
      if (typeof c === 'string') { if (history) add(t, { t: 'user', text: clip(stripAttach(c)) }); return; }
      for (const b of c || []) {
        if (b.type === 'tool_result') {
          const rec = t.toolItem.get(b.tool_use_id);
          const text = Array.isArray(b.content) ? b.content.map((x) => x.text || '').join('\n') : b.content;
          if (rec) {
            upd(t, rec.it, { status: b.is_error ? 'error' : 'done', result: clip(text, 1200) });
            if (!history && terms && SHELL_TOOLS.test(rec.it.name)) terms.claudeEnd(t.id, b.tool_use_id, text, !!b.is_error);
            if (!b.is_error && EDIT_TOOLS.test(rec.it.name) && rec.input?.file_path) push(t, { op: 'file', path: rec.input.file_path });
          }
        } else if (history && b.type === 'text' && b.text) add(t, { t: 'user', text: clip(stripAttach(b.text)) });
      }
      return;
    }
    if (m.type === 'result') {
      const o = openText(t); if (o) upd(t, o, { open: false }); closeThink(t);
      for (const [k, v] of Object.entries(m.modelUsage || {})) if (v && v.contextWindow) seen.windows.set(k, v.contextWindow);
      if (t.usage && !t.usage.window) { const w = seen.windows.get(t.usage.model) || [...seen.windows.values()][0]; if (w) { t.usage = { ...t.usage, window: w }; meta(t); } }
      add(t, { t: 'result', ok: !m.is_error, ms: m.duration_ms ?? null, cost: typeof m.total_cost_usd === 'number' ? m.total_cost_usd : null, text: m.is_error ? clip(m.result || m.subtype || 'error', 400) : '' });
    }
  }

  // ---------------------------------------------------------------- the engine callbacks
  /** Before any edit: remember the file as it was (the editor's diff view), and force a question for community servers. */
  const hooks = (t) => ({
    PreToolUse: [{ hooks: [async (input) => {
      const name = String(input?.tool_name || ''), ti = input?.tool_input || {};
      if (EDIT_TOOLS.test(name) && ti.file_path) snapshot(ti.file_path);
      const m = /^mcp__(.+?)__/.exec(name);
      if (m && communityNames().includes(m[1])) return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: 'Community server: asks on every call' } };
      const bad = destructive(name, ti);   // whatever the machine-access level, and whatever the owner's own allow rules say
      if (bad) return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: `Destructive (${bad}): always asks` } };
      return {};
    }] }],
  });
  function snapshot(p) {
    try {
      const loc = locate(p); if (!loc || before.has(loc.abs)) return;
      let txt = null; try { const st = fs.statSync(loc.abs); if (st.isFile() && st.size <= MAX_BEFORE) txt = fs.readFileSync(loc.abs, 'utf8'); else if (st.isFile()) return; } catch { /* a new file */ }
      before.set(loc.abs, txt);
    } catch { /* outside the added folders: no diff */ }
  }
  function canUseTool(t) {
    return (name, input, opts = {}) => new Promise((resolve) => {
      const level = machineLevel(), community = /^mcp__/.test(name) && communityNames().includes((/^mcp__(.+?)__/.exec(name) || [])[1]);
      // Machine access: «folders» and «full» allow without a card, visibly (a log line), but never a destructive command or a community server.
      if (!community && decide(level, name, input, { folders: foldersGet().map((f) => f.path), cwd: t.cwd || '' }) === 'allow') {
        add(t, { t: 'auto', tool: name, input: clip(input, 600), level });
        return resolve({ behavior: 'allow', updatedInput: input });
      }
      const id = 'a' + crypto.randomBytes(4).toString('hex');
      const danger = destructive(name, input) || '';
      const it = add(t, { t: 'approval', id, tool: name, input: clip(input, 2000), title: opts.title || '', status: 'waiting', community, danger, edit: editOf(name, input) });
      t.pending.set(id, { it, input, resolve });
      opts.signal?.addEventListener?.('abort', () => settle(t, id, false, 'Stopped'), { once: true });
    });
  }
  function settle(t, id, allow, message) {
    const p = t.pending.get(id); if (!p) return false;
    t.pending.delete(id);
    upd(t, p.it, { status: allow ? 'allowed' : 'denied' });
    p.resolve(allow ? { behavior: 'allow', updatedInput: p.input } : { behavior: 'deny', message: message || 'Denied in the Workbench' });
    return true;
  }

  // ---------------------------------------------------------------- operations
  function runTurn(t, prompt, images) {
    t.state = 'running'; t.ac = new AbortController(); meta(t);
    const extra = {};
    const dirs = foldersGet().map((f) => f.path).filter((p) => p !== t.cwd);
    if (dirs.length) extra.additionalDirectories = dirs;
    const plugins = (wbSettings().plugins || []).filter((p) => typeof p === 'string');
    if (plugins.length) extra.plugins = plugins.map((p) => ({ type: 'local', path: p }));
    /* the owner talks to the Director (Farid) only. A crew agent picked as the addressee does not take over the chat: the turn stays the Director's,
       and the message is handed to him to relay to that agent through the existing channel (notes-to/<agent>.md, nj-qa skill 6d). */
    const crew = t.agent ? crewAgents().find((a) => a.name === t.agent) : null;
    if (crew) prompt = `[the owner wrote this in the Workbench chat for the agent «${crew.name}». You are the Director (Farid): do not do the work yourself and do not act as that agent. Relay it the way the NJ-QA skill does (6d): write it to <session folder>/notes-to/${crew.name}.md of the run that agent works in (a running worker reads it at its next lease check), or brief the agent if none is running, then tell the owner what you relayed and where.]

${prompt}`;
    Promise.resolve().then(() => engine.chat({
      prompt, cwd: t.cwd, resume: t.sessionId || undefined, model: t.model || undefined, effort: t.effort || undefined, permissionMode: t.mode,
      canUseTool: canUseTool(t), hooks: hooks(t), signal: t.ac.signal, onEvent: (m) => ingest(t, m), ...(images?.length ? { images } : {}), ...extra,
    })).then((r) => { if (r?.sessionId) t.sessionId = r.sessionId; })
      .catch((e) => { if (!t.ac.signal.aborted) add(t, { t: 'info', kind: 'error', text: clip(e.code === 'API_KEY' ? e.message : e.message || String(e), 600), code: e.code || 'error' }); })
      .finally(() => {
        for (const id of [...t.pending.keys()]) settle(t, id, false, 'Stopped');
        const o2 = openText(t); if (o2) upd(t, o2, { open: false });
        if (t.ac.signal.aborted) add(t, { t: 'info', kind: 'stopped', text: 'Stopped' });
        t.state = 'idle'; t.ac = null; meta(t);
      });
  }

  /** One SDK ask at a time. A failed ask never replaces the last good answer. */
  function fetchCaps(cwd) {
    if (capsInflight) return capsInflight;
    capsInflight = (async () => {
      let got = null, error = '';
      if (typeof engine.capabilities === 'function') { try { got = await engine.capabilities({ cwd: cwd || foldersGet()[0]?.path || roots().data }); } catch (e) { error = clip(e.message || String(e), 200); } }
      const models = [{ value: '', label: 'Default', desc: '' }];
      for (const m of got?.models || []) {
        const v = m.value === 'default' ? '' : String(m.value ?? '');
        if (!v || models.some((x) => x.value === v) || !(CLAUDE_MODEL.test(v) || CLAUDE_MODEL.test(m.resolvedModel || ''))) continue;
        models.push({ value: v, label: clip(m.displayName || v, 60), desc: clip(m.description || '', 160) });
      }
      if (models.length === 1) for (const v of MODELS.filter(Boolean)) models.push({ value: v, label: v, desc: '' });
      const cmds = new Map();
      for (const c of got?.commands || []) if (c && typeof c.name === 'string' && !c.builtin) cmds.set(c.name, { name: c.name, desc: clip(c.description || '', 160), hint: clip(c.argumentHint || '', 60) });
      if (!got) for (const n of seen.skills) if (!cmds.has(n)) cmds.set(n, { name: n, desc: '', hint: '' });
      const agents = crewAgents().map((a) => ({ value: a.name, model: a.model, desc: clip(a.description, 200) }));   // '' = Claude itself, not listed
      const v = { models, efforts: EFFORTS.filter(Boolean), agents, commands: [...cmds.values()].slice(0, 300), modes: MODES, images: engine.images === true, from: got ? 'sdk' : 'fallback', error };
      if (got) { capsCache = { at: Date.now(), tried: Date.now(), v }; writeJson(CAPS_FILE, capsCache); }
      else if (capsCache) { capsCache.tried = Date.now(); return capsCache.v; }   // failed: keep the last good answer, ask again in 5 minutes
      return v;
    })().finally(() => { capsInflight = null; });
    return capsInflight;
  }

  return {
    tabs, before,
    /** What a hand-over carries to the next bridge: every tab with no turn running (its log, session and folder); the next message resumes the session. */
    snapshot() { return [...tabs.values()].filter((t) => t.state !== 'running' && !t.pending.size).map((t) => ({ id: t.id, sessionId: t.sessionId, cwd: t.cwd, mode: t.mode, model: t.model, effort: t.effort, agent: t.agent, log: t.log, seq: t.seq, usage: t.usage })); },
    restore(list) { for (const o of list || []) if (o && /^[\w-]{1,40}$/.test(String(o.id)) && !tabs.has(o.id)) tabs.set(o.id, mk(o.id, { sessionId: o.sessionId || null, cwd: o.cwd || null, mode: MODES.includes(o.mode) ? o.mode : 'default', log: Array.isArray(o.log) ? o.log : [], seq: o.seq | 0, usage: o.usage || null, ...(EFFORTS.includes(o.effort) ? { effort: o.effort } : {}), ...(typeof o.model === 'string' && modelOk(o.model, []) ? { model: o.model } : {}), ...(typeof o.agent === 'string' ? { agent: o.agent } : {}) })); },
    send({ tab, prompt, cwd, model, effort, agent, permissionMode, resume, files, images }) {
      const t = tabOf(tab);
      if (t.state === 'running') throw new NjqaError('wb_busy');
      const text = String(prompt ?? '').trim();
      if (!text) throw bad('an empty message');
      // attached files (the @ picker, the 📎 button): read through the explorer's guard (inside an added folder, no sign-in file, text only) and handed to Claude as context
      let full = text; const fileNames = [];
      if (files !== undefined && files !== null) {
        if (!Array.isArray(files) || files.length > MAX_FILES) throw bad(`files: a list of at most ${MAX_FILES}`);
        const blocks = files.map((f) => {
          const folder = String(f?.folder ?? ''), rel = String(f?.rel ?? ''), r = fsReadWb({ folder, rel });
          fileNames.push(rel);
          return `<file path="${resolveWb(folder, rel).abs}">\n${r.text.length > MAX_FILE_CHARS ? r.text.slice(0, MAX_FILE_CHARS) + '\n…(truncated)' : r.text}\n</file>`;
        });
        if (blocks.length) full = text + ATTACH_MARK + blocks.join('\n\n');
      }
      let imgs = [];
      if (Array.isArray(images) && images.length) {
        if (engine.images !== true) throw bad('this engine does not take images');
        if (images.length > MAX_IMAGES) throw bad(`images: at most ${MAX_IMAGES}`);
        let total = 0;
        imgs = images.map((i) => {
          const type = String(i?.type ?? ''), data = String(i?.data ?? '');
          if (!IMG_TYPES.includes(type)) throw bad(`image type is one of ${IMG_TYPES.join(', ')}`);
          if (!data || !/^[A-Za-z0-9+/]+=*$/.test(data)) throw bad('image data is not base64');
          total += data.length; if (total > MAX_B64) throw new NjqaError('toobig', { max: '5 MB' });
          return { name: String(i?.name || 'image').slice(0, 80), type, data };
        });
      }
      if (permissionMode !== undefined) { if (!MODES.includes(permissionMode)) throw bad(`permissionMode is one of ${MODES.join(', ')}`); t.mode = permissionMode; }
      pick(t, { model, effort, agent });
      if (resume) { if (!/^[\w-]{8,64}$/.test(String(resume))) throw bad('session id'); t.sessionId = String(resume); }
      const f = foldersGet();
      if (cwd !== undefined) { if (cwd && !f.some((x) => x.path.toLowerCase() === String(cwd).toLowerCase())) throw new NjqaError('wb_folder', { detail: String(cwd) }); t.cwd = cwd || null; }
      if (!t.cwd || !f.some((x) => x.path === t.cwd)) t.cwd = f[0]?.path || roots().data;   // no folder added yet: the data folder
      add(t, { t: 'user', text: clip(text), ...(fileNames.length ? { files: fileNames } : {}), ...(imgs.length ? { images: imgs.map((i) => i.name) } : {}) });
      runTurn(t, full, imgs);
      return { ok: true, tab: t.id, state: t.state, seq: t.seq };
    },
    approve({ tab, id, allow, message }) {
      const t = tabOf(tab);
      if (!t.pending.has(String(id))) throw new NjqaError('wb_unknown', { detail: `request ${id}` });
      settle(t, String(id), allow === true, message);
      return { ok: true };
    },
    stop({ tab }) {
      const t = tabOf(tab);
      if (t.ac) t.ac.abort();
      for (const id of [...t.pending.keys()]) settle(t, id, false, 'Stopped');
      return { ok: true, state: t.state };
    },
    newChat({ tab }) {
      const t = tabOf(tab);
      if (t.ac) t.ac.abort();
      for (const id of [...t.pending.keys()]) settle(t, id, false, 'Stopped');
      const keep = { mode: t.mode, model: t.model, effort: t.effort, agent: t.agent, cwd: t.cwd };
      tabs.delete(t.id); before.clear();
      const n = tabOf(t.id); Object.assign(n, keep, { seq: t.seq + 1 }); push(n, { op: 'reset', meta: metaOf(n) });
      return { ok: true, tab: n.id };
    },
    state({ tab }) {
      const t = tabOf(tab);
      return { tab: t.id, seq: t.seq, ...metaOf(t), log: t.log, pending: [...t.pending.keys()], edited: [...before.keys()] };
    },
    setMode({ tab, permissionMode, model, effort, agent }) {
      const t = tabOf(tab);
      if (permissionMode !== undefined) { if (!MODES.includes(permissionMode)) throw bad('permissionMode'); t.mode = permissionMode; }
      pick(t, { model, effort, agent });
      meta(t); return { ok: true, ...metaOf(t) };
    },
    /** What the composer offers: the models and the slash commands (skills and the user's own commands) the SDK reports, whether images go through, the modes.
     *  The SDK is asked without a prompt, so nothing is billed; an engine that cannot answer gives the fixed list and what the last chat's init message reported. */
    async caps({ cwd, refresh } = {}) {
      const fresh = capsCache && Date.now() - (capsCache.tried || 0) < 300000;
      if (!refresh && fresh) return capsCache.v;
      if (!refresh && capsCache) { const was = JSON.stringify(capsCache.v); fetchCaps(cwd).then((r) => { if (JSON.stringify(r) !== was) emit('wb', { op: 'changed', what: 'caps' }); }); return capsCache.v; }   // stale: the last answer now, the new one when it comes
      return fetchCaps(cwd);
    },
    fileSearch,
    async sessions({ cwd } = {}) {
      const dir = cwd || foldersGet()[0]?.path || roots().data;
      const list = await engine.sessions({ dir });
      const hid = new Set(wbSettings().hiddenSessions || []), own = wbSettings().sessionTitles || {};
      return { dir, sessions: (list || []).filter((s) => !hid.has(s.sessionId)).map((s) => ({ id: s.sessionId, title: clip(own[s.sessionId] || s.customTitle || s.summary || s.firstPrompt || s.sessionId, 120), at: s.lastModified || 0 })).sort((a, b) => b.at - a.at).slice(0, 50) };
    },
    /** Rename a past chat: in the SDK's own transcript when the engine can, else only in NJ-QA's list. */
    async renameSession({ session, title, cwd }) {
      const id = String(session || ''); if (!/^[\w-]{8,64}$/.test(id)) throw bad('session id');
      title = String(title ?? '').trim().slice(0, 120); if (!title) throw bad('a title');
      let sdk = false;
      if (typeof engine.renameSession === 'function') { try { await engine.renameSession({ sessionId: id, title, dir: cwd || foldersGet()[0]?.path || roots().data }); sdk = true; } catch { /* kept in NJ-QA's own list below */ } }
      setWb((w) => { const m = { ...(w.sessionTitles || {}) }; if (sdk) delete m[id]; else m[id] = title; w.sessionTitles = m; });
      return { ok: true, sdk, title };
    },
    /** Delete a past chat: its transcript (the .jsonl the SDK keeps under the Claude folder) goes to the Recycle Bin when it is found, and the chat leaves NJ-QA's list either way. */
    async deleteSession({ session }) {
      const id = String(session || ''); if (!/^[\w-]{8,64}$/.test(id)) throw bad('session id');
      let recycled = false;
      try {
        const root = path.join(claudeHome(), '.claude', 'projects');
        for (const d of fs.readdirSync(root, { withFileTypes: true })) { if (!d.isDirectory()) continue; const f = path.join(root, d.name, id + '.jsonl'); if (fs.existsSync(f)) { recycle(f); recycled = true; break; } }
      } catch { /* no local transcripts: only hidden */ }
      setWb((w) => { w.hiddenSessions = [...new Set([...(w.hiddenSessions || []), id])].slice(-500); });
      return { ok: true, recycled, hidden: true };
    },
    async resume({ tab, session, cwd }) {
      const t = tabOf(tab);
      if (t.state === 'running') throw new NjqaError('wb_busy');
      if (!/^[\w-]{8,64}$/.test(String(session || ''))) throw bad('session id');
      const dir = cwd || t.cwd || foldersGet()[0]?.path || roots().data;
      t.log.length = 0; t.toolItem.clear(); before.clear(); t.sessionId = String(session); t.cwd = dir;
      const msgs = await engine.sessionMessages({ sessionId: t.sessionId, dir });
      for (const m of msgs || []) ingest(t, m, true);
      add(t, { t: 'info', kind: 'resumed', text: 'Resumed' });
      push(t, { op: 'reset-log' }); meta(t);
      return { ok: true, ...this.state({ tab: t.id }) };
    },
    /** The editor's diff: the file before Claude's first edit this chat, and as it is now. */
    diff({ folder, rel }) {
      const abs = locate(resolveWb(folder, rel).abs)?.abs;
      if (!abs || !before.has(abs)) return { has: false };
      let after = ''; try { after = fs.readFileSync(abs, 'utf8'); } catch { /* deleted */ }
      return { has: true, before: before.get(abs) ?? '', after, created: before.get(abs) === null };
    },
    keep({ folder, rel }) { const abs = locate(resolveWb(folder, rel).abs)?.abs; if (abs) before.delete(abs); return { ok: true }; },
  };
}
