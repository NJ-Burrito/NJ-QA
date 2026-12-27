/* The four guard chips, always in this order: preflight · preview-check · patch scan · budget (ARCHITECTURE 10.4).
   Each chip = emoji + guard word + state word, coloured by state, and a button: it opens the chip's detail under the row
   (2026-11-10, Nader: «there was a warning but I couldn't see what it is about, or act on it»): why the state is what it is, what
   was recorded, when, the reference, the file it rests on (open / copy path), the Monitor's headlines about it, and the actions that fit:
   acknowledge a warning or failure, open the related wall, request or review. One chip is open per card; the choice survives a redraw. */
(function (N) {
  'use strict';
  var h = N.dom.h;
  N.ui = N.ui || {};
  var ORDER = ['preflight', 'preview_check', 'tamper', 'budget'];
  var ICON = { preflight: 'preflight', preview_check: 'preview-check', tamper: 'patch-scan', budget: 'budget' };
  var opened = Object.create(null);   /* card id (run/service) -> the open guard name */

  function stateOf(g) { g = g || { state: 'none' }; return /^(ok|warn|fail|none)$/.test(g.state) ? g.state : 'none'; }

  /* the one-line reason a chip is in its state (strings guard.why.<guard>.<case>) */
  function whyKey(name, g) {
    var st = stateOf(g), k = 'guard.why.' + name + '.';
    if (name === 'preflight' && st === 'warn') return k + (g.msg && g.msg.k === 'g.pre.formOnly' ? 'warn.form' : 'warn.tracker');
    if (name === 'preview_check' && g.waiting) return k + 'wait';
    if (name === 'tamper' && st === 'ok' && g.live) return k + 'ok.live';
    if (name === 'budget' && st === 'none' && g.cause === 'no-agents') return k + 'none.agents';
    return k + st;
  }

  /* the budget why-texts quote the service's own warn and stop (from the guard's message params), never a fixed figure; Arabic reads «مليون / ألف» */
  function whyParams(name, g) {
    if (name !== 'budget') return null;
    var p = (g && g.msg && g.msg.p) || {}, T = N.notifyTypes || window.NJQA_NOTIFY_TYPES;
    function fig(k, d) {
      k = Number(k) || d;
      if (N.i18n.lang === 'ar' && T && T.tokensAr) return T.tokensAr(k);
      return k >= 1000 ? (Math.round(k / 100) / 10).toFixed(1) + 'M' : k + 'k';
    }
    return { budget: fig(p.budget, 3000), stop: fig(p.stop, 4000) };
  }

  function stateWord(g) { return g && g.waiting ? N.t('guard.wait') : N.verdicts.word(stateOf(g)); }

  function chip(name, g, o, isOpen, id, toggle) {
    g = g || { state: 'none', text: '' };
    var st = stateOf(g), v = N.verdicts.get(st);
    var tip = N.fmt.msg(g) + (g.ref ? ' · ' + g.ref : '');
    return h('li', { class: 'gchip st-' + v.token, data: { guard: name, state: st, acked: g.acked ? '1' : null } },
      h('button', { type: 'button', class: 'gchip__btn', title: tip, attrs: { 'aria-expanded': isOpen ? 'true' : 'false', 'aria-controls': id },
        on: { click: function () { toggle(name); } } },
        h('span', { class: 'gchip__ico', attrs: { 'aria-hidden': 'true' } }, v.emoji),
        N.dom.icon(ICON[name], 16, 'gchip__gi'),
        h('span', { class: 'gchip__name', data: { i18n: 'guard.' + name }, text: N.t('guard.' + name) }),
        h('span', { class: 'gchip__state', text: stateWord(g) }),
        g.acked ? h('span', { class: 'gchip__ack', title: N.t('guard.acked', { who: g.acked.by || '', time: N.fmt.hm(g.acked.at) }), attrs: { 'aria-hidden': 'true' } }, '✓') : null,
        h('span', { class: 'sr' }, tip)));
  }

  function fact(label, value) {
    return value ? [h('dt', { text: label }), h('dd', null, value)] : null;
  }

  function detail(name, g, o, id) {
    g = g || { state: 'none', text: '' };
    var st = stateOf(g), v = N.verdicts.get(st);
    var acts = [];
    if (g.file && g.file.url) {
      acts.push(h('a', { class: 'btn btn--ghost gd__open', href: g.file.url, target: '_blank', rel: 'noopener' }, N.dom.icon('folder', 16), h('span', { text: N.t('guard.act.open') })));
      acts.push(h('button', { type: 'button', class: 'btn btn--ghost gd__copy', on: { click: function () { var b = this; N.dom.copyText(N.fmt.winPath(g.file.url) || g.file.path).then(function (ok) { N.dom.copied(b, ok); if (!ok) N.toast('toast.copyfail', { kind: 'warn' }); }); } } },
        N.dom.icon('copy', 16), h('span', { text: N.t('guard.act.copy') })));
    }
    var canAct = o.run && o.key && /^(warn|fail)$/.test(st);
    if (canAct && !g.acked) {
      acts.push(h('button', { type: 'button', class: 'btn btn--accent gd__ack', on: { click: function (ev) {
        var b = ev.currentTarget; b.disabled = true;
        N.bridge.call('service.ack', { run: o.run, key: o.key, guard: name }).then(function () { N.toast('guard.ack.done'); },
          function (e) { b.disabled = false; N.toast('guard.ack.fail', { params: { msg: N.bridge.errText(e) } }); });
      } } }, N.dom.icon('check', 16), h('span', { text: N.t('guard.act.ack') })));
    }
    if (o.run && o.key && (st === 'fail' || name === 'preview_check' || name === 'tamper') && st !== 'none') {
      acts.push(h('button', { type: 'button', class: 'btn btn--ghost gd__review', on: { click: function () { N.router.go('review', { run: o.run, key: o.key }); } } }, h('span', { text: N.t('guard.act.review') })));
    }
    if (o.run && o.key && /^(warn|fail)$/.test(st) && (o.walls || []).length) {
      var w = o.walls[0];
      acts.push(h('button', { type: 'button', class: 'btn btn--ghost gd__wall', on: { click: function () { N.goto({ tab: 'live', run: o.run, service: o.key, wall: w.id }); } } }, h('span', { text: N.t('guard.act.wall', { id: w.id }) })));
    }
    if (o.run && o.key && /^(warn|fail)$/.test(st) && (o.needs || []).length) {
      var nd = o.needs[0];
      acts.push(h('button', { type: 'button', class: 'btn btn--ghost gd__need', on: { click: function () { N.goto({ tab: 'live', run: o.run, service: o.key, need: nd.id }); } } }, h('span', { text: N.t('guard.act.need') })));
    }
    var problems = g.problems && g.problems.length ? g.problems : g.hits && g.hits.length ? g.hits : null;
    return h('section', { class: 'gd st-' + v.token, id: id, data: { guard: name }, attrs: { 'aria-label': N.t('guard.' + name) } },
      h('header', { class: 'gd__head' },
        h('span', { attrs: { 'aria-hidden': 'true' } }, v.emoji), h('strong', { text: N.t('guard.' + name) }), h('span', { class: 'gd__st', text: stateWord(g) }),
        g.acked ? h('span', { class: 'gd__acked' }, '✓ ', N.t('guard.acked', { who: g.acked.by || '', time: N.fmt.hm(g.acked.at) })) : null),
      h('p', { class: 'gd__why read', text: N.t(whyKey(name, g), whyParams(name, g)) }),
      h('dl', { class: 'gd__facts' },
        fact(N.t('guard.detail.recorded'), g.text || g.msg ? h('bdi', { dir: 'auto' }, N.fmt.msg(g)) : null),
        fact(N.t('guard.detail.when'), g.at ? h('bdi', { dir: 'ltr', class: 'num' }, N.fmt.dt(g.at)) : null),
        fact(N.t('guard.detail.ref'), g.ref ? h('bdi', { dir: 'ltr', class: 'code' }, g.ref) : null),
        fact(N.t('guard.detail.file'), g.file ? h('bdi', { dir: 'ltr', class: 'code' }, g.file.path) : null)),
      problems ? h('ul', { class: 'gd__list read' }, problems.slice(0, 6).map(function (p) { return h('li', null, h('bdi', { dir: 'auto' }, p)); })) : null,
      g.related && g.related.length ? h('div', { class: 'gd__rel' }, h('h5', { text: N.t('guard.detail.related') }),
        h('ul', { class: 'gd__list read' }, g.related.map(function (r) { return h('li', null, h('bdi', { dir: 'ltr', class: 'num muted' }, N.fmt.hm(r.at)), ' ', h('bdi', { dir: 'auto' }, r.text)); }))) : null,
      acts.length ? h('div', { class: 'gd__acts' }, acts) : null);
  }

  /* guardChips(guards, {run, key, walls: [open walls of the service], needs: [open needs], expand}) */
  N.ui.guardChips = function (guards, o) {
    guards = guards || {};
    o = o || {};
    var cardId = o.key ? (o.run || '') + '/' + o.key : 'anon';   /* the Review header has no run and key to offer: one shared slot */
    var detailId = 'gd-' + String(cardId).replace(/[^\w-]/g, '_');
    var root = h('div', { class: 'guards' });

    function toggle(name) { opened[cardId] = opened[cardId] === name ? null : name; paint(); }
    function paint() {
      N.dom.clear(root);
      var cur = opened[cardId];
      var list = h('ul', { class: 'gchips', attrs: { 'aria-label': N.t('guard.label') } }, ORDER.map(function (k) { return chip(k, guards[k], o, cur === k, detailId, toggle); }));
      root.appendChild(list);
      if (cur && ORDER.indexOf(cur) >= 0) root.appendChild(detail(cur, guards[cur], o, detailId));
      else {
        /* a failure still shows its text and ref without a click (the old strip), since a red chip should never hide its cause */
        var fails = o.expand === false ? [] : ORDER.filter(function (k) { return guards[k] && guards[k].state === 'fail' && !guards[k].acked; });
        if (fails.length) root.appendChild(h('ul', { class: 'gfail' }, fails.map(function (k) {
          var g = guards[k];
          return h('li', { class: 'gfail__i' },
            h('strong', { data: { i18n: 'guard.' + k }, text: N.t('guard.' + k) }), ' ',
            h('bdi', { class: 'gfail__t', dir: 'auto' }, N.fmt.msg(g)),
            g.ref ? h('span', { class: 'gfail__sep', attrs: { 'aria-hidden': 'true' } }, ' · ') : null,
            g.ref ? h('bdi', { dir: 'ltr', class: 'code gfail__ref' }, g.ref) : null);
        })));
      }
    }
    paint();
    return root;
  };
  N.ui.guardChips.ORDER = ORDER;
  N.ui.guardChips.whyKey = whyKey;
})(window.NJQA);
