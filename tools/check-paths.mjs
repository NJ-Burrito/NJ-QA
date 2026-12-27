// Fails when a shipped text file holds a machine-specific path (docs/ARCHITECTURE.md section 1).
//   node tools/check-paths.mjs [folder]      exit 0 = clean, 1 = hits listed (file:line, first 90 chars)
// Patterns are built from pieces so this file does not trip itself.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const home = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const U = 'Us' + 'ers', D = 'Desk' + 'top';
const bad = [new RegExp(String.raw`[A-Za-z]:[\\/]+${U}[\\/]`, 'i'), new RegExp(`/[a-z]/${U}/`, 'i'), new RegExp(String.raw`${D}[\\/]+JF${'DA'}`, 'i')];
const skipDirs = new Set(['node_modules', '.git', '__pycache__', 'fonts', '.dev']);
const skipFiles = new Set(['docs/BRIEF.md', 'docs/ARCHITECTURE.md', 'handoff.md']); // handoff.md: the owner's session note, never packed // they describe this very gate
const skipRel = new Set(['hub/test/out']); // git-ignored test output, never packed (pack.ps1 /XD)
const binExt = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.exe', '.zip', '.pdf', '.woff', '.woff2', '.ttf', '.otf', '.7z', '.pyc', '.lnk', '.mp4', '.webm']);
// a user folder named x (C:/Users/x/...) is a placeholder in a test's sample command, not this machine's path (method lane's guard tests use it)
const placeholder = new RegExp(String.raw`[A-Za-z]:[\\/]+${U}[\\/]+x[\\/]`, 'gi');
let hits = 0;

function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    const rel = path.relative(home, p).split(path.sep).join('/');
    if (e.isDirectory()) { if (!skipDirs.has(e.name) && !skipRel.has(rel)) walk(p); continue; }
    if (binExt.has(path.extname(e.name).toLowerCase()) || skipFiles.has(rel)) continue;
    if (fs.statSync(p).size > 8 * 1024 * 1024) continue;
    const lines = fs.readFileSync(p, 'utf8').split('\n');
    lines.forEach((l, i) => {
      const t = l.replace(placeholder, '');
      if (bad.some((r) => r.test(t))) { hits++; if (hits <= 60) console.log(`${rel}:${i + 1}: ${l.trim().slice(0, 90)}`); }
    });
  }
}
walk(home);
console.log(hits ? `${hits} machine-specific path(s)` : 'check-paths: 0 hits');
process.exitCode = hits ? 1 : 0;
