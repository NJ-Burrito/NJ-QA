/* Note card (ui-spec 8.8, ARCHITECTURE 10.2). Fixed block order, every block keeps its slot («Nothing» when empty):
   verdict pill + one plain sentence · :target: expected · :flask: what we did · :preview-check: what we saw · criteria table · :undo: override ·
   :next: next step · evidence thumbs · folded: original text, interpretation · decision bar.
   Also the shared fold (lazy body, remembered per item) and block helpers. */
(function (N) {
  'use strict';
  var h = N.dom.h;
  N.ui = N.ui || {};
  var openFolds = Object.create(null);

  /* fold(id, summary, count|null, build) : <details> whose body is built on first open; open state survives re-renders. */
  function fold(id, summary, count, build) {
    var d = h('details', { class: 'fold', data: { fold: id } },
      h('summary', { class: 'fold__sum' }, h('span', { class: 'fold__chev', attrs: { 'aria-hidden': 'true' } }, N.dom.icon('chevron', 18)),
        h('span', null, summary), count != null ? h('bdi', { dir: 'ltr', class: 'num fold__n' }, '(' + count + ')') : null));
    var built = false;
    function ensure() { if (!built) { built = true; d.appendChild(h('div', { class: 'fold__body' }, build())); } }
    d.addEventListener('toggle', function () { openFolds[id] = d.open; if (d.open) ensure(); });
    if (openFolds[id]) { ensure(); d.open = true; }
    return d;
  }

  function nothing() { return h('p', { class: 'nothing', data: { i18n: 'common.nothing' }, text: N.t('common.nothing') }); }
  function para(text) { return text ? h('p', { class: 'read' }, text) : nothing(); }
  function block(emoji, key, content, cls) {
    return h('section', { class: 'blk' + (cls ? ' ' + cls : '') },
      h('h4', { class: 'blk__h' }, h('span', { class: 'blk__emo', attrs: { 'aria-hidden': 'true' } }, emoji), h('span', { data: { i18n: key }, text: N.t(key) })),
      content);
  }

  var RESULT = { pass: 'fixed', fail: 'not-fixed', blocked: 'blocked', 'n/a': 'none' };
  var RESULT_EMO = { pass: ':done:', fail: ':not-fixed:', blocked: ':blocked:', 'n/a': ':ring:' };
  function criteria(list) {
    if (!list || !list.length) return nothing();
    return h('table', { class: 'crit' },
      h('thead', null, h('tr', null,
        h('th', { scope: 'col', class: 'crit__n', text: '#' }),
        h('th', { scope: 'col', data: { i18n: 'note.crit.text' }, text: N.t('note.crit.text') }),
        h('th', { scope: 'col', class: 'crit__r', data: { i18n: 'note.crit.result' }, text: N.t('note.crit.result') }))),
      h('tbody', null, list.map(function (c, i) {
        var tok = N.verdicts.get(RESULT[c.result] || 'none').token;
        return h('tr', null,
          h('td', { class: 'num crit__n' }, String(i + 1)),
          h('td', null, h('span', { class: 'read' }, c.text), c.detail ? h('span', { class: 'crit__d muted' }, c.detail) : null),
          h('td', { class: 'crit__r' }, h('span', { class: 'rpill st-' + tok },
            h('span', { attrs: { 'aria-hidden': 'true' } }, RESULT_EMO[c.result] || ':ring:'),
            h('span', { data: { i18n: 'crit.' + c.result }, text: N.t('crit.' + c.result) }))));
      })));
  }

  function override(n) {
    if (n.override) {
      return h('p', { class: 'read' }, verdictInline(n.override.from), ' → ', verdictInline(n.override.to), ' · ',
        h('span', { class: 'muted', text: N.t('note.by.' + (n.override.by || 'leader')) }), h('br'), n.override.reason || '');
    }
    if (n.tester_verdict && n.tester_verdict !== n.verdict) {
      return h('p', { class: 'read' }, h('span', { text: N.t('note.testerSaid') }), ' ', verdictInline(n.tester_verdict), ' · ',
        h('span', { text: N.t('note.nowIs') }), ' ', verdictInline(n.verdict));
    }
    return nothing();
  }
  function verdictInline(k) { var g = N.verdicts.get(k); return h('span', { class: 'vinl st-' + g.token }, g.emoji + ' ' + N.verdicts.word(k)); }

  function nextStep(a) {
    if (!a || (!a.text && (!a.kind || a.kind === 'none'))) return nothing();
    return h('p', { class: 'read' }, a.kind ? h('strong', { class: 'nstep__k', text: N.t('action.' + a.kind) }) : null,
      a.kind && a.text ? ' · ' : null, a.text || '',
      a.retest_due ? h('span', { class: 'muted' }, ' · ', N.t('action.due'), ' ', h('bdi', { dir: 'ltr', class: 'num' }, a.retest_due)) : null);
  }

  N.ui.noteCard = function (n, o) {
    o = o || {};
    var v = N.verdicts.get(n.verdict);
    var head = h('header', { class: 'ncard__head' },
      h('div', { class: 'ncard__verdict' }, N.verdicts.pill(n.verdict), h('p', { class: 'ncard__line' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':scale: '), n.headline || n.title || '')),
      h('p', { class: 'ncard__meta muted' },
        h('bdi', { dir: 'ltr', class: 'num' }, '#' + (n.stage_order != null ? n.stage_order : '')), ' · ',
        h('bdi', { dir: 'ltr', class: 'code' }, n.id), ' · ', h('span', null, n.title || ''),
        n.jira && n.jira.status ? h('span', null, ' · ', h('bdi', { dir: 'ltr', class: 'code' }, 'Jira ' + n.jira.status)) : null,
        n.side ? h('span', null, ' · ', N.t('side.' + n.side)) : null));
    var patched = n.tampered ? h('p', { class: 'patched', attrs: { role: 'note' } },
      h('span', { attrs: { 'aria-hidden': 'true' } }, ':flask: '), h('strong', { data: { i18n: 'note.patched' }, text: N.t('note.patched') }), ' · ',
      h('bdi', { dir: 'ltr', class: 'code' }, n.tampered.file + ':' + n.tampered.line), ' · ', h('bdi', { dir: 'ltr', class: 'code' }, n.tampered.pattern)) : null;
    var notDelivered = n.verdict === 'not-delivered' ? h('p', { class: 'fyi' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':not-delivered: '),
      N.t('note.notDelivered', { status: (n.jira && n.jira.status) || '?' })) : null;
    var tooNew = n.verdict === 'too-new' ? h('p', { class: 'fyi fyi--new' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':too-new: '), N.t('note.tooNew')) : null;

    var art = h('article', { class: 'ncard card st-' + v.token, attrs: { tabindex: '-1', 'aria-label': n.id + ' ' + N.verdicts.word(n.verdict) }, data: { item: o.itemKey || ('note:' + n.id), verdict: n.verdict } },
      head, patched, notDelivered, tooNew,
      block(':target:', 'note.expected', para(n.expected)),
      block(':flask:', 'note.did', para(n.test_action)),
      block(':preview-check:', 'note.saw', para(n.current)),
      block(':clipboard:', 'note.criteria', criteria(n.criteria)),
      block(':undo:', 'note.override', override(n)),
      block(':next:', 'note.next', nextStep(n.proposed_action)),
      block(':evidence:', 'note.evidence', N.ui.thumbs(n.evidence), 'blk--ev'),
      h('div', { class: 'ncard__folds' },
        fold('src:' + n.id, N.t('note.source'), null, function () { return h('pre', { class: 'srctext read' }, n.source || N.t('common.nothing')); }),
        fold('int:' + n.id, N.t('note.interp'), (n.interp || []).length + (n.said || []).length, function () {
          var rows = (n.interp || []).map(function (x) { return h('li', null, h('strong', { text: N.t('who.' + x.who) + ': ' }), x.text); });
          (n.said || []).forEach(function (s) { rows.push(h('li', null, h('strong', { text: N.t('who.nader') + ': ' }), s)); });
          return rows.length ? h('ul', { class: 'interp read' }, rows) : nothing();
        })));
    if (o.onSave) {
      art.appendChild(N.ui.decisionBar({ id: o.itemKey || ('note:' + n.id), decision: o.decision, onSave: o.onSave,
        noApprove: !!n.tampered, noApproveWhy: n.tampered ? N.t('note.patchedWhy') : '' }));
    }
    return art;
  };

  N.ui.fold = fold;
  N.ui.block = block;
  N.ui.para = para;
  N.ui.nothing = nothing;
  N.ui.verdictInline = verdictInline;
})(window.NJQA);
