/* The bridge client: the hub's only door to the machine (docs/ARCHITECTURE.md «In-app folder picker and the bridge»).
   mcp/bridge.mjs is a small node process on 127.0.0.1 that reads and writes NJ-QA's own folders, holds the folder picker, runs the
   updater and relays MCP commands to this window. This file is the ONLY hub file that talks to it, and the only place the hub uses
   fetch / EventSource (the test suite checks that). The port and a per-launch secret arrive in LOCAL/live/bridge.js, a live file like
   the rest; nothing is typed, asked or granted. When the bridge is not running the hub says so once (banner) and keeps reading live data.
     N.bridge.state()                 'idle' | 'connecting' | 'up' | 'down'
     N.bridge.call(op, args, {quiet}) -> Promise<result>   (rejects with Error{code, message, message_ar}; quiet: resolves undefined instead)
     N.bridge.errText(e)              the error's text in the page language
     N.bridge.on(event, fn)           events: hello picker data update export file folders cmd wb; returns an off() function
     N.bridge.onState(fn)             fn(state) on every change
     N.bridge.start()                 connect (called once at start; retries on its own, never while the window is hidden)
     N.bridge.link()                  'up' | 'wait' | 'down': 'wait' covers connecting and a drop younger than 1.6 s, so a hand-over never flashes «down»
   Nader 2026-12-01: a refresh must not feel slow. The bridge announces its successor in the `bye` event (port + token), so a hand-over costs one
   reconnect with no search; a lost bridge is looked for every 120 ms for 3 s, then every 500 ms for 30 s, before the slow ladder starts. */
(function (N) {
  'use strict';
  var st = { state: 'idle', port: 0, token: '', client: '', error: '', proto: '', downAt: 0 };
  var subs = [], evs = Object.create(null), es = null, timer = 0, tries = 0, started = false, opening = false, userRetry = false;
  var DELAYS = [1500, 4000, 10000, 30000], FAST = 25, FAST_MS = 120, MID = 85, MID_MS = 500, GRACE_MS = 1600;   /* = the reload budget (Nader 2026-12-10: 1600 ms): a drop younger than that reads «wait», never «down» */

  function setState(s, err) {
    var ch = st.state !== s; st.state = s; st.error = err || ''; if (s === 'up') st.downAt = 0; else if (s === 'down' && !st.downAt) st.downAt = Date.now();   /* stays set through the `connecting` of each retry: the chip does not flicker */
    if (ch) { var l = subs.slice(); /* a one-shot listener removes itself while this runs (start(ms)): iterate a copy or the next listener is skipped */ for (var i = 0; i < l.length; i++) { try { l[i](s); } catch (e) { console.error('[bridge] listener', e); } } }
  }
  function fire(name, data) {
    var l = (evs[name] || []).slice();
    for (var i = 0; i < l.length; i++) { try { l[i](data); } catch (e) { console.error('[bridge] ' + name, e); } }
  }
  function base() { return 'http://127.0.0.1:' + st.port; }
  var hidden = N.motion.hidden;

  /* the bridge announces itself through a live file; read it again each attempt (a new bridge has a new port and secret) */
  function announce() {
    if (!N.live || !N.boot || !N.boot.live) return Promise.resolve(false);
    return N.live.load('bridge').then(function (ok) {
      var d = ok ? N.store.get('bridge', 'main') : null;
      if (d && d.proto) { st.proto = d.proto; if (N.ls) N.ls.set('njqa:proto', d.proto); }
      if (!d || d.down || !d.port || !d.token) return false;
      st.port = d.port; st.token = d.token; return true;
    });
  }

  function close() { if (es) { try { es.close(); } catch (e) { /* closed */ } es = null; } }
  function retry() {
    clearTimeout(timer); timer = 0;
    if (hidden()) return;   /* a window nobody sees does not poll; it reconnects when shown */
    timer = setTimeout(function () { connect(true); }, tries < FAST ? FAST_MS : tries < MID ? MID_MS : DELAYS[Math.min(tries - MID, DELAYS.length - 1)]); tries++;
  }
  function down(why) { close(); opening = false; st.client = ''; setState('down', why); retry(); }   /* opening is cleared here too: a stream closed before its hello must not leave the next retry waiting for it forever */

  /* Nader 2026-11-15: refreshing the page (F5, Ctrl+R) = closing and reopening the tool: once per page load, the bridge is asked to hand over to a
     fresh one started from the current files; the page reconnects by itself. The bridge refuses while an export, an update, a chat turn or a terminal command runs. */
  var reloadAsked = false;
  /* what keeps the tool from restarting, in plain words (idle chats and terminals never do: only a running turn, a waiting approval or a running command) */
  function busyText(r) {
    var ar = N.i18n.lang === 'ar', w = r.running || {}, parts = [];
    if (r.busy === 'export') parts.push(ar ? 'تصدير النسخة يعمل' : 'an export is running');
    else if (r.busy === 'update') parts.push(ar ? 'تحديث الأداة يعمل' : 'an update is running');
    else {
      if (w.chats) parts.push(ar ? 'محادثة Claude تعمل (' + w.chats + ')' : 'a Claude chat is working (' + w.chats + ')');
      if (w.approvals) parts.push(ar ? 'طلب موافقة ينتظر ردّك (' + w.approvals + ')' : 'a request waits for your approval (' + w.approvals + ')');
      if (w.terminals) parts.push(ar ? 'أمر يعمل في الطرفية (' + w.terminals + ')' : 'a terminal command is running (' + w.terminals + ')');
    }
    var what = parts.join(ar ? '، ' : ', ') || (ar ? 'عمل جارٍ' : 'work is running');
    return ar ? 'لم تُعَد الأداة كاملة: ' + what + '. أُعيدت الصفحة فقط.' : 'Only the page was reloaded: ' + what + '.';
  }
  function reloadOnce() {
    if (reloadAsked) return; reloadAsked = true;
    var nav = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || {};
    if (nav.type !== 'reload' && !(performance.navigation && performance.navigation.type === 1)) return;
    call('bridge.reload').then(function (r) {
      if (r && r.busy) N.toast(busyText(r), { kind: 'warn' });
    }, function () { /* an older bridge without bridge.reload: the page reload is enough */ });
  }

  /* Nader 2026-11-17: no bridge is running and the owner pressed «أعد المحاولة»: a page cannot start a process, so it asks the launcher the way a toast
     click does, through the registered protocol (NJ-QA.exe <proto>:open -> its resident/focus path runs EnsureBridge). Only on the owner's click
     (a protocol link needs a user gesture), once per click; the normal retry timer then finds the new bridge. */
  function launch() {
    var p = st.proto || (N.ls ? N.ls.get('njqa:proto', '') : '');
    if (!/^[a-z][a-z0-9]*$/.test(p || 'njqa')) return;
    try { var a = document.createElement('a'); a.href = (p || 'njqa') + ':open'; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) { /* blocked */ }
  }

  function connect(fromTimer, next) {
    if (fromTimer === true && hidden()) return;   /* a retry that comes due while the window is hidden waits for it to be shown */
    if (opening && !next) return; opening = true; clearTimeout(timer); timer = 0;
    if (st.state === 'idle') setState('connecting');   /* only the first attempt: a retry stays `down`, so a 120 ms search does not make every listener (Settings health, banners, chips) repaint on each try */
    (next ? Promise.resolve(true) : announce()).then(function (ok) {
      if (!ok) { opening = false; var ask = userRetry; userRetry = false; down('no-announce'); if (ask) launch(); return; }
      close();
      var src;
      try { src = new EventSource(base() + '/events?t=' + encodeURIComponent(st.token)); } catch (e) { opening = false; down(String(e)); return; }
      es = src;
      src.addEventListener('hello', function (ev) {
        opening = false; tries = 0;
        var d = {}; try { d = JSON.parse(ev.data); } catch (e) { /* keep */ }
        st.client = d.client || '';
        setState('up'); hello();
        fire('hello', d);
        reloadOnce();
      });
      ['picker', 'data', 'update', 'export', 'file', 'folders', 'cmd', 'wb', 'wbterm', 'projected'].forEach(function (name) {   /* projected: the live files were just rewritten (core/live.js poke) */
        src.addEventListener(name, function (ev) { var d = {}; try { d = JSON.parse(ev.data); } catch (e) { return; } fire(name, d); });
      });
      /* the old bridge says who follows it: go straight there (its port and token), no search, no `down` in between */
      src.addEventListener('bye', function (ev) {
        if (es !== src) return;
        var d = {}; try { d = JSON.parse(ev.data); } catch (e) { /* none */ }
        if (d.next && d.next.port && d.next.token) { st.port = d.next.port; st.token = d.next.token; connect(false, true); } else down('bye');
      });
      src.onerror = function () { if (es === src) { opening = false; var ask = userRetry; userRetry = false; down('lost'); if (ask) launch(); } };
    });
  }

  /* opts.quiet: a failed call resolves undefined, for a card that keeps its last state */
  function call(op, args, opts) {
    var r = send(op, args);
    return opts && opts.quiet ? r.catch(function () {}) : r;
  }
  function send(op, args) {
    if (!st.port || !st.token) return Promise.reject(Object.assign(new Error('bridge-down'), { code: 'bridge_down' }));
    var b = base();
    return fetch(b + '/rpc', { method: 'POST', headers: { 'content-type': 'application/json', 'x-njqa-token': st.token }, body: JSON.stringify({ op: op, args: args || {}, client: st.client }) })
      .then(function (r) { return r.json(); }, function () {
        if (st.state === 'up' && b === base()) down('lost');   /* a call to the bridge we just left (hand-over) says nothing about the one we reached */
        throw Object.assign(new Error('bridge-down'), { code: 'bridge_down' });
      })
      .then(function (j) {
        if (j && j.ok) return j.result;
        var e = (j && j.error) || {}; throw Object.assign(new Error(e.message || 'bridge error'), { code: e.code || 'error', message_ar: e.message_ar });
      });
  }
  function hello() { call('page.hello', { visible: !hidden() }, { quiet: true }); }

  document.addEventListener('visibilitychange', function () {
    if (!started) return;
    if (!hidden()) { if (st.state === 'up') hello(); else if (st.state === 'down') { tries = 0; connect(); } }   /* shown again: look for the bridge now, not at the next timer */
  });
  window.addEventListener('focus', function () { if (started && st.state === 'up') hello(); });

  N.bridge = {
    state: function () { return st.state; },
    info: function () { return { state: st.state, port: st.port, error: st.error }; },
    up: function () { return st.state === 'up'; },
    link: function () { return st.state === 'up' ? 'up' : st.downAt && Date.now() - st.downAt > GRACE_MS ? 'down' : 'wait'; },
    downFor: function () { return st.downAt ? Math.max(1, Date.now() - st.downAt) : 0; },   /* never 0 while down: a paint in the very millisecond of the drop read 0 as «not down», set no timer, and the chip and the banner stayed on «wait» */
    grace: GRACE_MS,
    call: call,
    errText: function (e) { return (N.i18n.lang === 'ar' && e && e.message_ar) || (e && e.message) || ''; },   /* the error's text in the page language */
    on: function (name, fn) { (evs[name] = evs[name] || []).push(fn); return function () { var l = evs[name], i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); }; },
    onState: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
    /* resolves with the state once the first attempt has settled (up or down) or after `ms` */
    start: function (ms) {
      if (!started) { started = true; connect(); }
      return new Promise(function (res) {
        if (st.state === 'up' || st.state === 'down') return res(st.state);
        var off = N.bridge.onState(function (s) { if (s === 'up' || s === 'down') { off(); clearTimeout(t); res(s); } });
        var t = setTimeout(function () { off(); res(st.state); }, ms || 2500);
      });
    },
    retryNow: function () { tries = 0; userRetry = true; connect(); }
  };
})(window.NJQA);
