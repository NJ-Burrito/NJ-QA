// Is a newer NJ-QA on GitHub, and its download. tools/update-source.json names the repository this edition updates from. The team edition asks the private one and,
// when this person's GitHub account cannot open it, the public one (`fallback`): tools/update.mjs merges a public package into a team copy and keeps the team's files.
// What leaves the machine: a GET for the latest release (and its zip when the person presses Update). Nothing about the person, the runs or this computer.
// The private repository needs the person's own GitHub sign-in (`gh auth token`); the token is held in memory for the request only.
// Installing is not here: tools/update.mjs verifies, backs up, swaps and rolls back.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { roots } from './paths.mjs';
import { readJson, atomicWrite, exists } from './util.mjs';
import { toolVersion, cmpVersion } from './version.mjs';
import { getSettings } from './userdata.mjs';
import { NjqaError } from './messages.mjs';

const FRESH_MS = 6 * 3600e3, RETRY_MS = 10 * 60e3, MAX_ZIP = 1024 ** 3;
const cacheFile = () => path.join(roots().local, 'update-check.json');
const source = () => readJson(path.join(roots().home, 'tools', 'update-source.json'), null);

/** GitHub's API; a test may point it at its own server on this machine, nowhere else. */
function apiBase() {
  const t = process.env.NJQA_UPDATE_API;
  return t && /^http:\/\/127\.0\.0\.1:\d+$/.test(t) ? t : 'https://api.github.com';
}
function headers(src, accept) {
  const h = { accept, 'user-agent': 'NJ-QA', 'x-github-api-version': '2022-11-28' };
  if (src.private) {
    const r = spawnSync('gh', ['auth', 'token'], { encoding: 'utf8', windowsHide: true, timeout: 10000 });
    const token = r.status === 0 ? r.stdout.trim() : '';
    if (token) h.authorization = `Bearer ${token}`;
  }
  return h;
}

/** Release JSON -> what the card shows. Only a plain vX.Y.Z tag with its own NJ-QA-X.Y.Z.zip and GitHub's sha256 can be installed. */
export function readRelease(j, current) {
  const m = /^v?(\d+\.\d+\.\d+)$/.exec(String(j?.tag_name || ''));
  if (!m || j.draft || j.prerelease) return { state: 'none' };
  if (cmpVersion(m[1], current) <= 0) return { state: 'latest', latest: m[1] };
  const a = (Array.isArray(j.assets) ? j.assets : []).find((x) => x?.name === `NJ-QA-${m[1]}.zip`);
  const sha = /^sha256:([0-9a-f]{64})$/i.exec(String(a?.digest || ''));
  if (!a || !Number.isInteger(a.id) || !sha || !(a.size > 0 && a.size <= MAX_ZIP)) return { state: 'none', latest: m[1] };
  const notes = String(j.body || '').replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, 4000);
  return { state: 'newer', latest: m[1], notes, asset: { id: a.id, size: a.size, sha256: sha[1].toLowerCase() } };
}

/** The developer's folder: it asks GitHub like any other, but `git pull` updates it, because an install would write over uncommitted work. */
export const isSource = (home = roots().home) => exists(path.join(home, '.git'));

/** {state: newer|latest|none|no_access|offline|off, current, latest?, notes?, asset?, checked?}. Without `force` it honours the switch in Settings and
 *  asks GitHub at most every 6 hours (10 minutes after a failure). Never throws: a check that fails is a state. */
export async function updateCheck({ force = false } = {}) {
  const R = roots(), current = toolVersion(R.home), src = source();
  if (!src || !/^[\w.-]+\/[\w.-]+$/.test(src.repo || '')) return { state: 'none', current };
  if (!force && (process.env.NJQA_NO_UPDATE_CHECK || !getSettings().updates)) return { state: 'off', current };
  const c = readJson(cacheFile(), null), age = c ? Date.now() - c.checked : NaN;
  if (!force && (c?.repo === src.repo || (src.fallback && c?.repo === src.fallback)) && c.current === current && age >= 0 && age < (c.state === 'offline' ? RETRY_MS : FRESH_MS)) return c;
  const ask = async (s) => {
    try {
      const res = await fetch(`${apiBase()}/repos/${s.repo}/releases/latest`, { headers: headers(s, 'application/vnd.github+json'), signal: AbortSignal.timeout(10000) });
      if (res.ok) return readRelease(await res.json(), current);
      return { state: s.private && [401, 403, 404].includes(res.status) ? 'no_access' : res.status === 404 ? 'none' : 'offline' };
    } catch { return { state: 'offline' }; }
  };
  let r = await ask(src), repo = src.repo;
  if (r.state === 'no_access' && src.fallback) { repo = src.fallback; r = await ask({ repo, private: false }); }   // a team copy whose person cannot open the private repository: the public release, merged in by tools/update.mjs
  const out = { ...r, current, repo, checked: Date.now() };
  try { fs.mkdirSync(R.local, { recursive: true }); atomicWrite(cacheFile(), JSON.stringify(out)); } catch { /* sabotage-ok: a cache that cannot be written only means the next check asks again */ }
  return out;
}

/** The latest release's zip, downloaded and checked against GitHub's sha256. Returns its path; the caller removes it after the install. */
export async function downloadLatest({ onProgress = () => {} } = {}) {
  const c = await updateCheck({ force: true });
  if (c.state !== 'newer') throw new NjqaError(`update_${c.state}`);
  const own = source(), src = c.repo === own.repo ? own : { repo: c.repo, private: false }, dir = path.join(roots().local, 'updates'), file = path.join(dir, `NJ-QA-${c.latest}.zip`), part = `${file}.${process.pid}.part`;
  fs.mkdirSync(dir, { recursive: true });
  const hash = crypto.createHash('sha256');
  let got = 0, shown = -1;
  try {
    const res = await fetch(`${apiBase()}/repos/${src.repo}/releases/assets/${c.asset.id}`, { headers: headers(src, 'application/octet-stream'), signal: AbortSignal.timeout(20 * 60e3) });
    if (!res.ok || !res.body) throw new Error(`GitHub answered ${res.status}`);
    const meter = new Transform({ transform(b, _e, cb) {
      got += b.length; if (got > c.asset.size) return cb(new Error('larger than announced'));
      hash.update(b); const p = Math.floor((got / c.asset.size) * 100); if (p !== shown) { shown = p; onProgress(p, c.latest); } cb(null, b);
    } });
    await pipeline(Readable.fromWeb(res.body), meter, fs.createWriteStream(part));
    if (got !== c.asset.size || hash.digest('hex') !== c.asset.sha256) throw new Error('the file does not match its sha256');
    fs.renameSync(part, file);
    return file;
  } catch (e) { fs.rmSync(part, { force: true }); throw new NjqaError('update_download', { detail: String(e.message).slice(0, 120) }); }
}
