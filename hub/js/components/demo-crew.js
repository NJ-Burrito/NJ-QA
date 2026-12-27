/* Settings › Demo, under the two demos: the crew by category, in the same frames as «The crew» section (css/crew.css). A press on an agent or a
   category puts it in focus (a dialog): what it does, what it hands over, when it works. Words: i18n/demo-crew.js. Reads nothing from the bridge. */
(function (N) {
  'use strict';
  var h = N.dom.h, t = N.t, dlg = null, back = null;
  var CATS = { lead: ['director', 'leader'], test: ['tester', 'scavenger', 'security'], facts: ['harvester', 'data', 'judge'], build: ['automator', 'scribe', 'silver'], watch: ['monitor', 'regression', 'maintainer'] };
  var ORDER = [].concat.apply([], Object.keys(CATS).map(function (k) { return CATS[k]; }));
  function info(c) { var i = (window.NJQA_CHARACTERS || {})[c] || {}, ar = N.i18n.lang === 'ar'; return { name: ar ? i.ar : i.en, role: ar ? i.role_ar : i.role_en }; }
  /* the face is the picture here, not a button of its own: the whole card is pressed */
  function face(c, size, state) { var f = N.ui.face(c, size, state); f.tabIndex = -1; f.setAttribute('aria-hidden', 'true'); return f; }
  function card(c, tag) {
    var p = info(c);
    return h(tag || 'li', { class: 'crew-m da-m ag-' + c, style: { '--ag': 'var(--ag-' + c + ')' } }, h('span', { class: 'crew-m__face' }, face(c, 192, 'rest')),
      h('div', { class: 'crew-m__txt' }, h('button', { type: 'button', class: 'da-open', on: { click: function () { open(c); } } }, p.name), h('p', { class: 'muted crew-m__role', text: p.role }), h('p', { class: 'crew-m__line', text: t('da.' + c + '.line') })));
  }
  function row(k, text) { return h('div', { class: 'da-row' }, h('dt', { text: t('da.' + k) }), h('dd', { text: text })); }
  function agentView(c) {
    var p = info(c), i = ORDER.indexOf(c), cat = Object.keys(CATS).filter(function (k) { return CATS[k].indexOf(c) >= 0; })[0];
    function go(d) { return function () { open(ORDER[(i + d + ORDER.length) % ORDER.length]); }; }
    return [h('div', { class: 'da-hero ag-' + c, style: { '--ag': 'var(--ag-' + c + ')' } }, h('span', { class: 'crew-m__face da-big' }, face(c, 264, 'working')),
      h('div', null, h('h2', { id: 'da-h', text: p.name }), h('p', { class: 'muted', text: p.role }), h('dl', null, row('does', t('da.' + c + '.does')), row('gives', t('da.' + c + '.gives')), row('when', t('da.' + c + '.when'))))),
      h('footer', { class: 'da-foot' }, h('button', { type: 'button', class: 'btn', on: { click: go(-1) } }, t('da.prev')), h('button', { type: 'button', class: 'btn btn--ghost', on: { click: function () { open('cat:' + cat); } } }, t('da.cat.' + cat)), h('button', { type: 'button', class: 'btn', on: { click: go(1) } }, t('da.next')))];
  }
  function catView(k) { return [h('div', { class: 'da-cat' }, h('h2', { id: 'da-h', text: t('da.cat.' + k) }), h('p', { text: t('da.cat.' + k + '.tx') }), h('p', { class: 'muted', text: t('da.cat.' + k + '.why') })), h('ul', { class: 'crew-list da-in' }, CATS[k].map(function (c) { return card(c); }))]; }
  function open(id) {
    if (!dlg) { dlg = h('dialog', { class: 'sheet da', attrs: { 'aria-labelledby': 'da-h' } }); dlg.addEventListener('close', function () { N.dom.clear(dlg); if (back && back.isConnected) back.focus(); }); dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); }); document.body.appendChild(dlg); }
    if (!dlg.open) back = document.activeElement;
    N.dom.clear(dlg); dlg.dir = N.i18n.isRtl() ? 'rtl' : 'ltr';
    var x = h('button', { type: 'button', class: 'icon-btn da-x', attrs: { 'aria-label': t('da.close') }, on: { click: function () { dlg.close(); } } }, ':close:');
    [x].concat(id.indexOf('cat:') === 0 ? catView(id.slice(4)) : agentView(id)).forEach(function (e) { dlg.appendChild(e); });
    if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; x.focus();
  }
  N.ui.demoAbout = function (id) { if (!CATS[id] && ORDER.indexOf(id) < 0) return false; open(CATS[id] ? 'cat:' + id : id); return true; };
  N.ui.demoCrew = function () {
    return h('div', { class: 'da-all' }, h('h3', { class: 'da-t', text: t('da.title') }), h('p', { class: 'muted', text: t('da.sub') }), Object.keys(CATS).map(function (k) {
      return h('section', { class: 'da-sec' }, h('div', { class: 'da-head' }, h('button', { type: 'button', class: 'btn da-catb', on: { click: function () { open('cat:' + k); } } }, t('da.cat.' + k)), h('span', { class: 'muted', text: t('da.cat.' + k + '.tx') })),
        h('ul', { class: 'crew-list' }, CATS[k].map(function (c) { return card(c); })));
    }));
  };
})(window.NJQA);
