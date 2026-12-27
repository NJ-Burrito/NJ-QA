// Shared by the extractors (docs/2.0/03-ARCHITECTURE.md section 3). Every child process goes through run(): windowsHide, a timeout, and a
// clear error naming the tool when it is not installed (D7: no visible windows; E2: a missing tool fails the source, never crashes).
import '../mcp/lib/hide-windows.cjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export class ToolMissing extends Error {}

/** Run a program hidden; resolves {code, stdout, stderr}. ENOENT becomes ToolMissing("<tool> not found ..."). */
export function run(cmd, args = [], { timeout = 120000, cwd, env, tool = cmd } = {}) {
  return new Promise((resolve, reject) => {
    let out = ''; let err = ''; let done = false;
    const fin = (f, v) => { if (!done) { done = true; clearTimeout(timer); f(v); } };
    const full = env ? { ...process.env, ...env } : { ...process.env };
    // Windows PowerShell 5.1 started from a PowerShell 7 parent inherits 7's PSModulePath and cannot load its own modules
    // (Get-AuthenticodeSignature: "module could not be loaded"); without the variable it rebuilds its default
    if (/^powershell(\.exe)?$/i.test(cmd)) for (const k of Object.keys(full)) if (k.toLowerCase() === 'psmodulepath') delete full[k];
    const child = spawn(cmd, args, { cwd, env: full, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } fin(reject, new Error(`${tool} timed out after ${timeout} ms`)); }, timeout);
    child.stdout.on('data', (d) => { out += d.toString('utf8'); });
    child.stderr.on('data', (d) => { err += d.toString('utf8'); });
    child.on('error', (e) => fin(reject, e.code === 'ENOENT' ? new ToolMissing(`${tool} not found on PATH`) : e));
    child.on('close', (code) => fin(resolve, { code, stdout: out, stderr: err }));
  });
}

export function must(file) {
  if (!file || !fs.existsSync(file)) throw new Error(`not found: ${file}`);
  return file;
}

export const emptyFacts = (type, summary = '') => ({ v: 1, type, summary, entities: [], screens: [], fields: [], outcomes: [], risks: [], files: [], meta: {} });

const line = (x) => (typeof x === 'string' ? x : [x.id, x.name, x.kind || x.type].filter(Boolean).join(' · ') || JSON.stringify(x));

/** facts.json + facts.md in outDir (the extractor contract). Returns the facts. */
export function writeFacts(outDir, facts) {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'facts.json'), JSON.stringify(facts, null, 1), 'utf8');
  const md = [`# ${facts.type}: ${facts.summary}`.slice(0, 300), ''];
  for (const k of ['entities', 'screens', 'fields', 'outcomes', 'risks', 'files']) {
    if (!facts[k].length) continue;
    md.push(`## ${k} (${facts[k].length})`, ...facts[k].slice(0, 200).map((x) => `- ${line(x)}`), facts[k].length > 200 ? `- … ${facts[k].length - 200} more in facts.json` : '', '');
  }
  const meta = Object.entries(facts.meta || {});
  if (meta.length) md.push('## meta', ...meta.map(([k, v]) => `- ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`), '');
  fs.writeFileSync(path.join(outDir, 'facts.md'), md.join('\n'), 'utf8');
  return facts;
}

const q = (s) => String(s).replace(/'/g, "''");
/** Unpack a .zip or .7z into dest (PowerShell Expand-Archive / unzip / 7-Zip). */
export async function unpack(file, dest) {
  fs.mkdirSync(dest, { recursive: true });
  let r;
  if (/\.7z$/i.test(file)) {
    const cands = ['7z', '7za', '7zz', 'C:/Program Files/7-Zip/7z.exe', 'C:/Program Files (x86)/7-Zip/7z.exe'];
    for (const c of cands) {
      if (path.isAbsolute(c) && !fs.existsSync(c)) continue;
      try { r = await run(c, ['x', '-y', `-o${dest}`, file], { tool: '7z', timeout: 300000 }); break; } catch (e) { if (!(e instanceof ToolMissing)) throw e; }
    }
    if (!r) throw new ToolMissing('7z (7-Zip) not found on PATH or in Program Files');
  } else if (process.platform === 'win32') {
    r = await run('powershell', ['-NoProfile', '-NonInteractive', '-Command', `Expand-Archive -LiteralPath '${q(file)}' -DestinationPath '${q(dest)}' -Force`], { tool: 'powershell', timeout: 300000 });
  } else {
    r = await run('unzip', ['-o', '-q', file, '-d', dest], { tool: 'unzip', timeout: 300000 });
  }
  if (r.code !== 0) throw new Error(`unpack failed: ${(r.stderr || r.stdout).trim().slice(0, 300)}`);
  return dest;
}

/** Entry names of a .zip read from its central directory (no tool, no inflate). */
export function zipNames(file) {
  const b = fs.readFileSync(file);
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('not a zip archive');
  const n = b.readUInt16LE(e + 10);
  let p = b.readUInt32LE(e + 16);
  const names = [];
  for (let i = 0; i < n && b.readUInt32LE(p) === 0x02014b50; i++) {
    const len = b.readUInt16LE(p + 28);
    names.push(b.toString('utf8', p + 46, p + 46 + len));
    p += 46 + len + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return names;
}
