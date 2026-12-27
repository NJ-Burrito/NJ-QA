// Workbench chat (W-P0): one Claude session per chat, streamed to the hub, on the owner's own Claude login.
// Design: docs/2.0/04-WORKBENCH.md. The engine is Anthropic's Claude Agent SDK (© Anthropic PBC, its own terms), installed by setup
// in engine/node_modules, driving the unmodified `claude` program the user already signs in to (same login as the VS Code extension).
//
// Sign-in rule: his subscription usage only, never API billing. An API key in the environment outranks the
// subscription login, so every key variable is removed before the session starts, and the session's own init report is checked:
// a chat whose apiKeySource is not 'none' is stopped before it sends anything.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { SELF_HOME } from './roots.mjs';

const KEY_VARS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY'];

let sdk = null;
async function loadSdk(home = SELF_HOME) {
  if (sdk) return sdk;
  const p = path.join(home, 'engine', 'node_modules', '@anthropic-ai', 'claude-agent-sdk', 'sdk.mjs');
  if (!fs.existsSync(p)) throw Object.assign(new Error('Claude Agent SDK not installed: run setup (npm ci in engine)'), { code: 'NO_SDK' });
  sdk = await import(pathToFileURL(p).href);
  return sdk;
}

/** The environment a chat runs in: the user's own, minus anything that would bill an API account instead of the subscription. */
export function subscriptionEnv(env = process.env) {
  const out = { ...env };
  for (const k of KEY_VARS) delete out[k];
  return out;
}

/** The `claude` the user signs in to (PATH, then the usual install places); null lets the SDK use its bundled copy. */
export function findClaude(env = process.env) {
  const exe = process.platform === 'win32' ? 'claude.exe' : 'claude';
  const dirs = (env.PATH || env.Path || '').split(path.delimiter).concat([path.join(env.USERPROFILE || env.HOME || '', '.local', 'bin')]);
  for (const d of dirs) { const f = d && path.join(d, exe); if (f && fs.existsSync(f)) return f; }
  return null;
}

/**
 * Run one chat turn (or resume a session) and stream every SDK message to onEvent.
 *   chat({ prompt, cwd, resume, model, effort, agent, agents, permissionMode, canUseTool, onEvent, signal }) -> { sessionId, result, apiKeySource }
 * canUseTool(toolName, input) -> {behavior:'allow', updatedInput} | {behavior:'deny', message}: the hub's ✅ Allow / ❌ Deny card.
 */
export async function chat(o) {
  const { query } = await loadSdk(o.home);
  const ac = new AbortController();
  if (o.signal) o.signal.addEventListener('abort', () => ac.abort(), { once: true });
  const claude = findClaude();
  // images (the composer's 📎 / paste): the prompt goes in as one streaming user message with image blocks in front of the text
  const prompt = o.images?.length
    ? (async function* () { yield { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: [...o.images.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: i.data } })), { type: 'text', text: o.prompt }] } }; })()
    : o.prompt;
  const q = query({
    prompt,
    options: {
      cwd: o.cwd || process.cwd(),
      env: subscriptionEnv(),
      abortController: ac,
      includePartialMessages: true,
      ...(claude ? { pathToClaudeCodeExecutable: claude } : {}),
      ...(o.resume ? { resume: o.resume } : {}),
      ...(o.model ? { model: o.model } : {}),
      ...(o.effort ? { effort: o.effort } : {}),                                // SDK Options.effort: low | medium | high | xhigh | max
      ...(o.agent && o.agents ? { agent: o.agent, agents: o.agents } : {}),      // SDK Options.agent: the main thread runs as that agent (its prompt, tools and model)
      ...(o.permissionMode ? { permissionMode: o.permissionMode } : {}),
      ...(o.permissionMode === 'bypassPermissions' ? { allowDangerouslySkipPermissions: true } : {}),   // the SDK refuses bypassPermissions without this flag
      ...(o.canUseTool ? { canUseTool: async (name, input, opts) => o.canUseTool(name, input, opts) } : {}),
      ...(o.hooks ? { hooks: o.hooks } : {}),                                     // Workbench: edit snapshots, forced asks for community servers
      ...(o.additionalDirectories?.length ? { additionalDirectories: o.additionalDirectories } : {}),
      ...(o.plugins?.length ? { plugins: o.plugins } : {}),
      settingSources: ['user', 'project', 'local'],   // his skills, plugins, agents, MCP servers and settings, as in VS Code
    },
  });
  const out = { sessionId: null, result: null, apiKeySource: null, isError: false };
  for await (const m of q) {
    if (m.type === 'system' && m.subtype === 'init') {
      out.sessionId = m.session_id; out.apiKeySource = m.apiKeySource;
      if (m.apiKeySource && m.apiKeySource !== 'none') {   // would bill an API account: stop before the first request
        ac.abort();
        throw Object.assign(new Error(`refused: this chat would use an API key (${m.apiKeySource}), not the subscription`), { code: 'API_KEY' });
      }
    }
    if (o.onEvent) o.onEvent(m);
    if (m.type === 'result') { out.result = m.result ?? null; out.isError = !!m.is_error; }
  }
  return out;
}

// ------------------------------------------------------------------ Workbench helpers (W-P1..W-P3): no model call in any of them
/** Every MCP server the SDK would connect for this folder, with its live status (connected | failed | needs-auth | pending | disabled).
 *  Starts the unmodified `claude` in streaming-input mode, sends no prompt (so nothing is billed), reads the status, closes it. */
export async function mcpStatus(o = {}) {
  const { query } = await loadSdk(o.home);
  const ac = new AbortController();
  let release; const hold = new Promise((r) => { release = r; });
  async function* idle() { await hold; }
  const claude = findClaude();
  const q = query({ prompt: idle(), options: { cwd: o.cwd || process.cwd(), env: subscriptionEnv(), abortController: ac, settingSources: ['user', 'project', 'local'], ...(claude ? { pathToClaudeCodeExecutable: claude } : {}) } });
  const timer = setTimeout(() => ac.abort(), o.timeoutMs || 45000);
  try {
    await q.initializationResult();
    let list = await q.mcpServerStatus();
    // servers connect in the background: ask again for a few seconds until none is 'pending' (then the answer is the real status)
    for (let i = 0; i < (o.settleTries ?? 12) && (list || []).some((s) => s.status === 'pending'); i++) { await new Promise((r) => setTimeout(r, 1000)); list = await q.mcpServerStatus(); }
    return (list || []).map((s) => ({ name: s.name, status: s.status, error: s.error || '', scope: s.scope || '', source: s.source || '', tools: (s.tools || []).length, server: s.serverInfo?.name || '' }));
  } finally { clearTimeout(timer); release(); try { q.close?.(); } catch { /* closed */ } ac.abort(); }
}

/** Past sessions of a folder (the SDK reads the transcripts the VS Code extension and the CLI share). */
export async function sessions(o = {}) { const { listSessions } = await loadSdk(o.home); return listSessions({ dir: o.dir, limit: 50 }); }
export async function sessionMessages(o = {}) { const { getSessionMessages } = await loadSdk(o.home); return getSessionMessages(o.sessionId, { dir: o.dir }); }

/** What the composer offers, from the SDK itself and without a prompt (nothing is billed): the models it accepts and the slash commands (skills, the user's own commands). */
export async function capabilities(o = {}) {
  const { query } = await loadSdk(o.home);
  const ac = new AbortController();
  let release; const hold = new Promise((r) => { release = r; });
  async function* idle() { await hold; }
  const claude = findClaude();
  const q = query({ prompt: idle(), options: { cwd: o.cwd || process.cwd(), env: subscriptionEnv(), abortController: ac, settingSources: ['user', 'project', 'local'], ...(claude ? { pathToClaudeCodeExecutable: claude } : {}) } });
  const timer = setTimeout(() => ac.abort(), o.timeoutMs || 45000);
  try {
    await q.initializationResult();
    const [models, commands] = await Promise.all([q.supportedModels().catch(() => []), q.supportedCommands().catch(() => [])]);
    return { models: models || [], commands: commands || [] };
  } finally { clearTimeout(timer); release(); try { q.close?.(); } catch { /* closed */ } ac.abort(); }
}
export async function renameSession(o = {}) { const { renameSession: r } = await loadSdk(o.home); return r(o.sessionId, o.title, { dir: o.dir }); }

export const engine = { chat, mcpStatus, sessions, sessionMessages, capabilities, renameSession, images: true };
