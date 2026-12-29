// The updater, scriptable: update_inspect / update_apply / update_status (MCP + CLI + the hub's «تحديث الأداة» card), no dialog anywhere.
// The work is tools/update.mjs (verify every hash, back up, swap, setup, roll back). Here: inspect in-process, and apply as a detached
// job that writes its progress to LOCAL/update-status.json — the card and update_status read that file. Consent is explicit:
// update_apply refuses without confirm:true, and an older package also needs allow_downgrade:true.
import fs from 'node:fs';
import path from 'node:path';
import { roots } from './paths.mjs';
import { readJson } from './util.mjs';
import { runDetachedJob, isEnded, writeStarting } from './job.mjs';
import { NjqaError, say } from './messages.mjs';
import { readAssigned } from './folders.mjs';
import { toolVersion, cmpVersion } from './version.mjs';
import { updateCheck } from './update-online.mjs';
import { inspect as inspectPackage } from '../../tools/update.mjs';

const PKG = /^NJ-QA-(\d+\.\d+\.\d+)\.(zip|7z)$/i;
export const statusFile = () => path.join(roots().local, 'update-status.json');
const lockFile = () => path.join(roots().local, 'update.lock');
const toolsUpdate = (home) => path.join(home, 'tools', 'update.mjs');

export function updateStatus() {
  const s = readJson(statusFile(), null);
  const lockAge = (() => { try { return Date.now() - fs.statSync(lockFile()).mtimeMs; } catch { return null; } })();
  const running = lockAge !== null && lockAge < 30 * 60e3 && !!s && !isEnded(s.state);
  return s ? { ...s, running } : { v: 1, state: 'idle', running: false, pct: 0 };
}

/** What a package is and what it would change; changes nothing. */
export function updateInspect({ path: src } = {}) {
  if (!src) throw new NjqaError('bad_path', { detail: 'path is needed' });
  const home = roots().home;
  let p;
  try { p = inspectPackage(src, { home }); } catch (e) {
    // tools/update.mjs speaks its own codes (not-found, not-package, damaged, unsafe, no-7z, extract-failed): keep the code and its two messages
    const u = UPDATE_MSG[e.code], err = new NjqaError('bad_path', { detail: e.message });
    err.code = e.code || 'failed'; { const fill = (m) => m.replace('{n}', e.p?.n ?? ''); err.message = u ? fill(u[1]) : e.message; if (u) err.message_ar = fill(u[0]); }
    throw err;
  }
  if (p.stage) fs.rmSync(p.stage, { recursive: true, force: true });
  const out = {
    ok: true, from: p.from, to: p.to, cmp: p.cmp, files: p.files, changed: p.changed.length, added: p.added.length, removed: p.removed.length,
    changed_files: p.changed.slice(0, 200), added_files: p.added.slice(0, 200), removed_files: p.removed.slice(0, 200),
    needs_allow_downgrade: p.cmp === 'older', needs_allow_removals: p.many_removed, merged: p.merged, nothing_to_do: p.cmp === 'same' && !p.changed.length && !p.added.length && !p.removed.length,
    source: path.resolve(String(src)),
  };
  out.message = p.cmp === 'older' ? say('downgrade_refused') : null;
  return out;
}
const UPDATE_MSG = {
  'not-found': ['لم أجد ملف التحديث. تأكد من المكان ثم حاول مرة أخرى.', 'The update file was not found. Check where it is and try again.'],
  'not-package': ['هذا ليس ملف تحديث NJ-QA. اطلب من نادر ملف التحديث الصحيح.', 'This is not an NJ-QA update. Ask the owner for the right update file.'],
  damaged: ['ملف التحديث ناقص أو تالف، فلم يُغيَّر شيء. اطلب نسخة جديدة منه.', 'The update file is incomplete or damaged, so nothing was changed. Ask for a fresh copy.'],
  unsafe: ['ملف التحديث يحاول الكتابة خارج مكانه، فرُفض ولم يُغيَّر شيء.', 'The update file tries to write where it must not, so it was refused and nothing changed.'],
  edition: ['هذه هي النسخة العامة، ونسختك من نسخة الفريق أقدم من أن تُدمج معها، فلم يُغيَّر شيء. ثبّت حزمة الفريق من صاحب الأداة مرة واحدة، وبعدها تتحدّث من النسخة العامة وتبقى ملفات فريقك.', 'This is the public edition, and your team copy is too old to merge with it, so nothing was changed. Install the team package from the owner once; after that it updates from the public edition and keeps your team\'s files.'],
  'edition-conflict': ['غيّر هذا التحديث أسطراً غيّرها فريقك أيضاً في {n} ملفاً برمجياً، فلم يُغيَّر شيء. اطلب من صاحب الأداة حزمة الفريق لهذه النسخة.', 'This update changes lines your team changed too, in {n} program files, so nothing was changed. Ask the owner for the team package of this version.'],
  'no-7z': ['لا أستطيع فتح ملف ‎.7z‎ على هذا الجهاز. اطلب نسخة ‎.zip‎ من التحديث.', 'This computer cannot open .7z files. Ask for the .zip copy of the update.'],
  'extract-failed': ['تعذّر فتح ملف التحديث. اطلب نسخة جديدة منه.', 'The update file could not be opened. Ask for a fresh copy.'],
};

/** Start the update as a detached job. confirm:true is required; an older package also needs allow_downgrade:true. wait:true returns the final status.
 *  latest:true installs the newest GitHub release instead of a package on this computer (the job downloads it). */
export async function updateApply({ path: src, latest = false, confirm, allow_downgrade = false, allow_removals = false, setup, wait = false, timeout_s = 900 } = {}) {
  if (confirm !== true) throw new NjqaError('confirm_required');
  let plan;
  if (latest === true) {
    const c = await updateCheck({ force: true });
    if (c.state !== 'newer') throw new NjqaError(`update_${c.state}`);
    plan = { from: c.current, to: c.latest, source: 'latest' };
  } else plan = updateInspect({ path: src });
  if (plan.needs_allow_downgrade && allow_downgrade !== true) throw new NjqaError('downgrade_refused');
  if (plan.needs_allow_removals && allow_removals !== true) throw new NjqaError('removals_refused', { n: plan.removed });
  if (updateStatus().running) throw new NjqaError('update_running');
  const R = roots(), job = `u${Date.now().toString(36)}`;
  writeStarting(statusFile(), job, { from: plan.from, to: plan.to, source: plan.source });
  const args = [toolsUpdate(R.home), 'apply', plan.source, '--yes', '--home', R.home, '--status', statusFile(), '--job', job];
  if (allow_downgrade === true) args.push('--allow-downgrade');
  if (allow_removals === true) args.push('--allow-removals');
  const mode = setup || process.env.NJQA_UPDATE_SETUP;
  if (mode) args.push('--setup', mode);
  return runDetachedJob({ args, job, started: { ok: true, started: true, job, from: plan.from, to: plan.to, status_file: statusFile() }, status: updateStatus, wait, timeoutS: timeout_s });
}

/** The newest NJ-QA-x.y.z.zip|.7z in the folder the user assigned as «updates» that is newer than this build; null when none. */
export function updateScan() {
  const dir = readAssigned().folders.updates;
  const current = toolVersion();
  if (!dir) return { folder: null, found: null, current };
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return { folder: dir, found: null, current, unreadable: true }; }
  let best = null;
  for (const n of names) { const m = PKG.exec(n); if (m && cmpVersion(m[1], current) > 0 && (!best || cmpVersion(m[1], best.version) > 0)) best = { version: m[1], name: n, path: path.join(dir, n) }; }
  return { folder: dir, found: best, current };
}
