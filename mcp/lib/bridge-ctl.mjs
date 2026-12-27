// Finding, starting, calling and stopping the bridge from node (the MCP tools, the CLI, the launcher's `launch` step).
// LOCAL/bridge.json names the running bridge (pid, port, token); a stale file (dead pid, no answer) is ignored.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { roots } from './paths.mjs';
import { NjqaError } from './messages.mjs';
import { toolVersion, codeStamp } from './version.mjs';
import { sleep, pidAlive, samePath } from './util.mjs';
import { jobEnv } from './job.mjs';

export const bridgeFile = (local = roots().local) => path.join(local, 'bridge.json');
/** bridge.json as written, whether or not that bridge still runs; null when it is missing or unreadable. */
export function readBridgeFile(local) {
  try { return JSON.parse(fs.readFileSync(bridgeFile(local), 'utf8')); } catch { return null; }
}

export function readBridge() {
  const j = readBridgeFile();
  return j && j.port && j.token && pidAlive(j.pid) ? j : null;
}

const liveStub = () => path.join(roots().live, 'bridge.js');
/** LOCAL/live/bridge.js says "no bridge" (a tombstone) when none runs, so the hub's one look for it never fails as a missing file. */
const TOMBSTONE = `window.__NJQA_PUSH({"v":1,"kind":"bridge","id":"main","rev":1,"at":"","data":{"down":true}});
`;
export function writeStub({ force = false } = {}) {
  try {
    if (!force && fs.existsSync(liveStub())) return false;
    fs.mkdirSync(roots().live, { recursive: true }); fs.writeFileSync(liveStub(), TOMBSTONE); return true;
  } catch { return false; }
}

async function post(info, body, timeout) {
  const r = await fetch(`http://127.0.0.1:${info.port}/rpc`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-njqa-token': info.token }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
  return r.json();
}

export async function bridgeAlive(info = readBridge()) {
  if (!info) return false;
  try { const r = await fetch(`http://127.0.0.1:${info.port}/health`, { signal: AbortSignal.timeout(1500) }); return (await r.json()).name === 'njqa-bridge'; } catch { return false; }
}

/** Start a bridge for this LOCAL folder unless a current one runs. -> its bridge.json content. An old version or another tool folder is asked to stop first. */
export async function ensureBridge({ idle } = {}) {
  let info = readBridge(), replacing = false;
  if (info && await bridgeAlive(info)) {
    if (info.version === toolVersion() && info.code === codeStamp() && samePath(info.home, roots().home)) return info;
    await stopBridge(); replacing = true;
  }
  const R = roots();
  // a hub window attached to the stopped bridge needs time to find this one (a hidden window does not poll): same grace as bridge.mjs's own hand-over
  const args = [path.join(R.home, 'mcp', 'bridge.mjs'), ...(idle ? ['--idle', String(idle)] : []), ...(replacing ? ['--grace', '1800'] : [])];
  const child = spawn(process.execPath, args, { detached: true, stdio: 'ignore', windowsHide: true, env: jobEnv() });
  child.on('error', () => {});
  child.unref();
  for (let i = 0; i < 60; i++) {
    await sleep(150);
    info = readBridge();
    if (info && await bridgeAlive(info)) return info;
  }
  throw new NjqaError('bridge_down');
}

/** One operation on the bridge (the same names the hub's page uses). start:true starts one when none runs (it ends itself when idle). */
export async function bridgeCall(op, args = {}, { start = false, timeout = 20000 } = {}) {
  let info = readBridge();
  if (!(info && await bridgeAlive(info))) {
    if (!start) throw new NjqaError('bridge_down');
    info = await ensureBridge();
  }
  let res;
  try { res = await post(info, { op, args }, timeout); } catch (e) {
    // a refused connection means the request never ran: the bridge handed over between our look and our call, so find its successor once
    const refused = e?.cause?.code === 'ECONNREFUSED';
    let next = null;
    if (refused) for (let i = 0; i < 6 && !next; i++) { await sleep(100); const n = readBridge(); if (n && n.token !== info.token && await bridgeAlive(n)) next = n; }
    if (!next) throw Object.assign(new NjqaError('bridge_down'), { cause: e });
    try { res = await post(next, { op, args }, timeout); } catch (e2) { throw Object.assign(new NjqaError('bridge_down'), { cause: e2 }); }
  }
  if (!res.ok) throw Object.assign(new Error(res.error?.message || 'bridge error'), { code: res.error?.code || 'error', message_ar: res.error?.message_ar });
  return res.result;
}

/** Tell a running bridge something changed (a file a tool wrote); silent when none runs. */
export async function bridgeNotify(event, data = {}) {
  try { const info = readBridge(); if (info) await post(info, { op: 'notify', args: { event, data } }, 1500); } catch { /* the hub catches up on its next read */ }
}

export async function stopBridge() {
  const info = readBridge();
  if (!info) return { ok: true, running: false };
  try { await post(info, { op: 'bridge.shutdown', args: {} }, 3000); } catch { /* going down */ }
  for (let i = 0; i < 30 && pidAlive(info.pid); i++) await sleep(100);
  if (pidAlive(info.pid)) { try { process.kill(info.pid); } catch { /* gone */ } }
  return { ok: true, running: false, stopped: info.pid };
}
