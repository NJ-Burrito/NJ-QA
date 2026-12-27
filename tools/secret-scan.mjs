// Secret scan for a folder about to be shared. Prints file + rule, never a value.
//   node tools/secret-scan.mjs <folder>      exit 0 = clean, 1 = findings
// Rules: forbidden files; Jira/Azure/email fields of defaults/credentials/defaults.json must be empty; token shapes;
// any non-empty password/token/pat JSON value outside the allowed test-data files; and the current user's own
// Jira/Azure/email values (from NJ-QA-data and ~/.claude/secrets/jira.json) must not occur anywhere in the folder.
import { roots } from '../mcp/lib/paths.mjs';
import { SECRET_FILE, DATA_FOLDER_NAMES } from '../mcp/lib/roots.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || '.');
// --repo: the check the repo itself must pass (pre-commit hook, CI). The owner's own Jira/Azure/email values are left out: export scrubs
// them from the copy (scrub-own.mjs) before its own scan, so a harvested ticket in the working tree is not a commit blocker.
const REPO_MODE = process.argv.includes('--repo');
const findings = [];
const flag = (rel, rule) => findings.push(`${rel}: ${rule}`);

const exact = (n) => new RegExp('^' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
const badName = [...SECRET_FILE, ...DATA_FOLDER_NAMES.map(exact), /^profile$/i];
const binExt = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.exe', '.zip', '.pdf', '.woff', '.woff2', '.ttf', '.otf', '.7z', '.pyc', '.lnk', '.mp4', '.webm']);
const shapes = [
  [/ATATT[A-Za-z0-9_\-=]{20,}/, 'Atlassian API token shape'],
  [/Authorization:\s*Basic\s+[A-Za-z0-9+/=]{16,}/i, 'hard-coded Basic auth header'],
  [/\bsk-or-v1-[A-Za-z0-9]{20,}/, 'OpenRouter key shape'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'GitHub token shape'],
  [/\b(?:pat|azure[_-]?pat|devops[_-]?pat)\b["']?\s*[:=]\s*["'][a-z2-7]{52}["']/i, 'Azure DevOps PAT shape'],
];
// JSON "password": "value" style entries are accepted only in Nader's shipped test data (staging accounts).
const allowSecretJson = (rel) => /\.example\.json$/.test(rel) || rel === 'defaults/credentials/defaults.json';
const jsonSecret = /"(password|passwd|token|pat|apikey|api_key|secret)"\s*:\s*"([^"<{][^"]{3,})"/i;
// F-06: every text file (.ts .js .py .ps1 .md .html .cmd ...), not only .json, is checked for a password-like key holding a literal.
// Only the one shipped defaults file (the staging test accounts the team shares), the tests' own synthetic data and *.example.json may carry such literals.
const DEFAULTS_FILES = new Set(['defaults/credentials/defaults.json', 'defaults/credentials/defaults.js']);
// Nader's own staging test-data pack still shows the shared staging accounts in plain text. Two FILES are named here (a folder is never allowed: a whole shipped
// folder on the list hid the same password in a generator and three docs, review 11); the owner of reference/ decides whether they stay.
const SHIPPED_TEST_DATA = new Set(['reference/test-data/test-data-nader-2026-10-15.md', 'reference/test-data/test_data.html']);
// the tests' own synthetic values may sit next to a password-like key; the shipped DEFAULT values are caught everywhere else by what they are (`known` below), tests included
// A test file is known by its NAME or folder, wherever it lives (*.test.*, *.selftest.*, *.selfcheck.*, or a test/tests/selftest/__tests__ folder).
// Root cause of the export refusals after updates (2026-11-19): only three fixed folders counted as tests, so every new self-check placed beside
// its code (skills/nj-qa/automation/evidence.selfcheck.mjs and its synthetic "accessToken") was flagged. Real values are still caught in tests
// by `known`, `own` and the token shapes; only the key-name heuristic is relaxed for them.
const isTestFile = (rel) => /(^|\/)(test|tests|selftest|__tests__)\//.test(rel) || /\.(test|selftest|selfcheck)\.[cm]?[jt]s$/.test(rel);
const allowLiteral = (rel) => /\.example\.json$/.test(rel) || DEFAULTS_FILES.has(rel) || SHIPPED_TEST_DATA.has(rel) || isTestFile(rel);
const allowKnown = (rel) => DEFAULTS_FILES.has(rel) || SHIPPED_TEST_DATA.has(rel);
const literal = /(["']?)\b(password|passwd|pwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret)\1\s*[:=]\s*(["'])([^"'\r\n]{6,})\3/gi;
const placeholder = (v) => /^[A-Z][A-Z0-9_]{3,}$/.test(v) || /^[<{$%*(\[]/.test(v) || /\s/.test(v) || /^(x+|\*+|\.+|-+|_+|changeme|password|secret)$/i.test(v) || /process\.env|\$\{|%\w+%/.test(v);
// shapes the quoted key/value rule above cannot see (review 11, "regex gaps"): a command-line flag, an unquoted value in a doc or .env, a password inside a URL
const loose = [
  [/(?:^|[\s,{(])-{1,2}(?:password|passwd|pwd)(?:=|\s+)["']?([^\s"'<$%][^\s"']{5,})/gi, 'password'],
  [/\b(?:password|passwd|pwd)\s*[:=]\s*([^\s"'`<{$%(\[,;|)][^\s"'`,;|)]{5,})/gi, 'password'],
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@"']+:([^\s/@"'<{$%][^\s/@"']{2,})@/gi, 'url-credential'],
];
const looksSecret = (v) => /[0-9]/.test(v) && /[A-Za-z]/.test(v) && !/^[A-Z][A-Z0-9_]+$/.test(v) && !/^(?:[\w$]+\.)+[\w$]+$/.test(v) && !placeholder(v);
function literalSecrets(text) {
  const out = []; let m; literal.lastIndex = 0;
  while ((m = literal.exec(text))) if (!placeholder(m[4])) out.push(m[2].toLowerCase());
  for (const [re, name] of loose) { re.lastIndex = 0; while ((m = re.exec(text))) if (looksSecret(m[1])) out.push(name); }
  return out;
}

// [group.key, value] of every account in a credentials file: v1 `values` and v2 `groups.<g>.accounts[].fields`
const flat = (j) => [...Object.entries(j.values || {}), ...Object.entries(j.groups || {}).flatMap(([g, x]) => (x.accounts || []).flatMap((a) => Object.entries(a.fields || {}).map(([k, v]) => [`${g}.${k}`, v])))];

// the shipped default accounts' secret values (defaults.json of the scanned folder): they are readable only in the two defaults files. Anywhere else (a generator,
// a doc, a spec, a test) they are a finding, so a value that leaks out of defaults.json is caught by what it IS, not by the key name next to it (review 11).
const known = [];
try {
  const dj = JSON.parse(fs.readFileSync(path.join(root, 'defaults', 'credentials', 'defaults.json'), 'utf8').replace(/^\uFEFF/, ''));
  const seen = new Set();
  for (const [k, x] of flat(dj)) if (/(pass|pwd|secret|token|pat|key)/i.test(k.split('.').pop()) && typeof x === 'string' && x.length >= 6 && !seen.has(x)) { seen.add(x); known.push([k, x]); }
} catch { /* the defaults rule below reports a missing file */ }
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const knownHit = (text, x) => (x.length >= 8 ? text.includes(x) : new RegExp(`(?<![A-Za-z0-9])${escRe(x)}(?![A-Za-z0-9])`).test(text));

// own values that must never travel
const own = [];
if (!REPO_MODE) try {
  const v = flat(JSON.parse(fs.readFileSync(path.join(roots().data, 'credentials', 'local.json'), 'utf8')));
  // a server address (jira.baseUrl, azure.org) is the team's shared server, not a personal value (2026-11-12)
  for (const [k, x] of v) if (/^(jira|azure|email)\./.test(k) && !/(baseUrl|\.url|\.org)$/i.test(k) && typeof x === 'string' && x.length >= 6) own.push([k, x]);
} catch {}
if (!REPO_MODE) try {
  const j = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude', 'secrets', 'jira.json'), 'utf8')).jira || {};
  for (const [k, x] of Object.entries(j)) if (/pass|token|pat/i.test(k) && typeof x === 'string' && x.length >= 6) own.push([`secrets/jira.${k}`, x]);
} catch {}

function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    const rel = path.relative(root, p).split(path.sep).join('/');
    if (badName.some((r) => r.test(e.name))) { flag(rel, 'forbidden file or folder'); continue; }
    // the QA knowledge base: git-ignored and never packed (pack.ps1, export-version.mjs), its research quotes vendor docs' sample passwords
    if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== '.git' && rel !== 'QA Engineer') walk(p); continue; }
    if (binExt.has(path.extname(e.name).toLowerCase())) continue;
    let text; try { text = fs.readFileSync(p, 'utf8'); } catch { continue; }
    for (const [re, why] of shapes) if (re.test(text)) flag(rel, why);
    if (path.extname(e.name) === '.json' && !allowSecretJson(rel)) { const m = text.match(jsonSecret); if (m) flag(rel, `non-empty "${m[1]}" value`); }
    if (!allowLiteral(rel)) { const lit = literalSecrets(text); if (lit.length) flag(rel, `hard-coded ${[...new Set(lit)].join('/')} literal (${lit.length})`); }
    for (const [k, x] of own) if (text.includes(x)) flag(rel, `contains your own ${k} value`);
    if (!allowKnown(rel)) for (const [k, x] of known) if (knownHit(text, x)) flag(rel, `contains the shipped default ${k} value (it belongs in defaults/credentials only)`);
  }
}
walk(root);

try {
  const d = flat(JSON.parse(fs.readFileSync(path.join(root, 'defaults', 'credentials', 'defaults.json'), 'utf8')));
  for (const [k, x] of d) if (/^(jira|azure|email)\./.test(k) && x) flag('defaults/credentials/defaults.json', `${k} must be empty`);
} catch (e) { flag('defaults/credentials/defaults.json', 'missing or unreadable'); }

if (findings.length) { console.log(findings.slice(0, 80).join('\n')); console.log(`secret-scan: ${findings.length} finding(s)`); process.exitCode = 1; }
else console.log('secret-scan: clean');
