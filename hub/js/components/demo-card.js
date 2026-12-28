/* Settings › «عرض توضيحي / Demo»: the films «One night» and «Note 07», and the live demo (js/demo/film.js, js/demo/live.js). Placed by settings.js (N.ui.demoCard). Reads nothing from the bridge. */
(function () {
  var N = window.NJQA, h = N.dom.h;
  function tile(id, open) {
    var L = N.i18n.lang === 'en' ? 'en' : 'ar', b = h('button', { class: 'btn btn--primary', attrs: { type: 'button' } }, N.t('demo.' + id + '.go')); b.onclick = open;
    return h('article', { class: 'd-tile' }, h('img', { attrs: { src: 'img/demo-' + id + '.' + L + '.webp', alt: '', loading: 'lazy' } }), h('h3', null, N.t('demo.' + id)), h('p', null, N.t('demo.' + id + '.tx')), b);
  }
  N.ui.demoCard = function () {
    var body = h('div', { class: 'njd-tiles' }), crew = h('div'), sec = h('section', { class: 'card', id: 'demo', attrs: { 'aria-labelledby': 'demo-h' } },
      h('header', { class: 'card__head' }, h('h2', { id: 'demo-h', data: { i18n: 'demo.title' }, text: N.t('demo.title') }), h('p', { class: 'muted', data: { i18n: 'demo.sub' }, text: N.t('demo.sub') })), body, crew);
    function fill() { N.dom.clear(body); ['film', 'note'].forEach(function (f) { body.appendChild(tile(f, function () { N.demo.open(f); })); }); if (N.demo.live) body.appendChild(tile('live', N.demo.live.open)); N.dom.clear(crew); crew.appendChild(N.ui.demoCrew()); }
    fill();
    new MutationObserver(function () { if (sec.isConnected) fill(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-lang'] });
    return sec;
  };
})();
