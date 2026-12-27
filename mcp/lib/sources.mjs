// The source panel's data (docs/2.0/03-ARCHITECTURE.md section 3): <workDir>/sources.json lists the sources of one work, each with the
// extractor that reads it; extract() runs that extractor (extractors/<type>.mjs) and leaves <workDir>/sources/<id>/facts.json + facts.md.
// A failed extractor sets status "failed" + reason and never throws past the caller; the other sources carry on.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { safeId } from './paths.mjs';
import { readJson, nowIso, atomicWrite, isDir } from './util.mjs';

export const SOURCE_TYPES = ['code', 'doc', 'flowable', 'media', 'build', 'tickets', 'site', 'text'];
const PATH_TYPES = new Set(['code', 'doc', 'flowable', 'media', 'build']);   // their uri is a local path
const STATUSES = ['queued', 'extracting', 'done', 'failed'];

const EXTRACTORS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'extractors');
const file = (workDir) => path.join(workDir, 'sources.json');
const must = (workDir) => { if (!workDir || !isDir(workDir)) throw Object.assign(new Error(`work folder not found: ${workDir}`), { code: 'bad_path' }); return path.resolve(workDir); };

export function readSources(workDir) {
  const j = readJson(file(workDir), []);
  return Array.isArray(j) ? j : [];
}
function writeSources(workDir, list) { atomicWrite(file(workDir), JSON.stringify(list, null, 1) + '\n'); }

/** Change one source in place (re-reads the file first so a parallel update of another source is kept). */
function patch(workDir, id, fields) {
  const list = readSources(workDir);
  const s = list.find((x) => x.id === id);
  if (!s) throw Object.assign(new Error(`no source ${id}`), { code: 'unknown_source' });
  Object.assign(s, fields, { at: nowIso() });
  for (const k of Object.keys(s)) if (s[k] === undefined) delete s[k];
  writeSources(workDir, list);
  return s;
}

/** Add a source (the same type + uri is added once). id = type + 8 hex of the uri's hash. */
export function addSource(workDir, { type, uri }) {
  workDir = must(workDir);
  if (!SOURCE_TYPES.includes(type)) throw Object.assign(new Error(`unknown source type "${type}" (${SOURCE_TYPES.join(', ')})`), { code: 'bad_input' });
  if (typeof uri !== 'string' || !uri.trim()) throw Object.assign(new Error('uri is needed'), { code: 'bad_input' });
  uri = PATH_TYPES.has(type) ? path.resolve(uri) : uri.trim();
  const id = safeId(`${type}-${crypto.createHash('sha1').update(uri).digest('hex').slice(0, 8)}`);
  const list = readSources(workDir);
  const had = list.find((x) => x.id === id);
  if (had) return had;
  const s = { id, type, uri, extractor: `extractors/${type}.mjs`, status: 'queued', at: nowIso() };
  list.push(s);
  writeSources(workDir, list);
  return s;
}

/** Run the extractor of one source. Resolves the updated source row; a failure is a row with status "failed", not an exception. */
export async function extract(workDir, id) {
  workDir = must(workDir);
  const s = readSources(workDir).find((x) => x.id === id);
  if (!s) throw Object.assign(new Error(`no source ${id}`), { code: 'unknown_source' });
  patch(workDir, id, { status: 'extracting', reason: undefined });
  try {
    if (!SOURCE_TYPES.includes(s.type)) throw new Error(`unknown source type "${s.type}"`);
    const mod = await import(pathToFileURL(path.join(EXTRACTORS, `${s.type}.mjs`)).href);
    const outDir = path.join(workDir, 'sources', safeId(id));
    const facts = await mod.extract(s.uri, outDir);
    return patch(workDir, id, { status: 'done', reason: undefined, facts: `sources/${safeId(id)}/facts.json`, summary: String(facts?.summary || '').slice(0, 300) });
  } catch (e) {
    return patch(workDir, id, { status: 'failed', reason: String(e?.message || e).split(/\r?\n/)[0].slice(0, 300), facts: undefined });
  }
}

/** Every queued or failed source (or all of them with {all:true}), one after the other. */
export async function extractAll(workDir, { all = false } = {}) {
  const out = [];
  for (const s of readSources(must(workDir))) if (all || s.status === 'queued' || s.status === 'failed' || s.status === 'extracting') out.push(await extract(workDir, s.id));
  return out;
}

export { STATUSES };
