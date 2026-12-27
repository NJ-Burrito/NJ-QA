/* The data folder, as the rest of the hub sees it (ARCHITECTURE «In-app folder picker and the bridge»). Same small API as before
   (read, readJSON, write, writeJSON, update, connected, state, on…) but the files are read and written by the NJ-QA bridge on the
   node side (js/core/bridge.js): no browser permission, no native folder dialog, nothing to grant. Every write is atomic there, and
   a change made meanwhile by another writer (an MCP tool) is noticed (etag) and merged by update().
   The browser's File System Access handle is only a SILENT FALLBACK for the moments the bridge is not running: a handle stored by an
   older version is used when the browser already holds its permission; this file never asks for one and never opens a dialog.
   state(): 'granted' (bridge up and the data folder usable, or the fallback handle usable) | 'none' | 'denied'; mode(): 'bridge' | 'fsa' | 'none'. */
(function (N) {
  'use strict';
  var h = N.dom.h;
  var DB = 'njqa', STORE = 'handles', KEY = 'data';
  var st = { state: 'none', name: '', error: null, mode: 'none', data: null };
  var subs = [], queue = {}, handle = null;
  var supported = true;   /* the bridge needs no browser feature */

  function setState(s, extra) {
    var changed = st.state !== s; st.state = s;
    if (extra) for (var k in extra) st[k] = extra[k];
    if (changed || extra) for (var i = 0; i < subs.length; i++) { try { subs[i](st); } catch (e) { console.error('[fsa] listener', e); } }
  }
  function lc(x) { return String(x || '').toLowerCase(); }
  function leaf(p) { var m = String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/); return m[m.length - 1] || ''; }

  /* ---------------- bridge mode ---------------- */
  function applyData(d) {
    st.data = d || null;
    if (N.bridge.up() && d && d.connected) setState('granted', { mode: 'bridge', name: leaf(d.path) || 'NJ-QA-data', error: null });
    else if (N.bridge.up()) setState('none', { mode: 'bridge', name: '', error: d && d.exists === false ? 'data-missing' : 'data-unusable' });
  }
  function fromBridge() { return N.bridge.call('data.state').then(applyData, function () { /* state follows the bridge */ }); }

  /* ---------------- silent fallback: a stored handle the browser already trusts ---------------- */
  function idbGet() {
    return new Promise(function (res) {
      if (!window.indexedDB) return res(null);
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE); };
      r.onerror = function () { res(null); };
      r.onsuccess = function () { try { var q = r.result.transaction(STORE, 'readonly').objectStore(STORE).get(KEY); q.onsuccess = function () { res(q.result || null); }; q.onerror = function () { res(null); }; } catch (e) { res(null); } };
    });
  }
  function idbDel() {
    return new Promise(function (res) {
      if (!window.indexedDB) return res();
      var r = indexedDB.open(DB, 1);
      r.onerror = function () { res(); };
      r.onsuccess = function () { try { var q = r.result.transaction(STORE, 'readwrite').objectStore(STORE).delete(KEY); q.onsuccess = q.onerror = function () { res(); }; } catch (e) { res(); } };
    });
  }
  function fallback() {
    if (N.bridge.up()) return Promise.resolve();
    return idbGet().then(function (hd) {
      if (!hd || typeof hd.queryPermission !== 'function') { if (st.mode !== 'bridge') setState('none', { mode: 'none', name: '' }); return; }
      return hd.queryPermission({ mode: 'readwrite' }).then(function (p) {
        if (N.bridge.up()) return;
        if (p === 'granted') { handle = hd; setState('granted', { mode: 'fsa', name: hd.name || '', error: null }); }
        else { handle = null; setState('none', { mode: 'none', name: '' }); }
      }, function () { setState('none', { mode: 'none' }); });
    });
  }
  function walk(rel, create) {
    var parts = String(rel).split('/').filter(Boolean), file = parts.pop();
    var dirP = Promise.resolve(handle);
    parts.forEach(function (d) { dirP = dirP.then(function (dir) { return dir.getDirectoryHandle(d, { create: !!create }); }); });
    return dirP.then(function (dir) { return { dir: dir, file: file }; });
  }

  function ready() {
    if (st.state !== 'granted') return Promise.reject(Object.assign(new Error('data-folder-not-connected'), { code: 'not_connected' }));
    return Promise.resolve();
  }
  function lastErr(e) { return e; }

  /* ---------------- files ---------------- */
  /* read -> { text|null, etag } ; every read goes through here */
  function readFull(rel) {
    return ready().then(function () {
      if (st.mode === 'bridge') return N.bridge.call('fs.read', { rel: rel });
      return walk(rel, false).then(function (w) { return w.dir.getFileHandle(w.file); }).then(function (fh) { return fh.getFile(); }).then(function (f) { return f.text(); })
        .then(function (t) { return { text: t, etag: null }; }, function (e) { if (e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError')) return { text: null, etag: null }; throw e; });
    });
  }
  function writeText(rel, text, ifMatch) {
    return ready().then(function () {
      if (st.mode === 'bridge') return N.bridge.call('fs.write', { rel: rel, text: text, ifMatch: ifMatch, by: 'hub' });
      return walk(rel, true).then(function (w) { return w.dir.getFileHandle(w.file, { create: true }); }).then(function (fh) { return fh.createWritable(); })
        .then(function (ws) { return ws.write(text).then(function () { return ws.close(); }); });
    });
  }

  var api = {
    supported: supported,
    state: function () { return st.state; },
    mode: function () { return st.mode; },
    name: function () { return st.name; },
    info: function () { return { state: st.state, name: st.name, error: st.error, mode: st.mode, bridge: N.bridge.state(), data: st.data }; },
    connected: function () { return st.state === 'granted'; },
    on: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },

    /* Each start: wait for the bridge's first answer; when it is not running, use the stored handle only if the browser already trusts it. */
    init: function () {
      return N.bridge.start().then(function (s) {
        if (s === 'up') return fromBridge();
        return fallback();
      }).then(function () { return st.state; }, function () { return st.state; });
    },
    /* re-read what the bridge says about the data folder (after a pick, or an MCP tool changed it) */
    refresh: function () { return N.bridge.up() ? fromBridge() : fallback(); },

    /* Opens the in-app folder picker for the data folder (js/components/folder-picker.js). -> { ok, picked? , message? , cancelled? } */
    choose: function () {
      if (!N.bridge.up()) return Promise.resolve({ ok: false, error: 'bridge-down', message: { ar: N.t('bridge.down.short'), en: N.t('bridge.down.short') } });
      return N.ui.picker.open('data').then(function (r) {
        if (!r || r.outcome !== 'chosen') return { ok: false, error: 'aborted', cancelled: true };
        return fromBridge().then(function () { return { ok: true, state: st.state, picked: r.path, marked: !!(r.result && r.result.marked) }; });
      });
    },
    /* the sentence for a failed pick, in the reader's language */
    explain: function (r) {
      if (!r || r.ok || r.error === 'aborted') return '';
      var m = r.message;
      return N.i18n.pick(m) || N.t('connect.fail');
    },
    forget: function () { handle = null; return idbDel().then(function () { if (st.mode === 'fsa') setState('none', { mode: 'none', name: '' }); }); },

    /* ---- reading and writing under DATA ---- */
    read: function (rel) { return readFull(rel).then(function (r) { return r.text; }); },
    readJSON: function (rel) {
      return readFull(rel).then(function (r) { if (r.text == null) return null; try { return JSON.parse(r.text); } catch (e) { var err = new Error('bad-json:' + rel); err.code = 'bad-json'; throw err; } });
    },
    write: function (rel, text) { return writeText(rel, text); },
    writeJSON: function (rel, obj) { return writeText(rel, JSON.stringify(obj, null, 2) + '\n'); },
    /* Read-modify-write of one JSON file, one at a time per file here and etag-checked there: settings.local.json has several writers
       (language, theme, notify, sound, browser, and MCP's set_settings); a write that finds the file changed since it was read starts over. */
    update: function (rel, fn) {
      function once(n) {
        return readFull(rel).then(function (r) {
          var o = {}; if (r.text) { try { o = JSON.parse(r.text); } catch (e) { o = {}; } }
          o = o && typeof o === 'object' ? o : {};
          return Promise.resolve(fn(o)).then(function (res) {
            return writeText(rel, JSON.stringify(res || o, null, 2) + '\n', st.mode === 'bridge' ? (r.etag || 'none') : undefined);
          });
        }).catch(function (e) { if (e && e.code === 'conflict' && n < 4) return once(n + 1); throw lastErr(e); });
      }
      var run = (queue[rel] || Promise.resolve()).then(function () { return once(0); });
      queue[rel] = run.catch(function () {});
      return run;
    },

    /* The "Connect your data folder" card (Settings and the first Review visit): shown only while the data folder is not usable. */
    card: function (opts) {
      opts = opts || {};
      var path = (st.data && st.data.default_path) || (N.boot && N.boot.data) || '%USERPROFILE%\\NJ-QA-data';
      var msg = h('p', { class: 'connect__msg', role: 'status', attrs: { 'aria-live': 'polite' } });
      var btn = h('button', { class: 'btn btn--primary', type: 'button', data: { i18n: 'connect.pick' }, text: N.t('connect.pick'), disabled: !N.bridge.up(),
        on: { click: function () {
          api.choose().then(function (r) {
            if (r.ok) { msg.textContent = ''; N.toast('connect.ok'); }
            else if (!r.cancelled) msg.textContent = api.explain(r);
          });
        } } });
      var body = !N.bridge.up() ? N.t('bridge.down.long') : st.error === 'data-missing' ? N.t('connect.missing', { path: path }) : N.t('connect.body');
      var el = h('section', { class: 'card connect', attrs: { 'aria-labelledby': 'connect-h' } },
        h('h3', { id: 'connect-h', data: { i18n: 'connect.title' }, text: N.t('connect.title') }),
        h('p', { class: 'connect__body' }, body),
        h('div', { class: 'pathrow' },
          h('bdi', { dir: 'ltr', class: 'path' }, path),
          h('button', { class: 'btn', type: 'button', on: { click: function () { var b = this; N.dom.copyText(path).then(function (ok) { N.dom.copied(b, ok); if (!ok) N.toast('toast.copyfail', { kind: 'warn' }); }); } } },
            N.dom.icon('copy', 20), h('span', { data: { i18n: 'act.copy' }, text: N.t('act.copy') }))),
        h('div', { class: 'row' }, btn), msg);
      if (opts.compact) el.classList.add('connect--compact');
      return el;
    }
  };
  N.fsa = api;

  /* follow the bridge: it coming up connects the folder, going down falls back (silently) */
  N.bridge.onState(function (s) { if (s === 'up') fromBridge(); else if (s === 'down') { if (st.mode === 'bridge') setState('none', { mode: 'none', name: '' }); fallback(); } });
  N.bridge.on('data', function (d) { applyData(d); });
  N.bridge.on('hello', function (d) { if (d && d.data) applyData(d.data); });
})(window.NJQA);
