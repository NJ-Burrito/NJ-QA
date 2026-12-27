// Export this version, scriptable: export_version / export_status (MCP + CLI + the hub's «تصدير هذه النسخة» card), no dialog anywhere.
// The work is tools/export-version.mjs (stage the tool's own files, guards, 7-Zip ultra, test + list + search the archive). Here: validate the
// destination, and run it as a detached job that writes its progress to LOCAL/export-status.json — the card and export_status read that file.
// Consent is explicit: export_version refuses without confirm:true. A file that exists is never replaced (-2, -3 …).
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { roots } from './paths.mjs';
import { readJson, nowIso, revealInExplorer } from './util.mjs';
import { runDetachedJob, isEnded, writeStarting } from './job.mjs';
import { NjqaError } from './messages.mjs';
import { checkDest, pickName } from '../../tools/export-version.mjs';
import { readVersion } from './version.mjs';
import { find7z } from '../../tools/update.mjs';

export const exportStatusFile = () => path.join(roots().local, 'export-status.json');
const lastFile = () => path.join(roots().local, 'export-last.json');

/** This version's share-ready notes from hub/i18n/share-notes.js (a browser script: run in a sandbox with a stub window). */
export function shareNotes(home = roots().home) {
  const ctx = { window: { NJQA: {} } };
  try { vm.runInNewContext(fs.readFileSync(path.join(home, 'hub', 'i18n', 'share-notes.js'), 'utf8'), ctx, { timeout: 1000 }); } catch { return null; }
  const all = ctx.window.NJQA.shareNotes || [], v = readVersion(home, '');
  const e = all.find((x) => x.v === v) || all[0];
  return e ? { v: e.v, date: e.date, ar: e.ar, en: e.en } : null;
}

export function exportStatus() {
  const s = readJson(exportStatusFile(), null);
  const age = s ? Date.now() - new Date(s.at || 0).getTime() : null;
  const running = !!s && !isEnded(s.state) && age !== null && age < 3 * 60e3;
  return s ? { ...s, running } : { v: 1, state: 'idle', running: false, pct: 0 };
}

/** The folder the person chose last time (the picker starts there); null before the first export. */
export function lastExportFolder() {
  const j = readJson(lastFile(), null);
  return j && typeof j.path === 'string' && path.isAbsolute(j.path) && fs.existsSync(j.path) ? j.path : null;
}
export function rememberExportFolder(p) {
  try { fs.mkdirSync(roots().local, { recursive: true }); fs.writeFileSync(lastFile(), JSON.stringify({ v: 1, path: path.resolve(p), at: nowIso() })); } catch { /* a convenience only */ }
}

/** What a destination would give: the file name (never an existing one) and whether 7-Zip is there. Changes nothing but creating the folder. */
export function exportPlan({ dest } = {}) {
  const R = roots();
  let abs;
  try { abs = checkDest(dest, { home: R.home, data: R.data }); } catch (e) { throw new NjqaError('export_bad_dest', { path: String(dest || ''), detail: e.p?.y || String(e.message) }); }
  const version = readVersion(R.home, ''), t = pickName(abs, version);
  return { ok: true, version, dir: abs, name: t.name, path: t.path, renamed_to_keep_existing: t.renamed, seven_zip: !!find7z() };
}

/** Start the export as a detached job. confirm:true is required. wait:true returns the final status. */
export async function exportVersion({ dest, confirm, wait = false, timeout_s = 600 } = {}) {
  if (confirm !== true) throw new NjqaError('export_confirm');
  if (exportStatus().running) throw new NjqaError('export_running');
  const plan = exportPlan({ dest });
  if (!plan.seven_zip) throw new NjqaError('export_no7z');
  const R = roots(), job = `x${Date.now().toString(36)}`;
  writeStarting(exportStatusFile(), job, { version: plan.version, dest: plan.dir, file: plan.path });
  rememberExportFolder(plan.dir);
  const args = [path.join(R.home, 'tools', 'export-version.mjs'), '--dest', plan.dir, '--status', exportStatusFile(), '--job', job, '--home', R.home];
  return runDetachedJob({ args, job, started: { ok: true, started: true, job, version: plan.version, file: plan.path, status_file: exportStatusFile() }, status: exportStatus, wait, timeoutS: timeout_s });
}

/** «فتح المجلد»: Explorer on the folder of the file the last export wrote, and only that. */
export function exportReveal() {
  const s = exportStatus(), f = s.result?.path;
  if (!f || !fs.existsSync(f)) throw new NjqaError('export_nothing');
  revealInExplorer(f);
  return { ok: true, path: f };
}
