// Making a share-ready export is not part of this edition. The server imports these two names, so they exist and say so.
export function checkDest() { throw new Error('exporting the tool is not part of this edition'); }
export function pickName(dir, version) { return { name: `NJ-QA-${version}.7z`, path: `${dir}/NJ-QA-${version}.7z`, renamed: false }; }
if (process.argv[1]?.endsWith('export-version.mjs')) { console.error('exporting the tool is not part of this edition'); process.exit(2); }
