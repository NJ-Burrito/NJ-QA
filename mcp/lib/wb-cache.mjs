// Files the Workbench keeps in LOCAL (readable as the rest of LOCAL is): last good answers, so a fresh bridge serves them at once (the SDK needs a Claude
// process, 2-6 s) and refreshes them in the background; and the tabs a hand-over carries to its successor (they can hold secrets: read once, then deleted).
import fs from 'node:fs';
import path from 'node:path';
import { roots } from './paths.mjs';
import { atomicWrite } from './util.mjs';

export const HANDOVER = 'wb-handover.json';
const fileOf = (name) => path.join(roots().local, name);
export const readJson = (name) => { try { return JSON.parse(fs.readFileSync(fileOf(name), 'utf8')); } catch { return null; } };
export const writeJson = (name, v) => { try { atomicWrite(fileOf(name), JSON.stringify(v)); return true; } catch { return false; } };
export const dropJson = (name) => { try { fs.rmSync(fileOf(name), { force: true }); } catch { /* gone */ } };
/** What a hand-over left: read once, deleted, and ignored when it is older than a hand-over can take. */
export function takeHandover(maxAgeMs = 120000) {
  const j = readJson(HANDOVER); dropJson(HANDOVER);
  return j && j.at && Date.now() - j.at < maxAgeMs ? j : null;
}
