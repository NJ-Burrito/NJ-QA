// The notification calls the MCP server makes (list_notifications, mark_notifications_read): they read the projected runs (project.loadAll), which the
// derivation in notify.mjs must not import, because project.mjs imports that derivation.
import { loadAll } from './project.mjs';
import { derive, types, profileName, settingsAll, readRecords, writeRecords, writeNotificationsLive } from './notify.mjs';
import { nowIso, S } from './util.mjs';

const record = (n, read, updated) => ({ v: 1, id: n.id, type: n.type, ...(n.variant ? { variant: n.variant } : {}), at: n.at, run: n.run, ...(n.service ? { service: n.service } : {}), read: read || null, updated });

const freshItems = () => derive(loadAll());

const settingsLang = () => (settingsAll().lang === 'en' ? 'en' : 'ar');

/** list_notifications: newest first, with read state, words in the user's language and the hub deep link. */
export function listNotifications({ unread = false, type, service, run, limit = 50, lang } = {}) {
  const T = types();
  const L = lang === 'en' || lang === 'ar' ? lang : settingsLang();
  const name = profileName(L);
  const items = freshItems();
  const recs = readRecords();
  const ids = new Set(items.map((n) => n.id));
  // history: notifications the file remembers whose run is gone from DATA
  for (const r of recs.values()) if (!ids.has(r.id)) items.push({ ...r, params: {}, target: { tab: 'live' }, gone: true });
  return items
    .map((n) => ({ ...n, read: recs.get(n.id)?.read || null }))
    .filter((n) => (!unread || !n.read) && (!type || n.type === type) && (!service || n.service === service) && (!run || n.run === run))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? -1 : 1))
    .slice(0, limit)
    .map((n) => { const tx = T.text(n, L, name); const sp = T.spec(n); return { id: n.id, type: n.type, ...(n.variant ? { variant: n.variant } : {}), icon: sp.icon, prio: n.prio ?? sp.prio, at: n.at, run: n.run, ...(n.service ? { service: n.service } : {}), title: tx.title, body: tx.body, read: n.read, target: n.target, href: T.href(n.target) }; });
}

/** mark_notifications_read: ids, or all. Read-merge-write of the jsonl (the hub does the same through its folder handle). */
function markRead({ ids, all = false } = {}) {
  const items = freshItems();
  const recs = readRecords();
  const want = all ? new Set([...items.map((n) => n.id), ...recs.keys()]) : new Set(ids || []);
  const known = new Map(items.map((n) => [n.id, n]));
  const ts = nowIso();
  let marked = 0;
  for (const id of want) {
    const n = known.get(id) || recs.get(id);
    if (!n) continue;
    const prev = recs.get(id);
    if (prev?.read) continue;
    recs.set(id, record(n, ts, ts)); marked++;
  }
  if (marked) { writeRecords(recs); writeNotificationsLive(loadAll()); }
  return { ok: true, marked, ts };
}

export function notifyTools() {
  const T = types();
  return [
    { name: 'list_notifications', description: 'Hub notifications (OTP needed, questions, walls, expired leases, budget, finished services and batches, previews ready, failed guards, new findings, errors, updates), newest first, with read state, title and body in the user\'s language, the target and the hub deep link (href). unread=true lists only unread.',
      inputSchema: { type: 'object', properties: { unread: { type: 'boolean' }, type: S({ enum: T.ORDER }), service: S(), run: S(), limit: { type: 'integer', minimum: 1 }, lang: S({ enum: ['ar', 'en'] }) } },
      handler: (a) => listNotifications(a) },
    { name: 'mark_notifications_read', description: 'Mark hub notifications read: ids (from list_notifications) or all=true. The hub shows the change on its next load.',
      inputSchema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' } }, all: { type: 'boolean' } } },
      handler: (a) => markRead(a) },
  ];
}
