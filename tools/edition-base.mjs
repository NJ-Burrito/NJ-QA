// Writes edition-base.json into a staged TEAM package from the PUBLIC edition of the same version (mcp/lib/edition-merge.mjs says why).
//   node tools/edition-base.mjs <public edition folder> <staged team folder>
import fs from 'node:fs';
import path from 'node:path';
import { BASE, makeBase } from '../mcp/lib/edition-merge.mjs';
const [pubDir, team] = process.argv.slice(2).map((p) => path.resolve(p));
const v = (d) => fs.readFileSync(path.join(d, 'VERSION'), 'utf8').trim();
if (v(pubDir) !== v(team)) { console.error(`edition-base: the public edition is ${v(pubDir)}, the team package ${v(team)}`); process.exit(1); }
const pub = new Map();
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.name === '.git' || e.name === 'MANIFEST.sha256' || e.name === 'desktop.ini') continue; if (e.isDirectory()) walk(p); else pub.set(path.relative(pubDir, p).split(path.sep).join('/'), fs.readFileSync(p)); } };
walk(pubDir);
fs.writeFileSync(path.join(team, BASE), makeBase(v(team), pub, (rel) => { const p = path.join(team, rel); return fs.existsSync(p) ? fs.readFileSync(p) : null; }));
console.log(`edition-base: ${pub.size} public files, ${(fs.statSync(path.join(team, BASE)).size / 1e6).toFixed(1)} MB`);
