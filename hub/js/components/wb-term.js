/* Workbench terminal: tabs under the editor, plain text with ANSI colours (a small converter to spans, never innerHTML), an input line with history,
   Ctrl+C, clear, close, resize and hide. The shell lives in the bridge (mcp/lib/wb-term.mjs: PowerShell 7 hidden, pipes, no full-screen programs);
   this file draws its log ('wbterm' events) and sends the keys. The «Claude» tab is read-only: the commands Claude ran, with their output.
     N.wbTerm.create(host, { embedded }) -> { load(), redraw(), focus(), newTab(), clear(), ansi, el }   (embedded: the shell's bottom panel owns the height and the show / hide)     N.wbTerm.ansi(text, state) -> DocumentFragment (exported for the tests) */
(function (N) {
  'use strict';
  var h = N.dom.h, t = function (k, p) { return N.t(k, p); };

  /* ============================================================ ANSI -> spans */
  var TOKEN = /\x1b\[([0-9;?]*)[ -\/]*([@-~])|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[^\[\]]?/g;
  var FG = ['var(--muted)', 'var(--st-not-fixed-ink)', 'var(--st-fixed-ink)', 'var(--st-blocked-ink)', 'var(--st-running-ink)', 'var(--accent-ink)', 'var(--st-waiting-ink)', 'var(--text)'];
  var BG = ['var(--sunken)', 'var(--st-not-fixed-soft)', 'var(--st-fixed-soft)', 'var(--st-blocked-soft)', 'var(--st-running-soft)', 'var(--accent-soft)', 'var(--st-waiting-soft)', 'var(--surface)'];
  function color256(n) {
    if (n < 8) return { v: FG[n], b: BG[n] };
    if (n < 16) return { v: FG[n - 8], b: BG[n - 8], bold: true };
    if (n < 232) { n -= 16; var r = Math.floor(n / 36), g = Math.floor(n / 6) % 6, b = n % 6, f = function (x) { return x ? 55 + x * 40 : 0; }; var c = 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')'; return { v: c, b: c }; }
    var l = 8 + (n - 232) * 10, g2 = 'rgb(' + l + ',' + l + ',' + l + ')'; return { v: g2, b: g2 };
  }
  function sgr(st, codes) {
    for (var i = 0; i < codes.length; i++) {
      var c = codes[i];
      if (c === 0) { st.fg = st.bg = null; st.bold = st.dim = st.ul = st.inv = false; }
      else if (c === 1) st.bold = true; else if (c === 2) st.dim = true; else if (c === 4) st.ul = true; else if (c === 7) st.inv = true;
      else if (c === 22) st.bold = st.dim = false; else if (c === 24) st.ul = false; else if (c === 27) st.inv = false;
      else if (c >= 30 && c <= 37) st.fg = FG[c - 30]; else if (c === 39) st.fg = null;
      else if (c >= 90 && c <= 97) { st.fg = FG[c - 90]; st.bold = true; } else if (c >= 40 && c <= 47) st.bg = BG[c - 40]; else if (c === 49) st.bg = null;
      else if (c >= 100 && c <= 107) st.bg = BG[c - 100];
      else if (c === 38 || c === 48) {
        var tgt = c === 38 ? 'fg' : 'bg', mode = codes[i + 1];
        if (mode === 5 && codes.length > i + 2) { var k = color256(codes[i + 2] | 0); st[tgt] = c === 38 ? k.v : k.b; i += 2; }
        else if (mode === 2 && codes.length > i + 4) { st[tgt] = 'rgb(' + (codes[i + 2] & 255) + ',' + (codes[i + 3] & 255) + ',' + (codes[i + 4] & 255) + ')'; i += 4; }
      }
    }
  }
  function span(text, st) {
    if (!st.fg && !st.bg && !st.bold && !st.dim && !st.ul && !st.inv) return document.createTextNode(text);
    var s = document.createElement('span'), fg = st.inv ? (st.bg || 'var(--raised)') : st.fg, bg = st.inv ? (st.fg || 'var(--text)') : st.bg;
    if (fg) s.style.color = fg; if (bg) s.style.backgroundColor = bg;
    if (st.bold) s.style.fontWeight = '700'; if (st.dim) s.style.opacity = '0.7'; if (st.ul) s.style.textDecoration = 'underline';
    s.textContent = text; return s;
  }
  function ansi(text, st) {
    st = st || {};
    var frag = document.createDocumentFragment(), last = 0, m;
    text = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '');
    TOKEN.lastIndex = 0;
    function put(s) { s = s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1a\x1c-\x1f\x7f]/g, ''); if (s) frag.appendChild(span(s, st)); }   /* bells and other control bytes go, after the escape sequences were read */
    while ((m = TOKEN.exec(text))) {
      put(text.slice(last, m.index)); last = TOKEN.lastIndex;
      if (m[2] === 'm' && m[1].indexOf('?') < 0) sgr(st, m[1] === '' ? [0] : m[1].split(';').map(function (x) { return x === '' ? 0 : parseInt(x, 10) || 0; }));
    }
    put(text.slice(last));
    return frag;
  }

  /* ============================================================ the panel */
  var PREF = 'njqa:wb-term';
  function pref(set) {
    try { if (set) { localStorage.setItem(PREF, JSON.stringify(set)); return set; } return JSON.parse(localStorage.getItem(PREF) || '{}') || {}; } catch (e) { return set || {}; }
  }
  var STATE_EMO = { running: 'running', done: 'done', failed: 'failed', stopped: 'stopped' };

  function create(host, opts) {
    var metas = [], active = '', logs = {}, folder = '', P = pref(), loaded = false;
    var emb = !!(opts && opts.embedded), mid = emb ? null : host.parentNode;

    /* ---- header */
    var tabsEl = h('div', { class: 'wb-term__tabs', attrs: { role: 'tablist', 'aria-label': t('wb.term.tabs'), 'data-i18n-aria': 'wb.term.tabs' } });
    var newBtn = h('button', { type: 'button', class: 'btn wb-term__new', attrs: { 'aria-label': t('wb.term.newaria'), 'data-i18n-aria': 'wb.term.newaria' }, data: { i18n: 'wb.term.new' }, text: t('wb.term.new'), on: { click: function () { open(); } } });
    var folderS = h('select', { class: 'wb-input wb-term__cwd', attrs: { 'aria-label': t('wb.term.folder'), 'data-i18n-aria': 'wb.term.folder', title: t('wb.term.folder') }, on: { change: function () { folder = folderS.value; } } });
    var stateEl = h('span', { class: 'wb-term__state', attrs: { role: 'status' } });
    var breakBtn = h('button', { type: 'button', class: 'btn wb-term__break', attrs: { 'aria-label': t('wb.term.breakaria'), 'data-i18n-aria': 'wb.term.breakaria' }, data: { i18n: 'wb.term.break' }, text: t('wb.term.break'), on: { click: function () { stop(); } } });
    var clearBtn = h('button', { type: 'button', class: 'btn wb-term__clear', data: { i18n: 'wb.term.clear' }, text: t('wb.term.clear'), on: { click: function () { clear(); } } });
    var hideBtn = h('button', { type: 'button', class: 'btn wb-term__hide', data: { i18n: 'wb.term.hide' }, text: t('wb.term.hide'), on: { click: function () { setHidden(true); } } });
    var head = h('header', { class: 'wb-term__head' }, h('h3', { class: 'wb-term__title', data: { i18n: 'wb.term.title' }, text: t('wb.term.title') }), tabsEl, newBtn);
    var bar = h('div', { class: 'wb-term__bar' }, stateEl, breakBtn, clearBtn, hideBtn, folderS);

    /* ---- log and input */
    var logEl = h('div', { class: 'wb-term__log', attrs: { role: 'log', 'aria-live': 'off', tabindex: '0' } });
    var promptEl = h('span', { class: 'wb-term__prompt', attrs: { dir: 'ltr' } });
    var input = h('input', { type: 'text', class: 'wb-input wb-term__input', attrs: { 'aria-label': t('wb.term.input'), 'data-i18n-aria': 'wb.term.input', dir: 'ltr', autocomplete: 'off', spellcheck: 'false' } });
    var runBtn = h('button', { type: 'submit', class: 'btn btn--primary wb-term__run', data: { i18n: 'wb.term.run' }, text: t('wb.term.run') });
    var form = h('form', { class: 'wb-term__form', on: { submit: function (e) { e.preventDefault(); send(); } } }, promptEl, input, runBtn);
    var split = h('div', { class: 'wb-term__split', attrs: { role: 'separator', 'aria-orientation': 'horizontal', tabindex: '0', 'aria-label': t('wb.term.split'), 'data-i18n-aria': 'wb.term.split', title: t('wb.term.split') } });
    if (emb) { bar.className += ' wb-term__bar--inline'; head.appendChild(bar); }   /* in the shell's panel the state and buttons share the tab row */
    var root = h('section', { class: 'wb-term', attrs: { 'aria-label': t('wb.term.aria'), 'data-i18n-aria': 'wb.term.aria' } }, emb ? [split, head, logEl, form] : [split, head, bar, logEl, form]);
    var showBtn = h('button', { type: 'button', class: 'btn wb-term__show', hidden: true, data: { i18n: 'wb.term.show' }, text: t('wb.term.show'), on: { click: function () { setHidden(false); } } });
    host.appendChild(root); host.appendChild(showBtn);

    /* ---- show / hide / resize (kept in this browser only) */
    function setHidden(v) { P.hidden = !!v; pref(P); root.hidden = !!v; showBtn.hidden = !v; host.classList.toggle('is-hidden', !!v); if (mid) mid.classList.toggle('wb-grid__mid--noterm', !!v); }
    function setHeight(px) {
      var max = Math.max(220, (mid ? mid.clientHeight : 600) - 140);
      px = Math.max(200, Math.min(max, Math.round(px))); P.h = px; pref(P); if (mid) mid.style.setProperty('--term-h', px + 'px');
    }
    split.addEventListener('pointerdown', function (e) {
      e.preventDefault(); split.setPointerCapture(e.pointerId);
      var y0 = e.clientY, h0 = root.getBoundingClientRect().height;
      function mv(ev) { setHeight(h0 + (y0 - ev.clientY)); }
      function up() { split.removeEventListener('pointermove', mv); split.removeEventListener('pointerup', up); split.removeEventListener('pointercancel', up); }
      split.addEventListener('pointermove', mv); split.addEventListener('pointerup', up); split.addEventListener('pointercancel', up);
    });
    split.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowUp' ? 32 : e.key === 'ArrowDown' ? -32 : 0; if (!d) return;
      e.preventDefault(); setHeight(root.getBoundingClientRect().height + d);
    });
    if (P.h && !emb) setHeight(P.h);

    /* ---- data */
    var L = function (id) { return logs[id] || (logs[id] = { seq: 0, items: [], els: {}, hist: [], pos: 0, ansi: {}, ready: false }); };
    var meta = function (id) { for (var i = 0; i < metas.length; i++) if (metas[i].id === id) return metas[i]; return null; };
    function status(m) {
      if (!m) return 'ready';
      if (m.state === 'running') return 'running';
      return m.last && STATE_EMO[m.last.state] ? m.last.state : 'ready';
    }
    function fmtMs(ms) { return ms < 1000 ? ms + ' ms' : (Math.round(ms / 100) / 10) + ' s'; }

    /* ---- one log item -> one element */
    function itemEl(it, id) {
      if (it.t === 'cmd') return h('div', { class: 'wb-term__cmd', attrs: { dir: 'ltr' } }, h('span', { class: 'wb-term__ps', text: it.who === 'claude' ? t('wb.term.claude') + ' › ' : (it.cwd ? it.cwd + ' › ' : '› ') }), h('span', { class: 'wb-term__ct', text: it.text }));
      if (it.t === 'out') { var pre = h('pre', { class: 'wb-term__out' + (it.err ? ' wb-term__out--err' : ''), attrs: { dir: 'ltr' } }); L(id).ansi[it.i] = {}; pre.appendChild(ansi(it.text, L(id).ansi[it.i])); return pre; }
      if (it.t === 'end') return h('div', { class: 'wb-term__end', data: { state: it.state }, attrs: { dir: 'auto' } }, t('wb.term.st.' + it.state), h('span', { class: 'num' }, ' · ' + t('wb.term.exit', { code: it.code }) + ' · ' + fmtMs(it.ms)));
      if (it.t === 'info') return h('p', { class: 'wb-term__info' }, t('wb.term.shellexit'));
      return h('div', {});
    }
    function stick(fn) { var near = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 60; fn(); if (near) logEl.scrollTop = logEl.scrollHeight; }
    function drawAll() {
      N.dom.clear(logEl);
      var l = L(active), m = meta(active); l.els = {};
      if (m && m.readonly) logEl.appendChild(h('p', { class: 'muted wb-term__ro', text: t('wb.term.claudenote') }));
      if (!l.items.length && !(m && m.readonly)) logEl.appendChild(h('p', { class: 'muted wb-term__empty' }, t('wb.term.empty') + ' ' + t('wb.term.nopty')));
      l.items.forEach(function (it) { var e = itemEl(it, active); l.els[it.i] = e; logEl.appendChild(e); });
      logEl.scrollTop = logEl.scrollHeight;
    }
    function drawTabs() {
      N.dom.clear(tabsEl);
      metas.forEach(function (m) {
        var st = status(m), on = m.id === active;
        var b = h('button', { type: 'button', class: 'wb-term__tab', attrs: { role: 'tab', 'aria-selected': on ? 'true' : 'false' }, data: { id: m.id, state: st }, on: { click: function () { activate(m.id); } } },
          h('span', { class: 'wb-term__tabname', text: m.kind === 'claude' ? t('wb.term.claude') : m.title }), h('span', { class: 'wb-term__tabst', attrs: { 'aria-hidden': 'true' }, text: st === 'running' ? ':dot:' : st === 'failed' ? ':not-fixed:' : st === 'stopped' ? ':stop:' : st === 'done' ? ':done:' : '' }));
        var x = h('button', { type: 'button', class: 'wb-term__x', attrs: { 'aria-label': t('wb.term.close') + ': ' + (m.title || '') , title: t('wb.term.close') }, data: { id: m.id }, on: { click: function () { closeTab(m.id); } } }, ':close:');
        tabsEl.appendChild(h('span', { class: 'wb-term__tabwrap' + (on ? ' is-active' : ''), data: { id: m.id } }, b, x));
      });
    }
    function badge() {
      var m = meta(active), st = status(m);
      stateEl.setAttribute('data-state', st); stateEl.textContent = t('wb.term.st.' + (st === 'ready' ? 'ready' : st));
      var ro = !!(m && m.readonly), run = !!(m && m.state === 'running');
      breakBtn.disabled = !run || ro; clearBtn.disabled = !m; input.readOnly = ro || run; runBtn.disabled = ro || run || !m;
      form.hidden = ro; promptEl.textContent = m && m.cwd ? m.cwd + ' ›' : '›';
      input.placeholder = ro ? t('wb.term.phro') : run ? t('wb.term.phrun') : t('wb.term.ph');
    }
    function fillFolders() {
      N.dom.clear(folderS); N.wb.folders.forEach(function (f) { folderS.appendChild(h('option', { value: f.path }, f.name + ' · ' + f.path)); });
      if (!N.wb.folders.length) folderS.appendChild(h('option', { value: '' }, t('wb.chat.nofolder')));
      folderS.value = folder && N.wb.folders.some(function (f) { return f.path === folder; }) ? folder : (N.wb.folders[0] ? N.wb.folders[0].path : '');
      folder = folderS.value;
    }
    function redraw() { fillFolders(); drawTabs(); drawAll(); badge(); }

    /* ---- actions */
    function loadState(id) {
      return N.bridge.call('wb.term.state', { tab: id }).then(function (st) {
        var l = L(id); l.seq = st.seq; l.items = st.log || []; l.ready = true;
        var q = l.q || []; l.q = null; q.forEach(function (e) { if (e.seq > l.seq || e.op === 'list') onEvent(e); });
        var m = meta(id); if (m) Object.assign(m, { state: st.state, last: st.last, cwd: st.cwd });
        if (id === active) { drawAll(); badge(); } drawTabs();
      }).catch(function () { /* the tab was closed meanwhile */ });
    }
    function activate(id) {
      active = id; drawTabs(); drawAll(); badge();
      if (!L(id).ready) loadState(id);
      if (!input.readOnly && !input.disabled && meta(id) && !meta(id).readonly) input.focus();
    }
    function setList(list) {
      metas = list || [];
      if (!meta(active)) active = (metas.filter(function (m) { return m.kind === 'user'; })[0] || metas[0] || {}).id || '';
      Object.keys(logs).forEach(function (id) { if (!meta(id)) delete logs[id]; });
      drawTabs(); badge(); metas.forEach(function (m) { if (!L(m.id).ready) loadState(m.id); });
      drawAll();
    }
    function open() {
      return N.wb.call('wb.term.open', { cwd: folder || undefined, by: 'hub' }).then(function (m) { return refresh().then(function () { activate(m.id); }); }).catch(function () {});
    }
    function refresh() { return N.bridge.call('wb.term.list').then(function (r) { setList(r.tabs); }); }
    function closeTab(id) {
      N.wb.call('wb.term.close', { tab: id }).then(refresh).then(function () { if (!metas.some(function (m) { return m.kind === 'user'; })) open(); }).catch(function () {});
    }
    function stop() { var m = meta(active); if (m && m.state === 'running') N.wb.call('wb.term.stop', { tab: active }).catch(function () {}); }
    function clear() { if (active) N.wb.call('wb.term.clear', { tab: active }).catch(function () {}); }
    function send() {
      var m = meta(active), text = input.value; if (!m || m.readonly || m.state === 'running' || !text.trim()) return;
      var l = L(active); if (l.hist[l.hist.length - 1] !== text) l.hist.push(text); l.pos = l.hist.length;
      input.value = '';
      N.wb.call('wb.term.send', { tab: active, text: text }).catch(function () { input.value = text; });
    }
    input.addEventListener('keydown', function (e) {
      var l = L(active), m = meta(active);
      if (e.key === 'ArrowUp' && l.hist.length) { e.preventDefault(); l.pos = Math.max(0, l.pos - 1); input.value = l.hist[l.pos] || ''; }
      else if (e.key === 'ArrowDown' && l.hist.length) { e.preventDefault(); l.pos = Math.min(l.hist.length, l.pos + 1); input.value = l.hist[l.pos] || ''; }
      else if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C') && (m && m.state === 'running' || input.selectionStart === input.selectionEnd)) { e.preventDefault(); if (m && m.state === 'running') stop(); else input.value = ''; }
      else if (e.ctrlKey && (e.key === 'l' || e.key === 'L')) { e.preventDefault(); clear(); }
    });
    logEl.addEventListener('keydown', function (e) { if ((e.ctrlKey && (e.key === 'c' || e.key === 'C') && !String(window.getSelection())) ) { e.preventDefault(); stop(); } });
    logEl.addEventListener('click', function () { if (!String(window.getSelection()) && !input.readOnly && !form.hidden) input.focus(); });

    /* ---- live events (seq makes a replayed or older event harmless) */
    function onEvent(ev) {
      if (!ev) return;
      if (ev.op === 'list') { setList(ev.tabs); return; }
      if (ev.op === 'closed') { return; }
      var l = logs[ev.tab]; if (!l) return;
      if (!l.ready) { (l.q = l.q || []).push(ev); return; }   /* the state is still on its way: keep the events, replay the newer ones */
      if (ev.seq <= l.seq) return;
      l.seq = ev.seq;
      if (ev.op === 'meta') { var m = meta(ev.tab); if (m) Object.assign(m, ev.meta); drawTabs(); if (ev.tab === active) badge(); return; }
      if (ev.op === 'reset') { l.items = []; l.els = {}; if (ev.tab === active) drawAll(); return; }
      var cur = ev.tab === active;
      if (ev.op === 'add') {
        l.items.push(ev.item);
        if (cur) stick(function () {
          var e0 = logEl.querySelector('.wb-term__empty'); if (e0) e0.parentNode.removeChild(e0);
          var e = itemEl(ev.item, ev.tab); l.els[ev.item.i] = e; logEl.appendChild(e);
        });
      } else if (ev.op === 'delta') {
        var it = l.items.filter(function (x) { return x.i === ev.i; })[0];
        if (it) { it.text += ev.text; var el = l.els[ev.i]; if (cur && el) stick(function () { el.appendChild(ansi(ev.text, l.ansi[ev.i] || (l.ansi[ev.i] = {}))); }); }
      }
    }
    N.bridge.on('wbterm', onEvent);
    N.wb.on('folders', function () { fillFolders(); });

    function load() {
      fillFolders(); setHidden(emb ? false : !!P.hidden);
      return N.bridge.call('wb.term.list').then(function (r) {
        setList(r.tabs); loaded = true;
        if (!metas.some(function (m) { return m.kind === 'user'; })) return open();
      }).catch(function (e) { console.error('[wb] terminal load', e); });
    }
    /* run one ready command without typing it (the «شغّل الاختبار» view): cmds = { ps, cmd } for PowerShell or cmd. An idle tab of the same folder is reused. */
    function run(cmds, cwd, title) {
      var go = function (m) { activate(m.id); return N.wb.call('wb.term.send', { tab: m.id, text: m.shell === 'cmd' ? cmds.cmd : cmds.ps }); };
      var idle = metas.filter(function (x) { return x.kind === 'user' && x.state !== 'running' && x.cwd === cwd; })[0];
      return idle ? go(idle) : N.wb.call('wb.term.open', { cwd: cwd || undefined, title: title, by: 'hub' }).then(function (m) { return refresh().then(function () { return go(m); }); });
    }
    return { load: load, redraw: redraw, run: run, el: root, isLoaded: function () { return loaded; }, focus: function () { if (!input.readOnly && !form.hidden) { input.focus(); return true; } logEl.focus(); return false; }, newTab: open, clear: clear };
  }

  N.wbTerm = { create: create, ansi: ansi };
})(window.NJQA);
