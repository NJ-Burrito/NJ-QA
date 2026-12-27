/* «بريد Jira»: Live's page of Jira emails (#/live/mail), opened from its section on Live. It shows LOCAL/live/inbox.js, which mcp/lib/inbox.mjs writes after
   each look at Outlook Classic; «check now» asks for a look at once. Nothing here changes a mail.
     var v = N.ui.inboxView(backLink);   v.el · v.draw() */
(function (N) {
  'use strict';
  var h = N.dom.h, t = N.t;
  var KINDS = { assigned_me: 'person', mention: 'needs-you', comment: 'chat', status: 'route', assigned: 'people', attachment: 'clip', update: 'edit' };
  var SEEN = 'njqa:inbox-seen';

  function change(m, f) { return (m.changes || []).filter(function (c) { return c.field === f; })[0]; }
  function kindOf(m) { return m.kind !== 'update' ? m.kind : change(m, 'Status') ? 'status' : change(m, 'Attachment') ? 'attachment' : 'update'; }
  function field(f) { return N.i18n.has('ibx.c.' + f) ? t('ibx.c.' + f) : f; }
  function ltr(x) { return h('bdi', { dir: 'ltr' }, x); }
  function facets(m) { return { kind: kindOf(m), status: (change(m, 'Status') || {}).to, who: m.actor, day: N.fmt.date(m.at) }; }
  function clusters(items) {
    function chips(id, emoji, word) {
      var v = {}; items.forEach(function (m) { var x = facets(m)[id]; if (x) v[x] = 1; });
      return { id: id, label: t('ibx.f.' + id), chips: Object.keys(v).sort().map(function (x) { return { value: x, emoji: ':' + (emoji || KINDS[x]) + ':', word: word ? word(x) : x }; }) };
    }
    var day = chips('day', 'clock'); day.chips.reverse();
    return [chips('kind', '', function (x) { return t('ibx.k.' + x); }), chips('status', 'route'), chips('who', 'person'), day];
  }
  function changeLine(c) {
    return [field(c.field), ': ', c.from ? [t('ibx.from'), ' ', h('bdi', {}, c.from), ' ', t('ibx.to'), ' '] : null, h('b', {}, h('bdi', {}, c.to))];
  }

  function row(m, pick) {
    var k = kindOf(m), c = (m.changes || [])[0];
    return h('button', { type: 'button', class: 'ibx__row' + (m.isNew ? ' is-new' : ''), attrs: { 'aria-current': m.on ? 'true' : 'false' }, on: { click: function () { pick(m.mid); } } },
      h('span', { class: 'ibx__top' }, N.dom.icon(KINDS[k], 20), h('b', {}, ltr(m.key)), m.isNew ? h('span', { class: 'ibx__new', text: t('ibx.isNew') }) : null, h('span', { class: 'ibx__at muted' }, ltr(N.fmt.dt(m.at)))),
      h('span', { class: 'ibx__t', dir: N.fmt.dir(m.title), text: m.title }),
      h('span', { class: 'muted' }, h('bdi', {}, m.actor), ' · ', c ? changeLine(c) : t('ibx.k.' + k)));
  }
  function preview(m) {
    if (!m) return h('p', { class: 'muted', text: t('ibx.pick') });
    return h('article', { class: 'ibx__mail' },
      h('p', { class: 'ibx__top' }, h('b', {}, ltr(m.key)), h('span', { text: t('ibx.k.' + kindOf(m)) }), h('span', { class: 'ibx__at muted' }, ltr(N.fmt.dt(m.at)))),
      h('h2', { class: 'ibx__h', dir: N.fmt.dir(m.title), text: m.title }),
      h('p', {}, h('bdi', {}, m.actor)),
      (m.changes || []).map(function (c) { return h('p', { class: 'ibx__chg' }, changeLine(c)); }),
      m.text ? h('div', { class: 'ibx__text read' }, m.text.split('\n').map(function (l) { return h('p', { dir: N.fmt.dir(l), text: l }); })) : null,
      /^https?:\/\//.test(m.url || '') ? h('a', { class: 'btn btn--accent', href: m.url, target: '_blank', rel: 'noopener' }, N.dom.icon('link', 20), h('span', { text: t('ibx.jira') })) : null);
  }

  N.ui.inboxView = function (back) {
    var before = N.ls.get(SEEN, ''), sortBy = N.ls.get('njqa:inbox-sort', 'new'), query = '', picked = '', painted = null;
    var kept = N.ui.filterBar.get('inbox'); delete kept.day; N.ls.set('njqa:filter:inbox', kept);   /* a day chosen yesterday would hide today's mail */
    function cmp(a, b) {
      var late = a.at < b.at ? 1 : a.at > b.at ? -1 : 0;
      return sortBy === 'old' ? -late : sortBy === 'key' ? a.key.localeCompare(b.key, 'en', { numeric: true }) || late : sortBy === 'who' ? a.actor.localeCompare(b.actor) || late : late;
    }
    var state = h('span', { class: 'muted' }), said = h('span', { role: 'status', class: 'ibx__said' }), filters = h('div'), list = h('div'), none = h('div');
    var read = h('section', { class: 'card ibx__pane ibx__read', attrs: { tabindex: '0', 'aria-label': t('ibx.pick') } });
    var check = h('button', { type: 'button', class: 'btn btn--accent', data: { act: 'mail-check' }, on: { click: refresh } }, N.dom.icon('refresh', 20), h('span', { text: t('ibx.refresh') }));
    var find = h('input', { type: 'search', class: 'input', data: { part: 'find' }, attrs: { placeholder: t('ibx.search'), 'aria-label': t('ibx.search') }, on: { input: function () { query = find.value.trim().toLowerCase(); draw(); } } });
    var sort = h('select', { class: 'input', data: { part: 'sort' }, attrs: { 'aria-label': t('ibx.sort') }, on: { change: function () { sortBy = sort.value; N.ls.set('njqa:inbox-sort', sortBy); draw(); } } },
      ['new', 'old', 'key', 'who'].map(function (s) { return h('option', { value: s, text: t('ibx.s.' + s) }); }));
    sort.value = sortBy;
    var el = h('section', { class: 'ibx' }, h('header', { class: 'ibx__bar' }, back, h('h2', { class: 'ibx__title', text: t('ibx.title') }), state, said, check),
      h('div', { class: 'ibx__find' }, find, sort), filters,
      h('div', { class: 'ibx__cols' }, h('section', { class: 'card ibx__pane', attrs: { 'aria-label': t('ibx.list') } }, list, none), read));

    function draw() {
      var d = N.store.get('inbox') || { items: [] };
      var found = d.items.filter(function (m) { return !query || [m.key, m.title, m.actor, m.text].concat((m.changes || []).map(function (c) { return c.from + ' ' + c.to; })).join(' ').toLowerCase().indexOf(query) >= 0; });
      var fb = N.ui.filterBar({ tab: 'inbox', emoji: ':filter:', label: t('ibx.filter'), words: 'ibx', items: found, facets: facets, clusters: clusters(d.items), onChange: draw });
      state.textContent = [t('ibx.total', { n: d.items.length }), d.reason ? t('ibx.r.' + d.reason) : '', d.scanned ? t('ibx.checked', { at: N.fmt.hm(d.scanned) }) : ''].filter(Boolean).join(' · ');
      N.dom.clear(filters); if (fb.el && d.items.length) filters.appendChild(fb.el);
      N.dom.list(list, fb.items.slice().sort(cmp).map(function (m) { return Object.assign({}, m, { isNew: m.seen > before, on: m.mid === picked }); }), 'mid', function (m, old) {
        if (old) { old.setAttribute('aria-current', m.on ? 'true' : 'false'); return old; }   /* a mail never changes: only the choice does, and the focus stays */
        return row(m, function (mid) { picked = mid; draw(); });
      });
      N.dom.clear(none);
      var e = fb.emptyEl() || (fb.items.length ? null : h('p', { class: 'muted', text: t(d.items.length ? 'ibx.noHit' : 'ibx.empty') })); if (e) none.appendChild(e);
      if (painted !== picked) { painted = picked; N.dom.clear(read).appendChild(preview(d.items.filter(function (m) { return m.mid === picked; })[0])); read.scrollTop = 0; }
      var last = d.items.reduce(function (a, m) { return m.seen > a ? m.seen : a; }, ''); if (last > N.ls.get(SEEN, '')) N.ls.set(SEEN, last);
    }
    function refresh() {
      /* 3 to 13 s on the owner's Outlook (2026-12-10): busy at once, and the seconds so far once it passes one; the scan reports no count, so no bar is faked */
      var t0 = Date.now(), tick = setInterval(function () { N.dom.setText(said, ':waiting: ' + t('ibx.checking') + ' ' + t('ibx.elapsed', { n: Math.round((Date.now() - t0) / 1000) })); }, 1000);
      check.disabled = true; said.setAttribute('aria-busy', 'true'); N.dom.setText(said, ':waiting: ' + t('ibx.checking'));
      N.bridge.call('inbox.scan').finally(function () { clearInterval(tick); said.setAttribute('aria-busy', 'false'); }).then(function (r) {
        return N.live.load('inbox').then(function () { said.textContent = r.ok ? t(r.new ? 'ibx.got' : 'ibx.got0', { n: r.new }) : t('ibx.r.' + r.reason); });
      }).catch(function (e) { said.textContent = t(e.code === 'bridge_down' ? 'ibx.bridge' : 'ibx.r.failed'); }).then(function () { check.disabled = false; });
    }
    return { el: el, draw: draw };
  };
})(window.NJQA);
