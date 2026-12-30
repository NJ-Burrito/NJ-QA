// The npm packages in engine/node_modules: is every one really there, and put them back when not.
//   node tools/engine-packages.mjs check      exit 0 = complete, 1 = not (changes nothing)
//   node tools/engine-packages.mjs install    does nothing when complete; else installs beside the live folder, proves it, then swaps
// setup.ps1 trusted a stamp plus «the folder exists»; on 2026-12-30 something emptied the folder's files and every setup still said «already».
// So the answer comes from the files. A failed download leaves the packages that were there as they were.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { roots } from '../mcp/lib/paths.mjs';
import { readJson } from '../mcp/lib/util.mjs';

const RECORD = '.njqa-files.json';   // inside node_modules: how many files a proven install had
const fits = (list, me) => !list || (!list.includes(`!${me}`) && (list.every((x) => x.startsWith('!')) || list.includes(me)));
const count = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && e.name !== RECORD).length;

// a package made for one system carries its program (esbuild.exe): a cleaner took only that file and left package.json, so the version alone proved nothing (2026-12-30)
const hollow = (dir) => !fs.readdirSync(dir, { recursive: true }).some((f) => /\.(exe|node|dll)$/i.test(String(f)));

/** What is wrong with <engine>/node_modules; '' = every package the lock file wants on this computer is there, at its version, with its files. */
export function problem(engine, modules = path.join(engine, 'node_modules')) {
  const lock = readJson(path.join(engine, 'package-lock.json'), null)?.packages;
  if (!lock) return 'engine/package-lock.json is missing or damaged';
  const bad = Object.entries(lock).filter(([rel, p]) => rel && !p.link && fits(p.os, process.platform) && fits(p.cpu, process.arch)
    && readJson(path.join(modules, path.relative('node_modules', rel), 'package.json'), null)?.version !== p.version).map(([rel]) => rel.replace(/^node_modules\//, ''));
  if (bad.length) return `${bad.length} package(s) missing or another version (${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ', …' : ''})`;
  const empty = process.platform === 'win32' ? Object.entries(lock).filter(([rel, p]) => rel && !p.link && p.os && fits(p.os, process.platform) && fits(p.cpu, process.arch) && hollow(path.join(modules, path.relative('node_modules', rel)))) : [];
  if (empty.length) return `the program is missing from ${empty.map(([rel]) => rel.replace(/^node_modules\//, '')).join(', ')}`;
  const want = readJson(path.join(modules, RECORD), null)?.files;   // none: installed by npm itself, before this check existed
  const have = want ? count(modules) : 0;
  return want && have < want ? `${want - have} file(s) missing` : '';
}

const npmCi = (cwd) => {
  const r = spawnSync('npm ci --ignore-scripts --no-audit --no-fund --prefer-offline', { cwd, shell: true, encoding: 'utf8', windowsHide: true });
  return { ok: r.status === 0, out: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}`.trim() };
};
const sameFile = (a, b) => { try { return fs.statSync(a).size === fs.statSync(b).size && fs.readFileSync(a).equals(fs.readFileSync(b)); } catch { return false; } };

export function install(engine, local, npm = npmCi) {
  const was = problem(engine);
  if (!was) return { ok: true, changed: false };
  fs.mkdirSync(local, { recursive: true });
  const stage = fs.mkdtempSync(path.join(local, 'engine-')), fresh = path.join(stage, 'node_modules'), live = path.join(engine, 'node_modules');
  try {
    for (const f of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(engine, f), path.join(stage, f));
    const r = npm(stage), why = r.ok ? problem(engine, fresh) : r.out.slice(-1500);
    if (!r.ok || why) return { ok: false, was, why };
    fs.writeFileSync(path.join(fresh, RECORD), JSON.stringify({ files: count(fresh) }));
    try {
      if (fs.existsSync(live)) fs.renameSync(live, path.join(stage, 'old'));
      fs.renameSync(fresh, live);
    } catch {   // a program holds a file in the live folder (esbuild.exe), or another drive: fill the folder in place, leaving identical files alone
      fs.cpSync(fresh, live, { recursive: true, force: true, filter: (s, d) => !(fs.statSync(s).isFile() && sameFile(s, d)) });
    }
    const left = problem(engine);
    return { ok: !left, changed: true, was, why: left };
  } catch (e) { return { ok: false, was, why: String(e.message) };
  } finally { try { fs.rmSync(stage, { recursive: true, force: true, maxRetries: 3 }); } catch { /* sabotage-ok: a staging copy still in use is only leftover space */ } }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const R = roots(), engine = path.join(R.home, 'engine');
  const why = problem(engine);
  const out = process.argv[2] === 'install' ? install(engine, R.local) : { ok: !why, why };
  process.stdout.write(JSON.stringify(out) + '\n');
  process.exitCode = out.ok ? 0 : 1;
}
