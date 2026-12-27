/* Notification model (docs/NOTIFICATIONS.md). The projector derives every notification once (LOCAL/live/notifications.js, the same
   list the watcher toasts from and MCP lists); this file keeps them for the center: read state, filters, counts, persistence and
   the arrival sound.
   Persistence per user, the profile.js pattern: this machine's storage at once (njqa:notify), then DATA/notifications.jsonl through
   the data-folder handle when connected; one line per notification {v,id,type,at,run,service,read,updated}, newest `updated` wins,
   capped at 500 lines (the oldest move to notifications.1.jsonl). Dedupe is by the stable id everywhere. */
(function (N) {
  'use strict';
  var T = N.notifyTypes, LS = 'njqa:notify', FILE = 'notifications.jsonl', FILE1 = 'notifications.1.jsonl';
  var KEEP = 300, FILE_CAP = 500;
  var saved = N.ls.get(LS, null) || {};
  var st = { items: Array.isArray(saved.items) ? saved.items : [], read: saved.read && typeof saved.read === 'object' ? saved.read : {}, baseline: !!saved.items };
  var known = Object.create(null), subs = [], arrivals = [];
  st.items.forEach(function (n) { known[n.id] = 1; if (/^mail:/.test(n.id)) { n.type = 'mail'; delete n.variant; } });   /* emails kept before they had their own type */

  function stamp() { return N.fmt ? N.fmt.stamp() : new Date().toISOString().slice(0, 19); }
  function byAt(a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0; }
  function emit(why) { for (var i = 0; i < subs.length; i++) { try { subs[i](why); } catch (e) { console.error('[notify] listener', e); } } }
  function keepLocal() { N.ls.set(LS, { items: st.items.slice(0, KEEP), read: st.read, updated: stamp() }); }

  /* ---- arrivals: a sound only for what came in while this window was visible and focused (else the toast already played) ---- */
  function present() { return document.visibilityState === 'visible' && document.hasFocus(); }
  var since = present() ? Date.now() : Infinity;
  function track() { if (present()) { if (since === Infinity) since = Date.now(); } else since = Infinity; }
  document.addEventListener('visibilitychange', track); window.addEventListener('focus', track); window.addEventListener('blur', track);

  function accept(items, readMap) {
    items = Array.isArray(items) ? items : [];
    var fresh = [];
    var map = Object.create(null);
    st.items.forEach(function (n) { map[n.id] = n; });
    items.forEach(function (n) { if (!n || !n.id) return; if (!known[n.id]) fresh.push(n); known[n.id] = 1; map[n.id] = n; });
    st.items = Object.keys(map).map(function (k) { return map[k]; }).sort(byAt).slice(0, KEEP);
    var changed = false;
    for (var id in readMap || {}) if (!st.read[id] || String(readMap[id]) < String(st.read[id])) { st.read[id] = readMap[id]; changed = true; }
    var wasBaseline = st.baseline;
    st.baseline = true;
    keepLocal();
    var loud = [];
    if (wasBaseline) {
      var cut = since - 5000;
      loud = fresh.filter(function (n) { return !st.read[n.id] && +new Date(n.at) >= cut; });
    }
    if (loud.length) {
      loud.sort(function (a, b) { return (a.prio || 9) - (b.prio || 9) || byAt(a, b); });
      arrivals.push({ at: Date.now(), ids: loud.map(function (n) { return n.id; }) });
      /* one sound per batch of arrivals: the most urgent one (utility: never a cascade) */
      if (N.sound) N.sound.play(loud[0].type, loud[0]);   /* a member's notification: that member's sound (Settings › The crew) */
      emit({ arrived: loud });
    } else emit(changed ? 'read' : 'items');
    if (fresh.length || changed) syncSoon();
  }
  N.store.on('notifications', function (id, d) { accept(d && d.items, d && d.read); });
  if (N.live && N.live.watch) N.live.watch('notifications');

  /* ---- read state ---- */
  function isRead(id) { return !!st.read[id]; }
  function mark(ids) {
    var ts = stamp(), n = 0;
    (ids || []).forEach(function (id) { if (!st.read[id]) { st.read[id] = ts; n++; } });
    if (n) { keepLocal(); emit('read'); syncSoon(); }
    return n;
  }
  function markAll(filter) { return mark(list(filter).filter(function (x) { return !isRead(x.id); }).map(function (x) { return x.id; })); }

  /* list({type, scope:'unread'|'all'}) newest first; counts(scope) -> {total, unread, byType} for the filter chips */
  function list(f) {
    f = f || {};
    return st.items.filter(function (n) { return (!f.type || n.type === f.type) && (f.scope !== 'unread' || !st.read[n.id]); });
  }
  function counts(scope) {
    var by = {}, total = 0, unread = 0;
    T.ORDER.forEach(function (k) { by[k] = 0; });
    st.items.forEach(function (n) {
      var u = !st.read[n.id]; if (u) unread++;
      if (scope === 'unread' && !u) return;
      total++; by[n.type] = (by[n.type] || 0) + 1;
    });
    return { total: total, unread: unread, byType: by };
  }

  /* ---- the data folder: read-merge-write of notifications.jsonl ---- */
  function parse(text) {
    var map = Object.create(null);
    String(text || '').split(/\r?\n/).forEach(function (line) {
      if (!line.trim()) return;
      var r; try { r = JSON.parse(line); } catch (e) { return; }
      if (!r || typeof r.id !== 'string') return;
      var p = map[r.id]; if (!p || String(r.updated || '') >= String(p.updated || '')) map[r.id] = r;
    });
    return map;
  }
  function rec(n, read, updated) {
    var o = { v: 1, id: n.id, type: n.type, at: n.at, run: n.run, read: read || null, updated: updated };
    if (n.variant) o.variant = n.variant; if (n.service) o.service = n.service;
    return o;
  }
  function lines(arr) { return arr.map(function (r) { return JSON.stringify(r); }).join('\n') + (arr.length ? '\n' : ''); }
  var syncing = Promise.resolve(), syncT = 0;
  function syncSoon() { clearTimeout(syncT); syncT = setTimeout(sync, 500); }
  function sync() {
    if (!N.fsa || !N.fsa.connected()) return Promise.resolve(false);
    syncing = syncing.then(function () {
      return N.fsa.read(FILE).then(function (text) {
        var map = parse(text), ts = stamp(), changed = false, wrote = false;
        /* folder -> here: a read mark made elsewhere (another session, MCP) */
        for (var id in map) if (map[id].read && !st.read[id]) { st.read[id] = map[id].read; changed = true; }
        /* here -> folder: every notification we hold, with its read state; newest `updated` wins */
        st.items.forEach(function (n) {
          var cur = map[n.id], r = st.read[n.id] || null;
          if (!cur || (r && !cur.read)) { map[n.id] = rec(n, r, ts); wrote = true; }
        });
        if (changed) { keepLocal(); emit('read'); }
        if (!wrote && text != null) return true;
        var all = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return String(a.at) < String(b.at) ? 1 : String(a.at) > String(b.at) ? -1 : a.id < b.id ? -1 : 1; });
        var keep = all.slice(0, FILE_CAP), over = all.slice(FILE_CAP);
        return (over.length ? N.fsa.write(FILE1, lines(over)) : Promise.resolve()).then(function () { return N.fsa.write(FILE, lines(keep)); }).then(function () { return true; });
      });
    }).catch(function (e) { console.warn('[notify] folder sync', e); return false; });
    return syncing;
  }
  if (N.fsa) N.fsa.on(function (s) { if (s.state === 'granted') sync(); });

  N.notify = {
    list: list, counts: counts, isRead: isRead, mark: mark, markAll: markAll, sync: sync,
    get: function (id) { for (var i = 0; i < st.items.length; i++) if (st.items[i].id === id) return st.items[i]; return null; },
    items: function () { return st.items.slice(); },
    /* {title, body} in the current language, the title addressed by the profile name (N.profile.say) */
    text: function (n) {
      var p = T.params(n, N.i18n.lang), base = T.base(n);
      /* Arabic names and agent text inside an English line (and Latin inside Arabic) are isolated, so the line keeps its direction */
      ['svc', 'text', 'agent', 'where', 'item', 'key', 'guard', 'state', 'run', 'k', 'budget', 'n'].forEach(function (k) { if (p[k] !== undefined && p[k] !== '') p[k] = '⁨' + p[k] + '⁩'; });
      var title = N.profile ? N.profile.say(base + '.title', p) : N.t(base + '.title', p);
      return { title: title, body: N.t(base + '.body', p) };
    },
    spec: T.spec,
    on: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
    _test: { accept: accept, arrivals: arrivals, state: st, since: function () { return since; }, reset: function () { since = present() ? Date.now() : Infinity; } }
  };
})(window.NJQA);
