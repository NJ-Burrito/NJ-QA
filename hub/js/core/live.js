/* Live-data loader (ARCHITECTURE 2.1). Classic <script> tags pointing at LOCAL/live/<name>.js?r=<n>; each file is one statement
   window.__NJQA_PUSH({v,kind,id,rev,at,data}). A setTimeout chain (never setInterval) ticks:
     3 s while any run is active, 15 s idle, 30 s after 10 minutes with no rev change, 15/30/60 s while heartbeat.js is missing,
     and NOTHING while the page is hidden (immediate tick on visible/focus). */
(function (N) {
  'use strict';
  var state = {
    running: false, outdated: false, reload: false, missing: false, misses: 0,
    heartbeatAt: null,      // when this window last accepted a heartbeat (Date)
    lastChangeAt: Date.now(), // last accepted non-heartbeat rev
    lastError: null, tickAt: 0
  };
  var stats = { ticks: 0, loads: 0, timers: 0, pushes: 0 };
  var loadedRev = Object.create(null);   // file stem -> rev accepted from the heartbeat map
  var wanted = Object.create(null);      // file stem -> count of watchers
  var timer = 0, gen = 0, inflight = null, again = false;
  var subs = [];

  function notify() { for (var i = 0; i < subs.length; i++) { try { subs[i](state); } catch (e) { console.error('[live] listener', e); } } }
  var hidden = N.motion.hidden;
  function base() { return N.boot && N.boot.live; }

  /* Payload entry point. Drops v > 1 (shows "update NJ-QA") and rev <= stored; a parse error never reaches here (last good state stays). */
  window.__NJQA_PUSH = function (p) {
    stats.pushes++;
    if (!p || typeof p !== 'object') return;
    if (typeof p.v === 'number' && p.v > N.contract) { state.outdated = true; notify(); return; }
    if (!p.kind) return;
    var id = p.id == null ? p.kind : String(p.id);
    var ok = N.store.put(p.kind, id, p.data, { rev: p.rev, at: p.at });
    if (ok && p.kind === 'heartbeat') { state.heartbeatAt = new Date(); state.missing = false; state.misses = 0; }
    else if (ok) state.lastChangeAt = Date.now();
    if (ok) notify();
  };

  /* Appends a script tag; resolves true on load, false when the file is missing. The tag is removed either way. */
  function load(name) {
    var url = base(); if (!url) return Promise.resolve(false);
    return new Promise(function (resolve) {
      var s = document.createElement('script');
      s.async = true;
      s.src = url + name + '.js?r=' + (++stats.loads);
      var before = stats.pushes;
      s.onload = function () {
        if (s.parentNode) s.parentNode.removeChild(s);
        /* A script that loaded but never called __NJQA_PUSH has a syntax error (file:// hides the filename from window 'error'): keep the last good state. */
        if (stats.pushes === before && name !== 'heartbeat') { state.lastError = name + ': no payload (syntax error?)'; notify(); }
        resolve(true);
      };
      s.onerror = function () { if (s.parentNode) s.parentNode.removeChild(s); resolve(false); };
      document.head.appendChild(s);
    });
  }

  function hbRevs(hb) {
    var m = (hb && (hb.revs || hb.files)) || {}, out = {};
    for (var k in m) { var v = m[k]; out[k] = typeof v === 'number' ? v : (v && typeof v.rev === 'number' ? v.rev : 0); }
    return out;
  }
  function activeRuns() {
    var hb = N.store.get('heartbeat'), out = {};
    ((hb && hb.active_runs) || []).forEach(function (r) { out[r] = true; });
    N.store.list('run').forEach(function (r) { if (r.data && r.data.active) out[r.id] = true; });
    var hist = N.store.get('history');   /* a fresh window holds no run yet: the history row says which runs are active (2026-11-30: «_extra-…» sorted first, so a new window showed nothing) */
    ((hist && hist.runs) || []).forEach(function (r) { if (r && r.active) out[r.id] = true; });
    return out;
  }
  function anyActive() { return Object.keys(activeRuns()).length > 0; }
  /* P2: «الآن» shows EVERY open work of EVERY run, not only the newest run and the runs a lease keeps active. The history row of a run
     carries open_works / archived_works (the projector writes them only when > 0), so those runs are fetched too. */
  function workRuns() {
    var hist = N.store.get('history'), out = {};
    ((hist && hist.runs) || []).forEach(function (r) { if (r && (r.open_works || r.archived_works)) out[r.id] = true; });
    N.store.list('run').forEach(function (r) { if (r.data && (r.data.open_works || r.data.archived_works)) out[r.id] = true; });
    return out;
  }

  /* Update ready (v1.0.2): hub/build.js holds a hash of the hub's own files (tools/stamp-hub.mjs). On every tick (so never while
     hidden) it is re-read through a script tag; a hash other than the one this window loaded with means the files changed after
     it opened, and the shell offers a reload. No build.js at load (an unstamped copy) = no check. */
  var build0 = window.NJQA_BUILD || null;
  function checkBuild() {
    if (!build0 || state.reload) return Promise.resolve();
    return new Promise(function (resolve) {
      var s = document.createElement('script');
      s.async = true; s.src = 'build.js?r=' + (++stats.loads);
      s.onload = s.onerror = function () {
        if (s.parentNode) s.parentNode.removeChild(s);
        if (window.NJQA_BUILD && window.NJQA_BUILD !== build0) { state.reload = true; notify(); }
        resolve();
      };
      document.head.appendChild(s);
    });
  }

  /* Which files the heartbeat says are newer than what we hold. */
  function plan() {
    var hb = N.store.get('heartbeat'), revs = hbRevs(hb), want = [];
    var names = Object.keys(revs);
    var runs = names.filter(function (n) { return /^run-/.test(n); }).sort().reverse();
    var act = activeRuns(), wr = workRuns();
    names.forEach(function (n) {
      var need = false;
      if (n === 'env' || n === 'history') need = true;
      else if (/^run-/.test(n)) {
        var id = n.slice(4);
        need = n === runs[0] || act[id] || wr[id] || loadedRev[n] !== undefined || !!wanted[n];
      } else need = !!wanted[n] || loadedRev[n] !== undefined;   // review-* only while watched (or already open)
      if (need && revs[n] > (loadedRev[n] || 0)) want.push([n, revs[n]]);
    });
    return want;
  }

  function tick() {
    if (hidden() || !state.running) return Promise.resolve();
    if (inflight) return inflight;
    stats.ticks++; state.tickAt = Date.now();
    var got = 0;
    inflight = load('heartbeat').then(function (ok) {
      if (!ok || !N.store.get('heartbeat')) { state.misses++; state.missing = true; notify(); return; }
      var jobs = plan().map(function (it) { return load(it[0]).then(function (loaded) { if (loaded) { loadedRev[it[0]] = it[1]; got++; } }); });
      return Promise.all(jobs);
    }).catch(function (e) { state.lastError = String(e); }).then(checkBuild).then(function () {
      inflight = null;
      /* what just arrived can name more files (History names the runs whose work decides Review's counts): fetch them now, not a tick later
         (owner's GIF 2026-12-10: the counts settled ~3.7 s after a reload). It chains only while a tick brings something, so a missing file cannot spin it. */
      if ((got && plan().length) || again) { again = false; clearTimeout(timer); var my = ++gen; timer = setTimeout(function () { if (my === gen) tick(); }, 0); }
      else schedule();
    });
    return inflight;
  }

  function delay() {
    if (state.missing) return [15000, 30000, 60000][Math.min(state.misses, 3) - 1] || 15000;
    if (anyActive()) return 3000;
    return Date.now() - state.lastChangeAt > 600000 ? 30000 : 15000;
  }
  function schedule() {
    clearTimeout(timer); timer = 0;
    if (!state.running || hidden()) return;
    var my = ++gen;
    stats.timers++;
    timer = setTimeout(function () { if (my === gen) tick(); }, delay());
  }

  function wake() { if (!state.running || hidden()) return; clearTimeout(timer); timer = 0; gen++; tick(); }
  document.addEventListener('visibilitychange', function () { if (hidden()) { clearTimeout(timer); timer = 0; gen++; } else wake(); });
  window.addEventListener('focus', function () { if (Date.now() - state.tickAt > 1000) wake(); });

  window.addEventListener('error', function (ev) {
    /* A live file with a syntax error: keep the last good state, remember it for the health row, keep the console quiet. */
    if (ev && ev.filename && /\/live\/[^/]+\.js/.test(ev.filename)) { state.lastError = (ev.message || 'error') + ' @ ' + ev.filename.split('/').pop().split('?')[0]; ev.preventDefault(); notify(); }
  });

  N.live = {
    state: state, stats: stats,
    start: function () {
      if (state.running) return; state.running = true;
      if (N.bridge && N.bridge.on && !state.poked) { state.poked = true; N.bridge.on('projected', function () { N.live.poke(); }); }   /* bridge.js loads after this file */
      load('env').then(function (ok) { if (ok) loadedRev.env = N.store.rev('env'); }); wake();
    },
    stop: function () { state.running = false; clearTimeout(timer); timer = 0; gen++; },
    tick: function () { return tick(); },
    /* the bridge says it just projected (bridge event «projected»): read now; a read already under way is followed by one more, so the new files are never missed */
    poke: function () { if (inflight) again = true; else wake(); },
    /* true once the heartbeat is in and every file it lists for this view has arrived (tests and MCP wait on it instead of a clock) */
    settled: function () { return !inflight && !!N.store.get('heartbeat') && plan().length === 0; },
    /* Review (or anything) asks for a file stem such as "review-2026-11-09-DEMO-101" while it is open. Returns an unwatch fn. */
    watch: function (name) {
      wanted[name] = (wanted[name] || 0) + 1; wake();
      return function () { wanted[name] = Math.max(0, (wanted[name] || 1) - 1); if (!wanted[name]) delete wanted[name]; };
    },
    load: load,
    build: function () { return { loaded: build0, now: window.NJQA_BUILD || null }; },
    anyActive: anyActive,
    onState: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
    /* Test hook: the delay the next tick would use, in ms. */
    nextDelay: delay
  };
})(window.NJQA);
