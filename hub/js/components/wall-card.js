/* Wall card (ui-spec 8.5): the one 2 px border in the product. Fixed order: :wall: pill + headline, where, since, who,
   what would clear it, copy; folded: error, tried, suspect, evidence. */
(function (N) {
  'use strict';
  var h = N.dom.h;
  N.ui = N.ui || {};
  var WST = { open: [':wall:', 'wall'], corrected: [':settings:', 'fixed'], blocked: [':blocked:', 'blocked'], 'system-defect': [':bug:', 'not-fixed'] };

  function line(key, val) { return h('div', { class: 'wall__row' }, h('dt', { data: { i18n: key }, text: N.t(key) }), h('dd', { class: 'read', dir: N.fmt.dir(val) }, val || N.t('common.nothing'))); }

  N.ui.wallCard = function (w) {
    var s = WST[w.state] || WST.open;
    var text = ['Wall ' + w.id, 'Where: ' + (w.where || ''), 'Error: ' + (w.error || ''), 'Tried: ' + (w.tried || ''), 'Suspect: ' + (w.suspect || ''), 'Handoff: ' + (w.handoff || '')].join('\n');
    return h('article', { class: 'wall card' + (w.state === 'open' ? ' is-open' : ''), data: { wall: w.id } },
      h('header', { class: 'wall__head' },
        h('span', { class: 'pill st-' + s[1] + (w.state === 'open' ? ' pill--wall' : '') }, h('span', { class: 'pill__ico', attrs: { 'aria-hidden': 'true' } }, s[0]),
          h('span', { class: 'pill__word', data: { i18n: 'wall.st.' + w.state }, text: N.t('wall.st.' + w.state) })),
        h('p', { class: 'wall__title', dir: N.fmt.dir(w.headline || w.error) }, w.headline || (w.error || '').split('\n')[0])),
      h('dl', { class: 'wall__dl' },
        line('wall.where', w.where),
        h('div', { class: 'wall__row' }, h('dt', { data: { i18n: 'wall.since' }, text: N.t('wall.since') }),
          h('dd', null, h('bdi', { dir: 'ltr', class: 'num' }, N.fmt.hm(w.at)), ' · ', N.fmt.ago(w.at))),
        h('div', { class: 'wall__row' }, h('dt', { data: { i18n: 'wall.who' }, text: N.t('wall.who') }), h('dd', null, N.ui.agentChip({ name: w.agent, character: N.ui.guessType(w.agent), state: w.state === 'open' ? 'wall' : false }))),
        line('wall.handoff', w.handoff)),
      h('div', { class: 'wall__foot' },
        N.ui.fold('wall:' + w.id, N.t('wall.detail'), null, function () {
          return h('dl', { class: 'wall__dl' }, line('wall.error', w.error), line('wall.tried', w.tried), line('wall.suspect', w.suspect),
            (w.evidence_items || []).length   /* Nader 2026-11-15: the wall's screenshots as thumbnails that open the lightbox, not bare paths */
              ? h('div', { class: 'wall__row' }, h('dt', { data: { i18n: 'wall.evidence' }, text: N.t('wall.evidence') }), h('dd', null, N.ui.thumbs(w.evidence_items)))
              : line('wall.evidence', (w.evidence || []).join(' · ')));
        }),
        h('button', { type: 'button', class: 'btn btn--ghost', on: { click: function () { var b = this; N.dom.copyText(text).then(function (ok) { N.dom.copied(b, ok); if (!ok) N.toast('toast.copyfail', { kind: 'warn' }); }); } } },
          N.dom.icon('copy', 20), h('span', { data: { i18n: 'common.copy' }, text: N.t('common.copy') }))));
  };
})(window.NJQA);
