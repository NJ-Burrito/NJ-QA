// ONE version check for everything that ships (pack.ps1 and export-version.mjs both call it): VERSION is the source of truth; the hub label
// (ns.js), the newest release-notes heading and the newest share-notes entry must say the same. Any disagreement refuses the package.
//   node tools/check-version.mjs [home]     exit 0 = agree (prints the version), 1 = lists what disagrees
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const read = (home, rel) => { try { return fs.readFileSync(path.join(home, rel), 'utf8'); } catch { return ''; } };
/** { version, found: { file: version }, problems: [] } */
export function checkVersion(home) {
  const version = read(home, 'VERSION').split(/\r?\n/)[0].trim();
  const found = {
    'hub/js/core/ns.js': (/N\.version = '([^']+)'/.exec(read(home, 'hub/js/core/ns.js')) || [])[1],
    'docs/RELEASE-NOTES.md (newest heading)': (/^## v(\S+)/m.exec(read(home, 'docs/RELEASE-NOTES.md')) || [])[1],
    'hub/i18n/share-notes.js (newest entry)': (/N\.shareNotes = \[\s*\{\s*v: '([^']+)'/.exec(read(home, 'hub/i18n/share-notes.js')) || [])[1],
  };
  const problems = Object.entries(found).filter(([, v]) => v !== version).map(([f, v]) => `${f} says '${v ?? 'nothing'}', VERSION says '${version}'`);
  if (!version) problems.unshift('VERSION is empty or missing');
  return { version, found, problems };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = checkVersion(path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..')));
  if (r.problems.length) { console.log('VERSION MISMATCH: ' + r.problems.join(' | ')); process.exitCode = 1; }
  else console.log(r.version);
}
