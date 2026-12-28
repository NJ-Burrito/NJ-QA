// What version of the tool is this folder, and has its code changed since a process started. A leaf module (no import of another lib file
// except paths), so project, bridge-ctl, firstrun and the tools/ scripts read it without joining a cycle.
import fs from 'node:fs';
import path from 'node:path';
import { roots } from './paths.mjs';

/** The VERSION file of a tool folder, trimmed; `fallback` when it is missing or empty. */
export const readVersion = (home = roots().home, fallback = '0.0.0') => {
  try { return fs.readFileSync(path.join(home, 'VERSION'), 'utf8').trim() || fallback; } catch { return fallback; }
};
export const toolVersion = (home = roots().home) => readVersion(home);
export const cmpVersion = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return Math.sign(d); } return 0; };

/** The bridge's own code (newest mtime of mcp/*.mjs and mcp/lib/*): a bridge whose code changed under it hands over (a
 *  bridge started before an install kept serving the old ops for hours, because VERSION alone can't tell old code from new). */
export function codeStamp(home = roots().home) {
  let m = 0;
  for (const d of [path.join(home, 'mcp'), path.join(home, 'mcp', 'lib')]) {
    try { for (const f of fs.readdirSync(d)) if (/\.(mjs|js|json)$/.test(f)) m = Math.max(m, fs.statSync(path.join(d, f)).mtimeMs); } catch { /* sabotage-ok: a missing folder has no code to stamp */ }
  }
  return Math.round(m);
}
