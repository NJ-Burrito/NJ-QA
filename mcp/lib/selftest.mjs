// `node mcp/cli.mjs selftest`: a quick check that this install can read, project and answer. Uses a throwaway DATA/LOCAL, never the user's.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function selftest() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'njqa-selftest-'));
  const here = path.dirname(fileURLToPath(import.meta.url));
  const env = { ...process.env, NJQA_DATA: path.join(tmp, 'data'), NJQA_LOCAL: path.join(tmp, 'local'), NJQA_NOW: '2026-11-09T12:00:00', PYTHONUTF8: '1' };
  const run = path.join(tmp, 'data', 'runs', 'selftest', 'DEMO-101');
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'ledger.jsonl'), JSON.stringify({ ev: 'lease-start', agent: 't-r1', role: 'tester', route: 'R1', notes: ['N1'], deadline: '2026-11-09T12:30:00', at: '2026-11-09T12:00:00' }) + '\n');
  const steps = [];
  const check = (name, ok, detail = '') => { steps.push({ name, ok, detail }); };
  const cli = path.join(here, '..', 'cli.mjs');
  const proj = spawnSync(process.execPath, [cli, 'project', '--all'], { env, encoding: 'utf8' });
  check('project --all', proj.status === 0, proj.stderr.trim());
  const live = path.join(tmp, 'local', 'live');
  const files = fs.existsSync(live) ? fs.readdirSync(live) : [];
  check('live files', ['heartbeat.js', 'history.js', 'run-selftest.js'].every((f) => files.includes(f)), files.join(','));
  const st = spawnSync(process.execPath, [cli, 'hub_status'], { env, encoding: 'utf8' });
  let status = null; try { status = JSON.parse(st.stdout); } catch { /* reported below */ }
  check('hub_status', status?.runs?.[0]?.active === true, st.stderr.trim());
  const py = spawnSync(process.env.NJQA_PYTHON || 'python', ['-X', 'utf8', path.join(here, '..', '..', 'skills', 'nj-qa', 'scripts', 'nj_qa.py'), 'status', '--run', run], { env, encoding: 'utf8' });
  check('nj_qa.py', py.status === 0 && /live: t-r1/.test(py.stdout), py.stderr.trim());
  fs.rmSync(tmp, { recursive: true, force: true });
  for (const s of steps) process.stdout.write(`${s.ok ? 'ok  ' : 'FAIL'} ${s.name}${s.ok ? '' : ': ' + s.detail}\n`);
  if (steps.some((s) => !s.ok)) process.exitCode = 1;
}
