// reports/filed-requests.csv: one line per request this suite FILED, written the moment the ticket is known
// (so a crash later still leaves the record): ticket, token, service, option, request kind, time.
import * as fs from 'fs';
import * as path from 'path';
import { ENV_NAME } from './env';
import { withFileLock } from './lock';
import { currentBuild, runId } from './build';

export const FILED_CSV = () => process.env.NJQA_FILED_CSV ?? Object.entries(process.env).find(([k]) => /^[A-Z]+_FILED_CSV$/.test(k))?.[1] ?? path.join(__dirname, '..', 'reports', 'filed-requests.csv');
const q = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
const HEADER = ['ticket', 'token', 'service', 'option', 'request kind', 'time', 'env', 'build', 'run_id'];
/** Number of fields of one row written by q(): commas inside quotes do not split. */
const fieldCount = (line: string): number => { let n = 1, inQuote = false; for (const ch of line) { if (ch === '"') inQuote = !inQuote; else if (ch === ',' && !inQuote) n++; } return n; };

/** Older rows (6 or 7 fields) are padded with empty fields to the new header; the old file is copied to a .bak first. Rows keep their order. */
function migrate(file: string): void {
  const lines = fs.readFileSync(file, 'utf8').replace(/^﻿/, '').split('\n').filter((l) => l.length);
  if (lines[0] === HEADER.join(',')) return;
  fs.copyFileSync(file, `${file}.bak-before-build-columns`);
  const rows = lines.slice(1).map((l) => l + ',""'.repeat(Math.max(0, HEADER.length - fieldCount(l))));
  fs.writeFileSync(file, '﻿' + [HEADER.join(','), ...rows].join('\n') + '\n');
}

export async function recordFiled(r: { ticket: string; token: string; service: string; option: string; kind: string }, file = FILED_CSV()): Promise<void> {
  if (!r || typeof r !== 'object' || !/\d{6,}/.test(String(r.ticket))) throw new Error(`recordFiled needs {ticket, token, service, option, kind} with the request number, got ${JSON.stringify(r)}`); // 2026-12-30: a bare serial wrote five rows of «undefined»
  const build = (await currentBuild()) || 'unknown';
  const rid = runId();
  await withFileLock('filed-csv', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!fs.existsSync(file)) fs.writeFileSync(file, '﻿' + HEADER.join(',') + '\n');
    else migrate(file);
    fs.appendFileSync(file, [r.ticket, r.token, r.service, r.option, r.kind, new Date().toISOString(), ENV_NAME, build, rid].map(q).join(',') + '\n');
  });
}
