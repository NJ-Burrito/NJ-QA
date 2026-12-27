/* Decision bar (ui-spec 8.10, ARCHITECTURE 10.2 + Owner decision 1). Four buttons, same place on every card:
   :done: Approve (one click), :edit: Edit, :not-fixed: Reject, :question: Question (these three need a note: Enter saves, Shift+Enter new line, Esc cancels).
   Approve is the only accent fill; nothing is coloured green/red (the decision is Nader's, not a result).
   A decided card (Nader 2026-11-19: «edit the decision according to the existing decisions») shows the decision it carries and, beside it,
   «غيّر القرار» with the same four buttons in the same order, the current one pressed: one click to approve, two for the ones that need a
   note (the note box opens with the current note when the decision stays the same). Every change keeps the previous state in the item's
   `history` (hub/js/core/journal.js and mcp/lib/decisions.mjs: {decision, note, who, ts}, last 20); «سجل القرار» lists it as old → new, who, when, note.
   The bar is a view: it calls o.onSave(decision, note) and the tab writes through N.decide. */
(function (N) {
  'use strict';
  var h = N.dom.h;
  N.ui = N.ui || {};
  var KINDS = ['approve', 'edit', 'reject', 'question'];
  var EMOJI = { approve: ':done:', edit: ':edit:', reject: ':not-fixed:', question: ':question:' };

  function t(k) { return N.t(k); }
  /* "by Nader :bolt:": the profile name for the user's own decisions, the recorded name for anyone else */
  function byline(who) {
    var mine = !N.profile || N.profile.isMe(who), n = mine ? (N.profile && N.profile.name()) : who;
    return n ? N.t('dec.by', { name: n }) : t(mine ? 'dec.byYou' : 'dec.byOther');
  }
  function label(k) { return h('span', { data: { i18n: 'dec.' + k }, text: t('dec.' + k) }); }
  function word(d) { return d ? EMOJI[d] + ' ' + t('dec.done.' + d) : t('dst.undecided'); }

  /* The states an item went through, oldest first. The two writers keep `history` in opposite orders (the hub newest first, MCP oldest
     first), so the order comes from the stamps, never from the array. */
  function states(d) {
    var all = ((d && d.history) || []).filter(function (x) { return x && x.decision; }).map(function (x) { return { decision: x.decision, note: x.note || '', who: x.who || '', ts: x.ts || '' }; });
    if (!all.length) return all;
    all.sort(function (x, y) { return String(x.ts) < String(y.ts) ? -1 : String(x.ts) > String(y.ts) ? 1 : 0; });
    all.push({ decision: d.raw === undefined ? d.decision : d.raw, note: d.note || '', who: d.who || '', ts: d.ts || '' });
    return all;
  }
  function historyFold(id, d) {
    var all = states(d);
    if (!all.length) return null;
    var rtl = !!(N.i18n.isRtl && N.i18n.isRtl());
    return N.ui.fold('dech:' + id, t('dec.history'), all.length, function () {
      var rows = [];
      for (var i = all.length - 1; i >= 0; i--) {
        var s = all[i], from = i ? all[i - 1].decision : null;
        /* the same decision again (taken, undone, taken again: an undone state is not stored) reads as that decision, not «approved → approved» */
        rows.push(h('li', { class: 'dhist__row', dir: rtl ? 'rtl' : 'ltr' },
          from === s.decision ? null : [h('span', { class: 'dhist__from muted', text: word(from) }), ' ',
            h('span', { attrs: { 'aria-hidden': 'true' } }, rtl ? '←' : '→'), h('span', { class: 'sr', text: ' ' + t('dec.hist.to') + ' ' }), ' '],
          h('strong', { class: 'dhist__to', text: word(s.decision) }),
          h('span', { class: 'muted' }, ' · ', h('bdi', { dir: 'ltr', class: 'num' }, N.fmt.dt(s.ts)), ' · ', byline(s.who)),
          s.note ? h('p', { class: 'dhist__note' }, s.note) : null));
      }
      return h('ol', { class: 'dhist', attrs: { reversed: true } }, rows);
    });
  }

  /* decisionBar({id, decision, noApprove, noApproveWhy, onSave(decision, note)})   id: the item ('note:DEMO-1'), names its history fold */
  N.ui.decisionBar = function (o) {
    var cur = o.decision && o.decision.decision ? o.decision : null;
    var answered = o.decision && o.decision.answer;
    var decided = !!cur && cur.decision !== 'question';
    var el = h('div', { class: 'dbar', attrs: { role: 'group', 'aria-label': t('dec.label') } });
    var box = null, pendingKind = null;

    function approve() {
      if (o.noApprove) return false;
      if (!(cur && cur.decision === 'approve')) o.onSave('approve', '');   /* already approved: nothing to save, nothing added to the history */
      return true;
    }
    var btns = h('div', { class: 'dbar__btns' + (decided ? ' dbar__btns--change' : ''), attrs: decided ? { role: 'group', 'aria-label': t('dec.change') } : null },
      decided ? h('span', { class: 'dbar__chg muted', data: { i18n: 'dec.change' }, text: t('dec.change') }) : null,
      KINDS.map(function (k) {
        if (k === 'approve' && o.noApprove) {
          return h('span', { class: 'dbar__noapp', title: o.noApproveWhy || '' },
            h('span', { attrs: { 'aria-hidden': 'true' } }, ':flask:'), h('span', { data: { i18n: 'dec.noApprove' }, text: t('dec.noApprove') }));
        }
        var on = !!cur && cur.decision === k;   /* the decision the card carries now */
        return h('button', { type: 'button', class: 'btn dbar__b dbar__b--' + k + (k === 'approve' && !decided ? ' btn--accent' : ''), data: { dec: k },
          disabled: on && k === 'approve',
          attrs: { 'aria-keyshortcuts': { approve: 'A', edit: 'E', reject: 'R', question: 'Q' }[k], 'aria-pressed': cur ? (on ? 'true' : 'false') : null },
          on: { click: function () { k === 'approve' ? approve() : open(k); } } },
          /* an action button carries the drawn decision icon (stamps on press); the saved state keeps emoji + word */
          N.icons ? N.dom.icon({ approve: 'approve', edit: 'edit', reject: 'reject', question: 'ask' }[k], 20, 'dbar__ico') : h('span', { class: 'dbar__emo', attrs: { 'aria-hidden': 'true' } }, EMOJI[k]), label(k));
      }));

    function open(k) {
      close();
      pendingKind = k;
      var ta = h('textarea', { class: 'dbar__ta', rows: 2, attrs: { 'aria-label': t('dec.noteFor.' + k), required: true } });
      if (cur && cur.decision === k && cur.note) ta.value = cur.note;
      var err = h('p', { class: 'dbar__err', attrs: { 'aria-live': 'polite' } });
      function back() { close(); var b = el.querySelector('[data-dec="' + k + '"]'); if (b) b.focus(); }
      function save() {
        var v = ta.value.trim();
        if (!v) { err.textContent = t('dec.noteRequired'); ta.setAttribute('aria-invalid', 'true'); if (N.fx) N.fx.shake(ta); ta.focus(); return; }
        if (cur && cur.decision === k && (cur.note || '').trim() === v) { back(); return; }
        o.onSave(k, v);
      }
      ta.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); save(); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); back(); }
      });
      box = h('div', { class: 'dbar__box', data: { kind: k } },
        h('label', { class: 'dbar__lbl' }, h('span', { attrs: { 'aria-hidden': 'true' } }, EMOJI[k]), ' ', h('span', { text: t('dec.noteFor.' + k) })),
        ta, err,
        h('div', { class: 'dbar__row' },
          h('span', { class: 'dbar__hint', data: { i18n: 'dec.hint' }, text: t('dec.hint') }),
          h('button', { type: 'button', class: 'btn', on: { click: close } }, h('span', { data: { i18n: 'dec.cancel' }, text: t('dec.cancel') })),
          h('button', { type: 'button', class: 'btn btn--accent', on: { click: save } }, h('span', { data: { i18n: 'dec.save' }, text: t('dec.save') }))));
      el.appendChild(box);
      ta.focus();
    }
    function close() { if (box && box.parentNode) box.parentNode.removeChild(box); box = null; pendingKind = null; }

    if (decided) {
      el.classList.add('is-decided');
      el.setAttribute('data-decision', cur.decision);
      el.appendChild(h('div', { class: 'dbar__now' },
        h('div', { class: 'dbar__done' },
          h('span', { class: 'dbar__emo', attrs: { 'aria-hidden': 'true' } }, EMOJI[cur.decision]),
          h('strong', { text: t('dec.done.' + cur.decision) }),
          h('span', { class: 'muted' }, ' · ', h('bdi', { dir: 'ltr', class: 'num' }, N.fmt.hm(cur.ts)), ' · ', byline(cur.who)),
          cur.note ? h('p', { class: 'dbar__note' }, cur.note) : null),
        btns));
    } else {
      if (cur && cur.decision === 'question') {
        el.appendChild(h('div', { class: 'dbar__q' + (answered ? ' is-answered' : '') },
          h('p', null, h('span', { attrs: { 'aria-hidden': 'true' } }, ':question: '), h('strong', { text: t('dec.yourQuestion') }), ' ', cur.note || ''),
          answered ? h('p', null, h('span', { attrs: { 'aria-hidden': 'true' } }, ':chat: '), h('strong', { text: t('dec.answer') }), ' ',
            cur.answer.text, h('span', { class: 'muted' }, ' · ', cur.answer.who || '', ' ', h('bdi', { dir: 'ltr', class: 'num' }, N.fmt.hm(cur.answer.ts))))
            : h('p', { class: 'muted', data: { i18n: 'dec.waitingAnswer' }, text: t('dec.waitingAnswer') })));
      }
      el.appendChild(btns);
    }
    var hist = historyFold(o.id || '', o.decision);
    if (hist) { hist.classList.add('dbar__hist'); el.appendChild(hist); }
    el._bar = { approve: approve, open: open, isOpen: function () { return !!pendingKind; } };
    return el;
  };
  N.ui.decisionBar.KINDS = KINDS;
  N.ui.decisionBar.EMOJI = EMOJI;
})(window.NJQA);
