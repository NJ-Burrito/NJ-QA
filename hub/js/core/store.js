/* Live-data store. Frozen interface: N.store.get(kind, id) / N.store.on(kind, fn).
   fn(id, data, meta); the kinds are listed in ARCHITECTURE 2.1. */
(function (N) {
  'use strict';
  var data = Object.create(null);   // kind -> id -> { data, rev, at }
  var subs = Object.create(null);   // kind -> fn[]

  function bucket(kind) { return data[kind] || (data[kind] = Object.create(null)); }
  function emit(kind, id, d, meta) {
    var l = (subs[kind] || []).slice();
    for (var i = 0; i < l.length; i++) { try { l[i](id, d, meta); } catch (e) { console.error('[store] listener', e); } }
  }

  N.store = {
    /* Stores a payload unless its rev is not newer. Returns true when stored. */
    put: function (kind, id, d, meta) {
      meta = meta || {};
      var b = bucket(kind), cur = b[id];
      var rev = typeof meta.rev === 'number' ? meta.rev : (cur ? cur.rev + 1 : 1);
      if (cur && rev <= cur.rev) return false;
      b[id] = { data: d, rev: rev, at: meta.at || null };
      emit(kind, id, d, { rev: rev, at: meta.at || null });
      return true;
    },
    /* get(kind, id). Without id, returns the only (or first) entry of a singleton kind such as heartbeat. */
    get: function (kind, id) {
      var b = data[kind]; if (!b) return undefined;
      if (id === undefined) { for (var k in b) return b[k].data; return undefined; }
      return b[id] ? b[id].data : undefined;
    },
    rev: function (kind, id) {
      var b = data[kind]; if (!b) return 0;
      if (id === undefined) { for (var k in b) return b[k].rev; return 0; }
      return b[id] ? b[id].rev : 0;
    },
    ids: function (kind) { return Object.keys(data[kind] || {}); },
    list: function (kind) { var b = data[kind] || {}; return Object.keys(b).map(function (id) { return { id: id, data: b[id].data, rev: b[id].rev, at: b[id].at }; }); },
    on: function (kind, fn) {
      (subs[kind] = subs[kind] || []).push(fn);
      return function () { var l = subs[kind], i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); };
    },
    /* the id of the newest run that has the service `key` (runs sort by date, then id), or undefined */
    newestRunWith: function (key) {
      var runs = N.store.list('run').map(function (r) { return r.data; }).filter(function (r) { return r && (r.services || []).some(function (s) { return s.key === key; }); });
      runs.sort(function (a, b) { return (a.date + a.id) < (b.date + b.id) ? 1 : -1; });
      return runs[0] ? runs[0].id : undefined;
    },
    clear: function () { data = Object.create(null); }
  };
})(window.NJQA);
