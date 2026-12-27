/* Workbench shell: the VS Code frame around the editor, explorer, terminal and chat (shell builder, 2026-11-12).
   An activity bar, a primary side bar (Explorer · Search), the editor area with a bottom panel (Terminal · Output · Problems), a secondary side bar for the chat
   on the opposite side, and a status bar. In RTL the whole frame mirrors (flex follows the page direction) while the editor and the terminal text stay LTR.
   Sizes and which parts are open are remembered per viewer (localStorage, always in try/catch). Splitters are separators: drag, arrows, double-click resets.
   Every command is registered here with its shortcut (one table drives the keys, the palette and the shortcut sheet).
     N.wbShell.create() -> shell  { el, hosts, setSide, setPage, showPanel, toggle, addCommands, run, commands, log, setProblems, status, menu }
     N.wb.statusSlot('claude')  -> the element in the status bar that another part fills (the Claude account state). */
(function (N) {
  'use strict';
  var h = N.dom.h, t = function (k, p) { return N.t(k, p); };
  var KEY = 'njqa:wb-shell';
  var DEF = { side: 288, sec: 420, panel: 260, sideOpen: true, secOpen: null, panelOpen: true, sideView: 'explorer', panelTab: 'terminal', adv: false };
  var LIM = { side: [176, 560], sec: [300, 760], panel: [120, 900] };
  var rtl = function () { return document.documentElement.dir === 'rtl'; };
  function loadPref() { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY) || '{}') || {}); } catch (e) { return Object.assign({}, DEF); } }
  function savePref(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* private window, blocked storage: the layout just is not remembered */ } }
  var clamp = function (v, lo, hi) { return Math.max(lo, Math.min(hi, Math.round(v))); };

  /* ------------------------------------------------------------ icons (24-grid line icons, brand set not needed) */
  var I = N.dom.ICONS || {};
  if (N.dom.ICONS) {
    var add = function (k, nodes) { if (!I[k]) I[k] = nodes; };
    add('wb-files', [['path', { d: 'M14.5 3H8a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V6.5z' }], ['path', { d: 'M14 3v4a1 1 0 0 0 1 1h3M4 8v11a2 2 0 0 0 2 2h9' }]]);
    add('wb-search', [['circle', { cx: 10.5, cy: 10.5, r: 6.5 }], ['path', { d: 'M15.5 15.5L21 21' }]]);
    add('wb-ext', [['path', { d: 'M10 4h4v3a2 2 0 1 1 3 0v0h3v5h-3a2 2 0 1 0 0 3h3v5h-5v-3a2 2 0 1 0-4 0v3H4v-5h3a2 2 0 1 0 0-3H4V7h6z' }]]);
    add('wb-conn', [['path', { d: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4' }]]);
    add('wb-chat', [['path', { d: 'M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H11l-5 4v-4a2 2 0 0 1-2-2z' }], ['path', { d: 'M8 8h8M8 11.5h5' }]]);
    add('wb-term', [['rect', { x: 3, y: 4, width: 18, height: 16, rx: 2 }], ['path', { d: 'M7 9l3 3-3 3M12 15h5' }]]);
    add('wb-newfile', [['path', { d: 'M13.5 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z' }], ['path', { d: 'M13 3v5h5M12 11v6M9 14h6' }]]);
    add('wb-newdir', [['path', { d: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }], ['path', { d: 'M12 10.5v5M9.5 13h5' }]]);
    add('wb-collapse', [['rect', { x: 4, y: 4, width: 16, height: 16, rx: 2 }], ['path', { d: 'M8 12h8' }]]);
    add('wb-play', [['path', { d: 'M8 5.5v13l10.5-6.5z' }]]);
  }
  function ic(name, size) { return N.dom.icon(name, size || 24); }

  /* ------------------------------------------------------------ keys: 'Ctrl+Shift+KeyP' (event.code, so the Arabic layout works) */
  function parseKey(spec) {
    var p = spec.split('+'); return { code: p[p.length - 1], ctrl: p.indexOf('Ctrl') >= 0, alt: p.indexOf('Alt') >= 0, shift: p.indexOf('Shift') >= 0 };
  }
  function matchKey(k, e) { return e.code === k.code && (e.ctrlKey || e.metaKey) === k.ctrl && e.altKey === k.alt && e.shiftKey === k.shift; }
  var NAMES = { Backquote: '`', Slash: '/', Escape: 'Esc', PageUp: 'PgUp', PageDown: 'PgDn', Equal: '=', Minus: '-' };
  function pretty(spec) {
    return spec.split('+').map(function (c) { return /^Key[A-Z]$/.test(c) ? c.slice(3) : /^Digit\d$/.test(c) ? c.slice(5) : NAMES[c] || c; }).join('+');
  }

  /* ------------------------------------------------------------ the status slots (another part fills them) */
  var slots = {};
  function slot(id) {
    if (!slots[id]) { slots[id] = h('span', { class: 'wb-sbar__slot', data: { slot: id } }, id === 'claude' ? h('span', { class: 'wb-sbar__ph', data: { i18n: 'wb.sh.claude.slot' }, text: t('wb.sh.claude.slot') }) : null); }
    return slots[id];
  }
  if (N.wb) N.wb.statusSlot = slot;

  /* ------------------------------------------------------------ a small menu (context menu, gear menu) */
  var openMenu = null;
  function closeMenu() { if (openMenu) { var m = openMenu; openMenu = null; if (m.el.parentNode) m.el.parentNode.removeChild(m.el); document.removeEventListener('pointerdown', m.out, true); if (m.from && m.from.isConnected && m.from.focus && !m.noFocus) m.from.focus(); } }
  /* items: [{label, keys?, run, disabled?, danger?, sep?}] ; at: {x,y} (pointer) or an element (anchor) */
  function menu(at, items, label) {
    closeMenu();
    var from = document.activeElement, el = h('div', { class: 'wb-menu', attrs: { role: 'menu', 'aria-label': label || '' } });
    var btns = [];
    items.forEach(function (it) {
      if (it.sep) { el.appendChild(h('div', { class: 'wb-menu__sep', attrs: { role: 'separator' } })); return; }
      var b = h('button', { type: 'button', class: 'wb-menu__i' + (it.danger ? ' wb-menu__i--danger' : ''), disabled: !!it.disabled, attrs: { role: 'menuitem', tabindex: '-1' }, data: { id: it.id || '' },
        on: { click: function () { closeMenu(); setTimeout(function () { it.run(); }, 0); } } }, h('span', { class: 'wb-menu__l', text: it.label }), it.keys ? h('kbd', { class: 'wb-menu__k', dir: 'ltr', text: it.keys }) : null);
      btns.push(b); el.appendChild(b);
    });
    var m = { el: el, from: from, out: function (e) { if (!el.contains(e.target)) { m.noFocus = true; closeMenu(); } } };
    openMenu = m; document.body.appendChild(el);
    var r = at && at.getBoundingClientRect ? at.getBoundingClientRect() : null, x = r ? (rtl() ? r.right : r.left) : at.x, y = r ? r.bottom : at.y;
    var w = el.offsetWidth, hh = el.offsetHeight;
    var px = rtl() && r ? x - w : x; px = Math.max(4, Math.min(window.innerWidth - w - 4, px)); y = Math.max(4, Math.min(window.innerHeight - hh - 4, y));
    el.style.left = px + 'px'; el.style.top = y + 'px';
    document.addEventListener('pointerdown', m.out, true);
    var on = btns.filter(function (b) { return !b.disabled; }); if (on[0]) on[0].focus();
    el.addEventListener('keydown', function (e) {
      var i = on.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { on[(i + 1) % on.length].focus(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { on[(i - 1 + on.length) % on.length].focus(); e.preventDefault(); }
      else if (e.key === 'Home') { on[0].focus(); e.preventDefault(); } else if (e.key === 'End') { on[on.length - 1].focus(); e.preventDefault(); }
      else if (e.key === 'Escape' || e.key === 'Tab') { closeMenu(); e.preventDefault(); e.stopPropagation(); }
    });
    return { close: closeMenu };
  }

  /* ------------------------------------------------------------ the shell */
  var ACT = [['explorer', 'wb-files', 'wb.sh.act.explorer'], ['search', 'wb-search', 'wb.sh.act.search'], ['ext', 'wb-ext', 'wb.sh.act.ext'], ['conn', 'wb-conn', 'wb.sh.act.conn'], ['chat', 'wb-chat', 'wb.sh.act.chat']];
  var ACT_BOTTOM = [['about', 'info', 'wb.sh.act.about'], ['gear', 'wb-gear', 'wb.sh.act.gear']];

  function create() {
    var P = loadPref(), cmds = [], keymap = [], shell = {}, page = 'editor', panelTabs = ['terminal', 'output', 'problems'];
    /* Two faces of one shell (2026-11-18). The simple interface (default) is for a tester who is not a developer: a task bar in their words, files, a run view and Claude;
       the terminal shows only as the result of a run. The full interface (P.adv, «متقدم») is the VS Code frame with everything. view = what the main area shows. */
    var view = 'files', simplePanel = false;
    function panelOn() { return P.adv ? P.panelOpen : simplePanel; }
    if (P.secOpen === null) P.secOpen = window.innerWidth >= 1000;
    var hosts = {};

    /* ---- activity bar */
    var actBtns = {};
    function actBtn(def) {
      var b = h('button', { type: 'button', class: 'wb-act__b', attrs: { 'aria-pressed': 'false', tabindex: '-1' }, data: { view: def[0] === 'explorer' ? 'work' : def[0], i18n: '', act: def[0] } }, ic(def[1], 24));
      b.removeAttribute('data-i18n'); actBtns[def[0]] = b; return b;
    }
    var actTop = h('div', { class: 'wb-act__grp' }, ACT.map(actBtn)), actBot = h('div', { class: 'wb-act__grp wb-act__grp--bot' }, ACT_BOTTOM.map(actBtn));
    var act = h('nav', { class: 'wb-act', attrs: { role: 'toolbar', 'aria-orientation': 'vertical', 'aria-label': t('wb.sh.act.aria'), 'data-i18n-aria': 'wb.sh.act.aria' } }, actTop, actBot);
    act.addEventListener('keydown', function (e) {
      var all = [].slice.call(act.querySelectorAll('.wb-act__b')), i = all.indexOf(document.activeElement);
      var d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (e.key === 'Home') i = -1, d = 1; if (e.key === 'End') i = all.length, d = -1;
      if (!d || i < -1) return; var n = all[(i + d + all.length) % all.length]; all.forEach(function (b) { b.tabIndex = -1; }); n.tabIndex = 0; n.focus(); e.preventDefault();
    });

    /* ---- the task bar of the simple interface */
    var taskBtns = {};
    function taskBtn(def) {
      var b = h('button', { type: 'button', class: 'wb-task__b', attrs: def[0] === 'adv' ? { 'aria-haspopup': 'menu' } : { 'aria-pressed': 'false' }, data: { task: def[0] } }, ic(def[1], 22), h('span', { data: { i18n: def[2] }, text: t(def[2]) }));
      taskBtns[def[0]] = b; return b;
    }
    var tasks = h('nav', { class: 'wb-task', attrs: { 'aria-label': t('wb.sh.task.aria'), 'data-i18n-aria': 'wb.sh.task.aria' } },
      [['files', 'folder', 'wb.sh.task.files'], ['run', 'wb-play', 'wb.sh.task.run'], ['ask', 'wb-chat', 'wb.sh.task.ask'], ['adv', 'wb-gear', 'wb.sh.task.adv']].map(taskBtn));

    /* ---- the panes */
    hosts.explorer = h('div', { class: 'wb-side__view', data: { view: 'explorer' } });
    hosts.search = h('div', { class: 'wb-side__view', data: { view: 'search' }, hidden: true });
    var side = h('aside', { class: 'wb-side', attrs: { 'aria-label': t('wb.sh.side.aria'), 'data-i18n-aria': 'wb.sh.side.aria' } }, hosts.explorer, hosts.search);
    var splitSide = splitter('wb-split wb-split--side', 'wb.sh.split.side', 'x');
    hosts.editor = h('div', { class: 'wb-main__ed' });
    hosts.run = h('div', { class: 'wb-main__run', hidden: true });
    hosts.term = h('div', { class: 'wb-panel__pane', data: { pane: 'terminal' } });
    var outEl = h('div', { class: 'wb-out', attrs: { role: 'log', 'aria-live': 'off', tabindex: '0', dir: 'ltr' } }), outPane = h('div', { class: 'wb-panel__pane', data: { pane: 'output' }, hidden: true }, outEl);
    var probEl = h('div', { class: 'wb-prob', attrs: { role: 'list' } }), probPane = h('div', { class: 'wb-panel__pane', data: { pane: 'problems' }, hidden: true }, probEl);
    var panelTabEls = {};
    var panelTabsEl = h('div', { class: 'wb-panel__tabs', attrs: { role: 'tablist', 'aria-label': t('wb.sh.panel.aria'), 'data-i18n-aria': 'wb.sh.panel.aria' } });
    panelTabs.forEach(function (k) {
      var b = h('button', { type: 'button', class: 'wb-panel__tab', attrs: { role: 'tab', 'aria-selected': 'false', tabindex: '-1' }, data: { pane: k }, on: { click: function () { shell.showPanel(k); } } }, h('span', { class: 'wb-panel__tabl', data: { i18n: k === 'terminal' ? 'wb.sh.panel.terminal' : 'wb.sh.panel.' + k }, text: t(k === 'terminal' ? 'wb.sh.panel.terminal' : 'wb.sh.panel.' + k) }), k === 'problems' ? h('span', { class: 'wb-panel__n num', data: { n: '0' } }) : null);
      panelTabEls[k] = b; panelTabsEl.appendChild(b);
    });
    panelTabsEl.addEventListener('keydown', function (e) {
      var i = panelTabs.indexOf(P.panelTab), d = e.key === 'ArrowRight' ? (rtl() ? -1 : 1) : e.key === 'ArrowLeft' ? (rtl() ? 1 : -1) : 0; if (!d) return;
      var n = panelTabs[(i + d + panelTabs.length) % panelTabs.length]; shell.showPanel(n); panelTabEls[n].focus(); e.preventDefault();
    });
    var panelWhat = h('bdi', { class: 'wb-panel__what' });   /* the simple interface names the test whose result this is (its terminal tabs are hidden there) */
    var panelClose = h('button', { type: 'button', class: 'wb-panel__x', attrs: { 'aria-label': t('wb.sh.panel.close'), 'data-i18n-aria': 'wb.sh.panel.close' }, on: { click: function () { shell.toggle('panel', false); } } }, ic('x', 20));
    var panel = h('section', { class: 'wb-panel', attrs: { 'aria-label': t('wb.sh.panel.aria'), 'data-i18n-aria': 'wb.sh.panel.aria' } }, h('header', { class: 'wb-panel__head' }, h('h3', { class: 'wb-panel__title' }, h('span', { data: { i18n: 'wb.sh.panel.result' }, text: t('wb.sh.panel.result') }), panelWhat), panelTabsEl, panelClose), h('div', { class: 'wb-panel__body' }, hosts.term, outPane, probPane));
    var splitPanel = splitter('wb-split wb-split--panel', 'wb.sh.split.panel', 'y');
    var edwrap = h('div', { class: 'wb-main__work' }, hosts.editor, hosts.run, splitPanel, panel);
    hosts.ext = h('div', { class: 'wb-view wb-ext', data: { view: 'ext' }, hidden: true });
    hosts.conn = h('div', { class: 'wb-view wb-conn-view', data: { view: 'conn' }, hidden: true });
    hosts.about = h('div', { class: 'wb-view wb-about-view', data: { view: 'about' }, hidden: true });
    var pages = h('div', { class: 'wb-pages', hidden: true }, hosts.ext, hosts.conn, hosts.about);
    var main = h('main', { class: 'wb-main' }, edwrap, pages);
    var splitSec = splitter('wb-split wb-split--sec', 'wb.sh.split.sec', 'x');
    hosts.chat = h('div', { class: 'wb-aside__in' });
    var sec = h('aside', { class: 'wb-aside', attrs: { 'aria-label': t('wb.sh.sec.aria'), 'data-i18n-aria': 'wb.sh.sec.aria' } }, hosts.chat);

    /* ---- the status bar */
    var sFolder = h('button', { type: 'button', class: 'wb-sbar__b wb-sbar__folder', on: { click: function () { shell.run('view.explorer'); } } });
    var sSimple = h('button', { type: 'button', class: 'wb-sbar__b wb-sbar__simple', data: { i18n: 'wb.sh.adv.simple' }, text: t('wb.sh.adv.simple'), on: { click: function () { shell.setAdvanced(false); } } });
    var sBranch = h('span', { class: 'wb-sbar__i wb-sbar__branch', hidden: true });
    var sProb = h('button', { type: 'button', class: 'wb-sbar__b wb-sbar__prob', on: { click: function () { shell.showPanel('problems'); } } });
    var sPos = h('span', { class: 'wb-sbar__i wb-sbar__pos num', dir: 'ltr' }), sLang = h('span', { class: 'wb-sbar__i wb-sbar__lang', dir: 'ltr' }), sEnc = h('span', { class: 'wb-sbar__i wb-sbar__enc', dir: 'ltr', text: 'UTF-8' }), sEol = h('span', { class: 'wb-sbar__i wb-sbar__eol', dir: 'ltr' });
    var sKeys = h('button', { type: 'button', class: 'wb-sbar__b wb-sbar__keys', on: { click: function () { shell.run('help.shortcuts'); } } });
    var status = h('footer', { class: 'wb-sbar', attrs: { role: 'contentinfo' } }, h('div', { class: 'wb-sbar__grp' }, sSimple, sFolder, sBranch, sProb), h('div', { class: 'wb-sbar__grp wb-sbar__grp--end' }, sPos, sLang, sEnc, sEol, slot('claude'), sKeys));

    var body = h('div', { class: 'wb-shell__body' }, act, side, splitSide, main, splitSec, sec);
    var el = h('div', { class: 'wb-shell', attrs: { role: 'group', 'aria-label': t('wb.sh.aria'), 'data-i18n-aria': 'wb.sh.aria' } }, tasks, body, status);

    /* ---- splitters */
    function splitter(cls, labelKey, axis) {
      return h('div', { class: cls, attrs: { role: 'separator', 'aria-orientation': axis === 'x' ? 'vertical' : 'horizontal', tabindex: '0', 'aria-label': t(labelKey), 'data-i18n-aria': labelKey, title: t(labelKey) } });
    }
    /* grow(dx, dy) -> change of the pane's size; keys give visual deltas so the arrows mean the same thing in RTL */
    function wire(sp, name, grow) {
      var step = 24;
      sp.addEventListener('pointerdown', function (e) {
        if (e.button !== 0) return; e.preventDefault(); sp.setPointerCapture(e.pointerId); sp.classList.add('is-drag');
        var x0 = e.clientX, y0 = e.clientY, s0 = P[name];
        function mv(ev) { shell.size(name, s0 + grow(ev.clientX - x0, ev.clientY - y0)); }
        function up() { sp.classList.remove('is-drag'); sp.removeEventListener('pointermove', mv); sp.removeEventListener('pointerup', up); sp.removeEventListener('pointercancel', up); }
        sp.addEventListener('pointermove', mv); sp.addEventListener('pointerup', up); sp.addEventListener('pointercancel', up);
      });
      sp.addEventListener('keydown', function (e) {
        var dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0, dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
        if (e.key === 'Home') { shell.size(name, LIM[name][0]); e.preventDefault(); return; } if (e.key === 'End') { shell.size(name, LIM[name][1]); e.preventDefault(); return; }
        if (!dx && !dy) return; shell.size(name, P[name] + grow(dx, dy)); e.preventDefault();
      });
      sp.addEventListener('dblclick', function () { shell.size(name, DEF[name]); });
    }
    wire(splitSide, 'side', function (dx) { return rtl() ? -dx : dx; });
    wire(splitSec, 'sec', function (dx) { return rtl() ? dx : -dx; });
    wire(splitPanel, 'panel', function (dx, dy) { return -dy; });

    /* ---- state -> DOM */
    function apply() {
      el.style.setProperty('--side-w', P.side + 'px'); el.style.setProperty('--sec-w', P.sec + 'px'); el.style.setProperty('--panel-h', P.panel + 'px');
      side.hidden = splitSide.hidden = !P.sideOpen; sec.hidden = splitSec.hidden = !P.secOpen;
      el.setAttribute('data-mode', P.adv ? 'adv' : 'simple'); tasks.hidden = P.adv; act.hidden = sSimple.hidden = !P.adv;
      var showPanel = panelOn() && page === 'editor'; panel.hidden = splitPanel.hidden = !showPanel;
      hosts.editor.hidden = view === 'run'; hosts.run.hidden = view !== 'run';
      var tk = { files: page === 'editor' && view === 'files', run: page === 'editor' && view === 'run', ask: P.secOpen };
      Object.keys(tk).forEach(function (k) { taskBtns[k].setAttribute('aria-pressed', tk[k] ? 'true' : 'false'); });
      var pane = P.adv ? P.panelTab : 'terminal';   /* the simple interface has one pane: the result of the run */
      [['side', splitSide], ['sec', splitSec], ['panel', splitPanel]].forEach(function (x) { x[1].setAttribute('aria-valuenow', String(P[x[0]])); x[1].setAttribute('aria-valuemin', String(LIM[x[0]][0])); x[1].setAttribute('aria-valuemax', String(LIM[x[0]][1])); });
      hosts.explorer.hidden = P.sideView !== 'explorer'; hosts.search.hidden = P.sideView !== 'search';
      edwrap.hidden = page !== 'editor'; pages.hidden = page === 'editor';
      ['ext', 'conn', 'about'].forEach(function (k) { hosts[k].hidden = page !== k; });
      panelTabs.forEach(function (k) { var on = k === P.panelTab; panelTabEls[k].setAttribute('aria-selected', on ? 'true' : 'false'); panelTabEls[k].tabIndex = on ? 0 : -1; });
      hosts.term.hidden = pane !== 'terminal'; outPane.hidden = pane !== 'output'; probPane.hidden = pane !== 'problems';
      var pressed = { explorer: page === 'editor' && P.sideOpen && P.sideView === 'explorer', search: page === 'editor' && P.sideOpen && P.sideView === 'search', ext: page === 'ext', conn: page === 'conn', about: page === 'about', chat: P.secOpen, gear: false };
      Object.keys(actBtns).forEach(function (k) { actBtns[k].setAttribute('aria-pressed', pressed[k] ? 'true' : 'false'); });
      var any = act.querySelector('.wb-act__b[tabindex="0"]'); if (!any) actBtns.explorer.tabIndex = 0;
      titles();
      savePref(P);
    }
    function titles() {
      var T = { explorer: ['wb.sh.act.explorer', 'Ctrl+Shift+KeyE'], search: ['wb.sh.act.search', 'Ctrl+Shift+KeyF'], ext: ['wb.sh.act.ext', 'Ctrl+Shift+KeyX'], conn: ['wb.sh.act.conn'], chat: ['wb.sh.act.chat', 'Ctrl+Alt+KeyB'], about: ['wb.sh.act.about'], gear: ['wb.sh.act.gear'] };
      Object.keys(T).forEach(function (k) { var tx = t(T[k][0]) + (T[k][1] ? ' (' + pretty(T[k][1]) + ')' : ''); actBtns[k].title = tx; actBtns[k].setAttribute('aria-label', t(T[k][0])); if (T[k][1]) actBtns[k].setAttribute('aria-keyshortcuts', T[k][1].replace(/Key|Digit/g, '')); });
      panelClose.title = t('wb.sh.panel.close') + ' (' + pretty('Ctrl+Backquote') + ')';
      sKeys.textContent = ':terminal: ' + t('wb.sh.status.keys'); sKeys.title = t('wb.sh.status.keys') + ' (Shift+F1)';
      sProb.title = t('wb.sh.panel.problems') + ' (Ctrl+Shift+M)';
    }
    shell.size = function (name, v) { P[name] = clamp(v, LIM[name][0], name === 'panel' ? Math.max(LIM.panel[0] + 40, el.clientHeight - 220) : LIM[name][1]); apply(); };
    shell.toggle = function (what, force) {
      var k = what === 'side' ? 'sideOpen' : what === 'sec' ? 'secOpen' : 'panelOpen';
      if (what === 'panel' && !P.adv) simplePanel = force === undefined ? !simplePanel : !!force;
      else P[k] = force === undefined ? !P[k] : !!force;
      if (what === 'panel' && panelOn() && page !== 'editor') page = 'editor';
      apply(); return what === 'panel' ? panelOn() : P[k];
    };
    shell.setSide = function (v) {
      page = 'editor'; view = 'files'; if (v === 'explorer' || v === 'search') P.sideView = v;
      if (!P.sideOpen) P.sideOpen = true; apply(); shell.emit('side', v);
    };
    shell.setPage = function (p) { page = p === 'work' || p === 'editor' ? 'editor' : p; apply(); shell.emit('page', page); };
    shell.page = function () { return page; };
    shell.setView = function (v) { page = 'editor'; view = v === 'run' ? 'run' : 'files'; apply(); shell.emit('view', view); shell.emit('page', page); };
    shell.view = function () { return view; };
    shell.setAdvanced = function (on) { P.adv = !!on; apply(); shell.emit('mode', P.adv); };
    shell.advanced = function () { return P.adv; };
    shell.showPanel = function (k) {
      if (panelTabs.indexOf(k) < 0) k = 'terminal'; P.panelTab = k; if (P.adv) P.panelOpen = true; else simplePanel = true; page = 'editor'; apply(); shell.emit('panel', k);
    };
    shell.state = function () { return { side: P.sideOpen, sec: P.secOpen, panel: panelOn(), adv: P.adv, view: view, sideView: P.sideView, panelTab: P.panelTab, page: page, sizes: { side: P.side, sec: P.sec, panel: P.panel } }; };
    var subs = {};
    shell.on = function (k, fn) { (subs[k] = subs[k] || []).push(fn); };
    shell.emit = function (k, v) { (subs[k] || []).slice().forEach(function (fn) { try { fn(v); } catch (e) { console.error('[wb-shell] ' + k, e); } }); };

    /* ---- activity bar clicks */
    Object.keys(actBtns).forEach(function (k) {
      actBtns[k].addEventListener('click', function () {
        if (k === 'explorer' || k === 'search') { if (page === 'editor' && P.sideOpen && P.sideView === k) shell.toggle('side', false); else shell.setSide(k); }
        else if (k === 'ext' || k === 'conn' || k === 'about') { shell.setPage(page === k ? 'editor' : k); }
        else if (k === 'chat') shell.toggle('sec');
        else if (k === 'gear') menu(actBtns.gear, gearItems(), t('wb.sh.act.gear'));
      });
    });
    taskBtns.files.addEventListener('click', function () { shell.setSide('explorer'); });
    taskBtns.run.addEventListener('click', function () { shell.setView('run'); });
    taskBtns.ask.addEventListener('click', function () { if (shell.toggle('sec')) shell.focus('chat'); });
    taskBtns.adv.addEventListener('click', function () { menu(taskBtns.adv, advItems(), t('wb.sh.task.adv')); });
    /* «متقدم»: everything a developer would look for, out of the tester's way but never removed */
    function advItems() {
      var go = function (id) { return function () { shell.run(id); }; };
      return [{ id: 'search', label: t('wb.sh.act.search'), run: go('view.search') }, { id: 'ext', label: t('wb.sh.act.ext'), run: go('view.extensions') },
        { id: 'conn', label: t('wb.sh.act.conn'), run: go('view.connections') }, { id: 'about', label: t('wb.sh.act.about'), run: go('view.about') }, { sep: true },
        { id: 'terminal', label: t('wb.sh.adv.term'), run: function () { shell.setAdvanced(true); shell.showPanel('terminal'); shell.focus('terminal'); } },
        { id: 'shortcuts', label: t('wb.sh.cmd.shortcuts'), run: go('help.shortcuts') }, { sep: true },
        { id: 'full', label: t('wb.sh.adv.full'), run: function () { shell.setAdvanced(true); } }];
    }
    function gearItems() {
      return [{ id: 'palette', label: t('wb.sh.cmd.palette'), keys: 'Ctrl+Shift+P', run: function () { shell.run('palette.commands'); } },
        { id: 'quickopen', label: t('wb.sh.cmd.quickopen'), keys: 'Ctrl+P', run: function () { shell.run('palette.files'); } },
        { id: 'shortcuts', label: t('wb.sh.cmd.shortcuts'), keys: 'Shift+F1', run: function () { shell.run('help.shortcuts'); } }, { sep: true },
        { id: 'ext', label: t('wb.sh.act.ext'), run: function () { shell.run('view.extensions'); } }, { id: 'conn', label: t('wb.sh.act.conn'), run: function () { shell.run('view.connections'); } },
        { id: 'about', label: t('wb.sh.act.about'), run: function () { shell.run('view.about'); } }, { sep: true },
        { id: 'simple', label: t('wb.sh.adv.simple'), run: function () { shell.setAdvanced(false); } }];
    }

    /* ---- commands: one table = the keys, the palette, the shortcut sheet */
    shell.addCommands = function (list) {
      list.forEach(function (c) {
        c.keysList = [].concat(c.keys || []); cmds.push(c);
        c.keysList.forEach(function (k) { keymap.push({ k: parseKey(k), c: c }); });
      });
    };
    shell.commands = function () { return cmds.slice(); };
    shell.run = function (id, arg) { var c = cmds.filter(function (x) { return x.id === id; })[0]; if (!c) return false; if (c.when && !c.when()) return false; c.run(arg); return true; };
    shell.label = function (c) { return typeof c.label === 'function' ? c.label() : t(c.label); };
    shell.pretty = pretty;
    function onKey(e) {
      if (e.isComposing || !e.code || el.hidden || N.router.current().tab !== 'workbench') return;
      if (document.querySelector('dialog[open]')) return;
      for (var i = 0; i < keymap.length; i++) {
        var m = keymap[i]; if (!matchKey(m.k, e)) continue;
        if (m.c.when && !m.c.when()) continue;
        e.preventDefault(); e.stopPropagation(); m.c.run(); return;
      }
    }
    document.addEventListener('keydown', onKey, true);

    /* ---- status bar updates */
    shell.status = {
      cursor: function (d) { sPos.textContent = d && d.line ? t('wb.sh.status.pos', { line: d.line, col: d.col }) : ''; sLang.textContent = d && d.lang ? d.lang : ''; sEol.textContent = d && d.eol ? d.eol : ''; sEnc.hidden = !(d && d.line); },
      run: function (name) { panelWhat.textContent = name || ''; },
      folder: function (name) { sFolder.textContent = name ? ':folder: ' + name : ':folder: ' + t('wb.sh.status.nofolder'); sFolder.title = t('wb.sh.act.explorer'); },
      branch: function (b) { sBranch.hidden = !b; sBranch.textContent = b ? '⎇ ' + b : ''; sBranch.title = t('wb.sh.status.branch'); },
      problems: function (e, w) { sProb.textContent = ':blocked: ' + e + '  :warn: ' + w; sProb.setAttribute('aria-label', t('wb.sh.prob.sum', { e: e, w: w })); panelTabEls.problems.querySelector('.wb-panel__n').textContent = e + w ? String(e + w) : ''; }
    };
    shell.status.cursor(null); shell.status.folder(''); shell.status.problems(0, 0);

    /* ---- output log + problems list */
    var outN = 0;
    shell.log = function (msg, kind) {
      var near = outEl.scrollHeight - outEl.scrollTop - outEl.clientHeight < 40, d = new Date(), pad = function (n) { return (n < 10 ? '0' : '') + n; };
      outEl.appendChild(h('div', { class: 'wb-out__l' + (kind === 'error' ? ' wb-out__l--err' : ''), dir: 'auto' }, h('span', { class: 'wb-out__t num', text: pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) }), ' ', msg));
      if (++outN > 400) { outEl.removeChild(outEl.firstChild); outN--; } if (near) outEl.scrollTop = outEl.scrollHeight;
    };
    shell.setProblems = function (list, open) {
      N.dom.clear(probEl);
      var e = 0, w = 0;
      if (!list.length) probEl.appendChild(h('p', { class: 'muted wb-prob__none', text: t('wb.sh.prob.none') }));
      list.forEach(function (p) {
        if (p.sev >= 8) e++; else if (p.sev >= 4) w++;
        probEl.appendChild(h('button', { type: 'button', class: 'wb-prob__i', attrs: { role: 'listitem' }, on: { click: function () { open(p); } } },
          h('span', { class: 'wb-prob__s', attrs: { 'aria-hidden': 'true' }, text: p.sev >= 8 ? ':blocked:' : p.sev >= 4 ? ':warn:' : ':info:' }), h('span', { class: 'wb-prob__m', dir: 'auto', text: p.message }), h('span', { class: 'wb-prob__f num', dir: 'ltr', text: p.rel + ':' + p.line })));
      });
      shell.status.problems(e, w);
    };

    shell.focus = function (where) {
      var q = { editor: '.wb-ed__box .inputarea, .wb-ed__empty', explorer: '.wb-tree__row[tabindex="0"], .wb-tree__row', search: '.wb-search__q', terminal: '.wb-term__input', chat: '.wb-chat__input' }[where];
      var n = q && el.querySelector(q); if (n && n.focus) n.focus(); return !!n;
    };
    shell.redraw = function () { apply(); [['panel', 'wb.sh.panel.terminal']].forEach(function () {}); };
    shell.menu = menu; shell.closeMenu = closeMenu; shell.hosts = hosts; shell.el = el;
    shell.size = shell.size; shell.fixPanel = function () { if (P.panel > el.clientHeight - 200 && el.clientHeight > 300) shell.size('panel', el.clientHeight - 220); };
    apply();
    N.i18n.onChange(function () { titles(); shell.status.cursor(null); apply(); });
    return shell;
  }

  N.wbShell = { create: create, fuzzy: fuzzy, pretty: pretty, menu: menu, closeMenu: closeMenu };

  /* subsequence match: score or -1. Word starts and runs of letters score higher; shorter text wins a tie. */
  function fuzzy(q, s) {
    q = String(q || '').toLowerCase().replace(/\s+/g, ''); s = String(s || '').toLowerCase(); if (!q) return 0;
    var i = 0, last = -2, score = 0;
    for (var j = 0; j < s.length && i < q.length; j++) {
      if (s.charAt(j) === q.charAt(i)) { score += 1 + (last === j - 1 ? 2 : 0) + (j === 0 || /[\/\\._\- ]/.test(s.charAt(j - 1)) ? 3 : 0); last = j; i++; }
    }
    return i === q.length ? score - s.length * 0.01 : -1;
  }
})(window.NJQA);
