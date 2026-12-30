// One command folder per agent (2026-12-13): Faddi-R1 and Faddi-R2 both used <S>/kit/cmd-co and R1's browser ran R2's
// command files. A crew agent (NJ_QA_ROLE set) drives its browser only from <S>/kit/<its agent id>/; anything else is refused before sign-in.
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { agentId, serviceDirFromEnv } from './otp-stage';

/** null when `cmd` may be run by this process; else the plain reason it is refused. Case-insensitive (Windows paths), never a prefix match. */
export function cmdFolderProblem(cmd: string, env: NodeJS.ProcessEnv = process.env): string | null {
  if (!env.NJ_QA_ROLE) return null; // a person running a kit by hand is not held to the crew rule
  const svc = serviceDirFromEnv(env);
  if (!svc) return `CMD ${cmd} refused: NJQA_RUN and NJQA_KEY (or NJQA_SERVICE_DIR) are not set, so the agent's own kit folder is not known`;
  const own = path.resolve(svc, 'kit', agentId(env));
  const rel = path.relative(own.toLowerCase(), path.resolve(cmd).toLowerCase());
  if (rel === '' || (rel.split(path.sep)[0] !== '..' && !path.isAbsolute(rel))) return null;
  return `CMD ${cmd} refused: agent ${agentId(env)} drives its browser only from its own folder ${own} (another agent's commands would run in this window)`;
}

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } }; // signal 0 only asks whether it lives

/** One live window per command folder (2026-12-13): two windows of one agent on one folder would each run every command.
 *  -> null once this process holds `<cmd>/.runner.lock`, else why not. A lock whose process is gone is taken over.
 *  shortcut: read-then-write, so two windows started in the same millisecond could both pass; upgrade to an O_EXCL create if that is ever seen. */
export function claimCmdFolder(cmd: string, pid = process.pid): string | null {
  const lock = path.join(cmd, '.runner.lock');
  const held = fs.existsSync(lock) ? Number(fs.readFileSync(lock, 'utf8')) : 0;
  if (held && held !== pid && alive(held)) return `CMD ${cmd} refused: another live window (pid ${held}) already runs it. One command folder per window: e.g. kit/<agent>/cmd-co and kit/<agent>/cmd-bo`;
  fs.writeFileSync(lock, String(pid));
  return null;
}

const GUARDS = path.join(__dirname, '..', '..', 'skills', 'nj-qa', 'scripts', 'guards.py');
/** null when a command file may run, else why not (2026-12-30: two tests walked to a signed output, then report-check refused the whole
 *  report for an in-page fetch and a setContent page). The one scan is guards.py scan_text, over the command file and the kit files beside its folder.
 *  A refused command never ran, so it is renamed <f>.refused: it cannot taint the report. A refused helper stays, for the agent to fix. */
export function commandProblem(cmd: string, f: string): string | null {
  const file = path.join(cmd, f), kit = path.dirname(path.resolve(cmd));
  const helpers = fs.readdirSync(kit).filter((x) => /\.(ts|mjs|js)$/.test(x)).map((x) => path.join(kit, x));
  const r = spawnSync(process.env.NJQA_PYTHON || 'python', ['-X', 'utf8', GUARDS, '--scan', file, ...helpers], { encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) return `the script scan did not run (${String(r.stderr || r.error || '').trim().slice(-200)}): nothing was executed`;
  const hits = r.stdout.split(/\r?\n/).filter(Boolean);
  if (!hits.length) return null;
  const own = file.split(path.sep).join('/') + ':';
  if (hits.some((h) => h.startsWith(own))) fs.renameSync(file, `${file}.refused`);
  return `not run, report-check would refuse the whole report: ${hits.slice(0, 3).join(', ')}. Read the network from the browser's response events, take pictures of a letter from the window the portal opens it in, then write a new command file`;
}
