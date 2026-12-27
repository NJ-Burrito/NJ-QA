// F-09 (security review): the secret fields of DATA/credentials/local.json are encrypted at rest with Windows DPAPI (current user), so the file an
// agent's own `Read` tool can open holds `dpapi:v1:<base64>` instead of passwords, tokens and PINs. Only the same Windows user on the same machine
// can decrypt; a file copied to another machine reads as "no value" (the shipped default, if any, is used) instead of leaking.
//
// Format: a secret FIELD value (the schema's `secret: true` fields) is the string  dpapi:v1:<base64 of the DPAPI blob>. Everything else in the file
// stays readable JSON (titles, ids, user names, urls), so the hub's folder access and a human still see the structure.
// Readers: this module (mcp/lib/creds.mjs), skills/nj-qa/scripts/creds.py (ctypes, same blob), engine/lib/njqa-creds.ts (same PowerShell one-liner).
// No native module: one hidden PowerShell call per batch of values (about 0.3 s), cached per process.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DATA_FILE } from './data-files.mjs';

export const PREFIX = 'dpapi:v1:';
const isProtected = (v) => typeof v === 'string' && v.startsWith(PREFIX);

// stdin: one base64 line per value; stdout: one base64 line per result. mode p = protect, u = unprotect. A value that cannot be processed yields an empty line.
const SCRIPT = [
  '$ErrorActionPreference="Stop"; Add-Type -AssemblyName System.Security',
  '$m=$env:NJQA_DPAPI_MODE; $o=@()',
  'foreach($l in ([Console]::In.ReadToEnd() -split "\\r?\\n")){ if($l -eq ""){ continue }',
  ' try { $b=[Convert]::FromBase64String($l)',
  '  if($m -eq "p"){ $r=[Security.Cryptography.ProtectedData]::Protect($b,$null,"CurrentUser") } else { $r=[Security.Cryptography.ProtectedData]::Unprotect($b,$null,"CurrentUser") }',
  '  $o+=[Convert]::ToBase64String($r) } catch { $o+="-" } }',
  '[Console]::Out.Write(($o -join "`n"))',
].join('\n');

export const available = () => process.platform === 'win32';

function run(mode, b64s) {
  if (!b64s.length) return [];
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], {
    input: b64s.join('\n') + '\n', encoding: 'utf8', windowsHide: true, timeout: 60000, env: { ...process.env, NJQA_DPAPI_MODE: mode },
  });
  if (r.status !== 0) throw Object.assign(new Error(`DPAPI helper failed (exit ${r.status}): ${String(r.stderr || '').slice(0, 200)}`), { code: 'dpapi' });
  const out = String(r.stdout || '').split(/\r?\n/);
  return b64s.map((_, i) => (out[i] && out[i] !== '-' ? out[i] : ''));
}

const cache = new Map();     // ciphertext string -> plaintext, for the life of this process
const reverse = new Map();   // plaintext -> a blob already made for it: an unchanged secret keeps its bytes when the file is rewritten (no churn, and a save of one group leaves the others byte-identical)

/** `dpapi:v1:...` strings -> plaintext ('' for one this user cannot open); anything else is returned as it is. */
export function unprotectMany(values) {
  const need = [...new Set(values.filter((v) => isProtected(v) && !cache.has(v)))];
  if (need.length) {
    if (!available()) need.forEach((v) => cache.set(v, ''));
    else {
      const res = run('u', need.map((v) => v.slice(PREFIX.length)));
      need.forEach((v, i) => { const p = res[i] ? Buffer.from(res[i], 'base64').toString('utf8') : ''; cache.set(v, p); if (p) reverse.set(p, v); });
    }
  }
  return values.map((v) => (isProtected(v) ? cache.get(v) : v));
}

/** plaintext strings -> `dpapi:v1:...` (an already protected one is kept as it is; an empty one stays empty). Off Windows: unchanged. */
export function protectMany(values) {
  if (!available()) return values.slice();
  const out = values.slice();
  for (let i = 0; i < out.length; i++) if (typeof out[i] === 'string' && reverse.has(out[i])) out[i] = reverse.get(out[i]);
  const idx = out.map((v, i) => (typeof v === 'string' && v && !isProtected(v) ? i : -1)).filter((i) => i >= 0);
  const res = run('p', idx.map((i) => Buffer.from(out[i], 'utf8').toString('base64')));
  idx.forEach((i, k) => {
    if (!res[k]) throw Object.assign(new Error('DPAPI could not protect a value'), { code: 'dpapi' });
    const plain = out[i]; out[i] = PREFIX + res[k]; cache.set(out[i], plain); reverse.set(plain, out[i]);
  });
  return out;
}

/** Every string inside a parsed file that starts with the prefix, decrypted (a deep copy; the argument is not changed). */
export function unprotectDeep(root) {
  const slots = [];
  const copy = (v) => {
    if (typeof v === 'string') { if (isProtected(v)) { slots.push(v); return { __dpapi: slots.length - 1 }; } return v; }
    if (Array.isArray(v)) return v.map(copy);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)]));
    return v;
  };
  const tmp = copy(root);
  if (!slots.length) return root;
  const plain = unprotectMany(slots);
  const fill = (v) => (v && typeof v === 'object' ? (Array.isArray(v) ? v.map(fill) : '__dpapi' in v && Object.keys(v).length === 1 ? plain[v.__dpapi] : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)]))) : v);
  return fill(tmp);
}

/** The secret slots of a credentials file: [{set(v), get()}] for every secret field of every account of every project, and the v1 `values` mirror.
 *  secretOf = {"group.key": true} from creds-schema.json. */
function secretSlots(file, secretOf) {
  const slots = [];
  const slot = (obj, key) => { if (typeof obj[key] === 'string') slots.push({ get: () => obj[key], set: (v) => { obj[key] = v; } }); };
  const groupsOf = (groups) => {
    if (!groups || typeof groups !== 'object') return;
    for (const [g, body] of Object.entries(groups)) for (const a of (Array.isArray(body?.accounts) ? body.accounts : [])) {
      if (a && a.fields && typeof a.fields === 'object') for (const k of Object.keys(a.fields)) if (secretOf[`${g}.${k}`]) slot(a.fields, k);
    }
  };
  if (!file || typeof file !== 'object') return slots;
  groupsOf(file.groups);
  for (const p of Array.isArray(file.projects) ? file.projects : []) groupsOf(p?.groups);
  // free sets (creds-model.js «free sets»): a row is a secret by its KIND, so every project's secret rows are slots, removed ones included
  if (file.sets && typeof file.sets === 'object') for (const sec of Object.values(file.sets)) for (const set of Array.isArray(sec?.free) ? sec.free : []) for (const e of Array.isArray(set?.entries) ? set.entries : []) {
    for (const r of Array.isArray(e?.rows) ? e.rows : []) if (r && r.kind === 'secret') slot(r, 'value');
  }
  if (file.values && typeof file.values === 'object') for (const k of Object.keys(file.values)) if (secretOf[k]) slot(file.values, k);
  return slots;
}

/** One piece of text (a key file's base64) -> `dpapi:v1:...` and back, with no cache: a big file must not stay in memory for the life of the process. */
export function protectText(text) {
  if (!available()) throw Object.assign(new Error('DPAPI is available on Windows only'), { code: 'dpapi' });
  const [r] = run('p', [Buffer.from(String(text), 'utf8').toString('base64')]);
  if (!r) throw Object.assign(new Error('DPAPI could not protect the file'), { code: 'dpapi' });
  return PREFIX + r;
}
export function unprotectText(blob) {
  if (!isProtected(blob) || !available()) return '';
  const [r] = run('u', [blob.slice(PREFIX.length)]);
  return r ? Buffer.from(r, 'base64').toString('utf8') : '';
}

/** A credentials file whose secret fields are all protected (a deep copy). Off Windows: unchanged. */
export function protectFile(file, secretOf) {
  const copy = JSON.parse(JSON.stringify(file ?? {}));
  const slots = secretSlots(copy, secretOf);
  const prot = protectMany(slots.map((s) => s.get()));
  slots.forEach((s, i) => s.set(prot[i]));
  return copy;
}

/** How many secret fields of a file are still plaintext (non-empty and not protected). */
export const plaintextCount = (file, secretOf) => secretSlots(file, secretOf).filter((s) => s.get() && !isProtected(s.get())).length;

/** Migration: rewrite the credentials file so every secret field is protected. Safe against a concurrent writer (the hub saves through its own
 *  folder access): the file is re-read after the (slow) encryption and nothing is written if it changed meanwhile; the next call tries again.
 *  -> { migrated: n, state: 'done'|'nothing'|'changed'|'unavailable' } */
export function migrateFile(file, secretOf) {
  if (!available()) return { migrated: 0, state: 'unavailable' };
  let before;
  try { before = fs.readFileSync(file, 'utf8'); } catch { return { migrated: 0, state: 'nothing' }; }
  let parsed;
  try { parsed = JSON.parse(before.replace(/^﻿/, '')); } catch { return { migrated: 0, state: 'nothing' }; }
  const n = plaintextCount(parsed, secretOf);
  if (!n) return { migrated: 0, state: 'nothing' };
  const out = protectFile(parsed, secretOf);
  let now = ''; try { now = fs.readFileSync(file, 'utf8'); } catch { /* gone */ }
  if (now !== before) return { migrated: 0, state: 'changed' };
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(out, null, 2) + '\n');
  fs.renameSync(tmp, file);
  return { migrated: n, state: 'done' };
}

export const localFile = (data) => path.join(data, DATA_FILE.credentials);
