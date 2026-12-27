/* Workbench command palette (Ctrl+Shift+P, F1), Quick Open (Ctrl+P; type > to switch to commands) and the shortcut sheet (Shift+F1, or from the palette).
   Fuzzy filter, arrow keys + Enter, Esc closes, focus returns to where it was. The list is the shell's command table, so a new command shows up here
   with its shortcut by itself.     N.wbShell.palette(shell, { files(): Promise<[{folder,name,rel}]>, open(folder, rel), recent(): [key] }) */
(function (N) {
  'use strict';
  var h = N.dom.h, t = function (k, p) { return N.t(k, p); };

  function attach(shell, api) {
    var mode = 'files', items = [], sel = 0, from = null, fileCache = [], seq = 0;
    var input = h('input', { type: 'text', class: 'wb-qp__in', attrs: { role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'wb-qp-list', 'aria-autocomplete': 'list', autocomplete: 'off', spellcheck: 'false', dir: 'auto', 'aria-label': t('wb.sh.qp.aria') } });
    var list = h('div', { class: 'wb-qp__list', attrs: { role: 'listbox', id: 'wb-qp-list', 'aria-label': t('wb.sh.qp.aria') } });
    var hint = h('p', { class: 'wb-qp__hint muted' });
    var box = h('div', { class: 'wb-qp__box' }, input, list, hint);
    var back = h('div', { class: 'wb-qp__back', on: { pointerdown: function (e) { if (e.target === back) close(); } } }, box);
    var root = h('div', { class: 'wb-qp', hidden: true, data: { mode: 'files' } }, back);
    shell.el.appendChild(root);

    function isOpen() { return !root.hidden; }
    function open(m, text) {
      if (isOpen() && mode === m && !text) { close(); return; }
      if (!isOpen()) from = document.activeElement;
      mode = m; root.hidden = false; root.setAttribute('data-mode', m);
      input.value = m === 'cmd' ? '>' : (text || ''); sel = 0; refresh(true);
      if (m === 'files') api.files().then(function (f) { fileCache = f; if (isOpen()) refresh(); }, function () { fileCache = []; });
      input.focus(); input.setSelectionRange(input.value.length, input.value.length);
    }
    function close() {
      if (root.hidden) return; root.hidden = true; seq++;
      if (from && from.isConnected && from.focus) from.focus(); from = null;
    }

    function commandItems(q) {
      var out = [];
      shell.commands().forEach(function (c) {
        if (c.hidden) return; var label = shell.label(c), sc = N.wbShell.fuzzy(q, label + ' ' + c.id);
        if (sc < 0) return; out.push({ kind: 'cmd', c: c, label: label, score: sc, off: c.when && !c.when() });
      });
      return out.sort(function (a, b) { return (a.off ? 1 : 0) - (b.off ? 1 : 0) || b.score - a.score || a.label.localeCompare(b.label); });
    }
    function fileItems(q) {
      var recent = api.recent(), multi = {}; fileCache.forEach(function (f) { multi[f.folder] = 1; });
      var many = Object.keys(multi).length > 1, out = [];
      fileCache.forEach(function (f) {
        var base = f.rel.split('/').pop(), key = f.folder + '/' + f.rel, s;
        if (q) { var a = N.wbShell.fuzzy(q, base), b = N.wbShell.fuzzy(q, f.rel); s = a >= 0 ? a * 2 + 10 : b; if (s < 0) return; }
        else { var r = recent.indexOf(key); if (r < 0) return; s = 1000 - r; }
        out.push({ kind: 'file', f: f, base: base, dir: f.rel.indexOf('/') > 0 ? f.rel.slice(0, f.rel.lastIndexOf('/')) : '', many: many, score: s });
      });
      return out.sort(function (a, b) { return b.score - a.score || a.f.rel.localeCompare(b.f.rel); });
    }
    function refresh(first) {
      var v = input.value, cmd = v.charAt(0) === '>';
      if (cmd !== (mode === 'cmd')) { mode = cmd ? 'cmd' : 'files'; root.setAttribute('data-mode', mode); if (mode === 'files' && !fileCache.length) api.files().then(function (f) { fileCache = f; if (isOpen()) refresh(); }, function () {}); }
      var q = cmd ? v.slice(1).trim() : v.trim();
      items = (cmd ? commandItems(q) : fileItems(q)).slice(0, 60);
      if (first || sel >= items.length) sel = 0;
      N.dom.clear(list);
      if (!items.length) list.appendChild(h('p', { class: 'wb-qp__none muted', text: t(cmd ? 'wb.sh.qp.nocmd' : (q ? 'wb.sh.qp.nofile' : (fileCache.length ? 'wb.sh.qp.type' : 'wb.sh.qp.nofiles'))) }));
      items.forEach(function (it, i) {
        var row = it.kind === 'cmd'
          ? [h('span', { class: 'wb-qp__l', text: it.label }), it.c.keysList && it.c.keysList[0] ? h('kbd', { class: 'wb-qp__k', dir: 'ltr', text: shell.pretty(it.c.keysList[0]) }) : null]
          : [h('span', { class: 'wb-qp__l', dir: 'auto', text: ':doc: ' + it.base }), h('span', { class: 'wb-qp__d muted', dir: 'ltr', text: (it.many ? it.f.name + ' › ' : '') + it.dir })];
        list.appendChild(h('div', { class: 'wb-qp__o' + (it.off ? ' is-off' : ''), attrs: { role: 'option', id: 'wb-qp-o' + i, 'aria-selected': i === sel ? 'true' : 'false', 'aria-disabled': it.off ? 'true' : null }, data: { i: i, id: it.kind === 'cmd' ? it.c.id : it.f.rel },
          on: { pointerdown: function (e) { e.preventDefault(); }, click: function () { sel = i; run(); }, pointermove: function () { if (sel !== i) { sel = i; mark(); } } } }, row));
      });
      hint.textContent = t(cmd ? 'wb.sh.qp.hint.cmd' : 'wb.sh.qp.hint.files');
      mark();
    }
    function mark() {
      [].forEach.call(list.querySelectorAll('.wb-qp__o'), function (o, i) { o.setAttribute('aria-selected', i === sel ? 'true' : 'false'); if (i === sel) { o.scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', o.id); } });
      if (!items.length) input.removeAttribute('aria-activedescendant');
    }
    function run() {
      var it = items[sel]; if (!it || it.off) return;
      close(); from = null;
      if (it.kind === 'cmd') setTimeout(function () { it.c.run(); }, 0); else setTimeout(function () { api.open(it.f.folder, it.f.rel); }, 0);
    }
    input.addEventListener('input', function () { sel = 0; refresh(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { if (items.length) sel = (sel + 1) % items.length; mark(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { if (items.length) sel = (sel - 1 + items.length) % items.length; mark(); e.preventDefault(); }
      else if (e.key === 'PageDown') { sel = Math.min(items.length - 1, sel + 8); mark(); e.preventDefault(); } else if (e.key === 'PageUp') { sel = Math.max(0, sel - 8); mark(); e.preventDefault(); }
      else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === 'Tab') { e.preventDefault(); }
    });
    input.addEventListener('blur', function () { setTimeout(function () { if (isOpen() && !root.contains(document.activeElement)) close(); }, 0); });

    /* ---- the shortcut sheet */
    function sheet() {
      N.ui.sheet(t('wb.sh.keys.title'), function (close2) {
        var tb = h('tbody');
        shell.commands().forEach(function (c) {
          if (c.hidden || !c.keysList.length) return;
          tb.appendChild(h('tr', null, h('th', { scope: 'row' }, c.keysList.map(function (k, i) { return [i ? ' ' + t('wb.sh.keys.or') + ' ' : null, h('kbd', { dir: 'ltr', text: shell.pretty(k) })]; })), h('td', { text: shell.label(c) })));
        });
        return h('div', { class: 'wb-keys' }, h('p', { class: 'muted', text: t('wb.sh.keys.note') }), h('table', { class: 'keytable wb-keys__t' }, tb), h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn btn--primary', on: { click: close2 } }, t('wb.sh.keys.close'))));
      });
    }

    shell.addCommands([
      { id: 'palette.commands', label: 'wb.sh.cmd.palette', keys: ['Ctrl+Shift+KeyP', 'F1'], run: function () { open('cmd'); } },
      { id: 'palette.files', label: 'wb.sh.cmd.quickopen', keys: ['Ctrl+KeyP'], run: function () { open('files'); } },
      { id: 'help.shortcuts', label: 'wb.sh.cmd.shortcuts', keys: ['Shift+F1'], run: sheet }
    ]);
    N.i18n.onChange(function () { input.setAttribute('aria-label', t('wb.sh.qp.aria')); list.setAttribute('aria-label', t('wb.sh.qp.aria')); if (isOpen()) refresh(); });
    return { open: open, close: close, isOpen: isOpen, sheet: sheet, el: root, input: input };
  }

  N.wbShell.palette = attach;
})(window.NJQA);
