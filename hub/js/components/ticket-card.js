/* Bug draft card: what would be filed in Jira. Header (key, summary, priority | severity), then problem, steps, expected,
   actual in fixed order, images, folded raw Jira text, decision bar. */
(function (N) {
  'use strict';
  var h = N.dom.h;
  N.ui = N.ui || {};

  function list(items, ordered) {
    if (!items || !items.length) return N.ui.nothing();
    return h(ordered ? 'ol' : 'ul', { class: 'read tlist' }, items.map(function (x) { return h('li', null, x); }));
  }

  /* ticketCard(t, {decision, onSave, findings: [ids merged into it]}) */
  N.ui.ticketCard = function (t, o) {
    o = o || {};
    var art = h('article', { class: 'tcard card', attrs: { tabindex: '-1' }, data: { item: 'ticket:' + t.id } },
      h('header', { class: 'tcard__head' },
        h('div', { class: 'ncard__verdict' },
          h('span', { class: 'pill st-running' }, h('span', { class: 'pill__ico', attrs: { 'aria-hidden': 'true' } }, ':bug:'), h('span', { class: 'pill__word', text: N.t('ticket.draft') })),
          h('p', { class: 'ncard__line' }, t.summary || t.defect || '')),
        h('p', { class: 'ncard__meta muted' }, h('bdi', { dir: 'ltr', class: 'code' }, t.id), ' · ', t.key || '', ' · ',
          h('bdi', { dir: 'ltr', class: 'code' }, (t.priority || '?') + ' | ' + (t.severity || '?')),
          o.findings && o.findings.length ? h('span', null, ' · ', N.t('ticket.from'), ' ', h('bdi', { dir: 'ltr', class: 'code' }, o.findings.join(', '))) : null)),
      N.ui.block(':bug:', 'ticket.problem', list(t.problem)),
      N.ui.block(':route:', 'ticket.steps', list(t.steps, true)),
      N.ui.block(':done:', 'ticket.expected', list(t.expected)),
      N.ui.block(':not-fixed:', 'ticket.actual', list(t.actual)),
      N.ui.block(':clip:', 'note.evidence', N.ui.thumbs(t.images), 'blk--ev'),
      h('div', { class: 'ncard__folds' },
        N.ui.fold('raw:' + t.id, N.t('ticket.raw'), null, function () { return h('pre', { class: 'srctext read' }, t.raw || N.t('common.nothing')); }),
        N.ui.fold('refs:' + t.id, N.t('ticket.refs'), (t.refs || []).length, function () {
          return (t.refs || []).length ? h('ul', { class: 'read' }, t.refs.map(function (r) { return h('li', null, h('strong', { text: (r.label || '') + ': ' }), r.text || '', r.quote ? h('q', null, r.quote) : null); })) : N.ui.nothing();
        })));
    if (o.onSave) art.appendChild(N.ui.decisionBar({ id: 'ticket:' + t.id, decision: o.decision, onSave: o.onSave }));
    return art;
  };
})(window.NJQA);
