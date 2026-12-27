/* Hash router and boot hash.
   Routes: #/live  #/review/<run>/<KEY>  #/history  #/settings  #/profile  #/workbench.
   Boot: the launcher opens index.html#boot=<encoded JSON {v,live,data,user}>. The hub keeps it in localStorage `njqa:boot`
   and replaces the hash with #/live, so routing stays clean and F5 keeps working (ARCHITECTURE 7.5). */
(function (N) {
  'use strict';
  var ORDER = ['live', 'review', 'history', 'settings', 'profile', 'workbench'];
  var subs = [];
  var cur = { tab: 'live', params: {}, path: '/live' };

  /* ---- tab registry: the contract between the shell and the tab files (see docs/handoffs/B-requests.md) ---- */
  var registry = Object.create(null);
  N.tabs.register = function (name, mod) { registry[name] = mod; mod.name = name; return mod; };
  N.tabs.get = function (name) { return registry[name]; };

  function parseBootHash(hash) {
    var m = /^#boot=(.*)$/.exec(hash || ''); if (!m) return null;
    try { var b = JSON.parse(decodeURIComponent(m[1])); return b && typeof b === 'object' ? b : null; } catch (e) { return null; }
  }
  function normLive(u) { return u ? (/\/$/.test(u) ? u : u + '/') : u; }

  /* Deep links (docs/NOTIFICATIONS.md): anything can link anywhere, and js/core/goto.js highlights the item.
       #/review/<run>/<KEY>[/<kind>/<id>]   #/review/<KEY>[/<kind>/<id>] (run = the newest run that has the service)
       #/live[/<run>][/<KEY>][/<kind>/<id>] #/history[/<run>]      kind: note finding ticket agent wall need batch */
  var KEY_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;   /* NJ-QA 2: any work id (a Jira key still matches) */
  function isRun(id) { return /^\d{4}-\d{2}-\d{2}/.test(id) || !!(N.store && N.store.list('run').some(function (r) { return r.data && r.data.id === id; })); }
  function isKey(id) { return !!id && KEY_RE.test(id) && !isRun(id); }
  function parse(hash) {
    var m = /^#\/([a-z]+)(?:\/(.*))?$/.exec(hash || '');
    if (!m || ORDER.indexOf(m[1]) < 0) return { tab: 'live', params: {}, path: '/live', bad: true };
    var tab = m[1], params = {}, rest = m[2] ? m[2].split('/').map(function (s) { try { return decodeURIComponent(s); } catch (e) { return s; } }) : [];
    var i = 0;
    if (tab === 'live' && rest[0] === 'mail') params.mail = true;   /* «بريد Jira» */
    else if (tab === 'review' || tab === 'live') {
      if (isKey(rest[0])) { params.key = rest[0]; i = 1; if (tab === 'review') { var r = N.store && N.store.newestRunWith(rest[0]); if (r) params.run = r; } }
      else { if (rest[0]) params.run = rest[0]; if (rest[1] && (tab === 'review' || isKey(rest[1]))) { params.key = rest[1]; i = 2; } else i = rest[0] ? 1 : 0; }
      if (rest[i] && rest[i + 1] != null && rest[i + 1] !== '') params.item = rest[i] + ':' + rest.slice(i + 1).join('/');
    } else if (tab === 'history' && rest[0]) params.run = rest[0];
    return { tab: tab, params: params, path: '/' + tab + (rest.length ? '/' + rest.join('/') : '') };
  }
  function build(tab, params) {
    var p = '#/' + tab;
    if (tab === 'live' && params && params.mail) return p + '/mail';
    if (tab === 'live' && params && params.run && params.key) return p + '/' + encodeURIComponent(params.run) + '/' + encodeURIComponent(params.key);   /* the focus view of one work (P2) */
    if (tab === 'review' && params && params.run) { p += '/' + encodeURIComponent(params.run); if (params.key) p += '/' + encodeURIComponent(params.key); }
    return p;
  }
  function emit(prev) { for (var i = 0; i < subs.length; i++) { try { subs[i](cur, prev); } catch (e) { console.error('[router] listener', e); } } }
  function sync(replace) {
    var prev = cur, next = parse(location.hash);
    if (next.bad) { history.replaceState(null, '', '#/live'); next = parse('#/live'); }
    cur = next; emit(prev);
  }

  N.router = {
    order: ORDER,
    boot: null,
    /* Reads the boot hash (or the stored one). Returns the boot object, or null when the hub was not launched by NJ-QA. */
    init: function () {
      var fromHash = parseBootHash(location.hash), stored = N.ls.get('njqa:boot', null);
      /* boot.go: the launcher opened the hub from a toast click; the deep link replaces #/live (docs/NOTIFICATIONS.md) */
      var go = fromHash && typeof fromHash.go === 'string' && /^#\/[A-Za-z0-9%._:~\-\/]+$/.test(fromHash.go) ? fromHash.go : '#/live';
      if (fromHash && fromHash.live) { fromHash.live = normLive(fromHash.live); delete fromHash.go; N.ls.set('njqa:boot', fromHash); stored = fromHash; history.replaceState(null, '', location.pathname + location.search + go); N.router.fresh = true; }
      else if (stored && stored.live) stored.live = normLive(stored.live);
      N.router.boot = stored && stored.live ? stored : null;
      N.boot = N.router.boot;
      cur = parse(location.hash);
      if (cur.bad) { history.replaceState(null, '', '#/live'); cur = parse('#/live'); }
      window.addEventListener('hashchange', function () { sync(); });
      return N.boot;
    },
    current: function () { return cur; },
    href: build,
    go: function (tab, params, replace) {
      var h = build(tab, params);
      if (location.hash === h) return;
      if (replace) { history.replaceState(null, '', h); sync(); } else location.hash = h;
    },
    on: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; }
  };
})(window.NJQA);
