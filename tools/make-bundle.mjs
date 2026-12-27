// Writes bundle/ (the owner's active lessons + learned knowledge) into a staged package folder: node tools/make-bundle.mjs <staged NJ-QA folder>
// Used by tools/pack.ps1; tools/export-version.mjs calls the same function. Data folder: NJQA_DATA, else the assigned / default one. Last stdout line: one JSON.
import path from 'node:path';
import { roots } from '../mcp/lib/paths.mjs';
import { writeBundle } from '../mcp/lib/bundle.mjs';
const top = process.argv[2];
if (!top) { console.error('usage: node tools/make-bundle.mjs <staged folder>'); process.exit(2); }
try { console.log(JSON.stringify(writeBundle(path.resolve(top), { data: roots().data, home: roots().home }))); }
catch (e) { console.error(String(e.message || e)); process.exitCode = 1; }
