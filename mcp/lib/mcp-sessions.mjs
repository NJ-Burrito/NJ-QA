// Which Claude Code / VS Code sessions have an NJ-QA MCP server process running right now.
// A stdio MCP server only exists while a client started it, so its own file in LOCAL/mcp-sessions/<pid>.json, kept while the process lives, IS the
// proof that Claude is connected. The bridge lists the files whose pid is alive; the hub's header shows them.
// shortcut: a recycled pid with a leftover file would read as alive; the server removes its file on exit, and a file is dropped when its pid is gone.
import fs from 'node:fs';
import path from 'node:path';
import { roots } from './paths.mjs';
import { codeStamp } from './version.mjs';
import { pidAlive } from './util.mjs';

const dir = () => path.join(roots().local, 'mcp-sessions');
let mine = null;

/** Called by the MCP server at «initialize»: this process is a live Claude connection. */
export function registerSession(clientInfo = {}) {
  try {
    fs.mkdirSync(dir(), { recursive: true });
    mine = path.join(dir(), `${process.pid}.json`);
    fs.writeFileSync(mine, JSON.stringify({ pid: process.pid, client: String(clientInfo.name || 'unknown').slice(0, 60), client_version: String(clientInfo.version || '').slice(0, 30), started: Date.now(), code: codeStamp() }) + '\n');
    process.on('exit', removeSession);
  } catch { /* the status is a convenience: never break the server for it */ }
}
function removeSession() { if (mine) { try { fs.rmSync(mine, { force: true }); } catch { /* gone */ } mine = null; } }

/** -> [{ pid, client, client_version, started, code, stale }]; stale = the server runs older code than the tool's files now hold (it needs a restart from Claude). */
export function listSessions() {
  const out = [], now = codeStamp();
  let files = []; try { files = fs.readdirSync(dir()); } catch { return out; }
  for (const f of files) {
    if (!/^\d+\.json$/.test(f)) continue;
    let j; try { j = JSON.parse(fs.readFileSync(path.join(dir(), f), 'utf8')); } catch { continue; }
    if (!j || !pidAlive(j.pid)) { try { fs.rmSync(path.join(dir(), f), { force: true }); } catch { /* */ } continue; }
    out.push({ ...j, stale: !!j.code && j.code !== now });
  }
  return out;
}
