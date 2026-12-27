/* Filters, shared by Review (chips) and Live (dropdowns).  N.ui.filterRow draws ONE row of clusters (Verdict, Decision, Kind, Status, Project …).
   The selection is explicit, per cluster:  sel[cluster] absent = ALL chosen (no filtering, the default) · an array = exactly those chosen ·
   an empty array = NONE chosen (that list is empty, with the calm «nothing matches, because of X» line).
   Every cluster carries «All · None» (two quiet text buttons: the active one is plain text, the other the link). Within a cluster values are OR, across clusters AND.
   variant 'chips' (default): ONE LINE per cluster (label column · chips in reading order · «All · None» at the end; the lines share a subgrid so the
   columns align); chips with count >= 1 sit inline; chips with count 0 collapse into one «+N more» button that opens a checklist.
   variant 'menus': each cluster is ONE dropdown button «Label: All ▾» / «Label: 2 of 5 ▾» that opens a checklist with counts and All / None.
   The checklist is a role=menu of menuitemcheckbox items: Esc closes and returns focus, a click outside closes, arrows / Home / End move, Tab leaves.
   Its open state survives the caller's redraw (the callers rebuild on every change), kept in `open` below.
   N.ui.filterRow({id, label, emoji, variant, clusters:[{id, label, off, chips:[{value, emoji, word, count}]}], sel:{cluster:[values]}, shown, total, onChange(sel)})
     `off` on a cluster = a value that «All» leaves out (Live's «Archived»: shown only when chosen).
   N.ui.filterMatch(sel, facets) -> bool          N.ui.filterActive(sel) -> bool  (any cluster narrowed, including to none)
   N.ui.filterEmpty(onClear, key, why)            N.ui.filterWhy(clusters, sel) -> "Label: words · Label: none chosen" */
(function (N) {
  'use strict';
  var h = N.dom.h, t = function (k, p) { return N.t(k, p); };
  N.ui = N.ui || {};
  /* the layout is RTL in both languages (document dir); a run of TEXT follows the language, so «Project: All» and «+4 more» never reorder */
  function tdir() { return N.i18n.isRtl && N.i18n.isRtl() ? 'rtl' : 'ltr'; }

  function active(sel) { for (var k in sel || {}) if (Array.isArray(sel[k])) return true; return false; }
  function match(sel, facets) {
    for (var k in sel || {}) { var v = sel[k]; if (Array.isArray(v) && v.indexOf(facets[k]) < 0) return false; }
    return true;
  }
  function clone(o) { return JSON.parse(JSON.stringify(o || {})); }
  function vals(c) { return c.chips.map(function (x) { return x.value; }); }
  function defaults(c) { return c.chips.filter(function (x) { return x.value !== c.off; }).map(function (x) { return x.value; }); }
  function chosen(sel, c, v) { return Array.isArray(sel[c.id]) ? sel[c.id].indexOf(v) >= 0 : v !== c.off; }
  function chosenList(sel, c) { return vals(c).filter(function (v) { return chosen(sel, c, v); }); }
  function modeOf(sel, c) { return !Array.isArray(sel[c.id]) ? 'all' : sel[c.id].length ? 'some' : 'none'; }
  /* a list that equals the default («everything but the off value») is stored as «all» (no key) */
  function setList(sel, c, list) {
    var next = clone(sel), def = defaults(c);
    if (list.length === def.length && def.every(function (v) { return list.indexOf(v) >= 0; })) delete next[c.id]; else next[c.id] = list;
    return next;
  }
  function setAll(sel, c) { var n = clone(sel); delete n[c.id]; return n; }
  function setNone(sel, c) { var n = clone(sel); n[c.id] = []; return n; }
  function toggle(sel, c, v) {
    var cur = chosenList(sel, c), i = cur.indexOf(v);
    if (i >= 0) cur.splice(i, 1); else cur.push(v);
    return setList(sel, c, cur);
  }
  function valueWord(sel, c) {
    var m = modeOf(sel, c);
    return m === 'all' ? t('flt.val.all') : m === 'none' ? t('flt.val.none') : t('flt.val.some', { n: chosenList(sel, c).length, total: c.chips.length });
  }

  N.ui.filterWhy = function (clusters, sel) {
    var out = [];
    (clusters || []).forEach(function (c) {
      if (!Array.isArray(sel[c.id])) return;
      var words = c.chips.filter(function (x) { return sel[c.id].indexOf(x.value) >= 0; }).map(function (x) { return x.word; });
      out.push(c.label + ': ' + (words.length ? words.join(' | ') : t('flt.noneChosen')));
    });
    return out.join(' · ');
  };

  /* ---------------------------------------------------------------- the checklist (one open at a time; survives a redraw) */
  var open = null, docWired = false;   /* {key, idx, focus, scroll, wrap} */
  function wireDoc() {
    if (docWired) return; docWired = true;
    document.addEventListener('pointerdown', function (e) { if (open && open.wrap && !open.wrap.contains(e.target)) { open = null; sweep(); } }, true);
  }
  function sweep() {   /* close every checklist that is no longer the open one */
    var all = document.querySelectorAll('.fm');
    for (var i = 0; i < all.length; i++) if (!open || all[i] !== open.wrap) shut(all[i]);
  }
  function shut(wrap) {
    var p = wrap.querySelector('.fpop'), b = wrap.querySelector('[aria-haspopup]');
    if (p) p.remove();
    if (b) b.setAttribute('aria-expanded', 'false');
  }

  /* a cluster's checklist. spec: {key, label, trigger(btn), items:[{value, cluster, emoji, word, count, on}], tools:{all, none, mode}, onToggle, onAll, onNone, wrap} */
  function menu(spec) {
    var wrap = spec.wrap, btn = spec.trigger, pop = null, rowEls = [];
    function items() { return Array.prototype.slice.call(pop.querySelectorAll('[role^="menuitem"]')); }
    function focusAt(i) {
      var l = items(); if (!l.length) return;
      i = Math.max(0, Math.min(l.length - 1, i));
      l.forEach(function (e) { e.tabIndex = -1; }); l[i].tabIndex = 0; l[i].focus({ preventScroll: false });
      if (open && open.key === spec.key) { open.idx = i; open.focus = true; }
    }
    function remember() {   /* the caller redraws on change: keep where the user was */
      if (!(open && open.key === spec.key && pop)) return;
      var i = items().indexOf(document.activeElement); if (i >= 0) open.idx = i;
      open.scroll = pop.scrollTop;
    }
    function build(restored) {
      var rows = [];
      /* header: the cluster's name at the reading start, «All · None» at the end (Live's dropdowns) */
      rows.push(h('div', { class: 'fpop__h', attrs: { role: 'none' } },
        h('span', { class: 'fpop__t', dir: tdir() }, spec.label),
        spec.tools ? h('span', { class: 'ftools', attrs: { role: 'none' } },
          tool('all', spec.cluster, spec.mode === 'all', 'menuitem', function () { remember(); spec.onAll(); }),
          h('span', { class: 'ftools__dot', attrs: { 'aria-hidden': 'true' } }, '·'),
          tool('none', spec.cluster, spec.mode === 'none', 'menuitem', function () { remember(); spec.onNone(); })) : null));
      /* rows: checkbox · emoji · word · count, one column each so they line up */
      spec.items.forEach(function (x) {
        rows.push(h('button', { type: 'button', class: 'fpop__i' + (x.count ? '' : ' fpop__i--zero'), data: { cluster: spec.cluster, value: x.value },
          attrs: { role: 'menuitemcheckbox', 'aria-checked': x.on ? 'true' : 'false', tabindex: '-1' }, on: { click: function () { remember(); spec.onToggle(x.value); } } },
          h('span', { class: 'fpop__box', attrs: { 'aria-hidden': 'true' } }, x.on ? N.dom.icon('check', 16) : null),
          h('span', { class: 'fchip__emo fpop__emo', attrs: { 'aria-hidden': 'true' } }, x.emoji || ''),
          h('span', { class: 'fpop__w', dir: tdir() }, x.word),
          x.count != null ? h('span', { class: 'fpop__n' }, h('bdi', { dir: 'ltr', class: 'num' }, String(x.count))) : null));
      });
      pop = h('div', { class: 'fpop', attrs: { role: 'menu', 'aria-label': spec.label }, data: restored ? { restored: '1' } : null }, rows);
      pop.addEventListener('keydown', function (e) {
        var l = items(), i = l.indexOf(document.activeElement), k = e.key;
        if (k === 'ArrowDown') focusAt(i < 0 ? 0 : (i + 1) % l.length);
        else if (k === 'ArrowUp') focusAt(i < 0 ? l.length - 1 : (i - 1 + l.length) % l.length);
        else if (k === 'Home') focusAt(0);
        else if (k === 'End') focusAt(l.length - 1);
        else return;
        e.preventDefault(); e.stopPropagation();
      });
      wrap.appendChild(pop);
    }
    function flip() {   /* keep the panel inside the window, in either direction */
      if (!pop) return;
      ['inset-inline-start', 'inset-inline-end', 'inset-block-start', 'inset-block-end', 'max-block-size'].forEach(function (p) { pop.style.removeProperty(p); });
      var r = pop.getBoundingClientRect(), W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
      if (r.left < 4 || r.right > W - 4) {   /* ponytail: one flip, then clamp is the browser's job */
        pop.style.setProperty('inset-inline-start', 'auto'); pop.style.setProperty('inset-inline-end', '0');
        var r2 = pop.getBoundingClientRect();
        if (r2.left < 4 || r2.right > W - 4) { pop.style.setProperty('inset-inline-end', 'auto'); pop.style.setProperty('inset-inline-start', '0'); }
      }
      /* under the trigger by default; above it when it would leave the window and there is more room there */
      var wr = wrap.getBoundingClientRect();
      if (r.bottom > H - 4 && wr.top > H - wr.bottom) {
        pop.style.setProperty('inset-block-start', 'auto'); pop.style.setProperty('inset-block-end', 'calc(100% + var(--sp-1))');
        pop.style.setProperty('max-block-size', Math.max(160, Math.min(wr.top - 8, 416)) + 'px');
      }
    }
    function show(restored, focusIdx) {
      build(restored);
      btn.setAttribute('aria-expanded', 'true');
      if (restored && open && open.scroll) pop.scrollTop = open.scroll;
      flip();
      if (focusIdx != null) focusAt(focusIdx);
    }
    function close(back) {
      open = null; sweep();
      if (back) btn.focus();
    }
    function toggleOpen() {
      if (pop && pop.isConnected) { close(true); return; }
      wireDoc(); open = { key: spec.key, idx: 0, focus: true, scroll: 0, wrap: wrap }; sweep();
      show(false, 0);
      var on = items().filter(function (e) { return e.getAttribute('aria-checked') === 'true'; })[0];
      if (on) focusAt(items().indexOf(on));
    }
    btn.addEventListener('click', toggleOpen);
    wrap.addEventListener('keydown', function (e) {
      if (!(pop && pop.isConnected)) {
        if (e.key === 'ArrowDown' && e.target === btn) { e.preventDefault(); e.stopPropagation(); toggleOpen(); }
        return;
      }
      if (e.key === 'ArrowDown' && e.target === btn) { e.preventDefault(); e.stopPropagation(); focusAt(0); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
      else if (e.key === 'Tab') { btn.focus(); close(false); }
    });
    /* restored after the caller's redraw: same checklist, no entrance, focus where it was */
    if (open && open.key === spec.key) {
      open.wrap = wrap; wireDoc();
      show(true, null);
      if (open.focus) Promise.resolve().then(function () { if (wrap.isConnected && open && open.key === spec.key && !wrap.contains(document.activeElement)) { focusAt(open.idx); flip(); } });
      else Promise.resolve().then(flip);
    }
  }

  /* ---------------------------------------------------------------- pieces */
  /* a chip: [✓ only when the cluster is narrowed and this one is chosen] · emoji · word · count. The ✓ sits at the reading start. */
  function chip(o) {
    return h('button', { type: 'button', class: 'btn fchip' + (o.cls ? ' ' + o.cls : ''), attrs: { 'aria-pressed': o.on ? 'true' : 'false', tabindex: '-1', 'aria-label': o.label }, data: { value: o.value, cluster: o.cluster }, on: { click: o.click } },
      o.ck ? h('span', { class: 'fchip__ck', attrs: { 'aria-hidden': 'true' } }, N.dom.icon('check', 16)) : null,
      o.emoji ? h('span', { class: 'fchip__emo', attrs: { 'aria-hidden': 'true' } }, o.emoji) : null,
      h('span', { class: 'fchip__w', dir: tdir() }, o.word),
      o.count != null ? h('bdi', { dir: 'ltr', class: 'num fchip__n' }, String(o.count)) : null);
  }
  /* «All · None»: quiet text buttons, not a pill. The active one is plain text (aria-pressed true), the other is the link. */
  function tool(which, cluster, on, role, click) {
    var d = {}; d[which] = cluster;
    var attrs = role ? { role: role, tabindex: '-1' } : { 'aria-pressed': on ? 'true' : 'false', tabindex: '-1' };
    return h('button', { type: 'button', class: 'ftool' + (on ? ' is-on' : ''), attrs: attrs, data: d, on: { click: click } }, t(which === 'all' ? 'flt.all' : 'flt.noneBtn'));
  }
  function tools(c, sel, set) {
    var m = modeOf(sel, c);
    return h('span', { class: 'ftools fcl__tools', attrs: { role: 'group', 'aria-label': c.label + ': ' + t('flt.all') + ' / ' + t('flt.noneBtn') } },
      tool('all', c.id, m === 'all', null, function () { set(setAll(sel, c)); }),
      h('span', { class: 'ftools__dot', attrs: { 'aria-hidden': 'true' } }, '·'),
      tool('none', c.id, m === 'none', null, function () { set(setNone(sel, c)); }));
  }

  N.ui.filterRow = function (o) {
    var sel = clone(o.sel), menus = o.variant === 'menus', stops = [];
    function set(next) { o.onChange(next); }
    var body = h('div', { class: 'fbar__chips' + (menus ? ' fbar__chips--menus' : ''), attrs: { role: 'group', 'aria-label': o.label } });

    o.clusters.forEach(function (c) {
      var mode = modeOf(sel, c);
      var grp = h('span', { class: 'fbar__cl fcl' + (menus ? ' fcl--menu' : ''), data: { mode: mode, cluster: c.id }, attrs: { role: 'group', 'aria-label': c.label } });
      var wrap = h('span', { class: 'fm' }), key = o.id + '|' + c.id;
      function toggler(v) { return function () { set(toggle(sel, c, v)); }; }

      if (menus) {
        var b = h('button', { type: 'button', class: 'btn fdrop', attrs: { 'aria-haspopup': 'menu', 'aria-expanded': 'false', tabindex: '-1', 'aria-label': c.label + ': ' + valueWord(sel, c) }, data: { menu: c.id } },
          h('span', { class: 'fdrop__t', dir: tdir() }, h('span', { class: 'fdrop__l' }, c.label + ':'), ' ', h('span', { class: 'fdrop__v' }, valueWord(sel, c))), N.dom.icon('chevron', 16, 'fdrop__c'));   /* one text run in the language's direction (reads «Project: All» in either), the caret last = at the reading end */
        wrap.appendChild(b); grp.appendChild(wrap); stops.push(b);
        menu({ key: key, cluster: c.id, label: c.label, trigger: b, wrap: wrap, tools: true, mode: mode,
          items: c.chips.map(function (x) { return { value: x.value, emoji: x.emoji, word: x.word, count: x.count, on: chosen(sel, c, x.value) }; }),
          onToggle: function (v) { toggler(v)(); }, onAll: function () { set(setAll(sel, c)); }, onNone: function () { set(setNone(sel, c)); } });
      } else {
        grp.appendChild(h('span', { class: 'fbar__cl-l fcl__l', dir: tdir(), attrs: { 'aria-hidden': 'true' } }, c.label));
        var line = h('div', { class: 'fcl__chips' }), zero = [], narrowed = mode !== 'all';
        c.chips.forEach(function (x) {
          if (!x.count) { zero.push(x); return; }
          var on = chosen(sel, c, x.value);
          var bb = chip({ value: x.value, cluster: c.id, emoji: x.emoji, word: x.word, count: x.count, on: on, ck: on && narrowed, label: x.word + ' ' + x.count, click: toggler(x.value) });
          stops.push(bb); line.appendChild(bb);
        });
        if (zero.length) {
          var more = h('button', { type: 'button', class: 'btn fchip fchip--more', attrs: { 'aria-haspopup': 'menu', 'aria-expanded': 'false', tabindex: '-1', 'aria-label': t('flt.more.sr', { n: zero.length, label: c.label }) }, data: { menu: c.id } },
            h('bdi', { dir: tdir(), class: 'fchip__w' }, h('bdi', { dir: 'ltr', class: 'num fchip__plus' }, '+' + zero.length), ' ' + t('flt.moreW')));   /* «+4 more» / «+٤ أخرى»: the plus before the number, never flipped */
          wrap.appendChild(more); line.appendChild(wrap); stops.push(more);
          menu({ key: key, cluster: c.id, label: c.label, trigger: more, wrap: wrap, tools: false,
            items: zero.map(function (x) { return { value: x.value, emoji: x.emoji, word: x.word, count: x.count, on: chosen(sel, c, x.value) }; }),
            onToggle: function (v) { toggler(v)(); } });
        }
        grp.appendChild(line);
        var sg = tools(c, sel, set); sg.querySelectorAll('button').forEach(function (e) { stops.push(e); });
        grp.appendChild(sg);
      }
      body.appendChild(grp);
    });

    /* one tab stop per row: the first control; arrows move along the row (reading direction), Home/End jump */
    if (stops[0]) stops[0].tabIndex = 0;
    body.addEventListener('keydown', function (e) {
      var i = stops.indexOf(document.activeElement); if (i < 0) return;
      var rtl = document.documentElement.dir === 'rtl', d = 0;
      if (e.key === 'ArrowRight') d = rtl ? -1 : 1; else if (e.key === 'ArrowLeft') d = rtl ? 1 : -1;
      else if (e.key === 'ArrowDown' && !document.activeElement.hasAttribute('aria-haspopup')) d = 1; else if (e.key === 'ArrowUp') d = -1;
      var n = e.key === 'Home' ? 0 : e.key === 'End' ? stops.length - 1 : d ? (i + d + stops.length) % stops.length : -1;
      if (n < 0) return;
      e.preventDefault(); e.stopPropagation();
      stops.forEach(function (b) { b.tabIndex = -1; }); stops[n].tabIndex = 0; stops[n].focus();
    });
    var head = h('div', { class: 'fbar__head' }, h('span', { class: 'fbar__label' }, h('span', { attrs: { 'aria-hidden': 'true' } }, (o.emoji || '') + ' '), o.label),
      h('span', { class: 'fbar__count muted', attrs: { 'aria-live': 'polite' } }, active(sel) ? t('flt.showing', { n: o.shown, total: o.total }) : h('bdi', { dir: 'ltr', class: 'num' }, String(o.total))));
    var rowEl = h('div', { class: 'fbar__row' + (menus ? ' fbar__row--menus' : ''), data: { filter: o.id } }, head, body);
    rows[o.id] = { el: rowEl, clusters: o.clusters, sel: sel, onChange: o.onChange };
    return rowEl;
  };

  /* what MCP / hub_command see and press (js/core/cmd.js): the rows on screen, by id */
  var rows = Object.create(null);
  N.ui.filterState = function () {
    var out = {};
    Object.keys(rows).forEach(function (id) {
      var r = rows[id]; if (!r.el.isConnected) { delete rows[id]; return; }
      out[id] = {};
      r.clusters.forEach(function (c) { var m = modeOf(r.sel, c); out[id][c.id] = m === 'some' ? chosenList(r.sel, c) : m; });
    });
    return out;
  };
  /* a = {cluster?, value?, on?, mode?: 'all'|'none'|'reset'}: all / none of a cluster (reset = every cluster), or switch one value on / off */
  N.ui.filterApply = function (id, a) {
    var r = rows[id]; if (!r || !r.el.isConnected) return null;
    if (a.mode === 'reset') { r.onChange({}); return { reset: true }; }
    var c = r.clusters.filter(function (x) { return (!a.cluster || x.id === a.cluster) && (a.mode || vals(x).indexOf(a.value) >= 0); })[0];
    if (!c) return null;
    var next = a.mode === 'all' ? setAll(r.sel, c) : a.mode === 'none' ? setNone(r.sel, c)
      : (a.on === undefined || !!a.on !== chosen(r.sel, c, a.value)) ? toggle(r.sel, c, a.value) : r.sel;
    if (next !== r.sel) r.onChange(next);
    return { cluster: c.id, mode: modeOf(next, c), chosen: chosenList(next, c) };
  };

  /* The calm zero-results line with its clear button. `why` names the cluster(s) that emptied it. */
  N.ui.filterEmpty = function (onClear, key, why) {
    return h('div', { class: 'fempty', attrs: { role: 'status' } },
      h('span', { class: 'muted', dir: 'auto' }, why ? t('flt.noneBy', { which: why }) : t('flt.none')),
      h('button', { type: 'button', class: 'btn btn--ghost', data: { act: 'clear-filter' }, on: { click: onClear } }, N.dom.icon('x', 20), h('span', { text: t(key || 'flt.clear') })));
  };
  N.ui.filterMatch = match;
  N.ui.filterActive = active;
})(window.NJQA);
