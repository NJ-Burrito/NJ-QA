// The public edition applied to a TEAM copy (docs/UPDATING.md «Public onto team»): what changed in public since the version this copy was made from is merged
// into the team's own files, and nothing of the team is ever removed. The two editions differ in about 100 files (the main project, rules, agent texts), so a plain
// copy of the public files would drop the team's rules, and keeping the old ones would leave new code beside old.
// edition-base.json (written by tools/edition-base.mjs into every team package, renewed by every merge) = the public files of this copy's version:
// a hash of each, and the full text of those the team's copy differs from or that people edit (agents, skills, engine, presets, defaults).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const BASE = 'edition-base.json';
const KEEP_TEXT = /^(agents|skills|engine|presets|defaults|extractors)\//;
const GENERATED = /^(hub\/build\.js|VERSION)$/;                                    // stamped again by setup, or the version itself
const PUBLIC_ONLY = /^(site\/|\.github\/|LICENSE$|\.gitignore$|presets\/demo-portal\/)/;   // the public repository's own files
const PROSE = /\.(md|txt)$/i;

const lf = (b) => b.toString('utf8').replace(/\r\n/g, '\n');
const isText = (b) => !b.includes(0) && Buffer.from(b.toString('utf8'), 'utf8').equals(b);
export const hashOf = (b) => crypto.createHash('sha256').update(isText(b) ? lf(b) : b).digest('hex');

/** Matching line pairs of a and b, by patience on unique lines, then a plain LCS in the gaps: [i, j] ascending. */
function matches(a, b) {
  const out = [];
  const walk = (a0, a1, b0, b1) => {
    while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) out.push([a0++, b0++]);
    const tail = [];
    while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) tail.push([--a1, --b1]);
    if (a0 < a1 && b0 < b1) {
      const once = (s, x0, x1) => { const m = new Map(); for (let i = x0; i < x1; i++) m.set(s[i], m.has(s[i]) ? -1 : i); return m; };
      const ma = once(a, a0, a1), mb = once(b, b0, b1), piles = [], prev = new Map();
      for (const [line, i] of ma) {
        const j = i >= 0 ? mb.get(line) : undefined; if (j === undefined || j < 0) continue;
        let lo = 0, hi = piles.length; while (lo < hi) { const m = (lo + hi) >> 1; if (piles[m][1] < j) lo = m + 1; else hi = m; }
        const p = [i, j]; prev.set(p, piles[lo - 1]); piles[lo] = p;
      }
      if (piles.length) {
        const chain = []; for (let p = piles[piles.length - 1]; p; p = prev.get(p)) chain.unshift(p);
        let x = a0, y = b0; for (const [i, j] of chain) { walk(x, i, y, j); out.push([i, j]); x = i + 1; y = j + 1; } walk(x, a1, y, b1);
      } else if ((a1 - a0) * (b1 - b0) <= 4e6) {
        const w = b1 - b0 + 1, t = new Uint32Array((a1 - a0 + 1) * w);
        for (let i = a1 - a0 - 1; i >= 0; i--) for (let j = b1 - b0 - 1; j >= 0; j--) t[i * w + j] = a[a0 + i] === b[b0 + j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
        for (let i = 0, j = 0; a0 + i < a1 && b0 + j < b1;) { if (a[a0 + i] === b[b0 + j]) out.push([a0 + i++, b0 + j++]); else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++; else j++; }
      }   // a bigger gap with no line in common stays one change: the merge then sees a conflict, never a wrong match
    }
    out.push(...tail.reverse());
  };
  walk(0, a.length, 0, b.length); return out;
}
/** What turns base into side: [from, to, lines] on base's line numbers, ascending. */
function changes(base, side) {
  const out = []; let i = 0, j = 0;
  for (const [x, y] of [...matches(base, side), [base.length, side.length]]) { if (x > i || y > j) out.push([i, x, side.slice(j, y)]); i = x + 1; j = y + 1; }
  return out;
}
const eq = (p, q) => p.length === q.length && p.every((l, i) => l === q[i]);

/** Three-way merge of texts (LF): the merged text, or null when both sides changed the same lines differently. */
export function merge3(base, ours, theirs) {
  const b = base.split('\n'), A = changes(b, ours.split('\n')), T = changes(b, theirs.split('\n')), out = []; let at = 0, i = 0, k = 0;
  const put = (c) => { out.push(...b.slice(at, c[0]), ...c[2]); at = c[1]; };
  while (i < A.length || k < T.length) {
    const o = A[i], t = T[k];
    if (!t || (o && o[1] <= t[0] && !(o[0] === t[0] && o[1] === t[1]) && o[0] < t[1])) { put(o); i++; continue; }
    if (!o || (t[1] <= o[0] && !(o[0] === t[0] && o[1] === t[1]))) { put(t); k++; continue; }
    if (o[0] === t[0] && o[1] === t[1] && eq(o[2], t[2])) { put(o); i++; k++; continue; }
    return null;
  }
  out.push(...b.slice(at)); return out.join('\n');
}

export function readBase(home) {
  try { const j = JSON.parse(fs.readFileSync(path.join(home, BASE), 'utf8')); return j?.v === 1 && j.files ? j : null; } catch { return null; }
}
/** The base for a team copy: pub = the public files (rel -> bytes), team = what the team copy holds for a path (bytes or null). */
export function makeBase(version, pub, team) {
  const files = {};
  for (const rel of [...pub.keys()].sort()) {
    const b = pub.get(rel), h = hashOf(b), t = team(rel);
    files[rel] = isText(b) && !GENERATED.test(rel) && (KEEP_TEXT.test(rel) || (t && hashOf(t) !== h)) ? { h, t: lf(b) } : { h, ...(t ? {} : { only: 1 }) };
    if (!t) files[rel].only = 1;
  }
  return Buffer.from(JSON.stringify({ v: 1, version, files }) + '\n');
}

/** What the public package `pkg` (its files: rel names) does to the team copy `home`. -> {write: Map(rel -> bytes), remove, kept, conflicts, base}. Reads only.
 *  kept: prose where both sides changed the same lines, the team's text stands. conflicts: the same in code; then nothing may be installed. */
export function planMerge(home, pkg, rels, base, version) {
  const write = new Map(), remove = [], kept = [], conflicts = [], pub = new Map();
  const mine = (rel) => { const p = path.join(home, rel); return fs.existsSync(p) ? fs.readFileSync(p) : null; };
  for (const rel of rels) {
    const theirs = fs.readFileSync(path.join(pkg, rel)), was = base.files[rel], ours = mine(rel); pub.set(rel, theirs);
    const ht = hashOf(theirs), ho = ours && hashOf(ours);
    if (GENERATED.test(rel)) { if (ho !== ht) write.set(rel, theirs); continue; }
    if (!ours) { if (!was && !PUBLIC_ONLY.test(rel)) write.set(rel, theirs); continue; }   // known before and absent here = the public edition's own, or removed by the team
    if (ho === ht || was?.h === ht) continue;                                               // the same already, or public did not change it: the team's stands
    if (was?.h === ho) { write.set(rel, theirs); continue; }                                // the team never changed it
    const m = was?.t !== undefined && isText(ours) && isText(theirs) ? merge3(was.t, lf(ours), lf(theirs)) : null;
    if (m !== null) { const s = ours.includes('\r\n') ? m.replace(/\n/g, '\r\n') : m; if (hashOf(Buffer.from(s)) !== ho) write.set(rel, Buffer.from(s)); }
    else (PROSE.test(rel) || !isText(ours) ? kept : conflicts).push(rel);
  }
  for (const [rel, was] of Object.entries(base.files)) {   // public dropped it: it goes only when the team never changed it
    if (pub.has(rel) || was.only) continue;
    const ours = mine(rel); if (ours && hashOf(ours) === was.h) remove.push(rel);
  }
  return { write, remove, kept, conflicts, base: makeBase(version, pub, (rel) => write.get(rel) ?? mine(rel)) };
}
