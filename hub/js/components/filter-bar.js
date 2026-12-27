/* Shared filter bar (P2, requirement E5): project, type, platform, state (and «:archive: مؤرشف») as ONE dropdown per cluster («Project: All ▾»,
   «Project: 2 of 5 ▾») with a checklist of counts and All / None, AND-combined across clusters and OR inside one, remembered per tab
   (localStorage through N.ls, which never throws), and an empty result that says which filter emptied it. It draws through
   components/filter-chips.js (N.ui.filterRow, variant 'menus'), so it behaves like Review's. A cluster absent from the selection = all
   chosen; an empty list = none chosen (nothing shows, and the line says which cluster).
     var fb = N.ui.filterBar({ tab:'live', emoji:':search:', label, items, facets: function (item) -> {cluster: value | [values]},
                               clusters: [{ id, label, chips: [{ value, emoji, word }] }],      // every value that exists; counts are added here
                               hide: { cluster:'state', value:'archived' },                      // hidden until its chip is pressed
                               onChange: function () { draw again } });
     words: i18n prefix of the «nothing matches» lines (.emptyBy, .emptyAll) when the items are not works
     fb.el (a section.card.fbar, or null when there is nothing to filter) · fb.items (the items that pass) · fb.sel · fb.active
     fb.emptyEl() -> the calm «nothing matches, because of X» line with its clear button, or null
     N.ui.filterBar.get(tab) / .clear(tab)  -> the remembered selection */
(function (N) {
  'use strict';
  var h = N.dom.h;
  N.ui = N.ui || {};

  function lsKey(tab) { return 'njqa:filter:' + tab; }
  function get(tab) { var s = N.ls.get(lsKey(tab), {}); return s && typeof s === 'object' && !Array.isArray(s) ? s : {}; }
  function put(tab, sel) { N.ls.set(lsKey(tab), sel); }
  function vals(v) { return Array.isArray(v) ? v : v == null ? [] : [v]; }

  function bar(o) {
    var sel = get(o.tab), hd = o.hide || null;
    /* a remembered value that does not exist (yet) is ignored, or nothing would show and no chip could undo it. It is NOT erased from the
       memory: a work in an older run arrives a tick after the first draw, and its project must still be selected when it does. The next
       chip press saves the cleaned selection. */
    var known = {};
    o.clusters.forEach(function (c) { known[c.id] = c.chips.map(function (x) { return x.value; }); });
    for (var id in sel) {
      if (!Array.isArray(sel[id])) { delete sel[id]; continue; }
      var keep = sel[id].filter(function (v) { return (known[id] || []).indexOf(v) >= 0; });
      if (keep.length || !sel[id].length) sel[id] = keep; else delete sel[id];   /* [] = none chosen, kept */
    }

    var F = o.items.map(o.facets);
    function has(f, s, id) { var want = s[id]; if (!want) return true; return vals(f[id]).some(function (x) { return want.indexOf(x) >= 0; }); }
    function pass(f, s, skip) { for (var id in s) if (id !== skip && !has(f, s, id)) return false; return true; }
    function hidden(f, s) { return !!hd && vals(f[hd.cluster]).indexOf(hd.value) >= 0 && (s[hd.cluster] || []).indexOf(hd.value) < 0; }

    var kept = o.items.filter(function (it, i) { return pass(F[i], sel) && !hidden(F[i], sel); });
    var base = o.items.filter(function (it, i) { return !hidden(F[i], {}); });
    var active = N.ui.filterActive(sel);

    var clusters = [];
    o.clusters.forEach(function (c) {
      var chips = [];
      c.chips.forEach(function (x) {
        var n = 0;
        o.items.forEach(function (it, i) {
          if (vals(F[i][c.id]).indexOf(x.value) < 0 || !pass(F[i], sel, c.id)) return;
          if (!(hd && c.id === hd.cluster) && hidden(F[i], sel)) return;
          n++;
        });
        chips.push({ value: x.value, emoji: x.emoji, word: x.word, count: n });   /* every value, zero counts too: the dropdown lists them */
      });
      if (chips.length) clusters.push({ id: c.id, label: c.label, chips: chips, off: hd && c.id === hd.cluster ? hd.value : undefined });
    });

    var el = clusters.length ? h('section', { class: 'card fbar workflt', attrs: { 'aria-label': o.label } }, N.ui.filterRow({
      id: o.tab, emoji: o.emoji, label: o.label, variant: 'menus', clusters: clusters, sel: sel, shown: kept.length, total: base.length,
      onChange: function (next) { put(o.tab, next); if (o.onChange) o.onChange(next); }
    })) : null;

    /* which filter emptied it: the clusters whose removal brings results back; else the combination */
    function why() {
      var by = [];
      Object.keys(sel).forEach(function (id) {
        var s2 = {}; for (var k in sel) if (k !== id) s2[k] = sel[k];
        var back = o.items.some(function (it, i) { return pass(F[i], s2) && !hidden(F[i], s2); });
        if (!back) return;
        var c = o.clusters.filter(function (x) { return x.id === id; })[0];
        var words = sel[id].map(function (v) { var x = c && c.chips.filter(function (y) { return y.value === v; })[0]; return x ? x.word : v; });
        by.push((c ? c.label : id) + ': ' + (words.length ? words.join(' | ') : N.t('flt.noneChosen')));
      });
      return by.length ? N.t((o.words || 'work.flt') + '.emptyBy', { which: by.join(' · ') }) : N.t((o.words || 'work.flt') + '.emptyAll');
    }
    function emptyEl() {
      if (kept.length || !active) return null;
      return h('div', { class: 'fempty', attrs: { role: 'status' }, data: { empty: 'filter' } },
        h('span', { class: 'fempty__why', dir: 'auto', text: why() }),
        h('button', { type: 'button', class: 'btn btn--ghost', data: { act: 'clear-filter' }, on: { click: function () { put(o.tab, {}); if (o.onChange) o.onChange({}); } } },
          N.dom.icon('x', 20), h('span', { text: N.t('flt.clearAll') })));
    }
    return { el: el, items: kept, sel: sel, active: active, total: base.length, emptyEl: emptyEl };
  }
  bar.get = get;
  bar.clear = function (tab) { put(tab, {}); };
  N.ui.filterBar = bar;
})(window.NJQA);
