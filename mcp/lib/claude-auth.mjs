// The Claude account of the Workbench chat (Settings → بيانات الدخول → «🤖 حساب Claude»): sign-in state, sign in, sign out, all through the
// unmodified `claude` program (`claude auth status|login|logout`), the same login the Agent SDK chat uses (agent.mjs).
//
// Rules: the chat runs on his own Claude SUBSCRIPTION only. Anything other than a claude.ai login (an API key, the
// Anthropic Console, Bedrock/Vertex) is reported as "not subscription" and the chat stays off, exactly as agent.mjs refuses it.
// This module never reads a credentials file, never prints or stores a token: it only parses the CLI's own `auth status` JSON, keeps
// loggedIn / authMethod / apiProvider / subscriptionType / email, and drops everything else (org, ids, paths).
// Every spawn is hidden and has a timeout. A missing `claude` is a state (with how to install), not a crash.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { findClaude, subscriptionEnv } from './agent.mjs';

const INSTALL_HINT = 'Install Claude Code from https://claude.ai/download (Windows: winget install Anthropic.ClaudeCode), then press «Check again».';
const STATUS_MS = 15000, LOGOUT_MS = 20000, LOGIN_MS = 300000;   // login waits at most 5 minutes for the browser, then the program is stopped

/** What to run: NJQA_CLAUDE_BIN (tests; a .mjs runs under node), else the `claude` the chat uses. null = not installed. */
function claudeBin(env = process.env) {
  const b = env.NJQA_CLAUDE_BIN || findClaude(env);
  return b ? { cmd: /\.m?js$/i.test(b) ? process.execPath : b, pre: /\.m?js$/i.test(b) ? [b] : [], name: path.basename(b) } : null;
}

/** One `claude <args>` run, hidden, with a timeout: { code, stdout, stderr, timedOut } (code null when it could not start). */
export function runClaude(args, { timeout = STATUS_MS, env = process.env } = {}) {
  const bin = claudeBin(env);
  if (!bin) return Promise.resolve({ code: null, stdout: '', stderr: '', missing: true });
  return new Promise((resolve) => {
    let out = '', err = '', done = false, timedOut = false;
    const fin = (r) => { if (done) return; done = true; clearTimeout(timer); resolve({ stdout: out, stderr: err, timedOut, ...r }); };
    let child;
    try { child = spawn(bin.cmd, [...bin.pre, ...args], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: subscriptionEnv(env) }); } catch (e) { return fin({ code: null, error: e.code || 'SPAWN' }); }
    const timer = setTimeout(() => { timedOut = true; try { child.kill(); } catch { /* gone */ } fin({ code: null }); }, timeout);
    child.stdout.on('data', (d) => { out += d; if (out.length > 65536) out = out.slice(-65536); });
    child.stderr.on('data', (d) => { err += d; if (err.length > 65536) err = err.slice(-65536); });
    child.on('error', (e) => fin({ code: null, error: e.code || 'SPAWN', missing: e.code === 'ENOENT' }));
    child.on('close', (code) => fin({ code }));
  });
}

/** Anything that looks like a secret never leaves this module (the CLI should not print one; this is the belt). */
export const scrub = (s) => String(s || '').replace(/\b(sk-ant-[\w-]+|[A-Za-z0-9_-]{24,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}|(?:Bearer|token|key)[=: ]+\S{12,})/gi, '[redacted]');
/** a@b.com -> a***@b.com, for logs and MCP output (the hub shows the owner his own full address). */
export const redactEmail = (e) => (typeof e === 'string' && /^[^@\s]+@[^@\s]+$/.test(e) ? e[0] + '***@' + e.split('@')[1] : e || '');

/** Turn `claude auth status --json` into the verdict the UI shows. Pure, so the tests feed it every shape. */
export function parseStatus(stdout, code) {
  let j = null;
  try { j = JSON.parse(String(stdout || '').trim().slice(String(stdout || '').indexOf('{'))); } catch { /* not JSON */ }
  if (!j || typeof j !== 'object') return null;
  const signedIn = j.loggedIn === true;
  const am = String(j.authMethod || ''), provider = String(j.apiProvider || 'firstParty');
  const method = !signedIn ? 'none' : am === 'claude.ai' && provider === 'firstParty' ? 'subscription' : /api|key|token/i.test(am) ? 'api-key' : /console/i.test(am) ? 'console' : am || 'other';
  const subscription = signedIn && method === 'subscription';
  return { signedIn, method, subscription, plan: signedIn && j.subscriptionType ? String(j.subscriptionType) : '', email: signedIn && typeof j.email === 'string' ? j.email : '',
    provider: provider === 'firstParty' ? '' : provider, state: !signedIn ? 'signed-out' : subscription ? 'ok' : 'not-subscription', exit: code };
}

let login = null;   // the running `claude auth login`: { child, at }

/**
 * { ok, state: ok | not-subscription | signed-out | waiting | missing | error, signedIn, method, subscription, plan, email, message }.
 * 'waiting' = a sign-in started from here is still waiting for the browser (also when switching account: the old account is shown until it ends).
 */
export async function authStatus({ env = process.env } = {}) {
  const r = await runClaude(['auth', 'status', '--json'], { env });
  if (r.missing || claudeBin(env) === null) return { ok: false, state: 'missing', signedIn: false, method: 'none', subscription: false, plan: '', email: '', message: INSTALL_HINT };
  const p = parseStatus(r.stdout, r.code);
  if (!p) return { ok: false, state: 'error', signedIn: false, method: 'none', subscription: false, plan: '', email: '', message: r.timedOut ? 'claude auth status timed out' : scrub((r.stderr || r.stdout || `exit ${r.code}`).trim().split(/\r?\n/)[0]).slice(0, 200) };
  return { ok: true, ...p, state: login ? 'waiting' : p.state, message: p.state === 'not-subscription' ? 'Not a subscription login: the chat stays off (NJ-QA uses your Claude subscription only).' : '' };
}

/** Start the claude.ai (subscription) sign-in: the browser opens for the owner to finish; returns at once, the state then reads 'waiting'. */
export async function authLogin({ email, env = process.env } = {}) {
  const bin = claudeBin(env);
  if (!bin) return authStatus({ env });
  if (!login) {
    const args = [...bin.pre, 'auth', 'login', '--claudeai', ...(typeof email === 'string' && /^[^@\s]+@[^@\s]+$/.test(email) ? ['--email', email] : [])];
    const child = await new Promise((resolve) => {
      let c; try { c = spawn(bin.cmd, args, { windowsHide: true, stdio: 'ignore', env: subscriptionEnv(env) }); } catch { return resolve(null); }
      c.once('error', () => resolve(null)); c.once('spawn', () => resolve(c));
    });
    if (!child) return { ok: false, state: 'error', signedIn: false, method: 'none', subscription: false, plan: '', email: '', message: 'Could not start `claude auth login`.' };
    const mine = { child, at: Date.now() };
    process.once('exit', () => { try { child.kill(); } catch { /* gone */ } });   // the sign-in never outlives the bridge
    login = mine;
    const end = () => { if (login === mine) login = null; clearTimeout(t); };
    const t = setTimeout(() => { try { child.kill(); } catch { /* gone */ } end(); }, LOGIN_MS); t.unref?.();
    child.once('exit', end); child.once('error', end);
  }
  return { ...(await authStatus({ env })), state: 'waiting', ok: true };
}

/** Sign out. Only with confirm === true (the UI's own dialog); anything else is refused before a process starts. */
export async function authLogout({ confirm, env = process.env } = {}) {
  if (confirm !== true) throw Object.assign(new Error('claude.auth.logout needs confirm:true (the hub asks the owner first)'), { code: 'CONFIRM' });
  if (login) { try { login.child.kill(); } catch { /* gone */ } login = null; }
  const r = await runClaude(['auth', 'logout'], { timeout: LOGOUT_MS, env });
  const st = await authStatus({ env });
  return { ...st, logout: r.code === 0 ? 'done' : r.missing ? 'missing' : 'failed' };
}

/** Test hook: forget a login this process started (stops it). */
export function _reset() { if (login) { try { login.child.kill(); } catch { /* gone */ } login = null; } }
