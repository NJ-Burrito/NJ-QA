// tickets: Jira keys (e.g. "DEMO-101 DEMO-101"). Runs the existing skills/nj-qa/scripts/jira_refresh.py, only when credentials exist
// (env JIRA_BASE_URL + JIRA_USER + JIRA_PASS, or a JIRA_CREDENTIALS_FILE that exists). The credentials are never read or printed here.
import '../mcp/lib/hide-windows.cjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run, emptyFacts, writeFacts } from './_lib.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'nj-qa', 'scripts', 'jira_refresh.py');
const hasCreds = () => (process.env.JIRA_BASE_URL && process.env.JIRA_USER && process.env.JIRA_PASS) || (process.env.JIRA_CREDENTIALS_FILE && fs.existsSync(process.env.JIRA_CREDENTIALS_FILE));

export async function extract(uri, outDir) {
  const keys = [...new Set(String(uri).match(/\b[A-Z][A-Z0-9]+-\d+\b/g) || [])];
  if (!keys.length) throw new Error('no Jira keys in the source (JQL is not supported by jira_refresh.py: give the keys)');
  if (!hasCreds()) throw new Error('no Jira credentials');
  const raw = path.join(outDir, 'raw');
  fs.mkdirSync(raw, { recursive: true });
  const r = await run(process.env.NJQA_PYTHON || 'python', ['-X', 'utf8', SCRIPT, ...keys, '--out', raw], { env: { PYTHONUTF8: '1' }, tool: 'python', timeout: 600000 });
  if (r.code !== 0) throw new Error(`jira_refresh.py failed: ${(r.stderr || r.stdout).trim().split(/\r?\n/).pop().slice(0, 200)}`);
  const f = emptyFacts('tickets');
  for (const root of fs.readdirSync(raw, { withFileTypes: true }).filter((e) => e.isDirectory())) {
    const dir = path.join(raw, root.name, 'raw');
    for (const n of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith('.json')) : []) {
      try {
        const i = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); const fl = i.fields || {};
        f.entities.push({ id: i.key, kind: fl.issuetype?.name || 'issue', name: fl.summary || '', status: fl.status?.name || '' });
        f.files.push(`raw/${root.name}/raw/${n}`);
      } catch { f.risks.push(`${n} is not readable JSON`); }
    }
    const inv = path.join(raw, root.name, 'inventory.json');
    if (fs.existsSync(inv)) f.meta.inventory = (f.meta.inventory || []).concat(JSON.parse(fs.readFileSync(inv, 'utf8')));
  }
  f.meta.keys = keys;
  f.summary = `${keys.join(', ')}: ${f.entities.length} tickets harvested`;
  return writeFacts(outDir, f);
}
