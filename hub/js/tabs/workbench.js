/* Workbench «منضدة العمل»: Claude inside NJ-QA (docs/2.0/04-WORKBENCH.md). Two faces of one shell (components/wb-shell.js, 2026-11-18):
   the simple interface (default) for a tester who is not a developer: a task bar in their words («الملفات والنتائج», «شغّل الاختبار», «اسأل Claude»), a start view
   with one clear action, and a run view that starts the ready tests without typing a command; «متقدم» holds the rest. The full interface is laid out like VS Code:
   activity bar · side bar (Explorer, Search) · editor with tabs · bottom panel (Terminal, Output, Problems) · the chat in a secondary side bar · status bar.
   Extensions, Connections and About open as pages in the editor area (activity bar icons, or the palette).
   The name on screen is «Claude» / "NJ-QA, powered by Claude". Everything runs through the bridge; without it the tab says so and nothing else. */
(function (N) {
  'use strict';
  var h = N.dom.h, t = function (k, p) { return N.t(k, p); };
  var root = null, shell = null, chat = null, files = null, term = null, ext = null, search = null, palette = null, bridgeEl = null, noBridge = null, started = false;
  var homeEl = null, runEl = null, runSeq = 0;
  var B = function (cls, key, fn) { return h('button', { type: 'button', class: cls, text: t(key), on: { click: fn } }); };

  /* ---- the start view (the empty main area of the simple interface): one clear action, then what else can be done here */
  // No «open NJ-QA results» button (2026-11-18): the bridge never adds the NJ-QA data folder or anything inside it (credentials live
  // there; security F-09/F-10), so that button could only fail with «طلب غير صالح». The one action is: pick your work folder.
  function openData() {}
  function home() {
    var has = N.wb.folders.length > 0, data = false;
    var row = function (k, d, fn) { return h('li', null, h('button', { type: 'button', class: 'wb-home__row', data: { go: k }, on: { click: fn } }, h('strong', { text: t('wb.sh.task.' + k) }), h('span', { text: t(d) }))); };
    N.dom.clear(homeEl);
    homeEl.appendChild(h('h2', { class: 'wb-home__h', text: t(has ? 'wb.sh.home.h1' : 'wb.sh.home.h0') }));
    homeEl.appendChild(h('p', { class: 'wb-home__p', text: t(has ? 'wb.sh.home.p1' : 'wb.sh.home.p0') }));
    if (!has) homeEl.appendChild(h('div', { class: 'wb-home__acts' }, [data ? B('btn btn--primary wb-home__data', 'wb.sh.home.data', openData) : null, B('btn wb-home__pick' + (data ? '' : ' btn--primary'), 'wb.sh.home.pick', files.addFolder)].filter(Boolean)));
    homeEl.appendChild(h('ul', { class: 'wb-home__list' }, (has ? [row('run', 'wb.sh.home.run', function () { shell.setView('run'); })] : []).concat(row('ask', 'wb.sh.home.ask', function () { shell.run('chat.focus'); }))));
  }

  /* ---- the run view «شغّل الاختبار»: the ready tests of the added folders, each started by one button; the result shows in the panel under it.
     ponytail: a test is told by its file name (Playwright *.spec / *.e2e, or a .cmd / .bat / .ps1 launcher) and a name with ( ) [ ] reaches Playwright as a pattern; add a manifest when NJ-QA writes one. */
  var RUNNABLE = /(\.(spec|e2e)\.(ts|js|mjs)|\.(cmd|bat|ps1))$/i;
  function runCmd(rel) {
    var q = function (x) { return "'" + x.replace(/'/g, "''") + "'"; };
    if (/\.(cmd|bat|ps1)$/i.test(rel)) { var w = '.\\' + rel.replace(/\//g, '\\'); return { ps: '& ' + q(w), cmd: '"' + w + '"' }; }
    return { ps: 'npx playwright test ' + q(rel), cmd: 'npx playwright test "' + rel + '"' };
  }
  function runOne(f) {
    var fo = N.wb.folders.filter(function (x) { return x.id === f.folder; })[0], name = f.rel.split('/').pop();
    shell.showPanel('terminal'); shell.status.run(name);
    term.run(runCmd(f.rel), fo ? fo.path : '', name).catch(function () {});
  }
  function drawRun() {
    var my = ++runSeq, body = h('div', { class: 'wb-run__body', attrs: { 'aria-live': 'polite' } });
    N.dom.clear(runEl);
    runEl.appendChild(h('header', { class: 'wb-run__head' }, h('div', { class: 'wb-run__t' }, h('h2', { class: 'wb-home__h', text: t('wb.sh.task.run') }), h('p', { class: 'wb-home__p', text: t('wb.sh.run.p') })), B('btn wb-run__refresh', 'wb.sh.run.refresh', drawRun)));
    runEl.appendChild(body);
    var say = function (key, btn) { N.dom.clear(body); body.appendChild(h('p', { class: 'wb-run__note', text: t(key) })); if (btn) body.appendChild(btn); };
    if (!N.wb.folders.length) { say('wb.sh.run.nofolder', B('btn btn--primary wb-run__pick', 'wb.sh.home.pick', files.addFolder)); return; }
    say('wb.sh.run.loading');
    files.files().then(function (list) {
      if (my !== runSeq) return;
      var runs = list.filter(function (f) { return RUNNABLE.test(f.rel); });
      if (!runs.length) { say('wb.sh.run.none', B('btn btn--primary wb-run__ask', 'wb.sh.task.ask', function () { shell.run('chat.focus'); })); return; }
      N.dom.clear(body);
      body.appendChild(h('ul', { class: 'wb-run__list' }, runs.map(function (f) {
        var parts = f.rel.split('/'), name = parts.pop();
        return h('li', { class: 'wb-run__i' }, h('div', { class: 'wb-run__n' }, h('strong', { dir: 'auto', text: name }), h('span', { class: 'muted', dir: 'auto', text: [f.name].concat(parts).join(' › ') })),
          h('button', { type: 'button', class: 'btn wb-run__go', attrs: { 'aria-label': t('wb.sh.run.aria', { name: name }) }, on: { click: function () { runOne(f); } } }, N.dom.icon('wb-play', 20), h('span', { text: t('wb.sh.run.go') })));
      })));
    }, function () { if (my === runSeq) say('wb.sh.run.none'); });
  }


  function view() { var p = shell ? shell.page() : 'editor'; return p === 'editor' ? 'work' : p; }
  function bridgeState() {
    var s = N.bridge.state(), k = s === 'up' ? 'up' : s === 'down' ? 'down' : 'connecting';
    bridgeEl.setAttribute('data-state', k); bridgeEl.textContent = t('wb.bridge.' + k);
    noBridge.hidden = k !== 'down'; shell.el.hidden = s !== 'up'; fit();
  }
  /* the shell fills what is left of the window between the page head and the hub's sticky footer, so its last row is never under the footer */
  function fit() {
    if (!shell || shell.el.hidden || !root.offsetParent) return;
    var foot = document.getElementById('footer'), top = shell.el.getBoundingClientRect().top + window.scrollY;
    shell.el.style.blockSize = Math.max(480, window.innerHeight - top - (foot ? foot.offsetHeight : 0) - 24) + 'px';   /* 24 = the page's bottom padding: the page itself never scrolls */
  }
  function loadPage() {
    var p = shell.page();
    if (!N.bridge.up()) return;
    if (p === 'ext' || p === 'conn') ext.load(p, false); else if (p === 'about') ext.load('about');
  }
  function setView(v) { if (v === 'work' || v === 'editor') shell.setSide('explorer'); else if (v === 'run') shell.setView('run'); else shell.setPage(v); bridgeState(); loadPage(); }
  function git() {
    var f = N.wb.folders[0]; if (!f || !f.exists) { shell.status.branch(''); return; }
    N.bridge.call('wb.fs.read', { folder: f.id, rel: '.git/HEAD' }).then(function (r) { var m = /^ref:\s*refs\/heads\/(.+?)\s*$/m.exec(r.text); shell.status.branch(m ? m[1] : /^[0-9a-f]{7,}/.test(r.text) ? r.text.slice(0, 7) : ''); }, function () { shell.status.branch(''); });
  }
  function folders() { var f = N.wb.folders[0]; shell.status.folder(f ? f.name : ''); git(); home(); if (shell.view() === 'run') drawRun(); }
  function start() {
    if (started || !N.bridge.up()) return;
    started = true;
    N.wb.loadFolders().then(function () { term.load(); return chat.load(); }).catch(function () { started = false; });
  }

  function commands() {
    var P = function (k) { return shell.state()[k]; };
    shell.addCommands([
      { id: 'view.explorer', label: 'wb.sh.cmd.explorer', keys: ['Ctrl+Shift+KeyE'], run: function () { shell.setSide('explorer'); if (!files.focusTree()) shell.focus('explorer'); } },
      { id: 'view.run', label: 'wb.sh.task.run', run: function () { shell.setView('run'); } },
      { id: 'layout.mode', label: function () { return t(shell.advanced() ? 'wb.sh.adv.simple' : 'wb.sh.adv.full'); }, run: function () { shell.setAdvanced(!shell.advanced()); } },
      { id: 'view.search', label: 'wb.sh.cmd.search', keys: ['Ctrl+Shift+KeyF'], run: function () { shell.setSide('search'); search.focus(); } },
      { id: 'view.extensions', label: 'wb.sh.cmd.ext', keys: ['Ctrl+Shift+KeyX'], run: function () { setView('ext'); } },
      { id: 'view.connections', label: 'wb.sh.cmd.conn', run: function () { setView('conn'); } },
      { id: 'view.about', label: 'wb.sh.cmd.about', run: function () { setView('about'); } },
      { id: 'layout.side', label: 'wb.sh.cmd.side', keys: ['Ctrl+KeyB'], run: function () { shell.toggle('side'); } },
      { id: 'layout.secondary', label: 'wb.sh.cmd.secondary', keys: ['Ctrl+Alt+KeyB'], run: function () { if (shell.toggle('sec')) shell.focus('chat'); } },
      { id: 'layout.panel', label: 'wb.sh.cmd.panel', keys: ['Ctrl+Backquote'], run: function () {
        if (P('panel') && P('page') === 'editor' && P('panelTab') === 'terminal') shell.toggle('panel', false); else { shell.showPanel('terminal'); term.focus(); }
      } },
      { id: 'layout.reset', label: 'wb.sh.cmd.reset', run: function () { ['side', 'sec', 'panel'].forEach(function (k) { shell.size(k, { side: 288, sec: 420, panel: 260 }[k]); }); shell.toggle('side', true); shell.toggle('sec', true); shell.toggle('panel', true); } },
      { id: 'panel.output', label: 'wb.sh.cmd.output', run: function () { shell.showPanel('output'); } },
      { id: 'panel.problems', label: 'wb.sh.cmd.problems', keys: ['Ctrl+Shift+KeyM'], run: function () { shell.showPanel('problems'); } },
      { id: 'term.new', label: 'wb.sh.cmd.termnew', keys: ['Ctrl+Shift+Backquote'], run: function () { shell.showPanel('terminal'); term.newTab(); } },
      { id: 'term.clear', label: 'wb.sh.cmd.termclear', run: function () { shell.showPanel('terminal'); term.clear(); } },
      { id: 'chat.focus', label: 'wb.sh.cmd.chatfocus', keys: ['Ctrl+Escape'], run: function () { shell.toggle('sec', true); shell.focus('chat'); } },
      { id: 'chat.new', label: 'wb.sh.cmd.chatnew', run: function () { shell.toggle('sec', true); if (N.wb.newChat) N.wb.newChat(); } },
      { id: 'file.save', label: 'wb.sh.cmd.save', keys: ['Ctrl+KeyS'], run: function () { shell.setPage('editor'); files.save(); } },
      { id: 'file.close', label: 'wb.sh.cmd.close', keys: ['Ctrl+KeyW', 'Alt+KeyW'], run: function () { files.closeActive(); } },
      { id: 'file.next', label: 'wb.sh.cmd.next', keys: ['Ctrl+Tab', 'Alt+PageDown'], run: function () { shell.setPage('editor'); files.step(1); } },
      { id: 'file.prev', label: 'wb.sh.cmd.prev', keys: ['Ctrl+Shift+Tab', 'Alt+PageUp'], run: function () { shell.setPage('editor'); files.step(-1); } },
      { id: 'file.new', label: 'wb.sh.cmd.newfile', run: function () { shell.setSide('explorer'); files.newItem('file'); } },
      { id: 'folder.new', label: 'wb.sh.cmd.newdir', run: function () { shell.setSide('explorer'); files.newItem('dir'); } },
      { id: 'folder.add', label: 'wb.sh.cmd.addfolder', run: function () { files.addFolder(); } },
      { id: 'explorer.rename', label: 'wb.sh.cmd.rename', run: function () { files.rename(); } },
      { id: 'explorer.delete', label: 'wb.sh.cmd.delete', run: function () { files.remove(); } },
      { id: 'explorer.refresh', label: 'wb.sh.cmd.refresh', run: function () { shell.setSide('explorer'); files.refresh(); } },
      { id: 'explorer.collapse', label: 'wb.sh.cmd.collapse', run: function () { shell.setSide('explorer'); files.collapse(); } },
      { id: 'focus.editor', label: 'wb.sh.cmd.focused', run: function () { shell.setPage('editor'); files.focusEditor() || shell.focus('editor'); } }
    ]);
  }

  function mount(panel) {
    root = h('div', { class: 'page wb' });
    bridgeEl = h('span', { class: 'wb-bridge', attrs: { role: 'status' } });
    root.appendChild(h('header', { class: 'wb-head' }, h('div', { class: 'wb-head__t' }, h('h1', { class: 'wb-head__h', data: { i18n: 'wb.title' }, text: t('wb.title') }), h('p', { class: 'muted wb-head__s', data: { i18n: 'wb.sub' }, text: t('wb.sub') })), bridgeEl));
    noBridge = h('p', { class: 'wb-note wb-note--warn wb-nobridge', hidden: true, data: { i18n: 'wb.nobridge' }, text: t('wb.nobridge') });
    root.appendChild(noBridge);
    shell = N.wbShell.create();
    root.appendChild(shell.el);
    panel.appendChild(root);

    chat = N.wbChat.create(shell.hosts.chat);
    files = N.wbFiles.create(shell.hosts.explorer, shell.hosts.editor);
    search = N.wbShell.search(shell.hosts.search, { open: function (f, r, l, c) { shell.setPage('editor'); files.open(f, r, l, c); } });
    term = N.wbTerm.create(shell.hosts.term, { embedded: true });
    ext = N.wbExt.create(shell.hosts.ext, shell.hosts.conn, shell.hosts.about);
    palette = N.wbShell.palette(shell, { files: files.files, open: function (f, r) { shell.setPage('editor'); files.open(f, r); }, recent: files.recent });
    homeEl = h('div', { class: 'wb-home' }); files.empty.appendChild(homeEl); home();
    runEl = h('section', { class: 'wb-run', attrs: { 'aria-label': t('wb.sh.task.run'), 'data-i18n-aria': 'wb.sh.task.run' } }); shell.hosts.run.appendChild(runEl);
    shell.on('view', function (v) { if (v === 'run') drawRun(); });
    N.wb.on('open', function () { if (shell.view() !== 'files') shell.setView('files'); });
    commands();
    N.wb.tabApi = { files: files, chat: chat, term: term, ext: ext, shell: shell, palette: palette, search: search, setView: setView, view: view };

    shell.on('page', loadPage);
    N.wb.on('editor', function (d) { shell.status.cursor(d); });
    N.wb.on('problems', function (l) { shell.setProblems(l, files.problemOpen); });
    N.wb.on('log', function (l) { shell.log(l.msg, l.kind); });
    N.wb.on('folders', folders);
    shell.setProblems([], files.problemOpen);
    N.bridge.onState(function () { bridgeState(); start(); if (N.bridge.up()) loadPage(); });
    N.bridge.on('wb', function (ev) { if (ev && ev.op === 'changed' && N.router.current().tab === 'workbench') { if (ev.what === 'ext' && shell.page() === 'ext') ext.load('ext', false); if (ev.what === 'conn' && shell.page() === 'conn') ext.load('conn', false); } });
    N.i18n.onChange(function () { N.i18n.apply(root); bridgeState(); chat.redraw(); files.redraw(); term.redraw(); ext.redraw(); folders(); });   /* folders() redraws the start view and the run view too */
    window.addEventListener('resize', fit);
    bridgeState();
  }
  function show() { bridgeState(); if (N.bridge.up()) { start(); loadPage(); git(); shell.fixPanel(); } }

  N.tabs.register('workbench', { mount: mount, show: show, hide: function () { if (shell) { shell.closeMenu(); if (palette) palette.close(); } } });
})(window.NJQA);
