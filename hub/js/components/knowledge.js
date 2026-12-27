/* Settings › «:book: الدروس» › «:brain: المعرفة / Knowledge»: the short rules distilled from several lessons of ONE project (mcp/lib/knowledge.mjs), read and changed
   through the bridge (knowledge.list / knowledge.set / knowledge.distill: the same functions as the MCP tools knowledge_list / knowledge_set / knowledge_distill).
   Fixed block order: project + «استخلص» · state chips (emoji + word + number) · the entries grouped by topic · empty line.
   An entry: state pill (+ :warn: stale), confidence, the rule (the language of the hub first, its twin small), «المصادر (n)» (the source lessons), and the owner's
   buttons :done: اعتمد · :edit: عدّل · :archive: استبعد. Only these buttons activate anything: the bridge is the owner path. Nothing is deleted. */
(function (N) {
  'use strict';
  var h = N.dom.h, t = function (k, p) { return N.t(k, p); };
  var STATES = [['active', ':done:'], ['draft', ':note:'], ['retired', ':archive:']];
  var st = { state: 'idle', project: '', projects: [], entries: [], counts: { active: 0, draft: 0, retired: 0, stale: 0, total: 0 }, flt: '', open: {}, editing: null, busy: false };
  var els = null;

  function pick(e) { return N.bridge.errText(e) || String(e); }
  function ar() { return N.i18n.lang === 'ar'; }

  function load() {
    if (!N.bridge.up()) { st.state = 'down'; paint(); return Promise.resolve(); }
    if (st.state === 'idle') { st.state = 'loading'; paint(); }
    return N.bridge.call('knowledge.list', { project: st.project }).then(function (r) {
      st.project = r.project || st.project; st.projects = r.projects || []; st.entries = r.entries || []; st.counts = r.counts || st.counts;
      st.state = 'ok'; paint();
    }, function () { st.state = 'down'; paint(); });
  }
  function act(k, action, extra) {
    if (st.busy) return;
    st.busy = true;
    var args = { project: st.project, id: k.id, action: action };
    for (var x in (extra || {})) args[x] = extra[x];
    N.bridge.call('knowledge.set', args).then(function () {
      st.busy = false; st.editing = null; N.toast(t('kn.toast.' + (action === 'activate' ? 'activate' : action))); return load();
    }, function (e) { st.busy = false; N.toast('err.do', { kind: 'error', params: { why: pick(e) } }); });
  }
  function distill() {
    if (st.busy || !N.bridge.up()) return;
    st.busy = true; paint();
    N.bridge.call('knowledge.distill', { project: st.project }).then(function (r) {
      st.busy = false; N.toast(r.created.length ? t('kn.toast.distill', { n: r.created.length }) : t('kn.toast.distill0')); return load();
    }, function (e) { st.busy = false; paint(); N.toast('err.do', { kind: 'error', params: { why: pick(e) } }); });
  }

  function fchip(label, emoji, count, on, click, value) {
    return h('button', { type: 'button', class: 'btn fchip kn-f', attrs: { 'aria-pressed': on ? 'true' : 'false' }, data: { value: value }, on: { click: click } },
      emoji ? h('span', { class: 'fchip__emo', attrs: { 'aria-hidden': 'true' } }, emoji) : null,
      h('span', { class: 'fchip__w', text: label }), h('bdi', { dir: 'ltr', class: 'num fchip__n', text: String(count) }));
  }
  function chip(key, value, extra) {
    return h('span', { class: 'les-chip' + (extra ? ' ' + extra : '') }, h('span', { class: 'les-chip__k', text: t(key) }), value == null ? null : h('bdi', { dir: 'ltr', class: 'les-chip__v', text: String(value) }));
  }

  function editForm(k) {
    var a = h('textarea', { class: 'input', rows: 2, id: 'kn-ar-' + k.id, attrs: { dir: 'rtl' } }), e = h('textarea', { class: 'input', rows: 2, id: 'kn-en-' + k.id, attrs: { dir: 'ltr' } });
    a.value = k.statement_ar || ''; e.value = k.statement_en || '';
    var field = function (inp, key) { return h('div', { class: 'field' }, h('label', { class: 'field__label', for: inp.id, htmlFor: inp.id, text: t(key) }), inp); };
    return h('form', { class: 'kn-edit', on: { submit: function (ev) { ev.preventDefault(); } } },
      ar() ? [field(a, 'kn.edit.ar'), field(e, 'kn.edit.en')] : [field(e, 'kn.edit.en'), field(a, 'kn.edit.ar')],
      h('div', { class: 'row kn-acts' },
        h('button', { type: 'button', class: 'btn btn--primary kn-act', data: { act: 'save' }, on: { click: function () { act(k, 'edit', { statement_ar: a.value, statement_en: e.value }); } } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':save: '), h('span', { text: t('kn.edit.save') })),
        h('button', { type: 'button', class: 'btn kn-act', data: { act: 'cancel' }, on: { click: function () { st.editing = null; paint(); } } }, h('span', { text: t('kn.edit.cancel') }))));
  }

  function sources(k) {
    return h('ul', { class: 'kn-srcs', id: 'kn-srcs-' + k.id }, (k.sources_detail || []).map(function (s) {
      var emo = s.status === 'active' ? ':done:' : s.status === 'candidate' ? ':waiting:' : s.status === 'retired' ? ':archive:' : ':question:';
      return h('li', { class: 'kn-src', data: { id: s.id, status: s.status } },
        s.rule ? h('p', { class: 'kn-src__rule' }, h('bdi', { dir: 'auto', text: s.rule })) : h('p', { class: 'kn-src__rule muted', text: t('kn.src.missing') }),
        h('div', { class: 'kn-src__meta' }, h('span', { attrs: { 'aria-hidden': 'true' }, text: emo }), h('bdi', { dir: 'ltr', class: 'code', text: s.id }), h('span', { text: t('kn.src.hits', { n: '⁦' + s.hits + '⁩' }) })));
    }));
  }

  function card(k) {
    var emo = (STATES.filter(function (s) { return s[0] === k.status; })[0] || ['', ''])[1];
    var main = ar() ? (k.statement_ar || k.statement_en) : (k.statement_en || k.statement_ar), twin = ar() ? k.statement_en : k.statement_ar;
    var missing = ar() ? !k.statement_ar : !k.statement_en;
    var n = (k.sources || []).length, open = !!st.open[k.id];
    var btn = function (action, emoji, key, primary) {
      return h('button', { type: 'button', class: 'btn kn-act' + (primary ? ' btn--primary' : ''), data: { act: action }, disabled: st.busy,
        on: { click: function () { if (action === 'edit') { st.editing = st.editing === k.id ? null : k.id; paint(); } else act(k, action); } } },
        h('span', { attrs: { 'aria-hidden': 'true' } }, emoji + ' '), h('span', { text: t(key) }));
    };
    var li = h('li', { class: 'kn-card kn-card--' + k.status, data: { id: k.id, status: k.status, stale: k.stale ? '1' : '0' } },
      h('div', { class: 'kn-card__head' },
        h('span', { class: 'kn-card__state' }, h('span', { attrs: { 'aria-hidden': 'true' } }, emo + ' '), h('span', { text: t('kn.pill.' + k.status) })),
        k.stale && k.status !== 'retired' ? h('span', { class: 'les-chip kn-chip--stale', attrs: { title: t('kn.stale.why') } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':warn: '), h('span', { class: 'les-chip__k', text: t('kn.stale') })) : null,
        chip('kn.conf', k.confidence || 0), h('bdi', { dir: 'ltr', class: 'code les__id', text: k.id })),
      h('p', { class: 'kn-card__stmt' }, h('bdi', { dir: 'auto', text: main })),
      missing ? h('p', { class: 'kn-card__need muted', text: t(ar() ? 'kn.needs.ar' : 'kn.needs.en') }) : (twin ? h('p', { class: 'kn-card__twin muted' }, h('bdi', { dir: 'auto', text: twin })) : null),
      h('div', { class: 'row kn-acts' },
        h('button', { type: 'button', class: 'btn kn-src-b', attrs: { 'aria-expanded': open ? 'true' : 'false', 'aria-controls': 'kn-srcs-' + k.id }, data: { act: 'sources' },
          on: { click: function () { st.open[k.id] = !st.open[k.id]; paint(); } } },
          h('span', { attrs: { 'aria-hidden': 'true' } }, (open ? '▾' : '▸') + ' '), h('span', { text: t('kn.sources') + ' ⁦(' + n + ')⁩' }))),
      open ? sources(k) : null,
      st.editing === k.id ? editForm(k) : h('div', { class: 'row kn-acts' },
        k.status === 'draft' ? btn('activate', ':done:', 'kn.activate', true) : null, k.status === 'retired' ? btn('activate', ':done:', 'kn.restore', true) : null,
        btn('edit', ':edit:', 'kn.edit'), k.status !== 'retired' ? btn('retire', ':archive:', 'kn.retire') : null));
    return li;
  }

  function paint() {
    if (!els) return;
    N.dom.clear(els.body); els.bar.hidden = st.state !== 'ok';
    if (st.state === 'down') { els.body.setAttribute('aria-busy', 'false'); els.body.appendChild(h('p', { class: 'kn__note', role: 'status', text: ':plug: ' + t('kn.down') })); return; }
    els.body.setAttribute('aria-busy', st.state === 'ok' || st.state === 'down' ? 'false' : 'true');
    if (st.state !== 'ok') {   /* ≈870 ms on a real knowledge folder (2026-12-10): the sentence at once, three card-shaped rows past 400 ms (css/base.css «waiting») */
      els.body.appendChild(h('p', { class: 'kn__note', role: 'status', text: ':waiting: ' + t('kn.loading') }));
      els.body.appendChild(h('div', { class: 'busy__rows', attrs: { 'aria-hidden': 'true' } }, h('div', { class: 'busy__row' }), h('div', { class: 'busy__row' }), h('div', { class: 'busy__row' })));
      return;
    }
    /* 1 project + distil: built once (a repaint never closes an open list); only the options, the value and the button text are updated */
    var sel = els.sel, want = st.projects.join('|');
    if (els.opts !== want) { N.dom.clear(sel); st.projects.forEach(function (p) { sel.appendChild(h('option', { value: p, text: p })); }); els.opts = want; }
    sel.value = st.project;
    els.distill.disabled = st.busy; els.distillT.textContent = t(st.busy ? 'kn.distilling' : 'kn.distill'); els.lbl.textContent = t('kn.project'); sel.setAttribute('aria-label', t('kn.project'));
    var c = st.counts, f = st.flt;
    els.body.appendChild(h('div', { class: 'kn__row', role: 'group', attrs: { 'aria-label': t('kn.state.label') } },
      fchip(t('kn.all'), '', c.total, !f, function () { st.flt = ''; paint(); }, ''),
      STATES.map(function (s) { return fchip(t('kn.state.' + s[0]), s[1], c[s[0]] || 0, f === s[0], function () { st.flt = f === s[0] ? '' : s[0]; paint(); }, s[0]); })));
    var vis = st.entries.filter(function (k) { return !f || k.status === f; });
    if (!vis.length) { els.body.appendChild(h('p', { class: 'kn__note', text: (f ? ':search: ' + t('kn.empty.filter') : ':brain: ' + t('kn.empty')) })); return; }
    var topics = [], by = {};
    vis.forEach(function (k) { if (!by[k.topic]) { by[k.topic] = []; topics.push(k.topic); } by[k.topic].push(k); });
    topics.forEach(function (tp) {
      els.body.appendChild(h('section', { class: 'kn-topic', data: { topic: tp } },
        h('h3', { class: 'kn-topic__h' }, h('bdi', { dir: 'auto', text: tp }), h('span', { class: 'kn-topic__n', text: t('kn.topic.n', { n: '⁦' + by[tp].length + '⁩' }) })),
        h('ul', { class: 'kn-list' }, by[tp].map(card))));
    });
  }

  N.ui = N.ui || {};
  N.ui.knowledgeRefresh = function () { if (els) load(); };
  /* the section behind «:brain: المعرفة» in the lessons card (hidden until its tab is chosen) */
  N.ui.knowledgePanel = function () {
    els = { bar: h('div', { class: 'kn__bar' }), body: h('div', { class: 'kn__body', id: 'kn-body' }), opts: null };
    els.sel = h('select', { class: 'input kn-proj', id: 'kn-proj', on: { change: function () { st.project = els.sel.value; st.flt = ''; st.open = {}; st.editing = null; st.state = 'idle'; load(); } } });
    els.lbl = h('label', { class: 'field__label', for: 'kn-proj', htmlFor: 'kn-proj' });
    els.distillT = h('span');
    els.distill = h('button', { type: 'button', class: 'btn kn-distill', on: { click: distill } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':refresh: '), els.distillT);
    els.bar.appendChild(h('div', { class: 'field' }, els.lbl, els.sel)); els.bar.appendChild(els.distill);
    els.root = h('div', { class: 'kn', id: 'knowledge', hidden: true, attrs: { 'aria-labelledby': 'lessons-h' } }, h('p', { class: 'muted kn__sub', data: { i18n: 'kn.sub' }, text: t('kn.sub') }), els.bar, els.body);
    paint(); load();
    return els.root;
  };
  N.bridge.on('file', function (e) { if (els && e && /^(knowledge|lessons)\//.test(e.rel || '') && e.by !== 'hub') load(); });
  N.bridge.onState(function (s) { if (els && s === 'up') load(); else if (els && s === 'down') { st.state = 'down'; paint(); } });
  N.i18n.onChange(function () { paint(); });
})(window.NJQA);
