/* Needs-you strip (ui-spec 8.12, ARCHITECTURE 10.1/10.5). Calm accent ground, impossible to miss, never red, never steals
   focus; slides in once (motion #2) when it first appears. One stable list (oldest first) inside one banner. */
(function (N) {
  'use strict';
  var h = N.dom.h;
  N.ui = N.ui || {};
  var KIND = { otp: ':key:', data: ':doc:', question: ':question:', other: ':chat:' };
  var RANK = { otp: 0, data: 1, other: 2, question: 3 };   /* an OTP times out: it always comes first */

  /* the agent that asks: the window name «AGENT: t-r2» carries it */
  function askerOf(n) { var m = /AGENT:\s*([\w.-]+)/i.exec(n.where || ''); return m ? m[1] : null; }
  N.ui.needsAsker = askerOf;

  /* Which needs still wait on the user (2026-11-11): open, not closed here a moment ago (the file is renamed; the projection catches up),
     and not of a deleted ticket (its work has ended). The strip, the tab badge, the window title, the cards and the crew all use it. */
  var gone = Object.create(null);
  function deletedKey(key) { var s = N.hier && N.hier.services().filter(function (x) { return x.key === key; })[0]; return !!s && N.hier.taskOf(s) === 'deleted'; }
  N.needs = {
    live: function (n) { return !!n && n.state === 'open' && !gone[n.id] && !(n.service && deletedKey(n.service)); },
    gone: function (id) { gone[id] = 1; }
  };

  /* needsStrip(needs, {services: {key: name_ar}, onOpen(need), onDismiss(need) -> Promise}) ; returns null when nothing is open. */
  N.ui.needsStrip = function (needs, o) {
    o = o || {};
    var open = (needs || []).filter(N.needs.live)
      .sort(function (a, b) { return ((RANK[a.kind] == null ? 2 : RANK[a.kind]) - (RANK[b.kind] == null ? 2 : RANK[b.kind])) || (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1); });
    if (!open.length) return null;
    var now = Date.now();
    return h('section', { class: 'needs', attrs: { role: 'status', 'aria-live': 'polite' } },
      h('header', { class: 'needs__head' },
        h('span', { class: 'pill pill--accent' }, h('span', { class: 'pill__ico', attrs: { 'aria-hidden': 'true' } }, ':needs-you:'),
          N.profile && N.profile.name() ? h('span', { class: 'pill__word', text: N.profile.say('needs.title') }) : h('span', { class: 'pill__word', data: { i18n: 'needs.title' }, text: N.t('needs.title') })),
        h('span', { class: 'needs__count' }, N.t('needs.count', { n: open.length }))),
      h('ul', { class: 'needs__list' }, open.map(function (n) {
        var mins = n.at ? Math.max(0, Math.floor((now - +new Date(n.at)) / 60000)) : null;
        var name = o.services && n.service ? o.services[n.service] : null;
        var act = n.kind === 'otp' || !o.onOpen ? null
          : h('button', { type: 'button', class: 'btn btn--accent needs__go', on: { click: function () { o.onOpen(n); } } },
            h('span', { data: { i18n: 'needs.open.' + (n.kind === 'question' ? 'review' : 'detail') }, text: N.t('needs.open.' + (n.kind === 'question' ? 'review' : 'detail')) }));
        var x = o.onDismiss ? dismissBtn(n, o) : null;
        var who = askerOf(n), c = N.ui.guessType(who || (n.kind === 'question' ? 'leader' : ''));
        return h('li', { class: 'needs__i', data: { need: n.id, kind: n.kind } },
          h('span', { class: 'needs__who' }, N.ui.face(c, 40, 'needs', { key: 'need:' + n.id, still: o.still ? !!o.still(n) : false }),
            h('span', { class: 'needs__whoname' }, N.ui.cname(c), who ? h('bdi', { dir: 'ltr', class: 'code needs__whoid' }, who) : null)),
          h('span', { class: 'needs__kind', attrs: { 'aria-hidden': 'true' } }, KIND[n.kind] || KIND.other),
          h('div', { class: 'needs__body' },
            h('p', { class: 'needs__text' }, h('strong', { text: N.t('needs.kind.' + (n.kind || 'other')) + ' · ' }), h('bdi', { dir: 'auto' }, n.unclear ? N.t('needs.unclear', { who: N.ui.cname(c).textContent }) : (n.text || ''))),   /* a stored need that fails the plain-Arabic lint shows an Arabic headline; its own text waits below, collapsed */
            n.detail ? h('details', { class: 'needs__tech muted' }, h('summary', { text: N.t('needs.tech') }), h('p', { class: 'needs__techtext' }, h('bdi', { dir: 'auto' }, n.detail))) : null,
            h('p', { class: 'needs__where muted' },
              n.where ? h('span', null, n.kind === 'otp' ? N.t('needs.typeIn') : N.t('needs.where'), ' ', /^(Live|Review|History|Settings|Profile)$/.test(n.where) ? h('strong', { class: 'needs__win' }, N.t('tab.' + n.where.toLowerCase())) : h('bdi', { dir: 'ltr', class: 'code needs__win' }, n.where)) : null,   /* a hub tab is named in the UI language; a window title stays as written */
              name ? h('span', null, ' · ', h('bdi', { dir: 'rtl', lang: 'ar' }, name)) : null,
              n.service ? h('span', null, ' · ', h('bdi', { dir: 'ltr', class: 'code' }, n.service)) : null)),
          h('span', { class: 'needs__age' }, mins == null ? '' : mins >= 60 ? h('span', { class: 'num' }, N.fmt.ago(n.at, now)) : h('bdi', { dir: 'ltr', class: 'num' }, N.t('needs.age', { n: mins })))   /* an old need reads «قبل 3 س» / «قبل 8 ي», not thousands of minutes */,
          h('span', { class: 'needs__acts' }, act, x));
      })));
  };

  /* :close: closes a need without a decision; it asks in place first (the agent carries on without it; a Review question goes back to undecided) */
  function dismissBtn(n, o) {
    var box = h('span', { class: 'needs__dis' }), q = /^question\//.test(n.id), up = !!n.service && (q || N.bridge.state() === 'up');
    function row(on) { var li = box.closest('.needs__i'); if (li) li.classList.toggle('is-asking', on); }
    function idle() {
      row(false); N.dom.clear(box).appendChild(h('button', { type: 'button', class: 'btn btn--ghost needs__x', disabled: !up, title: up ? null : N.t('control.nobridge'), on: { click: ask } },
        N.dom.icon('x', 20), h('span', { text: N.t('needs.dismiss') })));
    }
    function ask() {
      row(true); N.dom.clear(box).appendChild(h('span', { class: 'needs__ask', attrs: { role: 'alert' } },
        h('span', { class: 'needs__askq', text: N.t(q ? 'needs.dismiss.q.question' : 'needs.dismiss.q') }),
        h('button', { type: 'button', class: 'btn btn--accent', data: { act: 'dismiss-yes' }, on: { click: function (ev) {
          ev.currentTarget.disabled = true;
          Promise.resolve(o.onDismiss(n)).then(function () { N.needs.gone(n.id); N.toast('needs.dismissed'); if (o.onChange) o.onChange(); },
            function (e) { idle(); N.toast('control.failed', { params: { msg: N.bridge.errText(e) } }); });
        } } }, N.t('needs.dismiss.yes')),
        h('button', { type: 'button', class: 'btn', data: { act: 'dismiss-no' }, on: { click: function () { idle(); box.querySelector('button').focus(); } } }, N.t('control.no'))));
      box.querySelector('[data-act="dismiss-no"]').focus();
    }
    idle();
    return box;
  }
})(window.NJQA);
