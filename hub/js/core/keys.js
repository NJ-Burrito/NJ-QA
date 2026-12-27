/* Keyboard layer. Bound on event.code (the physical key), so the shortcuts work on the Arabic layout.
   N.keys.bind('KeyA', fn, 'review', 'keys.approve')  -> unbind
   Codes: [Ctrl+][Alt+][Shift+]<event.code>, e.g. 'Digit1', 'KeyA', 'Shift+Slash' (the ? key), 'Ctrl+KeyE', 'ArrowDown'.
   Optional 5th argument `label` replaces the key text in the sheet (e.g. '1-4').
   scope: 'global' or a tab name (active only while that tab is shown). desc: an i18n key or {ar,en}, listed in the ? sheet.
   A handler that returns false has not handled the key (the next one runs). Ignored while typing, except Esc and Ctrl/Alt combos. */
(function (N) {
  'use strict';
  var h = N.dom.h;
  var binds = [], active = 'live';

  function codeOf(e) {
    var p = [];
    if (e.ctrlKey || e.metaKey) p.push('Ctrl'); if (e.altKey) p.push('Alt'); if (e.shiftKey) p.push('Shift');
    p.push(e.code); return p.join('+');
  }
  function typing(t) {
    if (!t || !t.tagName) return false;
    var n = t.tagName;
    return n === 'INPUT' || n === 'TEXTAREA' || n === 'SELECT' || t.isContentEditable === true;
  }
  document.addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.isComposing || e.repeat || !e.code) return;
    if (window.NJQA && NJQA.demo && NJQA.demo.isOpen && NJQA.demo.isOpen()) return;   /* the demo stage owns the keyboard: no hub shortcut acts behind it (js/demo/film.js) */
    var code = codeOf(e);
    var modded = /^(Ctrl|Alt)\+/.test(code);
    if (typing(e.target) && !modded && code !== 'Escape') return;
    if (document.querySelector('dialog[open]') && code !== 'Escape') return;
    var order = binds.filter(function (b) { return b.code === code && b.scope === active; }).concat(binds.filter(function (b) { return b.code === code && b.scope === 'global'; }));
    for (var i = 0; i < order.length; i++) {
      var r; try { r = order[i].fn(e); } catch (err) { console.error('[keys] handler', err); r = true; }
      if (r !== false) { e.preventDefault(); return; }
    }
  });

  var LABELS = { Slash: '/', Escape: 'Esc', ArrowDown: '↓', ArrowUp: '↑', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', Enter: 'Enter' };
  function pretty(code) {
    return code.split('+').map(function (c) {
      if (/^Key[A-Z]$/.test(c)) return c.slice(3); if (/^Digit\d$/.test(c)) return c.slice(5);
      if (c === 'Shift' ) return 'Shift';
      return LABELS[c] || c;
    }).join('+').replace(/^Shift\+\//, '?');
  }
  function descText(d) { if (!d) return ''; if (typeof d === 'string') return N.t(d); return N.i18n.pick(d); }

  var dlg = null;
  function sheet() {
    if (!dlg) {
      dlg = h('dialog', { class: 'sheet', id: 'shortcuts', attrs: { 'aria-labelledby': 'shortcuts-h' } });
      dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
      dlg.addEventListener('close', function () { if (dlg.__from && dlg.__from.focus) { try { dlg.__from.focus(); } catch (er) { /* ignore */ } } });
      document.body.appendChild(dlg);
    }
    N.dom.clear(dlg);
    var rows = binds.filter(function (b) { return b.desc; });
    var scopes = []; rows.forEach(function (b) { if (scopes.indexOf(b.scope) < 0) scopes.push(b.scope); });
    scopes.sort(function (a, b) { return (a === 'global' ? -1 : b === 'global' ? 1 : N.router.order.indexOf(a) - N.router.order.indexOf(b)); });
    var body = h('div', { class: 'sheet__body' });
    scopes.forEach(function (s) {
      var tb = h('tbody');
      rows.filter(function (b) { return b.scope === s; }).forEach(function (b) {
        tb.appendChild(h('tr', null, h('th', { scope: 'row' }, h('kbd', { dir: 'ltr' }, b.label || pretty(b.code))), h('td', null, descText(b.desc))));
      });
      body.appendChild(h('section', null, h('h3', null, s === 'global' ? N.t('keys.global') : N.t('tab.' + s)), h('table', { class: 'keytable' }, tb)));
    });
    dlg.appendChild(h('header', { class: 'sheet__head' }, h('h2', { id: 'shortcuts-h' }, N.t('keys.title')),
      h('button', { class: 'icon-btn', type: 'button', attrs: { 'aria-label': N.t('act.close') }, on: { click: function () { dlg.close(); } } }, N.dom.icon('x', 24, 'icon-btn__glyph'))));
    dlg.appendChild(body);
    dlg.__from = document.activeElement;
    if (!dlg.open) dlg.showModal();
    return dlg;
  }

  N.keys = {
    bind: function (code, fn, scope, desc, label) {
      var b = { code: code, fn: fn, scope: scope || 'global', desc: desc || null, label: label || null };
      binds.push(b);
      return function () { var i = binds.indexOf(b); if (i >= 0) binds.splice(i, 1); };
    },
    setScope: function (name) { active = name; },
    scope: function () { return active; },
    list: function () { return binds.map(function (b) { return { code: b.code, scope: b.scope, desc: b.desc }; }); },
    sheet: sheet,
    pretty: pretty
  };
})(window.NJQA);
