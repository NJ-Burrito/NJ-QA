/* Workbench explorer + editor: the folders you added, their files, and Monaco (MIT, vendored in hub/vendor/monaco, no network) with tabs,
   save, and a diff view of what Claude changed. Every read and write goes through the bridge, which refuses anything outside an added folder.
   Explorer (shell builder, 2026-11-12): a keyboard tree (arrows, F2 rename, Delete to the Recycle Bin, Shift+F10 / right-click menu), new file / folder,
   rename, delete, reveal in Windows Explorer, copy path. Editor: tabs with a dirty dot, middle-click close, an «unsaved changes» question, cursor / language
   for the status bar, Problems from Monaco's markers, open at a line.
     N.wbFiles.create(explorerHost, editorHost)  -> { redraw, open(folder, rel, line, col), closeActive(), step(dir), save(), newItem(kind), refresh(), collapse(),
                                                      files(), recent(), openTabs(), loadMonaco, focusTree() }
     N.wb events it emits: 'editor' {line,col,lang,eol} | null · 'problems' [{sev,message,folder,rel,line,col}] · 'log' {msg, kind} · 'tabs' n */
(function (N) {
  'use strict';
  var h = N.dom.h, t = function (k, p) { return N.t(k, p); };
  var monaco = null, monacoP = null;
  var rtl = function () { return document.documentElement.dir === 'rtl'; };

  function loadMonaco() {
    if (monaco) return Promise.resolve(monaco);
    if (monacoP) return monacoP;
    monacoP = new Promise(function (res, rej) {
      /* no web workers under file://: Monaco falls back to the main thread (one console warning, no error) */
      window.MonacoEnvironment = { getWorker: function () { throw new Error('workers are not available from file://'); } };
      var s = document.createElement('script'); s.src = 'vendor/monaco/vs/loader.js';
      s.onerror = function () { monacoP = null; rej(new Error('vendor/monaco/vs/loader.js did not load')); };
      s.onload = function () {
        window.require.config({ paths: { vs: 'vendor/monaco/vs' } });
        window.require(['vs/editor/editor.main'], function () {
          monaco = window.monaco;
          res(monaco);
        }, function (e) { monacoP = null; rej(e instanceof Error ? e : new Error(String(e && e.message || e))); });
      };
      document.head.appendChild(s);
    });
    return monacoP;
  }
  /* the editor on the house ground (the deepest step of the ladder), with Monaco's own syntax colours */
  function theme(m) {
    var dark = N.effTheme && N.effTheme() === 'dark', g = getComputedStyle(document.documentElement).getPropertyValue(dark ? '--sunken' : '--overlay').trim();
    m.editor.defineTheme('njqa', { base: dark ? 'vs-dark' : 'vs', inherit: true, rules: [], colors: { 'editor.background': g, 'editorGutter.background': g } });
    return 'njqa';
  }
  function log(msg, kind) { N.wb.emit('log', { msg: msg, kind: kind || '' }); }

  function create(exHost, edHost) {
    var open = {}, dirs = {}, dirMeta = {}, nodes = {};   /* open: tree keys that are expanded; dirs: key -> listing; nodes: key -> {folder, rel, kind} of what is drawn */
    var selKey = '', focusKey = '';
    var tabs = [], active = -1, diffOn = false, editor = null, diffEditor = null, mru = [];

    /* ============================================================ explorer */
    var treeEl = h('div', { class: 'wb-tree', attrs: { role: 'tree', 'aria-label': t('wb.files.aria'), 'data-i18n-aria': 'wb.files.aria' } });
    function tool(cls, icon, key, fn) {
      return h('button', { type: 'button', class: 'wb-files__tool ' + cls, attrs: { 'aria-label': t(key), 'data-i18n-aria': key, title: t(key) }, on: { click: fn } }, N.dom.icon(icon, 20));
    }
    var addBtn = h('button', { type: 'button', class: 'btn wb-files__add', data: { i18n: 'wb.files.add' }, text: t('wb.files.add'), on: { click: addFolder } });
    function addFolder() {
      N.ui.picker.open('folder').then(function (last) { if (last && last.outcome === 'chosen') N.wb.call('wb.folders.add', { path: last.path }).then(function () { return N.wb.loadFolders(); }).catch(function () {}); }, function () {});
    }
    var toolsEl = h('div', { class: 'wb-files__tools', attrs: { role: 'toolbar', 'aria-label': t('wb.sh.fs.tools'), 'data-i18n-aria': 'wb.sh.fs.tools' } },
      tool('wb-files__newfile', 'wb-newfile', 'wb.sh.fs.newfile', function () { newItem('file'); }), tool('wb-files__newdir', 'wb-newdir', 'wb.sh.fs.newdir', function () { newItem('dir'); }),
      tool('wb-files__refresh', 'reload', 'wb.sh.fs.refresh', function () { refreshAll(); }), tool('wb-files__collapse', 'wb-collapse', 'wb.sh.fs.collapse', function () { collapse(); }));
    exHost.appendChild(h('aside', { class: 'wb-files', attrs: { 'aria-label': t('wb.files.aria'), 'data-i18n-aria': 'wb.files.aria' } },
      h('header', { class: 'wb-files__head' }, h('h3', { class: 'wb-files__title', data: { i18n: 'wb.files.title' }, text: t('wb.files.title') }), toolsEl, addBtn), treeEl));

    function list(folder, rel) {
      var key = folder + '/' + rel; dirMeta[key] = { folder: folder, rel: rel };
      return N.bridge.call('wb.fs.list', { folder: folder, rel: rel }).then(function (r) { dirs[key] = r; return r; }, function (e) { dirs[key] = { error: N.bridge.errText(e), entries: [] }; return dirs[key]; });
    }
    function row(depth, kind, label, o) {
      var ico = kind === 'file' ? ':doc:' : kind === 'root' ? ':archive:' : (o.open ? ':folder:' : ':folder:');
      var b = h('button', { type: 'button', class: 'wb-tree__row wb-tree__row--' + kind, style: { '--d': depth }, attrs: { role: 'treeitem', 'aria-level': String(depth + 1), tabindex: '-1', 'aria-selected': selKey === o.key ? 'true' : 'false', title: o.title || '' }, data: { key: o.key, kind: kind } },
        h('span', { class: 'wb-tree__ic', attrs: { 'aria-hidden': 'true' }, text: ico }), h('span', { class: 'wb-tree__name', dir: 'auto', text: label }));
      if (kind !== 'file') b.setAttribute('aria-expanded', o.open ? 'true' : 'false');
      if (kind === 'file') b.setAttribute('data-path', o.key);
      nodes[o.key] = { folder: o.folder, rel: o.rel, kind: kind, key: o.key };
      b.addEventListener('click', function () { selKey = o.key; focusKey = o.key; if (kind === 'file') { openFile(o.folder, o.rel); } else toggle(o); });
      return b;
    }
    function toggle(o) {
      open[o.key] = !o.open;
      drawTree(); if (open[o.key]) list(o.folder, o.rel).then(drawTree);   /* a folder that was collapsed missed the refreshes: read it again on opening */
    }
    function drawDir(parent, folder, rel, depth) {
      var key = folder + '/' + rel, d = dirs[key];
      if (!d) { list(folder, rel).then(drawTree); return; }
      if (d.error) { parent.appendChild(h('p', { class: 'muted wb-tree__msg', style: { '--d': depth }, text: d.error })); return; }
      if (!d.entries.length) parent.appendChild(h('p', { class: 'muted wb-tree__msg', style: { '--d': depth }, text: t('wb.files.empty') }));
      d.entries.forEach(function (e) {
        var r = rel ? rel + '/' + e.name : e.name, k = folder + '/' + r;
        if (e.dir) {
          parent.appendChild(row(depth, 'dir', e.name, { key: k, folder: folder, rel: r, open: !!open[k] }));
          if (open[k]) drawDir(parent, folder, r, depth + 1);
        } else parent.appendChild(row(depth, 'file', e.name, { key: k, folder: folder, rel: r }));
      });
    }
    function rowsAll() { return [].slice.call(treeEl.querySelectorAll('.wb-tree__row')); }
    function rove() {
      var rows = rowsAll(); if (!rows.length) return null;
      var f = rows.filter(function (r) { return r.getAttribute('data-key') === focusKey; })[0] || rows.filter(function (r) { return r.getAttribute('aria-selected') === 'true'; })[0] || rows[0];
      rows.forEach(function (r) { r.tabIndex = r === f ? 0 : -1; }); return f;
    }
    function drawTree() {
      var had = treeEl.contains(document.activeElement), keep = treeEl.scrollTop;
      N.dom.clear(treeEl); nodes = {};
      if (!N.wb.folders.length) { treeEl.appendChild(h('p', { class: 'muted wb-files__none', text: t('wb.files.none') })); return; }
      N.wb.folders.forEach(function (f) {
        var k = f.id + '/', isOpen = open[k] !== false;
        var rootRow = row(0, 'root', f.name, { key: k, folder: f.id, rel: '', open: isOpen, title: f.path });
        var head = h('div', { class: 'wb-tree__folder' }, rootRow,
          h('button', { type: 'button', class: 'wb-files__forget', attrs: { 'aria-label': t('wb.files.forget'), title: t('wb.files.forget') }, on: { click: function () { N.wb.call('wb.folders.remove', { id: f.id }).then(function () { return N.wb.loadFolders(); }).catch(function () {}); } } }, ':close:'));
        treeEl.appendChild(head);
        if (!f.exists) treeEl.appendChild(h('p', { class: 'muted wb-tree__msg', text: ':warn: ' + t('wb.files.missing') }));
        else if (isOpen) drawDir(treeEl, f.id, '', 1);
      });
      var f0 = rove(); treeEl.scrollTop = keep; if (had && f0) f0.focus({ preventScroll: true });
    }
    function refreshAll() {
      var jobs = [];
      N.wb.folders.forEach(function (f) { if (f.exists && open[f.id + '/'] !== false) jobs.push(list(f.id, '')); });
      Object.keys(open).forEach(function (k) { if (open[k] && dirMeta[k]) jobs.push(list(dirMeta[k].folder, dirMeta[k].rel)); });
      return Promise.all(jobs).then(drawTree, drawTree);
    }
    function collapse() { Object.keys(open).forEach(function (k) { open[k] = false; }); N.wb.folders.forEach(function (f) { open[f.id + '/'] = true; }); drawTree(); }
    N.wb.on('folders', function () { dirs = {}; dirMeta = {}; drawTree(); });
    N.wb.on('event', function (ev) { if (ev && ev.op === 'saved') refreshAll(); });

    /* ---- reveal the open file in the tree */
    /* list the folder root and every parent folder of rel, in order (a listing never rejects) */
    function listPath(folder, rel) {
      var acc = '', chain = [list.bind(null, folder, '')];
      rel.split('/').slice(0, -1).forEach(function (p) { acc = acc ? acc + '/' + p : p; var a = acc; chain.push(function () { return list(folder, a); }); });
      return chain.reduce(function (pr, fn) { return pr.then(function () { return fn(); }); }, Promise.resolve());
    }
    function reveal(folder, rel) {
      var acc = '';
      open[folder + '/'] = true;
      rel.split('/').slice(0, -1).forEach(function (p) { acc = acc ? acc + '/' + p : p; open[folder + '/' + acc] = true; });
      selKey = folder + '/' + rel; focusKey = selKey;
      drawTree();   /* what is already listed shows the new selection at once, in step with the tab (no stale selection while the listings come back) */
      listPath(folder, rel).then(function () { drawTree(); var r = treeEl.querySelector('.wb-tree__row[data-key="' + selKey.replace(/["\\]/g, '\\$&') + '"]'); if (r && r.scrollIntoView) r.scrollIntoView({ block: 'nearest' }); });
    }

    /* ---- keyboard on the tree */
    treeEl.addEventListener('focusin', function (e) { var r = e.target.closest && e.target.closest('.wb-tree__row'); if (r) { focusKey = r.getAttribute('data-key'); rowsAll().forEach(function (x) { x.tabIndex = x === r ? 0 : -1; }); } });
    function rowKey(el) { var r = el && el.closest && el.closest('.wb-tree__row'); return r ? r.getAttribute('data-key') : ''; }
    treeEl.addEventListener('keydown', function (e) {
      var r = e.target.closest && e.target.closest('.wb-tree__row'); if (!r) return;
      var rows = rowsAll(), i = rows.indexOf(r), nd = nodes[r.getAttribute('data-key')], fwd = rtl() ? 'ArrowLeft' : 'ArrowRight', back = rtl() ? 'ArrowRight' : 'ArrowLeft';
      var go = function (n) { if (rows[n]) rows[n].focus(); e.preventDefault(); };
      if (e.key === 'ArrowDown') go(Math.min(rows.length - 1, i + 1)); else if (e.key === 'ArrowUp') go(Math.max(0, i - 1));
      else if (e.key === 'Home') go(0); else if (e.key === 'End') go(rows.length - 1);
      else if (e.key === fwd) { if (nd.kind !== 'file' && r.getAttribute('aria-expanded') === 'false') { r.click(); e.preventDefault(); } else if (nd.kind !== 'file') go(i + 1); }
      else if (e.key === back) {
        if (nd.kind !== 'file' && r.getAttribute('aria-expanded') === 'true') { r.click(); e.preventDefault(); return; }
        var lv = +r.getAttribute('aria-level'); for (var j = i - 1; j >= 0; j--) if (+rows[j].getAttribute('aria-level') < lv) { go(j); return; }
      } else if (e.key === 'F2') { e.preventDefault(); rename(nd); }
      else if (e.key === 'Delete') { e.preventDefault(); remove(nd); }
      else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) { e.preventDefault(); ctx(nd, r); }
    });
    treeEl.addEventListener('contextmenu', function (e) {
      e.preventDefault(); var r = e.target.closest && e.target.closest('.wb-tree__row'), nd = r && nodes[r.getAttribute('data-key')];
      if (nd) { selKey = nd.key; focusKey = nd.key; rowsAll().forEach(function (x) { x.setAttribute('aria-selected', x === r ? 'true' : 'false'); }); }
      ctx(nd || null, { x: e.clientX, y: e.clientY });
    });

    /* ---- what a row can do */
    function absOf(f, rel) { return f.path.replace(/[\\/]+$/, '') + (rel ? '\\' + rel.replace(/\//g, '\\') : ''); }
    function folderById(id) { return N.wb.folders.filter(function (f) { return f.id === id; })[0]; }
    function targetDir(nd) {
      if (!nd && selKey && nodes[selKey]) nd = nodes[selKey];
      if (nd) return { folder: nd.folder, rel: nd.kind === 'file' ? (nd.rel.indexOf('/') > 0 ? nd.rel.slice(0, nd.rel.lastIndexOf('/')) : '') : nd.rel };
      return N.wb.folders[0] ? { folder: N.wb.folders[0].id, rel: '' } : null;
    }
    function newItem(kind, nd) {
      var d = targetDir(nd); if (!d) { addFolder(); return; }
      N.ui.askName(t(kind === 'dir' ? 'wb.sh.fs.newdir' : 'wb.sh.fs.newfile'), '', function (name) {
        var rel = d.rel ? d.rel + '/' + name : name;
        N.wb.call('wb.fs.create', { folder: d.folder, rel: rel, dir: kind === 'dir' }).then(function () {
          log(t(kind === 'dir' ? 'wb.sh.log.newdir' : 'wb.sh.log.newfile', { name: rel }));
          reveal(d.folder, kind === 'dir' ? rel + '/x' : rel); if (kind === 'file') openFile(d.folder, rel);
        }).catch(function () {});
      });
    }
    function affected(nd) { return tabs.filter(function (tb) { return tb.folder === nd.folder && (tb.rel === nd.rel || tb.rel.indexOf(nd.rel + '/') === 0); }); }
    function rename(nd) {
      if (!nd || nd.kind === 'root') return;
      var old = nd.rel.split('/').pop(), parent = nd.rel.indexOf('/') > 0 ? nd.rel.slice(0, nd.rel.lastIndexOf('/')) : '';
      if (affected(nd).some(function (tb) { return tb.dirty; })) { N.toast('wb.err', { kind: 'error', params: { msg: t('wb.sh.fs.dirtyfirst') } }); return; }
      N.ui.askName(t('wb.sh.fs.rename'), old, function (name) {
        if (name === old) return;
        var to = parent ? parent + '/' + name : name, was = affected(nd).map(function (tb) { return { rel: tb.rel, act: cur() === tb }; });
        N.wb.call('wb.fs.rename', { folder: nd.folder, rel: nd.rel, to: to }).then(function () {
          affected(nd).slice().forEach(function (tb) { dropTab(tb); });
          Object.keys(open).forEach(function (k) { var o = nd.folder + '/' + nd.rel; if (k === o || k.indexOf(o + '/') === 0) { var nk = nd.folder + '/' + to + k.slice(o.length); open[nk] = open[k]; delete open[k]; } });
          dirs = {}; log(t('wb.sh.log.rename', { from: nd.rel, to: to }));
          was.forEach(function (w) { openFile(nd.folder, to + w.rel.slice(nd.rel.length)); });
          reveal(nd.folder, nd.kind === 'dir' ? to + '/x' : to);
        }).catch(function () {});
      });
    }
    function remove(nd) {
      if (!nd || nd.kind === 'root') return;
      var name = nd.rel.split('/').pop(), dirty = affected(nd).some(function (tb) { return tb.dirty; });
      N.ui.confirmDelete(name, t(dirty ? 'wb.sh.fs.delbody.dirty' : 'wb.sh.fs.delbody'), function () {
        N.wb.call('wb.fs.delete', { folder: nd.folder, rel: nd.rel }).then(function () {
          affected(nd).slice().forEach(function (tb) { dropTab(tb); });
          dirs = {}; if (selKey === nd.key) selKey = ''; log(t('wb.sh.log.delete', { name: nd.rel })); refreshAll();
        }).catch(function () {});
      });
    }
    function copy(text) { N.dom.copyText(text).then(function (ok) { N.toast(ok ? 'toast.copied' : 'toast.copyfail', { kind: ok ? 'ok' : 'error' }); }); }
    function ctx(nd, at) {
      var f = nd && folderById(nd.folder), isRoot = !nd || nd.kind === 'root';
      var items = [
        { id: 'newfile', label: t('wb.sh.fs.newfile'), run: function () { newItem('file', nd); } }, { id: 'newdir', label: t('wb.sh.fs.newdir'), run: function () { newItem('dir', nd); } }];
      if (nd) {
        items.push({ sep: true }, { id: 'rename', label: t('wb.sh.fs.rename'), keys: 'F2', disabled: isRoot, run: function () { rename(nd); } }, { id: 'delete', label: t('wb.sh.fs.delete'), keys: 'Delete', danger: true, disabled: isRoot, run: function () { remove(nd); } },
          { sep: true }, { id: 'reveal', label: t('wb.sh.fs.reveal'), run: function () { N.wb.call('wb.fs.reveal', { folder: nd.folder, rel: nd.rel }).catch(function () {}); } },
          { id: 'copypath', label: t('wb.sh.fs.copypath'), run: function () { copy(absOf(f, nd.rel)); } }, { id: 'copyrel', label: t('wb.sh.fs.copyrel'), disabled: isRoot, run: function () { copy(nd.rel); } });
      }
      N.wbShell.menu(at, items, t('wb.sh.fs.menu'));
    }

    /* ============================================================ editor */
    var tabsEl = h('div', { class: 'wb-ed__tabs', attrs: { role: 'tablist', 'aria-label': t('wb.sh.ed.tabs'), 'data-i18n-aria': 'wb.sh.ed.tabs' } });
    var statusEl = h('span', { class: 'wb-ed__status', attrs: { role: 'status' } });
    var saveBtn = h('button', { type: 'button', class: 'btn btn--primary wb-ed__save', disabled: true, data: { i18n: 'wb.ed.save' }, text: t('wb.ed.save'), attrs: { title: t('wb.ed.save') + ' (Ctrl+S)' }, on: { click: save } });
    var diffBtn = h('button', { type: 'button', class: 'btn wb-ed__diff', hidden: true, on: { click: toggleDiff } });
    var keepBtn = h('button', { type: 'button', class: 'btn wb-ed__keep', hidden: true, data: { i18n: 'wb.ed.keep' }, text: t('wb.ed.keep'), on: { click: keep } });
    var emptyEl = h('div', { class: 'wb-ed__empty' }, h('p', { class: 'muted wb-ed__emptyp', data: { i18n: 'wb.ed.empty' }, text: t('wb.ed.empty') }),
      h('ul', { class: 'wb-ed__hints' }, [['Ctrl+P', 'wb.sh.ed.hint.open'], ['Ctrl+Shift+P', 'wb.sh.ed.hint.palette'], ['Ctrl+`', 'wb.sh.ed.hint.term'], ['Ctrl+Alt+B', 'wb.sh.ed.hint.chat']].map(function (x) { return h('li', null, h('kbd', { dir: 'ltr', text: x[0] }), ' ', h('span', { data: { i18n: x[1] }, text: t(x[1]) })); })));
    var boxEl = h('div', { class: 'wb-ed__box', dir: 'ltr', hidden: true });
    var diffBox = h('div', { class: 'wb-ed__box wb-ed__box--diff', dir: 'ltr', hidden: true });
    edHost.appendChild(h('section', { class: 'wb-editor', attrs: { 'aria-label': t('wb.ed.aria'), 'data-i18n-aria': 'wb.ed.aria' } },
      h('header', { class: 'wb-ed__head' }, tabsEl, h('div', { class: 'wb-ed__acts' }, statusEl, diffBtn, keepBtn, saveBtn)), emptyEl, boxEl, diffBox));

    function cur() { return tabs[active] || null; }
    function setStatus(txt, cls) { statusEl.textContent = txt || ''; statusEl.setAttribute('data-kind', cls || ''); }
    function relOfAbs(abs) {
      var a = String(abs).replace(/\//g, '\\').toLowerCase();
      for (var i = 0; i < N.wb.folders.length; i++) {
        var p = N.wb.folders[i].path.replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase();
        if (a === p || a.indexOf(p + '\\') === 0) return { folder: N.wb.folders[i].id, rel: String(abs).replace(/\//g, '\\').slice(p.length + 1).replace(/\\/g, '/') };
      }
      return null;
    }

    function drawTabs() {
      N.dom.clear(tabsEl);
      tabs.forEach(function (tb, i) {
        var on = i === active;
        var b = h('button', { type: 'button', class: 'wb-ed__tab', attrs: { role: 'tab', 'aria-selected': on ? 'true' : 'false', tabindex: on ? '0' : '-1', title: tb.rel + ' (Ctrl+W)' }, data: { path: tb.key }, on: { click: function () { activate(tabs.indexOf(tb)); } } },
          h('span', { class: 'wb-ed__tabname', dir: 'auto', text: tb.rel.split('/').pop() }), tb.dirty ? h('span', { class: 'wb-ed__dot', attrs: { 'aria-label': t('wb.ed.dirty'), title: t('wb.ed.dirty') } }, '●') : null, tb.changed ? h('span', { class: 'wb-ed__ch', attrs: { title: t('wb.ed.changed') } }, ':route:') : null);
        var x = h('button', { type: 'button', class: 'wb-ed__x', attrs: { 'aria-label': t('wb.ed.close') + ': ' + tb.rel.split('/').pop(), title: t('wb.ed.close') + ' (Ctrl+W)', tabindex: '-1' }, on: { click: function (e) { e.stopPropagation(); closeTab(tabs.indexOf(tb)); } } }, ':close:');
        var w = h('span', { class: 'wb-ed__tabwrap' + (on ? ' is-active' : '') }, b, x);
        w.addEventListener('mousedown', function (e) { if (e.button === 1) e.preventDefault(); });
        w.addEventListener('auxclick', function (e) { if (e.button === 1) { e.preventDefault(); closeTab(tabs.indexOf(tb)); } });
        tabsEl.appendChild(w);
      });
      var c = cur();
      diffBtn.hidden = !(c && c.changed); diffBtn.textContent = t(diffOn ? 'wb.ed.diffoff' : 'wb.ed.diff'); keepBtn.hidden = !(c && c.changed);
      saveBtn.disabled = !(c && c.dirty); saveBtn.hidden = !c;
      emptyEl.hidden = !!c; boxEl.hidden = !c || diffOn; diffBox.hidden = !c || !diffOn;
      var a = tabsEl.querySelector('.wb-ed__tabwrap.is-active'); if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      N.wb.emit('tabs', tabs.length);
    }
    tabsEl.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' ? (rtl() ? -1 : 1) : e.key === 'ArrowLeft' ? (rtl() ? 1 : -1) : 0;
      if (e.key === 'Home') { activate(0, true); e.preventDefault(); } else if (e.key === 'End') { activate(tabs.length - 1, true); e.preventDefault(); }
      else if (d && tabs.length) { activate((active + d + tabs.length) % tabs.length, true); e.preventDefault(); }
      else if (e.key === 'Delete') { closeTab(active); e.preventDefault(); }
    });

    function langLabel(m, model) {
      var id = model.getLanguageId(), l = m.languages.getLanguages().filter(function (x) { return x.id === id; })[0];
      return (l && l.aliases && l.aliases[0]) || id;
    }
    function emitPos() {
      var c = cur(); if (!c || !editor || diffOn) { N.wb.emit('editor', null); return; }
      var p = editor.getPosition(); if (!p) { N.wb.emit('editor', null); return; }
      N.wb.emit('editor', { line: p.lineNumber, col: p.column, lang: langLabel(monaco, c.model), eol: c.model.getEOL() === '\r\n' ? 'CRLF' : 'LF', rel: c.rel });
    }
    function problems() {
      if (!monaco) return;
      var out = [];
      monaco.editor.getModelMarkers({}).forEach(function (mk) {
        if (!mk.resource || mk.resource.scheme !== 'wb') return;
        var p = mk.resource.path.replace(/^\//, ''), i = p.indexOf('/'); if (i < 0) return;
        out.push({ sev: mk.severity, message: mk.message, folder: p.slice(0, i), rel: p.slice(i + 1), line: mk.startLineNumber, col: mk.startColumn });
      });
      N.wb.emit('problems', out);
    }
    function ensureEditor() {
      return loadMonaco().then(function (m) {
        if (!editor) {
          editor = m.editor.create(boxEl, { model: null, theme: theme(m), automaticLayout: true, minimap: { enabled: false }, fontFamily: '"NJ Sans", "Segoe UI", sans-serif', fontSize: 15, scrollBeyondLastLine: false, disableMonospaceOptimizations: true, ariaLabel: t('wb.ed.aria'), renderWhitespace: 'none', tabSize: 2, occurrencesHighlight: 'off' /* its cancelled requests surface as an uncaught "Canceled" when a tab is switched */ });
          editor.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.KeyS, save);
          editor.onDidChangeCursorPosition(emitPos); editor.onDidChangeModel(emitPos);
          m.editor.onDidChangeMarkers(problems);
        }
        return m;
      });
    }
    function openFile(folder, rel, line, col) {
      N.wb.emit('open');   /* the shell shows the file view again when a file is asked for from the run view */
      var key = folder + '/' + rel, i = tabs.findIndex(function (x) { return x.key === key; });
      if (i >= 0) { activate(i); if (line) goTo(line, col); return Promise.resolve(); }
      setStatus(t('wb.ed.loading'), 'wait');
      return Promise.all([N.wb.call('wb.fs.read', { folder: folder, rel: rel }), ensureEditor(), listPath(folder, rel)]).then(function (r) {   /* the parents are listed with the read, so the tab and the tree's selection appear together */
        var file = r[0], m = r[1], again = tabs.findIndex(function (x) { return x.key === key; });
        if (again >= 0) { activate(again); return; }
        var model = m.editor.createModel(file.text, undefined, m.Uri.from({ scheme: 'wb', path: '/' + folder + '/' + rel }));
        var tb = { key: key, folder: folder, rel: rel, model: model, etag: file.etag, dirty: false, changed: false };
        model.onDidChangeContent(function () { var d = model.getValue() !== tb.saved; if (d !== tb.dirty) { tb.dirty = d; drawTabs(); } });
        tb.saved = file.text;
        tabs.push(tb); activate(tabs.length - 1); setStatus('');
        if (line) goTo(line, col);
        N.bridge.call('wb.fs.diff', { folder: folder, rel: rel }).then(function (d) { if (d.has) { tb.changed = true; drawTabs(); } }).catch(function () {});
      }).catch(function (e) {
        setStatus('');
        if (e && e.code === 'wb_binary') return;
        if (!(e && e.code)) setStatus(t('wb.ed.fail', { msg: N.bridge.errText(e) }), 'error');
      });
    }
    function goTo(line, col) {
      if (!editor) return; var p = { lineNumber: line, column: col || 1 };
      editor.setPosition(p); editor.revealPositionInCenter(p); editor.focus();
    }
    function activate(i, focusTab) {
      if (i < 0 || i >= tabs.length) return;
      if (diffOn) { diffOn = false; disposeDiff(); }
      active = i; var c = cur(); drawTabs();
      if (c && editor) { editor.setModel(c.model); editor.layout(); }
      mru = mru.filter(function (k) { return k !== c.key; }); mru.unshift(c.key); mru = mru.slice(0, 30);
      reveal(c.folder, c.rel); setStatus(''); emitPos();
      if (focusTab) { var b = tabsEl.querySelector('.wb-ed__tab[aria-selected="true"]'); if (b) b.focus(); }
    }
    function dropTab(tb) {
      var i = tabs.indexOf(tb); if (i < 0) return;
      if (diffOn && cur() === tb) { diffOn = false; disposeDiff(); }
      var wasActive = i === active; tabs.splice(i, 1);
      if (wasActive) active = tabs.length ? Math.min(i, tabs.length - 1) : -1; else if (i < active) active--;
      if (editor) editor.setModel(cur() ? cur().model : null);   /* leave the model before it is disposed: Monaco otherwise logs a cancelled request */
      tb.model.dispose();
      drawTabs(); if (cur()) { reveal(cur().folder, cur().rel); } emitPos();
    }
    function closeTab(i) {
      var tb = tabs[i]; if (!tb) return;
      if (!tb.dirty) { dropTab(tb); return; }
      N.ui.sheet(t('wb.sh.ed.unsaved.title', { name: tb.rel.split('/').pop() }), function (close) {
        var yes = h('button', { type: 'button', class: 'btn btn--primary wb-ed__savechg', attrs: { autofocus: true }, on: { click: function () { yes.disabled = true; saveTab(tb).then(function (ok) { close(); if (ok) dropTab(tb); }); } } }, t('wb.sh.ed.unsaved.save'));
        var no = h('button', { type: 'button', class: 'btn wb-ed__discard', on: { click: function () { close(); dropTab(tb); } } }, t('wb.sh.ed.unsaved.discard'));
        var cancel = h('button', { type: 'button', class: 'btn wb-ed__keepopen', on: { click: close } }, t('wb.sh.ed.unsaved.cancel'));
        return h('div', { class: 'tsheet__form wb-confirm' }, h('p', { class: 'read', dir: 'auto', text: t('wb.sh.ed.unsaved.body') }), h('div', { class: 'row' }, yes, no, cancel));
      });
    }
    function closeActive() { if (active >= 0) closeTab(active); }
    function step(d) { if (tabs.length > 1) activate((active + d + tabs.length) % tabs.length); else if (tabs.length === 1) activate(0); }
    function saveTab(c) {
      if (!c || !c.dirty) return Promise.resolve(true);
      var text = c.model.getValue();
      return N.bridge.call('wb.fs.write', { folder: c.folder, rel: c.rel, text: text, etag: c.etag }).then(function (r) {
        c.etag = r.etag; c.saved = text; c.dirty = text !== c.model.getValue() ? true : false; drawTabs(); setStatus(t('wb.ed.saved'), 'ok'); log(t('wb.sh.log.saved', { name: c.rel })); return true;
      }, function (e) { if (e && e.code === 'conflict') setStatus(t('wb.ed.conflict'), 'error'); else N.wb.fail(e); return false; });
    }
    function save() { return saveTab(cur()); }

    /* ---------------- Claude edited a file: reload it quietly (never over unsaved typing) and offer the diff */
    function disposeDiff() { if (diffEditor) { var m = diffEditor.getModel(); diffEditor.dispose(); diffEditor = null; if (m) { m.original.dispose(); m.modified.dispose(); } } }
    function toggleDiff() {
      var c = cur(); if (!c) return;
      if (diffOn) { diffOn = false; disposeDiff(); drawTabs(); return; }
      N.wb.call('wb.fs.diff', { folder: c.folder, rel: c.rel }).then(function (d) {
        if (!d.has) { c.changed = false; drawTabs(); return; }
        diffOn = true; drawTabs();
        diffEditor = monaco.editor.createDiffEditor(diffBox, { theme: theme(monaco), automaticLayout: true, readOnly: true, renderSideBySide: false, minimap: { enabled: false }, fontFamily: '"NJ Sans", "Segoe UI", sans-serif', fontSize: 15, disableMonospaceOptimizations: true });
        diffEditor.setModel({ original: monaco.editor.createModel(d.before, undefined, monaco.Uri.from({ scheme: 'wbdiff', path: '/before/' + c.rel })), modified: monaco.editor.createModel(d.after, undefined, monaco.Uri.from({ scheme: 'wbdiff', path: '/after/' + c.rel })) });
      }).catch(function () {});
    }
    function keep() {
      var c = cur(); if (!c) return;
      N.wb.call('wb.fs.keep', { folder: c.folder, rel: c.rel }).then(function () { c.changed = false; if (diffOn) { diffOn = false; disposeDiff(); } drawTabs(); }).catch(function () {});
    }
    N.wb.on('claude-edited', function (abs) {
      var loc = relOfAbs(abs); if (!loc) return;
      refreshAll(); log(t('wb.sh.log.claude', { name: loc.rel }));
      var tb = tabs.find(function (x) { return x.folder === loc.folder && x.rel === loc.rel; });
      if (!tb) return;
      if (tb.dirty) { setStatus(t('wb.ed.conflict'), 'error'); tb.changed = true; drawTabs(); return; }
      N.bridge.call('wb.fs.read', { folder: tb.folder, rel: tb.rel }).then(function (f) {
        tb.etag = f.etag; tb.saved = f.text; tb.model.setValue(f.text); tb.dirty = false; tb.changed = true; drawTabs();
        if (cur() === tb && diffOn) { diffOn = false; disposeDiff(); toggleDiff(); }
      }).catch(function () {});
    });

    if (N.prefs && N.prefs.on) N.prefs.on(function () { if (monaco) monaco.editor.setTheme(theme(monaco)); });
    drawTree(); drawTabs();
    return {
      redraw: function () { drawTree(); drawTabs(); }, open: openFile, empty: emptyEl, openTabs: function () { return tabs.map(function (x) { return x.key; }); }, loadMonaco: loadMonaco,
      closeActive: closeActive, step: step, save: save, newItem: function (k) { newItem(k); }, refresh: refreshAll, collapse: collapse, addFolder: addFolder,
      recent: function () { return mru.slice(); }, hasTab: function () { return !!cur(); }, hasDirty: function () { return tabs.some(function (x) { return x.dirty; }); },
      focusTree: function () { var r = rove(); if (r) r.focus(); return !!r; }, focusEditor: function () { if (editor && cur()) { editor.focus(); return true; } return false; },
      files: function () { return N.bridge.call('wb.fs.files', {}).then(function (r) { return r.files || []; }); },
      problemOpen: function (p) { openFile(p.folder, p.rel, p.line, p.col); },
      selected: function () { return selKey && nodes[selKey] ? nodes[selKey] : null; }, rename: function () { var n = selKey && nodes[selKey]; if (n) rename(n); }, remove: function () { var n = selKey && nodes[selKey]; if (n) remove(n); }
    };
  }

  N.wbFiles = { create: create };
})(window.NJQA);
