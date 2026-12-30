// NJ-QA updater: replaces the tool's core files from a package (folder, .zip or .7z) and nothing else (docs/UPDATING.md).
//   node tools/update.mjs inspect <package>                   what it is and what would change (JSON), changes nothing
//   node tools/update.mjs apply <package> --yes [--allow-downgrade] [--allow-removals] [--setup full|lite|none] [--home <folder>] [--status <file>] [--job <id>]
//     <package> may be the word `latest`: the newest GitHub release is downloaded and checked first (mcp/lib/update-online.mjs).
//     --yes is the consent: without it nothing is changed and the plan comes back (code confirm_required). --status: progress as JSON
//     (state, step, pct, from, to, message, ok, code), rewritten at every step; the hub's update card and the update_status MCP tool read it.
//     No dialog anywhere: the hub card, the MCP tools (update_inspect / update_apply) and tools/update.ps1 all end here.
// Personal data lives outside the tool folder (NJ-QA-data, %LOCALAPPDATA%\NJ-QA) and is never opened here. Inside the tool folder only
// files the package's MANIFEST.sha256 lists are written; install-id, NJ-QA.exe, node_modules, *.local.json, *.lnk (the data-folder shortcut) and anything not listed stay.
// Order: extract -> verify every hash -> refuse a downgrade unless allowed -> back up what will change to LOCAL\backups\<from>-<time>
// (last 3 kept) -> swap -> setup /quiet (skills, agents, MCP, exe if its source changed, first run + migrations, stamp-hub) -> check.
// Any failure after the backup restores it. Log: LOCAL\logs\update.log. Last stdout line: one JSON result.
// Tests: NJQA_UPDATE_FAIL=after-swap|setup simulates a failure at that point.
// Imports: STATIC only, and only from mcp/lib. Every static import is loaded before the swap starts, so replacing tools/ and mcp/lib/ under the running
// update is harmless; a dynamic import() would read the new files half way through the swap, so there is none and none may be added.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { homeFromEnv } from '../mcp/lib/roots.mjs';
import { roots } from '../mcp/lib/paths.mjs';
import { readVersion as readVer, cmpVersion } from '../mcp/lib/version.mjs';
import { downloadLatest, updateCheck, isSource } from '../mcp/lib/update-online.mjs';
import { samePath as same, isoOfMs, sendToRecycleBin } from '../mcp/lib/util.mjs';
import { writeProgress } from '../mcp/lib/job.mjs';
import { BASE, readBase, planMerge } from '../mcp/lib/edition-merge.mjs';
const SELF_HOME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = 'MANIFEST.sha256';
const MUST = ['VERSION', 'hub/index.html', 'mcp/server.mjs', 'launcher/NJQA.cs', 'tools/setup.ps1'];
// never written by an update, whatever a manifest says
const PROTECTED = [/^install-id$/i, /^NJ-QA\.exe$/i, /(^|\/)desktop\.ini$/i, /(^|\/)node_modules(\/|$)/i, /\.local\.json$/i, /(^|\/)\.njqa-data$/i, /\.lnk$/i, /^MANIFEST\.sha256$/i, /^QA Engineer\//i];
const KEEP_BACKUPS = 3;

const MSG = {
  'not-found': ['لم أجد ملف التحديث. تأكد من المكان ثم حاول مرة أخرى.', 'The update file was not found. Check where it is and try again.'],
  'not-package': ['هذا ليس ملف تحديث NJ-QA. اطلب من نادر ملف التحديث الصحيح.', 'This is not an NJ-QA update. Ask Nader for the right update file.'],
  'damaged': ['ملف التحديث ناقص أو تالف، فلم يُغيَّر شيء. اطلب نسخة جديدة منه.', 'The update file is incomplete or damaged, so nothing was changed. Ask for a fresh copy.'],
  'unsafe': ['ملف التحديث يحاول الكتابة خارج مكانه، فرُفض ولم يُغيَّر شيء.', 'The update file tries to write where it must not, so it was refused and nothing changed.'],
  'edition': ['هذه هي النسخة العامة، ونسختك من نسخة الفريق أقدم من أن تُدمج معها، فلم يُغيَّر شيء. ثبّت حزمة الفريق من نادر مرة واحدة، وبعدها تتحدّث من النسخة العامة وتبقى ملفات فريقك.', 'This is the public edition, and your team copy is too old to merge with it, so nothing was changed. Install the team package from Nader once; after that it updates from the public edition and keeps your team\'s files.'],
  'edition-conflict': ['غيّر هذا التحديث أسطراً غيّرها فريقك أيضاً في {n} ملفاً برمجياً، فلم يُغيَّر شيء. اطلب من نادر حزمة الفريق لهذه النسخة.', 'This update changes lines your team changed too, in {n} program files, so nothing was changed. Ask Nader for the team package of this version.'],
  'removals': ['هذا التحديث سيزيل {n} ملفاً من نسختك، وهذا كثير على تحديث عادي، فلم يُغيَّر شيء. تأكد أنه الملف الصحيح. إن كان مقصوداً فاختر الملف بنفسك من الإعدادات › تحديث الأداة ووافق على الإزالة.', 'This update would remove {n} files from your copy, far more than an update normally does, so nothing was changed. Check that it is the right file. If it is meant, choose the file yourself in Settings › Update NJ-QA and agree to the removal.'],
  'no-7z': ['لا أستطيع فتح ملف ‎.7z‎ على هذا الجهاز. اطلب نسخة ‎.zip‎ من التحديث.', 'This computer cannot open .7z files. Ask for the .zip copy of the update.'],
  'extract-failed': ['تعذّر فتح ملف التحديث. اطلب نسخة جديدة منه.', 'The update file could not be opened. Ask for a fresh copy.'],
  'downgrade': ['هذا الإصدار ({to}) أقدم من الذي عندك ({from}).', 'This version ({to}) is older than the one you have ({from}).'],
  'busy': ['يجري تحديث آخر الآن. انتظر حتى ينتهي.', 'Another update is running. Wait until it finishes.'],
  'failed': ['لم ينجح التحديث، فأُعيدت الأداة كما كانت ({from}). عملك لم يُمسّ. أرسل لنادر الملف: {log}', 'The update did not work, so NJ-QA was put back as it was ({from}). Your work was not touched. Send Nader this file: {log}'],
  'rollback-failed': ['لم ينجح التحديث ولم تكتمل الإعادة. عملك لم يُمسّ. النسخة السابقة محفوظة في: {backup}', 'The update failed and putting it back did not finish. Your work was not touched. The previous copy is saved in: {backup}'],
  'ok': ['تم التحديث إلى {to}. عملك وإعداداتك كما هي.', 'Updated to {to}. Your work and settings are as they were.'],
  'pull': ['لم يستطع git جلب النسخة الجديدة، فلم يتغيّر شيء. السبب: {why}', 'git could not bring the new version in, so nothing changed. Reason: {why}'],
  'same': ['أنت على هذا الإصدار ({to}) أصلاً. لم يتغيّر شيء.', 'You already have this version ({to}). Nothing changed.'],
};
const say = (code, p = {}) => MSG[code].map((t) => t.replace(/\{(\w+)\}/g, (_, k) => p[k] ?? ''));
class UpdateError extends Error { constructor(code, p = {}) { super(code); this.code = code; this.p = p; } }

// ---------------------------------------------------------------- roots and log
function rootsOf(home = homeFromEnv(SELF_HOME)) {
  return { home: path.resolve(home), local: roots().local };
}
const now = () => isoOfMs(Date.now());
let LOG = null;
const log = (m) => { if (LOG) try { fs.mkdirSync(path.dirname(LOG), { recursive: true }); fs.appendFileSync(LOG, `${now()} ${m}\n`); } catch { /* best effort */ } };

// progress: one JSON file, rewritten (tmp + rename) at every step
let STATUS = null, JOB = '', STARTED = '';
const PCT = { starting: 2, downloading: 3, verifying: 10, 'backing-up': 30, swapping: 50, setup: 62, checking: 94, done: 100 };
const prog = (state, extra = {}) => writeProgress(STATUS, { job: JOB, started: STARTED, pcts: PCT }, state, extra);

// ---------------------------------------------------------------- versions, hashes, manifest
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const readVersion = (dir) => readVer(dir, null);

/** "<sha256>  <path>" lines, '/' separators, '#' comments. -> Map(rel -> sha) */
function parseManifest(text) {
  const m = new Map();
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#')) continue;
    const x = /^([0-9a-f]{64}) [ *](.+)$/i.exec(line);
    if (!x) throw new UpdateError('damaged');
    m.set(x[2], x[1].toLowerCase());
  }
  return m;
}
export function manifestText(dir, version) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name), rel = path.relative(dir, p).split(path.sep).join('/');
      if (e.isDirectory()) walk(p); else if (!PROTECTED.some((r) => r.test(rel))) out.push(`${sha(p)}  ${rel}`);
    }
  };
  walk(dir);
  return `# NJ-QA ${version} core files: sha256, two spaces, path. Written by tools/pack.ps1; checked by tools/update.mjs.\n${out.sort((a, b) => (a.slice(66) < b.slice(66) ? -1 : 1)).join('\n')}\n`;
}
const safeRel = (rel) => !(rel.includes('\\') || rel.split('/').some((s) => s === '..' || s === '' || s === '.') || /^[a-z]:/i.test(rel) || rel.startsWith('/'));

// ---------------------------------------------------------------- extract
export function find7z() {
  const c = [path.join(process.env.ProgramFiles || 'C:\\Program Files', '7-Zip', '7z.exe'), path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', '7-Zip', '7z.exe')];
  for (const p of c) if (fs.existsSync(p)) return p;
  for (const n of ['7z', '7za']) { const r = spawnSync('where', [n], { encoding: 'utf8', windowsHide: true }); if (r.status === 0) return r.stdout.split(/\r?\n/)[0].trim(); }
  return null;
}
/** A short folder at the drive root: the Arabic engine paths sit close to Windows' 260-character limit (pack.ps1 stages there too). */
export function stageDir() {
  for (const base of [process.env.NJQA_UPDATE_STAGE, `${process.env.SystemDrive || 'C:'}\\`, os.tmpdir()].filter(Boolean)) {
    try { return fs.mkdtempSync(path.join(base, 'njq-')); } catch { /* not writable: next */ }
  }
  throw new UpdateError('extract-failed');
}
function extract(src) {
  const ext = path.extname(src).toLowerCase(), dst = stageDir();
  log(`extract ${src} -> ${dst}`);
  let r;
  if (ext === '.zip') {
    r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($env:NJQ_SRC, $env:NJQ_DST)'],
      { env: { ...process.env, NJQ_SRC: src, NJQ_DST: dst }, encoding: 'utf8', windowsHide: true });
  } else {
    const z = process.env.NJQA_UPDATE_NO_7Z ? null : find7z();
    if (z) r = spawnSync(z, ['x', '-y', `-o${dst}`, src], { encoding: 'utf8', windowsHide: true });
    else {
      log('7z.exe not found; trying Windows tar.exe');
      r = spawnSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', src, '-C', dst], { encoding: 'utf8', windowsHide: true });
      if (r.status !== 0) { log(`tar: ${(r.stderr || r.error || '').toString().trim()}`); fs.rmSync(dst, { recursive: true, force: true }); throw new UpdateError('no-7z'); }
    }
  }
  if (r.status !== 0) { log(`extract failed: ${(r.stderr || r.stdout || r.error || '').toString().trim().slice(0, 500)}`); fs.rmSync(dst, { recursive: true, force: true }); throw new UpdateError('extract-failed'); }
  return dst;
}
/** The package root: the folder (or its single child folder, e.g. NJ-QA\) holding VERSION and MANIFEST.sha256. */
function packageRoot(dir) {
  const ok = (d) => fs.existsSync(path.join(d, 'VERSION')) && fs.existsSync(path.join(d, MANIFEST));
  if (ok(dir)) return dir;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isDirectory() && ok(path.join(dir, e.name))) return path.join(dir, e.name);
  return null;
}

// ---------------------------------------------------------------- inspect: verify + plan
/** An update that takes away more than 50 files and a tenth of the installed ones needs its own consent: no release up to 2.0.62 removed more than 33. */
const tooMany = (removed, installed) => removed > 50 && removed > installed / 10;
/** The public edition, by the repository it updates from. No file, or one that cannot be read = the team edition, so its files are protected. */
const isPublic = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'tools', 'update-source.json'), 'utf8')).private === false; } catch { return false; } };
/** A mixed copy (the public package merged by hand into a team one) names the public repository but still holds the team's files: nj-jira ships in the team edition only. */
const hasTeamFiles = (dir) => !isPublic(dir) || fs.existsSync(path.join(dir, 'skills', 'nj-jira', 'SKILL.md'));
export function inspect(source, { home } = {}) {
  const R = rootsOf(home);
  const src = path.resolve(String(source || '').replace(/^"|"$/g, ''));
  if (!source || !fs.existsSync(src)) throw new UpdateError('not-found');
  const isDir = fs.statSync(src).isDirectory();
  if (!isDir && !['.zip', '.7z'].includes(path.extname(src).toLowerCase())) throw new UpdateError('not-package');
  let stage = isDir ? null : extract(src);
  try {
    let pkg = packageRoot(stage || src);
    if (!pkg) throw new UpdateError('not-package');
    if (same(pkg, R.home)) throw new UpdateError('not-package');
    let files = parseManifest(fs.readFileSync(path.join(pkg, MANIFEST), 'utf8'));
    for (const m of MUST) if (!files.has(m)) throw new UpdateError('not-package');
    for (const rel of files.keys()) if (!safeRel(rel) || PROTECTED.some((r) => r.test(rel))) { log(`unsafe path in manifest: ${rel}`); throw new UpdateError('unsafe'); }
    for (const [rel, h] of files) {
      const p = path.join(pkg, rel);
      if (!fs.existsSync(p) || sha(p) !== h) { log(`hash mismatch or missing: ${rel}`); throw new UpdateError('damaged'); }
    }
    const to = readVersion(pkg), from = readVersion(R.home) || '0.0.0';
    if (!/^\d+\.\d+\.\d+$/.test(to || '')) throw new UpdateError('not-package');
    let old = new Map(); try { old = parseManifest(fs.readFileSync(path.join(R.home, MANIFEST), 'utf8')); } catch { /* first update: nothing known to remove */ }
    let merged = null;
    // the public edition on a team copy: only what changed in public is merged in, and the team's own files stay (mcp/lib/edition-merge.mjs; 2026-12-28: a plain swap retired 2,331 files)
    if (isPublic(pkg) && hasTeamFiles(R.home)) {
      const base = readBase(R.home);
      if (!base || !old.size) { log(`public edition ${to} on a team copy without ${BASE}`); throw new UpdateError('edition'); }
      const m = planMerge(R.home, pkg, [...files.keys()], base, to);
      if (m.conflicts.length) { log(`merge conflicts: ${m.conflicts.join(', ')}`); throw new UpdateError('edition-conflict', { n: m.conflicts.length }); }
      stage = stage || stageDir(); pkg = path.join(stage, 'merged');
      const gone = new Set(m.remove); files = new Map([...old].filter(([rel]) => !gone.has(rel)));
      for (const [rel, bytes] of [...m.write, [BASE, m.base]]) { const p = path.join(pkg, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, bytes); files.set(rel, sha(p)); }
      fs.writeFileSync(path.join(pkg, MANIFEST), `# NJ-QA ${to}, team copy merged with the public edition.\n${[...files].map(([rel, h]) => `${h}  ${rel}`).join('\n')}\n`);
      files = new Map([...files].filter(([rel]) => m.write.has(rel) || rel === BASE));   // only these are written; the others are the team's own
      merged = { from: base.version, kept: m.kept, retired: m.remove };
      log(`merged the public edition ${base.version} -> ${to} into the team copy: ${m.write.size} files${m.kept.length ? `; the team's text kept in ${m.kept.join(', ')}` : ''}`);
    }
    const changed = [], added = [];
    for (const [rel, h] of files) { const t = path.join(R.home, rel); if (!fs.existsSync(t)) added.push(rel); else if (sha(t) !== h) changed.push(rel); }
    const removed = [...old.keys()].filter((rel) => (merged ? merged.retired.includes(rel) : !files.has(rel)) && safeRel(rel) && !PROTECTED.some((r) => r.test(rel)) && fs.existsSync(path.join(R.home, rel)));
    const c = cmpVersion(to, from);
    return { ok: true, from, to, cmp: c > 0 ? 'newer' : c < 0 ? 'older' : 'same', pkg, stage, home: R.home, files: files.size, changed, added, removed, many_removed: tooMany(removed.length, old.size), merged };
  } catch (e) { if (stage) fs.rmSync(stage, { recursive: true, force: true }); throw e; }
}

// ---------------------------------------------------------------- apply
const write = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, fs.readFileSync(from)); };   // bytes only: no Mark of the Web stream rides along
const stampOf = () => now().replace(/[-:]/g, '').replace('T', '-');

const recycle = (p) => sendToRecycleBin(p).status === 0;
function pruneBackups(local) {
  const dir = path.join(local, 'backups');
  const list = fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'backup.json'))).map((e) => path.join(dir, e.name)) : [];
  list.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  for (const p of list.slice(KEEP_BACKUPS)) log(`old backup ${path.basename(p)} ${recycle(p) ? 'sent to the Recycle Bin' : 'could not be recycled (left in place)'}`);
}

function runSetup(home, mode) {
  if (mode === 'none') return { ok: true };
  if (process.env.NJQA_UPDATE_FAIL === 'setup') return { ok: false, out: 'simulated setup failure (NJQA_UPDATE_FAIL=setup)' };
  const run = (cmd, args) => { const r = spawnSync(cmd, args, { cwd: home, encoding: 'utf8', windowsHide: true, env: { ...process.env, NJQA_HOME: home } }); return { ok: r.status === 0, out: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}`.trim() }; };
  if (mode === 'lite') {   // tests: what setup's own steps prove for the data, without touching this user's Claude Code, desktop or registry
    const a = run(process.execPath, [path.join(home, 'mcp', 'cli.mjs'), 'first-run']);
    if (!a.ok) return a;
    const b = run(process.execPath, [path.join(home, 'tools', 'stamp-hub.mjs')]);
    return { ok: b.ok, out: `${a.out}\n${b.out}` };
  }
  return run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(home, 'tools', 'setup.ps1'), '/quiet']);
}

export function apply(source, { home, allowDowngrade = false, allowRemovals = false, setup = 'full' } = {}) {
  const R = rootsOf(home);
  LOG = path.join(R.local, 'logs', 'update.log');
  const lock = path.join(R.local, 'update.lock');
  fs.mkdirSync(R.local, { recursive: true });
  try { if (fs.existsSync(lock) && Date.now() - fs.statSync(lock).mtimeMs > 30 * 60e3) fs.rmSync(lock); fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); } catch { throw new UpdateError('busy'); }
  let plan = null, backup = null, swapped = false;
  try {
    log(`---- update ${source} into ${R.home}`);
    prog('verifying', { source: String(source) });
    plan = inspect(source, { home: R.home });
    prog('verifying', { from: plan.from, to: plan.to, changed: plan.changed.length, added: plan.added.length, removed: plan.removed.length, pct: 20 });
    log(`package ${plan.to} (installed ${plan.from}): ${plan.files} files, ${plan.changed.length} changed, ${plan.added.length} new, ${plan.removed.length} retired`);
    if (plan.cmp === 'older' && !allowDowngrade) throw new UpdateError('downgrade', { from: plan.from, to: plan.to });
    if (plan.many_removed && !allowRemovals) throw new UpdateError('removals', { n: plan.removed.length });
    const touched = plan.changed.length + plan.added.length + plan.removed.length;
    const hadManifest = fs.existsSync(path.join(R.home, MANIFEST));
    if (touched) {
      prog('backing-up');
      backup = path.join(R.local, 'backups', `${plan.from}-${stampOf()}`);
      for (const rel of [...plan.changed, ...plan.removed, ...(hadManifest ? [MANIFEST] : [])]) write(path.join(R.home, rel), path.join(backup, 'files', rel));
      fs.writeFileSync(path.join(backup, 'backup.json'), JSON.stringify({ v: 1, from: plan.from, to: plan.to, at: now(), home: R.home, changed: plan.changed, added: plan.added, removed: plan.removed, manifest: hadManifest }, null, 1));
      log(`backup ${backup}`);
      swapped = true;
      prog('swapping');
      for (const rel of [...plan.added, ...plan.changed]) write(path.join(plan.pkg, rel), path.join(R.home, rel));   // new files first: changed code may read them at import (2.0.55's crew-roles.json)
      for (const rel of plan.removed) fs.rmSync(path.join(R.home, rel), { force: true });
      if (process.env.NJQA_UPDATE_FAIL === 'after-swap') throw new Error('simulated failure after the swap (NJQA_UPDATE_FAIL=after-swap)');
    }
    write(path.join(plan.pkg, MANIFEST), path.join(R.home, MANIFEST));
    prog('setup');
    const s = runSetup(R.home, setup);
    log(`setup (${setup}): ${s.ok ? 'ok' : 'FAILED'}\n${s.out || ''}`);
    if (!s.ok) throw new Error('setup failed');
    prog('checking');
    if (readVersion(R.home) !== plan.to) throw new Error(`VERSION is ${readVersion(R.home)}, expected ${plan.to}`);
    if (backup) pruneBackups(R.local);
    const code = touched ? 'ok' : 'same';
    log(`done: ${code}`);
    return { ok: true, code, from: plan.from, to: plan.to, changed: plan.changed.length, added: plan.added.length, removed: plan.removed.length, backup, log: LOG, message: say(code, plan) };
  } catch (e) {
    if (!(e instanceof UpdateError)) log(`error: ${e.stack || e}`);
    if (!swapped) {
      // nothing was swapped: the core files already equal the package (a manifest written for them is correct), so nothing to put back
      const code = e instanceof UpdateError ? e.code : 'failed';
      return { ok: false, code, from: plan?.from, to: plan?.to, log: LOG, message: say(code, { ...(plan || {}), ...(e.p || {}), log: LOG }) };
    }
    const rb = rollback(R, plan, backup, setup);
    log(rb ? 'rolled back' : 'ROLLBACK INCOMPLETE');
    return { ok: false, code: rb ? 'failed' : 'rollback-failed', rolled_back: rb, from: plan.from, to: plan.to, backup, log: LOG, message: say(rb ? 'failed' : 'rollback-failed', { from: plan.from, backup, log: LOG }) };
  } finally {
    if (plan?.stage) fs.rmSync(plan.stage, { recursive: true, force: true });
    try { fs.rmSync(lock, { force: true }); } catch { /* gone */ }
  }
}

/** Puts back every file the backup holds and takes away the files the update added; then setup again for the old version. */
export function rollback(R, plan, backup, setup = 'full') {
  let ok = true;
  try {
    const b = JSON.parse(fs.readFileSync(path.join(backup, 'backup.json'), 'utf8'));
    for (const rel of [...b.changed, ...b.removed]) { try { write(path.join(backup, 'files', rel), path.join(R.home, rel)); } catch (e) { ok = false; log(`restore ${rel}: ${e.message}`); } }
    for (const rel of b.added) { try { fs.rmSync(path.join(R.home, rel), { force: true }); } catch (e) { ok = false; log(`remove ${rel}: ${e.message}`); } }
    if (b.manifest) write(path.join(backup, 'files', MANIFEST), path.join(R.home, MANIFEST)); else fs.rmSync(path.join(R.home, MANIFEST), { force: true });
  } catch (e) { log(`rollback: ${e.message}`); return false; }
  const s = runSetup(R.home, process.env.NJQA_UPDATE_FAIL === 'setup' ? 'none' : setup);
  log(`setup after rollback: ${s.ok ? 'ok' : 'failed (re-run setup.cmd)'}`);
  return ok;
}

/** The source folder: a fast-forward pull, then setup. git refuses by itself when a local change or commit is in the way, and then nothing has changed. */
async function pullSource(R, setup) {
  LOG = path.join(R.local, 'logs', 'update.log');
  const from = readVersion(R.home), c = await updateCheck({ force: true });
  if (c.state !== 'newer') return { ok: true, code: 'same', from, to: from, log: LOG, message: say('same', { to: from }) };
  prog('swapping', { from, to: c.latest });
  const g = spawnSync('git', ['-C', R.home, 'pull', '--ff-only'], { encoding: 'utf8', windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  log(`git pull --ff-only: exit ${g.status}\n${g.stdout || ''}${g.stderr || ''}`);
  const to = readVersion(R.home), fail = (why) => ({ ok: false, code: 'pull', from, to: c.latest, log: LOG, message: say('pull', { why }) });
  if (g.status !== 0) return fail((g.stderr || String(g.error || '')).trim().split('\n').filter((l) => !/^(From|hint:)|->/.test(l.trim())).slice(0, 2).join(' ').slice(0, 200));
  if (cmpVersion(to, c.latest) < 0) return fail(`main is still ${to}`);
  prog('setup');
  const s = runSetup(R.home, setup); log(`setup (${setup}): ${s.ok ? 'ok' : 'FAILED'}\n${s.out || ''}`);
  return { ok: s.ok, code: s.ok ? 'ok' : 'failed', from, to, log: LOG, message: s.ok ? say('ok', { to }) : [`وصلت النسخة ${to}، لكن تجهيزها لم يكتمل. شغّل setup.cmd. السجل: ${LOG}`, `Version ${to} is here, but setting it up did not finish. Run setup.cmd. Log: ${LOG}`] };
}

// ---------------------------------------------------------------- CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, src, ...rest] = process.argv.slice(2);
  const opt = (n) => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : undefined; };
  const home = opt('--home');
  let res;
  try {
    if (cmd === 'inspect') {
      LOG = path.join(rootsOf(home).local, 'logs', 'update.log');
      const p = inspect(src, { home });
      if (p.stage) fs.rmSync(p.stage, { recursive: true, force: true });
      res = { ok: true, from: p.from, to: p.to, cmp: p.cmp, files: p.files, changed: p.changed.length, added: p.added.length, removed: p.removed.length, many_removed: p.many_removed, merged: p.merged,
        message: p.cmp === 'older' ? say('downgrade', p) : null };
      if (rest.includes('--list')) Object.assign(res, { changed_files: p.changed, added_files: p.added, removed_files: p.removed });
    } else if (cmd === 'manifest') {   // pack.ps1: write <dir>/MANIFEST.sha256 for the staged package
      fs.writeFileSync(path.join(src, MANIFEST), manifestText(src, readVersion(src)));
      res = { ok: true, files: parseManifest(fs.readFileSync(path.join(src, MANIFEST), 'utf8')).size };
    } else if (cmd === 'apply') {
      STATUS = opt('--status') || null; JOB = opt('--job') || ''; STARTED = now();
      if (!rest.includes('--yes')) {   // consent first: show what would happen, change nothing
        LOG = path.join(rootsOf(home).local, 'logs', 'update.log');
        const p = inspect(src, { home });
        if (p.stage) fs.rmSync(p.stage, { recursive: true, force: true });
        res = { ok: false, code: 'confirm_required', from: p.from, to: p.to, cmp: p.cmp, changed: p.changed.length, added: p.added.length, removed: p.removed.length, many_removed: p.many_removed,
          message: ['التحديث يحتاج تأكيداً صريحاً: أعد الأمر مع ‎--yes‎.', 'The update needs your consent: run it again with --yes.'] };
      } else {
        prog('starting', { source: src });
        const online = src === 'latest';
        if (online && isSource(rootsOf(home).home)) { res = await pullSource(rootsOf(home), opt('--setup') || process.env.NJQA_UPDATE_SETUP || 'full'); }
        else {
        const pkg = online ? await downloadLatest({ onProgress: (p, to) => prog('downloading', { to, pct: 3 + Math.floor(p * 0.07) }) }) : src;
        try { res = apply(pkg, { home, allowDowngrade: !online && rest.includes('--allow-downgrade'), allowRemovals: !online && rest.includes('--allow-removals'), setup: opt('--setup') || process.env.NJQA_UPDATE_SETUP || 'full' }); }
        finally { if (online) fs.rmSync(pkg, { force: true }); }
        }
        prog(res.ok ? 'done' : 'failed', { ok: res.ok, code: res.code, message: res.message, backup: res.backup || null, log: res.log || LOG, from: res.from, to: res.to, changed: res.changed, added: res.added, removed: res.removed, rolled_back: !!res.rolled_back, pct: res.ok ? 100 : undefined });
      }
    }
    else { process.stderr.write('usage: node tools/update.mjs inspect|apply <folder|.zip|.7z> [--yes] [--allow-downgrade] [--allow-removals] [--setup full|lite|none] [--home <folder>]\n'); process.exit(2); }
  } catch (e) {
    const code = e instanceof UpdateError ? e.code : 'failed';
    if (!(e instanceof UpdateError)) log(`error: ${e.stack || e}`);
    res = { ok: false, code: e.code || code, message: e.message_ar ? [e.message_ar, e.message] : say(code, { ...(e.p || {}), log: LOG || '' }) };
    if (cmd === 'apply') prog('failed', { ok: false, code: res.code, message: res.message });
  }
  process.stdout.write(JSON.stringify(res) + '\n');
  process.exitCode = res.ok ? 0 : 1;   // no process.exit after work: Node 24 on Windows can hang in its exit handler (uv_thread_join), and setup, pack and update wait on this process
}
