// Outlook Classic inbox watch: Jira notification mails (assigned, mentioned, changed) become hub notifications and
// Wafi's (maintainer) extra scope. The mail is only a TRIGGER: Jira stays the truth (maintain.py reads the tickets themselves).
// Read-only: skills/nj-qa/scripts/outlook_jira.ps1 never starts Outlook and never moves, marks or deletes mail.
// Config (Settings › Credentials › Email inbox): DATA/settings.local.json  "inbox": { "source": "outlook_classic"|"off", "jira_sender": "...", "me": "<Jira display name>" }.
// Data: DATA/inbox/mail.jsonl (append-only; rows with the same internet Message-ID merge, the last wins), DATA/inbox/state.json (since, scanned),
// LOCAL/live/inbox.js (what the hub's «بريد Jira» page, #/live/mail, shows).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { roots } from './paths.mjs';
import { readJson, readJsonl, atomicWrite, nowIso } from './util.mjs';
import { readLive, writeLive, stampHeartbeat } from './live-write.mjs';
import { readSettings } from './userdata.mjs';

const SCAN_MS = 5 * 60 * 1000;   // the notifier ticks every 60 s; Outlook is asked at most once per 5 minutes
const dir = () => path.join(roots().data, 'inbox');
const mailFile = () => path.join(dir(), 'mail.jsonl');
const inboxConfig = () => readSettings().inbox || null;
const localIso = (ms) => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 19); };

/** Every mail seen so far, oldest first. */
export const mails = () => [...new Map(readJsonl(mailFile()).map((m) => [m.mid, m])).values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (h) => h.replace(/<[^>]+>/g, '').replace(/&(?:#(\d+)|([a-z]+));/gi, (m, n, e) => (n ? String.fromCodePoint(+n) : ENT[e.toLowerCase()] ?? m)).replace(/\s+/g, ' ').trim();
const without = (h, cls) => plain(h.replace(new RegExp(`<span class="${cls}"[^>]*>[\\s\\S]*?</span>`, 'g'), ''));

/** What a Jira mail says: the ticket's title and link, the changed fields (old and new value), and the comment's words. */
export function mailDetails({ key, subject = '', html = '', body = '' }) {
  const i = html.indexOf('Change By:');
  const changes = i < 0 ? [] : [...html.slice(i, html.indexOf('</table>', i)).matchAll(/<th[^>]*>([\s\S]*?)<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/g)].map(([, f, v]) => {
    const from = without(v, 'diffaddedchars'), to = without(v, 'diffremovedchars');
    return { field: plain(f).replace(/:$/, ''), from: from === to ? '' : from.slice(0, 300), to: to.slice(0, 300) };   // a changed description is a whole text
  });
  const lines = body.replace(/<https?:[^>]*>/g, '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim());
  const re = lines.findIndex((l) => l.startsWith('Re: ')), end = lines.lastIndexOf('Add Comment');
  return { title: subject.slice(subject.indexOf(`(${key})`) + key.length + 2).trim(), url: (body.match(new RegExp(`https?://[^\\s<>]+/browse/${key}\\b`)) || [''])[0], changes,
    text: re < 0 ? '' : lines.slice(re + 1, end < 0 ? undefined : end).join('\n').replace(/\n{2,}/g, '\n').trim().slice(0, 3000) };
}

/** LOCAL/live/inbox.js: the newest 1000 mails and how the last look went. */
function publish(scanned, reason = '') {
  const items = mails().slice(-1000).reverse().map(({ subject, ...m }) => ({ ...m, title: m.title ?? subject }));
  const rev = readLive('inbox')?.rev;
  if (writeLive('inbox', 'inbox', 'main', { scanned: scanned || '', reason, items }, 2 * 1024 * 1024) !== rev) stampHeartbeat({});
}

/**
 * One look at Outlook (throttled to SCAN_MS unless force). -> {ok, new:[rows]} | {ok:false, reason: not_configured | outlook_closed | failed}.
 * `run` is for tests: (args) => {status, rows}.
 */
export function scanInbox({ force = false, run = runScript } = {}) {
  const c = inboxConfig();
  const sp = path.join(dir(), 'state.json');
  const st = readJson(sp, {}) || {};
  if (c?.source === 'off') { publish(st.scanned, 'off'); return { ok: false, reason: 'off', new: [] }; }
  if (!c?.jira_sender) return { ok: false, reason: 'not_configured', new: [] };
  const now = Date.now();
  if (!force && st.scanned && now - Date.parse(st.scanned) < SCAN_MS) return { ok: true, skipped: true, new: [] };
  const DAY = 24 * 3600e3, first = st.v !== 2, last = st.since || localIso(now - DAY);
  // first look of this version: 30 days, which also completes the rows kept before it. Then always 3 days back or more: Outlook delivers some mails
  // late, under their old received time; the ones already kept are skipped.
  const since = localIso(first ? now - 30 * DAY : Math.min(Date.parse(last), now - 3 * DAY));
  const r = run({ sender: c.jira_sender, me: c.me || '', since });
  const reason = r.status === 3 ? 'outlook_closed' : r.status !== 0 || !Array.isArray(r.rows) ? 'failed' : '';
  if (reason) { publish(st.scanned, reason); return { ok: false, reason, new: [] }; }   // since is kept: nothing is lost while Outlook is closed
  const known = new Map(mails().map((m) => [m.mid, m]));
  const seen = nowIso();
  const rows = r.rows.filter((m) => m && m.mid && known.get(m.mid)?.title === undefined).map((m) => {
    const at = new Date(m.at).getTime(), local = localIso(at);   // history of the first look: listed, never notified
    return { mid: m.mid, at: new Date(at).toISOString(), key: m.key, kind: m.kind, actor: m.actor, subject: m.subject, ...mailDetails(m), seen: known.get(m.mid)?.seen || (first && local < last ? local : seen) };
  }).sort((x, y) => (x.at < y.at ? -1 : 1));
  if (rows.length) { fs.mkdirSync(dir(), { recursive: true }); fs.appendFileSync(mailFile(), rows.map((m) => JSON.stringify(m) + '\n').join(''), 'utf8'); }
  const fresh = rows.filter((m) => !known.has(m.mid)), scanned = new Date(now).toISOString();
  atomicWrite(sp, JSON.stringify({ v: 2, since: localIso(now), scanned }, null, 1));
  publish(scanned);
  return { ok: true, new: fresh };
}

function runScript({ sender, me, since }) {
  const out = path.join(dir(), `scan.${process.pid}.json`);
  fs.mkdirSync(dir(), { recursive: true });
  const ps = path.join(roots().home, 'skills', 'nj-qa', 'scripts', 'outlook_jira.ps1');
  const p = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps, '-Sender', sender, '-Since', since, '-Me', me, '-Out', out],
    { windowsHide: true, timeout: 120000, encoding: 'utf8' });
  let rows = null;
  try { rows = JSON.parse(fs.readFileSync(out, 'utf8').replace(/^﻿/, '')); } catch { /* no file: status says why */ }
  try { fs.rmSync(out, { force: true }); } catch { /* temp only */ }
  return { status: p.status, rows };
}

const KIND_AR = { assigned_me: 'أُسندت إليك', mention: 'أشار إليك', assigned: 'تغيّر المُسند إليه', comment: 'تعليق جديد', update: 'تحديث' };

/** Hub notifications for the newest mails (type mail; at = when the watch saw it, so a fresh find is news). */
export function mailNotes(limit = 50) {
  return mails().filter((m) => m.seen !== localIso(Date.parse(m.at))).slice(-limit).map((m) => ({   // seen = received: history (scanInbox), not news
    v: 1, id: `mail:${m.mid}`, type: 'mail', at: m.seen || m.at, prio: m.kind === 'assigned_me' || m.kind === 'mention' ? 2 : 4, toast: true,
    params: { key: m.key, text: `${m.key} · ${KIND_AR[m.kind] || KIND_AR.update} · ${m.actor || ''}`.trim() }, target: { tab: 'live', mail: true },
  }));
}

/** inbox_jira: the Jira mails since a time (or all kept), newest first, plus the distinct ticket keys Wafi adds to his scan. */
function inboxJira({ since, scan = false, limit = 100 } = {}) {
  const s = scan ? scanInbox({ force: true }) : null;
  const rows = mails().filter((m) => !since || m.at >= since).reverse().slice(0, limit);
  const keys = [...new Set(rows.map((m) => m.key))];
  return { configured: !!inboxConfig()?.jira_sender, ...(s ? { scan: { ok: s.ok, reason: s.reason, new: s.new.length } } : {}), keys, mails: rows };
}

export function inboxTools() {
  if (!fs.existsSync(path.join(roots().home, 'skills', 'nj-qa', 'scripts', 'outlook_jira.ps1'))) return [];   // the mail watch does not ship
  return [{ name: 'inbox_jira', description: 'Jira notification mails from Outlook Classic (read-only; assigned to me, mentions, changes), newest first, and their distinct ticket keys. scan=true asks Outlook now (never starts it). The mail is a trigger only: read the tickets themselves from Jira (Wafi: maintain.py scan adds these keys).',
    inputSchema: { type: 'object', properties: { since: { type: 'string', description: 'ISO time; only mails received after it' }, scan: { type: 'boolean' }, limit: { type: 'integer', minimum: 1 } } },
    handler: (a) => inboxJira(a) }];
}
