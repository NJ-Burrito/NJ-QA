// code: a folder, a local git clone or a .zip/.7z. Tree (capped), manifests, test dirs, README head, detected stack. No model call.
import '../mcp/lib/hide-windows.cjs';
import fs from 'node:fs';
import path from 'node:path';
import { run, must, unpack, emptyFacts, writeFacts } from './_lib.mjs';

const N = 400;   // tree entries listed in facts (the walk itself stops at 20000 files)
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'out', 'bin', 'obj', '.venv', 'venv', '__pycache__', '.gradle', '.idea', '.vs', 'target', 'Pods']);
const MANIFEST = /^(package\.json|pyproject\.toml|requirements\.txt|go\.mod|Cargo\.toml|pom\.xml|build\.gradle(\.kts)?|settings\.gradle(\.kts)?|.*\.csproj|.*\.sln|Gemfile|composer\.json|Dockerfile)$/i;
const TESTDIR = /^(tests?|__tests__|specs?|e2e|cypress|playwright|androidTest)$/i;
const TESTFILE = /(\.(test|spec)\.[a-z]+|^test_.*\.py|_test\.(go|py)|Tests?\.(cs|java|kt))$/i;
const STACK = { '.js': 'JavaScript', '.mjs': 'JavaScript', '.ts': 'TypeScript', '.tsx': 'TypeScript', '.py': 'Python', '.cs': 'C#', '.java': 'Java', '.kt': 'Kotlin', '.go': 'Go', '.rs': 'Rust', '.rb': 'Ruby', '.php': 'PHP', '.swift': 'Swift', '.dart': 'Dart', '.cpp': 'C++', '.c': 'C' };

function walk(root) {
  const files = []; const stack = [''];
  while (stack.length && files.length < 20000) {
    const rel = stack.pop();
    let ents = [];
    try { ents = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!SKIP.has(e.name)) stack.push(r); } else files.push(r);
    }
  }
  return files.sort();
}

export async function extract(uri, outDir) {
  must(uri);
  let root = uri;
  if (fs.statSync(uri).isFile()) {
    if (!/\.(zip|7z)$/i.test(uri)) throw new Error('code source must be a folder, .zip or .7z');
    root = await unpack(uri, path.join(outDir, 'raw', 'src'));
    const top = fs.readdirSync(root);   // a lone top folder is the project root
    if (top.length === 1 && fs.statSync(path.join(root, top[0])).isDirectory()) root = path.join(root, top[0]);
  }
  const all = walk(root);
  const f = emptyFacts('code');
  const exts = {};
  for (const r of all) { const x = path.extname(r).toLowerCase() || '(none)'; exts[x] = (exts[x] || 0) + 1; }
  const stack = new Set();
  for (const x of Object.keys(exts)) if (STACK[x]) stack.add(STACK[x]);

  const manifests = all.filter((r) => MANIFEST.test(path.basename(r)) && r.split('/').length <= 4);
  for (const m of manifests) {
    const name = path.basename(m); const txt = fs.readFileSync(path.join(root, m), 'utf8').slice(0, 20000);
    if (name === 'package.json') {
      try {
        const j = JSON.parse(txt.replace(/^﻿/, ''));
        f.entities.push({ id: j.name || m, kind: 'package', name: `${j.name || '?'} ${j.version || ''}`.trim() });
        for (const d of Object.keys({ ...j.dependencies, ...j.devDependencies }).slice(0, 60)) f.entities.push({ id: d, kind: 'dependency' });
        for (const s of Object.keys(j.scripts || {})) f.entities.push({ id: s, kind: 'npm-script', name: j.scripts[s] });
        stack.add('Node.js');
      } catch { f.risks.push(`${m} is not valid JSON`); }
    } else if (name === 'pyproject.toml' || name === 'Cargo.toml') {
      const g = (k) => (txt.match(new RegExp(`^${k}\\s*=\\s*["']([^"']+)`, 'm')) || [])[1];
      f.entities.push({ id: g('name') || m, kind: 'package', name: `${g('name') || '?'} ${g('version') || ''}`.trim() });
      stack.add(name === 'Cargo.toml' ? 'Rust' : 'Python');
    } else if (/\.csproj$/i.test(name)) {
      stack.add('.NET');
      const t = (txt.match(/<TargetFramework>([^<]+)/) || [])[1];
      if (t) f.entities.push({ id: t, kind: 'target-framework' });
    } else if (/gradle/i.test(name)) stack.add('Gradle/JVM');
    else if (name === 'pom.xml') stack.add('Maven/JVM');
    else if (name === 'go.mod') stack.add('Go');
    else if (name === 'Dockerfile') stack.add('Docker');
  }
  const testDirs = [...new Set(all.map((r) => r.split('/').slice(0, -1).find((d) => TESTDIR.test(d))).filter(Boolean))];
  const testFiles = all.filter((r) => TESTFILE.test(path.basename(r)));
  const readme = all.find((r) => /^readme(\.(md|txt|rst))?$/i.test(r));
  const head = readme ? fs.readFileSync(path.join(root, readme), 'utf8').slice(0, 1500) : '';
  let git = null;
  if (fs.existsSync(path.join(root, '.git'))) {
    try { const r = await run('git', ['-C', root, 'log', '-1', '--format=%h %cI %s'], { timeout: 15000 }); if (r.code === 0) git = r.stdout.trim(); } catch { /* git missing: the tree is still true */ }
  }
  f.files = all.slice(0, N);
  f.meta = { root: path.basename(root), file_count: all.length, listed: Math.min(all.length, N), extensions: exts, stack: [...stack], manifests, test_dirs: testDirs, test_files: testFiles.length, readme: readme || null, readme_head: head, ...(git ? { git_last: git } : {}) };
  if (!testDirs.length && !testFiles.length) f.risks.push('no tests found in the tree');
  if (!readme) f.risks.push('no README at the root');
  if (all.length > N) f.risks.push(`tree capped: ${all.length - N} more files not listed`);
  f.summary = `${path.basename(root)}: ${all.length} files, ${[...stack].join('/') || 'stack unknown'}, ${testFiles.length} test files${readme ? '' : ', no README'}`;
  return writeFacts(outDir, f);
}
