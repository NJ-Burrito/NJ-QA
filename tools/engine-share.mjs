// The test engine's shared files. A public package cannot carry them at engine\ : a team copy holds them already, and the merge code of 3.0.0 to 3.0.4 refuses a whole
// update over one file that is new to public and different on the copy. So they travel in tools\engine-share\files and setup puts them in place, from any version.
//   node tools/engine-share.mjs            one JSON line {ok, written, same, kept, engine}; kept = files someone edited on this copy, left as they are
// known.json = the sha256 of every version of each file we ever had: a copy's file is replaced only when it is one of those, so nobody's own edit is lost.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { roots } from '../mcp/lib/paths.mjs';
import { atomicWrite, readJson } from '../mcp/lib/util.mjs';
import { hashOf } from '../mcp/lib/edition-merge.mjs';

export function share(home) {
  const from = path.join(home, 'tools', 'engine-share'), known = readJson(path.join(from, 'known.json'), null), engine = path.join(home, 'engine'), out = { ok: true, written: [], same: 0, kept: [], engine: true };
  // the public edition has no test engine to put them in; the source folder is where they come from
  if (!known || !fs.existsSync(path.join(engine, 'lib', 'env.ts')) || fs.existsSync(path.join(home, '.git'))) return { ...out, engine: false };
  for (const [rel, hashes] of Object.entries(known)) {
    const next = fs.readFileSync(path.join(from, 'files', rel)), to = path.join(engine, rel), was = fs.existsSync(to) ? hashOf(fs.readFileSync(to)) : null;
    if (was === hashOf(next)) out.same++;
    else if (was && !hashes.includes(was)) out.kept.push(rel);
    else { fs.mkdirSync(path.dirname(to), { recursive: true }); atomicWrite(to, next); out.written.push(rel); }
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) console.log(JSON.stringify(share(roots().home)));
