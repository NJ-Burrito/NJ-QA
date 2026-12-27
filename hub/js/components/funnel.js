/* Findings funnel (ui-spec 6.1.5). A diagram, so it always reads LEFT TO RIGHT whatever the language (owner rule 2026-11-02):
   the row is dir=ltr; only the words inside follow the language. Counts only; no motion. */
(function (N) {
  'use strict';
  var h = N.dom.h;
  N.ui = N.ui || {};

  /* funnel({found, kept, approved, rejected, questioned, undecided}) */
  N.ui.funnel = function (f) {
    f = f || {};
    var decided = (f.approved || 0) + (f.rejected || 0) + (f.questioned || 0);
    var lang = N.i18n.lang, dir = lang === 'ar' ? 'rtl' : 'ltr';
    function stage(emoji, key, n, sub) {
      return h('li', { class: 'fn__st', dir: dir, lang: lang },
        h('span', { class: 'fn__lbl' }, h('span', { attrs: { 'aria-hidden': 'true' } }, emoji + ' '), h('span', { data: { i18n: key }, text: N.t(key) })),
        h('bdi', { dir: 'ltr', class: 'num fn__n' }, String(n || 0)), sub ? h('span', { class: 'fn__sub' }, sub) : null);
    }
    function arrow() { return h('li', { class: 'fn__arrow', attrs: { 'aria-hidden': 'true' } }, N.dom.icon('chevron', 24)); }
    return h('ol', { class: 'fn', dir: 'ltr', attrs: { 'aria-label': N.t('fn.label') } },
      stage(':search:', 'fn.found', f.found),
      arrow(), stage(':pin:', 'fn.kept', f.kept),
      arrow(), stage(':inbox:', 'fn.decided', decided, h('span', null,
        ':not-fixed: ', h('bdi', { dir: 'ltr', class: 'num' }, String(f.rejected || 0)), ' · :question: ', h('bdi', { dir: 'ltr', class: 'num' }, String(f.questioned || 0)),
        ' · :waiting: ', h('bdi', { dir: 'ltr', class: 'num' }, String(f.undecided || 0)))),
      arrow(), stage(':done:', 'fn.approved', f.approved));
  };
})(window.NJQA);
