/* The in-app folder picker: NJ-QA's own browser for folders (and, for some purposes, .zip / .7z / image files). It replaces the
   browser's native dialog everywhere (data folder, update package, updates folder, profile photo): scripts and the MCP cannot see or
   drive a native dialog, and the browser asked for permissions. The whole picker STATE lives in the bridge (mcp/lib/picker.mjs);
   this panel only draws it and sends clicks back, so a person and an MCP tool (picker_open / go / mkdir / choose / cancel / state) are
   looking at one picker and either can finish it.
     N.ui.picker.open(purpose, {path}) -> Promise<last>   last = {outcome:'chosen'|'cancelled', purpose, path, result}
     N.ui.picker.on(fn)                                  fn(last) when any picker closes (also ones an MCP tool finished)
   Breadcrumbs, up, places (including «بياناتي»), a path box, folders (+ files for file purposes), new folder, choose, cancel.
   Keys: ↑ ↓ move, Enter opens, Backspace or Alt+↑ goes up, Esc cancels. Selected = accent, hover = grey, focus = blue ring (shared .brow). */
(function (N) {
  'use strict';
  var h = N.dom.h, t = function (k, p) { return N.t(k, p); };
  var dlg = null, els = {}, state = null, cur = null, subs = [], mkOpen = false, lastPurpose = '';

  function msgOf(e) { if (!e) return ''; var m = e.message; return typeof m === 'string' ? m : N.i18n.pick(m) || e.code || ''; }
  function leafName(p) { var m = String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/); return m[m.length - 1] || String(p || ''); }
  function call(op, args) {
    return N.bridge.call(op, args || {}).then(function (s) { if (s && typeof s.rev === 'number') viaEvent(s); return s; }, function (e) {
      if (els.msg) els.msg.textContent = e && e.code === 'bridge_down' ? t('bridge.down.short') : N.bridge.errText(e) || String(e);
      throw e;
    });
  }

  function ensure() {
    if (dlg) return;
    els.title = h('h2', { id: 'pk-h' });
    els.hint = h('p', { class: 'picker__hint' });
    els.places = h('div', { class: 'picker__places', attrs: { role: 'group', 'aria-label': t('pk.places') } });
    els.up = h('button', { class: 'icon-btn picker__up', type: 'button', attrs: { 'aria-label': t('pk.up'), title: t('pk.up') }, on: { click: function () { call('picker.up').catch(function () {}); } } },
      h('span', { attrs: { 'aria-hidden': 'true' } }, '↑'));
    els.crumbs = h('nav', { class: 'picker__crumbs', dir: 'ltr', attrs: { 'aria-label': t('pk.crumbs') } });
    els.path = h('input', { class: 'input', type: 'text', dir: 'ltr', id: 'pk-path', attrs: { 'aria-label': t('pk.path'), placeholder: t('pk.path'), autocomplete: 'off', spellcheck: 'false' },
      on: { keydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); go(els.path.value); } } } });
    els.goBtn = h('button', { class: 'btn', type: 'button', text: t('pk.go'), on: { click: function () { go(els.path.value); } } });
    els.list = h('ul', { class: 'picker__list', role: 'listbox', attrs: { 'aria-label': t('pk.list') }, on: { keydown: listKeys } });
    els.msg = h('p', { class: 'picker__msg', role: 'alert' });
    els.mkRow = h('div', { class: 'picker__mk', hidden: true });
    els.mkName = h('input', { class: 'input', type: 'text', attrs: { 'aria-label': t('pk.new.name'), placeholder: t('pk.new.name'), maxlength: '120', autocomplete: 'off' },
      on: { keydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); mk(); } } } });
    els.mkGo = h('button', { class: 'btn btn--primary', type: 'button', text: t('pk.new.make'), on: { click: mk } });
    els.mkNo = h('button', { class: 'btn', type: 'button', text: t('pk.new.cancel'), on: { click: function () { toggleMk(false); } } });
    els.mkRow.appendChild(els.mkName); els.mkRow.appendChild(els.mkGo); els.mkRow.appendChild(els.mkNo);
    els.mkBtn = h('button', { class: 'btn picker__mkbtn', type: 'button', on: { click: function () { toggleMk(!mkOpen); } } }, N.dom.icon('folder', 20), h('span', { text: t('pk.new') }));
    els.sel = h('bdi', { dir: 'ltr', class: 'path', id: 'pk-sel' });
    els.chooseBtn = h('button', { class: 'btn btn--primary', type: 'button', text: t('pk.choose'), on: { click: function () { call('picker.choose').catch(function () {}); } } });
    els.cancelBtn = h('button', { class: 'btn', type: 'button', text: t('pk.cancel'), on: { click: function () { call('picker.cancel').catch(function () {}); } } });
    dlg = h('dialog', { class: 'sheet picker', id: 'picker', attrs: { 'aria-labelledby': 'pk-h' } },
      h('header', { class: 'sheet__head' }, els.title,
        h('button', { class: 'icon-btn', type: 'button', attrs: { 'aria-label': t('pk.close') }, on: { click: function () { call('picker.cancel').catch(function () {}); } } }, N.dom.icon('x', 24, 'icon-btn__glyph'))),
      h('div', { class: 'sheet__body picker__body' }, els.hint, els.places,
        h('div', { class: 'picker__nav' }, els.up, els.crumbs),
        h('div', { class: 'picker__goto' }, els.path, els.goBtn),
        els.list, els.msg, h('div', { class: 'row' }, els.mkBtn), els.mkRow),
      h('footer', { class: 'picker__foot' }, h('div', { class: 'picker__sel' }, h('span', { class: 'muted', text: t('pk.selected') }), els.sel), h('div', { class: 'picker__acts' }, els.cancelBtn, els.chooseBtn)));
    /* Esc closes a modal dialog by itself: turn that into a cancel of the shared picker */
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); call('picker.cancel').catch(function () {}); });
    dlg.addEventListener('keydown', function (e) {
      if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); call('picker.up').catch(function () {}); }
      else if (e.key === 'Backspace' && !/^(INPUT|TEXTAREA)$/.test((e.target && e.target.tagName) || '')) { e.preventDefault(); call('picker.up').catch(function () {}); }
    });
    document.body.appendChild(dlg);
  }

  function go(p) { var v = String(p || '').trim(); if (v) call('picker.go', { path: v }).catch(function () {}); }
  function toggleMk(on) { mkOpen = !!on; els.mkRow.hidden = !mkOpen; if (mkOpen) els.mkName.focus(); else els.mkName.value = ''; }
  function mk() { var n = els.mkName.value; call('picker.mkdir', { name: n }).then(function (s) { if (s && s.picker && !s.picker.error) toggleMk(false); }).catch(function () {}); }

  function listKeys(e) {
    var rows = [].slice.call(els.list.querySelectorAll('.picker__row')), i = rows.indexOf(document.activeElement);
    if (!rows.length) return;
    var n = e.key === 'ArrowDown' ? Math.min(i + 1, rows.length - 1) : e.key === 'ArrowUp' ? Math.max(i - 1, 0) : e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : -1;
    if (n < 0) return;
    e.preventDefault(); rows.forEach(function (r) { r.tabIndex = -1; }); rows[n].tabIndex = 0; rows[n].focus();
  }

  function placeLabel(p) { return p.id === 'drive' ? (p.label || t('pk.place.drive')) : t('pk.place.' + p.id); }
  function icoOf(en) { return en.kind === 'file' ? ':doc:' : en.role === 'data' ? ':archive:' : en.role === 'tool' ? ':folder:' : en.role === 'package' ? ':package:' : ':folder:'; }

  function crumbs(path) {
    N.dom.clear(els.crumbs);
    els.crumbs.appendChild(h('button', { class: 'picker__crumb', type: 'button', attrs: { 'aria-current': path === '' ? 'true' : null }, on: { click: function () { call('picker.go', { path: '' }).catch(function () {}); } } }, t('pk.pc')));
    if (!path) return;
    var segs = [], m = /^([A-Za-z]:)[\\/]*(.*)$/.exec(path);
    if (m) { segs.push({ label: m[1], path: m[1] + '\\' }); var acc = m[1]; m[2].split(/[\\/]+/).filter(Boolean).forEach(function (s) { acc += '\\' + s; segs.push({ label: s, path: acc }); }); }
    else { var a2 = ''; segs.push({ label: '/', path: '/' }); path.split('/').filter(Boolean).forEach(function (s) { a2 += '/' + s; segs.push({ label: s, path: a2 }); }); }
    segs.forEach(function (s, i) {
      els.crumbs.appendChild(h('span', { class: 'picker__sep', attrs: { 'aria-hidden': 'true' } }, '›'));
      els.crumbs.appendChild(h('button', { class: 'picker__crumb', type: 'button', attrs: { 'aria-current': i === segs.length - 1 ? 'true' : null }, on: { click: function () { go(s.path); } } }, s.label));
    });
  }

  function render() {
    if (!dlg || !state || !state.picker) return;
    var p = state.picker, l = p.listing || { entries: [] }, fileMode = !!p.files;
    els.title.textContent = t('pk.title.' + p.purpose);
    els.hint.textContent = t('pk.hint.' + p.purpose); els.hint.hidden = !els.hint.textContent;
    N.dom.clear(els.places);
    (p.places || []).forEach(function (pl) {
      els.places.appendChild(h('button', { class: 'btn picker__place picker__place--' + pl.id + (pl.path && l.path && pl.path.toLowerCase() === String(l.path).toLowerCase() ? ' is-on' : ''), type: 'button', data: { place: pl.id }, on: { click: function () { go(pl.path); } } },
        pl.id === 'mydata' ? h('span', { attrs: { 'aria-hidden': 'true' } }, ':archive: ') : null, h('bdi', { dir: pl.id === 'drive' ? 'ltr' : 'auto' }, placeLabel(pl))));
    });
    crumbs(l.path || '');
    if (document.activeElement !== els.path) els.path.value = l.path || '';
    els.up.disabled = l.parent == null && !l.path;
    var hadFocus = els.list.contains(document.activeElement) || (dlg.open && document.activeElement === document.body);   /* a keyboard user keeps their place after the list is redrawn */
    N.dom.clear(els.list);
    var rows = (l.entries || []).map(function (en, i) {
      var isSel = fileMode && en.kind === 'file' && p.selected && en.path.toLowerCase() === String(p.selected).toLowerCase();
      var b = h('button', { class: 'brow picker__row' + (isSel ? ' is-on' : ''), type: 'button', role: 'option', tabIndex: i === 0 ? 0 : -1, data: { path: en.path, kind: en.kind, role: en.role || '' },
        attrs: { 'aria-selected': isSel ? 'true' : 'false' }, on: { click: function () { call('picker.go', { path: en.path }).catch(function () {}); } } },
        h('span', { class: 'picker__ico', attrs: { 'aria-hidden': 'true' } }, icoOf(en)), h('bdi', { class: 'brow__name', dir: 'auto' }, en.name),
        en.role ? h('span', { class: 'chip brow__tag' }, t('pk.role.' + en.role)) : null);
      return h('li', { role: 'presentation' }, b);
    });
    rows.forEach(function (li) { els.list.appendChild(li); });
    if (!rows.length) els.list.appendChild(h('li', { class: 'muted', role: 'presentation' }, h('p', { class: 'muted', text: fileMode ? t('pk.emptyFiles') : t('pk.empty') })));
    if (hadFocus) { var f0 = els.list.querySelector('.picker__row'); if (f0) f0.focus(); }
    if (l.truncated) els.list.appendChild(h('li', { class: 'muted', role: 'presentation' }, t('pk.truncated')));
    var e = p.error || l.error;
    els.msg.textContent = msgOf(e);
    els.sel.textContent = p.selected || l.path || t('pk.pc');
    els.chooseBtn.disabled = !(p.selected || l.path);
  }

  function show() {
    ensure(); render();
    if (!dlg.open) { try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); } var first = els.list.querySelector('.picker__row'); if (first) first.focus(); }
  }
  function hide() { if (dlg && dlg.open) dlg.close(); toggleMk(false); }

  function apply(s) {
    state = s;
    if (s.open) { lastPurpose = s.picker.purpose; show(); return; }
    hide();
    if (s.last) {
      var last = s.last;
      if (cur && cur.purpose === last.purpose) { var c = cur; cur = null; c.res(last); }
      for (var i = 0; i < subs.length; i++) { try { subs[i](last); } catch (er) { console.error('[picker] listener', er); } }
    }
  }
  var seen = '';
  function viaEvent(s) {
    /* the same closing state can arrive twice (the answer to our own call, then the event): handle each `last` once */
    var k = s.open ? '' : (s.last ? s.last.at + s.last.outcome + s.last.purpose : '');
    if (!s.open && k && k === seen) { state = s; return; }
    seen = k; apply(s);
  }

  N.ui = N.ui || {};
  N.ui.picker = {
    open: function (purpose, o) {
      o = o || {};
      return new Promise(function (res, rej) {
        cur = { purpose: purpose, res: res };
        N.bridge.call('picker.open', { purpose: purpose, path: o.path, by: 'hub' }).then(function (s) { viaEvent(s); }, function (e) { cur = null; rej(e); });
      });
    },
    on: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
    state: function () { return state; },
    isOpen: function () { return !!(dlg && dlg.open); }
  };
  N.bridge.on('picker', viaEvent);
  N.bridge.on('hello', function (d) { if (d && d.picker && d.picker.open) viaEvent(d.picker); });
  N.i18n.onChange(function () { if (dlg) { els.places.setAttribute('aria-label', t('pk.places')); els.up.setAttribute('aria-label', t('pk.up')); els.goBtn.textContent = t('pk.go'); els.chooseBtn.textContent = t('pk.choose'); els.cancelBtn.textContent = t('pk.cancel'); els.mkGo.textContent = t('pk.new.make'); els.mkNo.textContent = t('pk.new.cancel'); els.mkBtn.lastChild.textContent = t('pk.new'); render(); } });
})(window.NJQA);
