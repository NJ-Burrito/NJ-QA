/* Finding row (ui-spec 8.9): one line (class word, title, where, agent chip, leader decision), expands in place into a
   note-card-style block. A kept finding without a Bug draft gets its own decision bar; one with a draft takes the draft's decision. */
(function (N) {
  'use strict';
  var h = N.dom.h;
  N.ui = N.ui || {};
  var CLASS_EMO = { defect: ':bug:', 'data-request': ':doc:', 'not-a-bug': ':reject:', duplicate: ':copy:' };
  var LEAD_EMO = { kept: ':pin:', merged: ':link:', dropped: ':trash:' };
  var LEAD_TOK = { kept: 'running', merged: 'too-new', dropped: 'waiting' };

  /* findingRow(f, {decision, onSave, onOpenDraft}) */
  N.ui.findingRow = function (f, o) {
    o = o || {};
    var ld = (f.leader && f.leader.decision) || 'kept';
    var id = 'fnd:' + f.id;
    var sum = h('summary', { class: 'frow__sum' },
      h('span', { class: 'frow__chev', attrs: { 'aria-hidden': 'true' } }, N.dom.icon('chevron', 18)),
      h('bdi', { dir: 'ltr', class: 'code frow__id' }, f.id),
      h('span', { class: 'frow__cls' }, h('span', { attrs: { 'aria-hidden': 'true' } }, CLASS_EMO[f['class']] || '•'), ' ', N.t('fclass.' + (f['class'] || 'defect'))),
      h('span', { class: 'frow__title' }, f.title || ''),
      N.ui.agentChip(f.agent),
      h('span', { class: 'rpill st-' + LEAD_TOK[ld] }, h('span', { attrs: { 'aria-hidden': 'true' } }, LEAD_EMO[ld]), h('span', { text: N.t('lead.' + ld) })));
    var d = h('details', { class: 'frow card', data: { item: 'finding:' + f.id, fold: id, decidable: ld !== 'dropped' && !f.draft ? '1' : '0' } }, sum);
    var built = false;
    function body() {
      var ev = (f.evidence || []).map(function (e) { return typeof e === 'string' ? { path: e, caption: N.fmt.basename(e) } : e; });
      var parts = [
        N.ui.block(':pin:', 'find.screen', N.ui.para(f.screen)),
        N.ui.block(':preview-check:', 'find.seen', N.ui.para(f.seen)),
        N.ui.block(':target:', 'find.expected', N.ui.para(f.expected)),
        N.ui.block(':compass:', 'find.leader', N.ui.para(f.leader && f.leader.why)),
        N.ui.block(':evidence:', 'note.evidence', N.ui.thumbs(ev), 'blk--ev')];
      if (f.draft) {
        parts.push(h('p', { class: 'frow__draft' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':link: '), N.t('find.inDraft'), ' ',
          h('button', { type: 'button', class: 'link', on: { click: function () { if (o.onOpenDraft) o.onOpenDraft(f.draft); } } }, h('bdi', { dir: 'ltr', class: 'code' }, f.draft))));
      } else if (o.onSave && ld !== 'dropped') {
        parts.push(N.ui.decisionBar({ id: 'finding:' + f.id, decision: o.decision, onSave: o.onSave }));
      }
      return h('div', { class: 'frow__body' }, parts);
    }
    function ensure() { if (!built) { built = true; d.appendChild(body()); } }
    d.addEventListener('toggle', function () { N.ui.findingRow.open[id] = d.open; if (d.open) ensure(); });
    if (N.ui.findingRow.open[id] || o.open) { ensure(); d.open = true; }
    if (o.decision && o.decision.decision && o.decision.decision !== 'question') d.classList.add('is-decided');
    if (o.decision && o.decision.decision) sum.appendChild(h('span', { class: 'frow__dec', attrs: { 'aria-label': N.t('dec.done.' + o.decision.decision) } }, N.ui.decisionBar.EMOJI[o.decision.decision]));
    return d;
  };
  N.ui.findingRow.open = Object.create(null);
})(window.NJQA);
