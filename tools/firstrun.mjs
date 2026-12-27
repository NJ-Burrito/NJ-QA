#!/usr/bin/env node
// First run of this NJ-QA folder copy for this version, as a standalone command (Node >= 20, no dependencies).
//   node tools/firstrun.mjs            run the first-run steps if this (install-id, VERSION) has no record; repair a step whose check fails
//   node tools/firstrun.mjs --status   what is recorded, read only
//   node tools/firstrun.mjs --remove   undo: desktop.ini files NJ-QA wrote (to the Recycle Bin), the folders' +r, this copy's marker entries
// The logic is mcp/lib/firstrun.mjs (also what `mcp/cli.mjs launch` and setup call): install-id in the folder, marker in
// DATA/state/first-run.json {installId: {version: {at, steps}}}, steps defaults.js + folder-icons. The desktop shortcut is setup's job
// (its code is inline in setup.ps1 and not callable); setup records it with `cli.mjs first-run --done shortcut`.
// Output: one JSON line. Exit 0, also when a step could not run (it is retried at the next launch).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { roots } from '../mcp/lib/paths.mjs';
import { atomicWrite, readJson, sendToRecycleBin, repaintShell } from '../mcp/lib/util.mjs';
import { firstRun, firstRunInfo, markerFile, OWNER } from '../mcp/lib/firstrun.mjs';

const win = process.platform === 'win32';
const iniText = (f) => { try { const b = fs.readFileSync(f); return b[0] === 0xff && b[1] === 0xfe ? b.subarray(2).toString('utf16le') : b.toString('latin1'); } catch { return null; } };

// every folder of HOME (first run puts an icon in every shipped folder), never inside node_modules or .git
const allDirs = (d, out = [d]) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory() && e.name !== 'node_modules' && e.name !== '.git') { const c = path.join(d, e.name); out.push(c); allDirs(c, out); }
  return out;
};

/** Undo first-run for this copy. Only desktop.ini files carrying Owner=njqa, in HOME and every folder below it. -> { removed[], marker } */
export function remove({ home = roots().home, data = roots().data, notify = !process.env.NJQA_NO_SHELL_NOTIFY } = {}) {
  const dirs = allDirs(home);
  const ours = dirs.map((d) => ({ d, ini: path.join(d, 'desktop.ini') })).filter(({ ini }) => (iniText(ini) || '').includes(OWNER));
  if (win && ours.length) {
    for (const { ini } of ours) spawnSync('attrib', ['-s', '-h', ini], { windowsHide: true, stdio: 'ignore' });
    const r = sendToRecycleBin(ours.map((o) => o.ini), 'DeleteFile');
    if (r.status !== 0) throw new Error('could not move desktop.ini to the Recycle Bin: ' + String(r.stderr).slice(0, 200));
    for (const { d } of ours) spawnSync('attrib', ['-r', d], { windowsHide: true, stdio: 'ignore' });
    if (notify) repaintShell();
  }
  // marker: this copy's id only; other copies' entries stay
  let marker = false;
  const id = (iniText(path.join(home, 'install-id')) || '').trim();
  const mf = markerFile(data), m = readJson(mf, null);
  if (id && m && m[id]) { delete m[id]; atomicWrite(mf, JSON.stringify(m, null, 1)); marker = true; }
  return { removed: ours.map((o) => path.relative(home, o.d) || '.'), marker };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  try {
    const r = args.includes('--remove') ? { action: 'remove', ...remove() }
      : args.includes('--status') ? { action: 'status', info: firstRunInfo() }
      : (({ install_id, version, first, ran }) => ({ action: 'first-run', install_id, version, first, ran }))(firstRun());
    process.stdout.write(JSON.stringify(r) + '\n');
  } catch (e) { process.stderr.write(JSON.stringify({ code: 'error', message: e.message }) + '\n'); process.exitCode = 1; }
}
