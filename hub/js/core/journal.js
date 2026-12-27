/* Decisions: journal first, then the file (ARCHITECTURE 2.2, 3.8).
   Every decision goes into localStorage `njqa:journal` at once and is flushed to DATA/decisions/<run>/<KEY>.json within 500 ms
   (read-merge-write through the handle, last writer wins per item by ts). Without a handle the journal holds everything.
   Frozen interface: N.decide(run, key, kind, id, patch). */
(function (N) {
  'use strict';
  var JKEY = 'njqa:journal', NEED_NOTE = { edit: 1, reject: 1, question: 1 };
  var entries = N.ls.get(JKEY, []);
  if (!Array.isArray(entries)) entries = [];
  var fileCache = Object.create(null);   // run/key -> Decisions as last read/written through the handle
  var baseCache = Object.create(null);   // run/key -> Decisions pushed in a review live file
  var subs = [], jsubs = [], undoStack = [];
  var jstate = { flushing: false, lastError: null, lastFlushAt: null };
  var chain = Promise.resolve(), flushTimer = 0;

  function safeId(s) { return String(s).replace(/[^A-Za-z0-9._-]/g, '_'); }
  function ck(run, key) { return run + '/' + key; }
  function empty(run, key) { return { v: 1, run: run, service: key, review_ms: 0, items: {} }; }
  function persist() { N.ls.set(JKEY, entries); }
  function emitD(run, key, item) { for (var i = 0; i < subs.length; i++) { try { subs[i](run, key, item); } catch (e) { console.error('[decisions] listener', e); } } }
  function emitJ() { for (var i = 0; i < jsubs.length; i++) { try { jsubs[i](jstate); } catch (e) { console.error('[journal] listener', e); } } }

  /* Per item, the record with the later ts wins (ties go to the second argument). */
  function merge(a, b, run, key) {
    var out = empty(run, key);
    [a, b].forEach(function (src) {
      if (!src || typeof src !== 'object') return;
      var items = src.items || {};
      for (var k in items) { var cur = out.items[k]; if (!cur || String(items[k].ts || '') >= String(cur.ts || '')) out.items[k] = items[k]; }
      if ((src.review_ms | 0) > out.review_ms) out.review_ms = src.review_ms | 0;
    });
    return out;
  }

  function get(run, key) {
    var m = merge(baseCache[ck(run, key)], fileCache[ck(run, key)], run, key);
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i]; if (e.run !== run || e.key !== key) continue;
      if (e.t === 'ms') m.review_ms += e.ms | 0;
      else { var cur = m.items[e.item]; if (!cur || String(e.rec.ts) >= String(cur.ts || '')) m.items[e.item] = e.rec; }
    }
    return m;
  }

  /* ---- flush: read-merge-write through the handle ---- */
  function doFlush() {
    if (!entries.length || !N.fsa.connected()) { emitJ(); return Promise.resolve(); }
    var snap = entries.slice(), groups = Object.create(null);
    snap.forEach(function (e) { (groups[ck(e.run, e.key)] = groups[ck(e.run, e.key)] || []).push(e); });
    jstate.flushing = true; emitJ();
    var done = [];
    return Object.keys(groups).reduce(function (p, g) {
      return p.then(function () {
        var list = groups[g], run = list[0].run, key = list[0].key, rel = 'decisions/' + safeId(run) + '/' + safeId(key) + '.json';
        return N.fsa.readJSON(rel).then(function (existing) {
          var out = merge(null, existing, run, key);
          if (existing && existing.service) out.service = existing.service;
          list.forEach(function (e) {
            if (e.t === 'ms') out.review_ms += e.ms | 0;
            else { var cur = out.items[e.item]; if (!cur || String(e.rec.ts) >= String(cur.ts || '')) out.items[e.item] = e.rec; }
          });
          return N.fsa.writeJSON(rel, out).then(function () {
            fileCache[g] = out; list.forEach(function (e) { done.push(e.id); });
          });
        });
      });
    }, Promise.resolve()).then(function () {
      jstate.lastError = null; jstate.lastFlushAt = new Date();
      /* the projected counts (the «الآن» tab, the tree, notifications) are refreshed now, not at the next monitor wake (2026-11-11) */
      var runs = Object.create(null); snap.forEach(function (e) { runs[e.run] = 1; });
      if (N.bridge && N.bridge.up && N.bridge.up()) Object.keys(runs).forEach(function (r) { N.bridge.call('run.reproject', { run: r }).catch(function () { /* the next monitor wake reprojects */ }); });
    }, function (e) {
      jstate.lastError = e && e.message ? e.message : String(e);   // entries stay in the journal; retried on the next event
    }).then(function () {
      if (done.length) { entries = entries.filter(function (e) { return done.indexOf(e.id) < 0; }); persist(); }
      jstate.flushing = false; emitJ();
      Object.keys(groups).forEach(function (g) { var l = groups[g]; emitD(l[0].run, l[0].key, null); });
    });
  }
  function flush() { chain = chain.then(doFlush); return chain; }
  function scheduleFlush() { clearTimeout(flushTimer); flushTimer = setTimeout(flush, 500); }

  function me() { return (N.profile && N.profile.name()) || (N.boot && N.boot.user) || 'you'; }

  /* ---- N.decide: validates, journals, schedules the flush ---- */
  function decide(run, key, kind, id, patch) {
    patch = patch || {};
    var item = kind + ':' + id, prev = get(run, key).items[item] || null;
    var decision = 'decision' in patch ? patch.decision : (prev ? prev.decision : null);
    var note = 'note' in patch ? String(patch.note == null ? '' : patch.note) : (prev ? prev.note : '');
    if (decision !== null && ['approve', 'edit', 'reject', 'question'].indexOf(decision) < 0) return { ok: false, error: 'bad-decision' };
    if (NEED_NOTE[decision] && !note.trim()) return { ok: false, error: 'note-required' };
    if (decision === 'approve' && kind === 'note') {   /* a patched note is never approved (QA-08), whatever calls this */
      var rvp = N.store.get('review', run + '/' + key), pn = rvp && rvp.review && (rvp.review.notes || []).filter(function (n) { return n.id === id; })[0];
      if (pn && pn.tampered) return { ok: false, error: 'patched' };
    }
    var history = prev && prev.history ? prev.history.slice() : [];
    if (prev && prev.decision) history.unshift({ decision: prev.decision, note: prev.note || '', who: prev.who || '', ts: prev.ts });
    var rec = { kind: kind, id: id, decision: decision, note: note, edits: 'edits' in patch ? (patch.edits || {}) : (prev ? prev.edits : {}) || {},
                who: me(), ts: N.fmt.stamp(), history: history.slice(0, 20) };
    if (prev && prev.answer) rec.answer = prev.answer;
    entries.push({ id: N.uid(), t: 'item', run: run, key: key, item: item, rec: rec });
    persist();
    if (!patch._undo) undoStack.push({ run: run, key: key, kind: kind, id: id, prev: prev });
    if (undoStack.length > 50) undoStack.shift();
    emitD(run, key, item); emitJ(); scheduleFlush();
    return { ok: true, rec: rec };
  }

  function undo() {
    var u = undoStack.pop(); if (!u) return false;
    var p = u.prev;
    decide(u.run, u.key, u.kind, u.id, { decision: p ? p.decision : null, note: p ? p.note : '', edits: p ? p.edits : {}, _undo: true });
    return true;
  }

  N.journal = {
    entries: function () { return entries.slice(); },
    count: function () { return entries.filter(function (e) { return e.t === 'item'; }).length; },
    state: jstate,
    flush: flush,
    on: function (fn) { jsubs.push(fn); return function () { var i = jsubs.indexOf(fn); if (i >= 0) jsubs.splice(i, 1); }; },
    clear: function () { entries = []; persist(); emitJ(); }
  };
  N.decisions = {
    get: get,
    item: function (run, key, kind, id) { return get(run, key).items[kind + ':' + id] || null; },
    /* What a card shows: a question that has an answer is undecided again, with the answer attached. */
    effective: function (run, key, kind, id) {
      var r = get(run, key).items[kind + ':' + id];
      if (!r || !r.decision) return { decision: null, note: r ? r.note : '', answer: r && r.answer || null, rec: r || null };
      if (r.decision === 'question' && r.answer) return { decision: null, note: r.note, answer: r.answer, answered: true, rec: r };
      return { decision: r.decision, note: r.note, answer: r.answer || null, rec: r };
    },
    /* Reads the file through the handle (MCP may have written an answer meanwhile). */
    load: function (run, key) {
      if (!N.fsa.connected()) return Promise.resolve(get(run, key));
      return N.fsa.readJSON('decisions/' + safeId(run) + '/' + safeId(key) + '.json').then(function (f) {
        if (f) { fileCache[ck(run, key)] = f; emitD(run, key, null); }
        return get(run, key);
      }).catch(function () { return get(run, key); });
    },
    /* A review live file may carry the decisions file; C or the store listener below passes it here. */
    setBase: function (run, key, dec) { baseCache[ck(run, key)] = dec; emitD(run, key, null); },
    addTime: function (run, key, ms) { if (ms > 0) { entries.push({ id: N.uid(), t: 'ms', run: run, key: key, ms: Math.round(ms) }); persist(); scheduleFlush(); } },
    known: function () {
      var seen = Object.create(null);
      [baseCache, fileCache].forEach(function (c) { Object.keys(c).forEach(function (k) { seen[k] = 1; }); });
      entries.forEach(function (e) { seen[ck(e.run, e.key)] = 1; });
      return Object.keys(seen).map(function (k) { var i = k.indexOf('/'); return { run: k.slice(0, i), key: k.slice(i + 1) }; });
    },
    on: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
    safeId: safeId
  };
  N.decide = decide;
  N.undo = undo;

  /* review live files carry their decisions file: feed it in as the base layer */
  N.store.on('review', function (id, d) {
    var i = String(id).indexOf('/');   // review ids are "<run>/<KEY>"
    if (d && d.decisions && i > 0) N.decisions.setBase(id.slice(0, i), id.slice(i + 1), d.decisions);
  });

  /* Retry on events only (never on a timer): the handle becoming usable, or the window coming back. */
  N.fsa.on(function (s) { if (s.state === 'granted' && entries.length) flush(); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && entries.length) flush(); });

  /* ---- export: clipboard + file ---- */
  N.exportDecisions = function (target) {
    var list = target && target.run && target.key ? [target] : N.decisions.known();
    var docs = list.map(function (t) { return get(t.run, t.key); }).filter(function (d) { return Object.keys(d.items).length; });
    if (!docs.length) { N.toast('export.empty', { kind: 'warn' }); return Promise.resolve(false); }
    var payload = docs.length === 1 ? docs[0] : { v: 1, exported_at: N.fmt.stamp(), decisions: docs };
    var text = JSON.stringify(payload, null, 2) + '\n';
    var name = docs.length === 1 ? 'decisions-' + safeId(docs[0].run) + '-' + safeId(docs[0].service) + '.json' : 'decisions-' + N.fmt.date(new Date()) + '.json';
    var mode = (target && target.mode) || 'both';   /* 'copy' | 'file' | 'both' (Ctrl+E) */
    var copied = mode === 'file' ? Promise.resolve(false) : N.dom.copyText(text);
    var saved;
    if (mode === 'copy') saved = Promise.resolve(false);
    else if (N.bridge.up()) {   /* no Save-as dialog: the bridge writes it into NJ-QA-data\exports (the same folder export_decisions uses) */
      saved = N.bridge.call('export.write', { name: name, text: text }).then(function (r) { return r && r.path ? r.path : true; }, function () { return download(name, text); });
    } else saved = Promise.resolve(download(name, text));
    return Promise.all([copied, saved]).then(function (r) { N.toast(mode === 'file' ? 'export.saved' : 'export.done', { params: { n: docs.length } }); return { copied: r[0], saved: r[1], text: text }; });
  };
  function download(name, text) {
    try {
      var url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      var a = N.dom.h('a', { href: url, download: name }); document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      return true;
    } catch (e) { return false; }
  }
})(window.NJQA);
