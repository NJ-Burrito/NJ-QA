/* Settings › «:book: الدروس / Lessons»: the durable lessons of DATA/lessons (mcp/lib/lessons.mjs), read and changed through the bridge
   (lessons.list / lessons.set: the same functions as the MCP tools lessons_list / lessons_set).
   Fixed block order: header · counts (state chips, each emoji + word + number) · source chips · scope + search · the list · «show more».
   A lesson: state pill, id, the rule, the why, scope chips (project, preset, type, service, role), source chip, uses; actions
   :done: accept (a candidate) · :edit: edit (a new record) · :archive: retire · :undo: restore. Nothing is deleted: retiring is a record. */
(function (N) {
  'use strict';
  var h = N.dom.h, t = function (k, p) { return N.t(k, p); };
  var STATES = [['active', ':done:'], ['candidate', ':waiting:'], ['retired', ':archive:']];
  var SOURCES = ['run', 'decision', 'wall', 'session', 'import-1.0'];
  var SCOPE_KEYS = ['project', 'preset', 'type', 'service', 'role'];
  var ROLES = ['leader', 'tester', 'harvester', 'scavenger', 'automator'];
  var PAGE = 40;
  var st = { all: [], counts: { active: 0, candidate: 0, retired: 0, total: 0 }, by_source: {}, scopes: [], state: 'idle', flt: { status: '', source: '', scope: '', q: '' }, shown: PAGE, editing: null, busy: false, owner: null, people: {}, imp: null };
  var els = null;
  var MAX_FILE = 5 * 1024 * 1024;   /* mcp/lib/lessons-io.mjs LIMITS.bytes */

  /* who added a lesson (2026-11-16): the owner for his own, each person of the trace for an imported one; name in the hub's language + the round photo */
  function nameOf(p) { return p ? ((N.i18n.lang === 'ar' ? p.name_ar || p.name_en : p.name_en || p.name_ar) || t('les.by.noname')) : t('les.by.noname'); }
  function face(p) { return p && p.photo ? h('img', { class: 'les-by__ph', src: p.photo, alt: '', attrs: { width: '24', height: '24', 'aria-hidden': 'true' } }) : h('span', { class: 'les-by__ph les-by__ph--none', attrs: { 'aria-hidden': 'true' } }, ':person:'); }
  function person(p) { return h('span', { class: 'les-by__p' }, face(p), h('bdi', { dir: 'auto', text: nameOf(p) })); }
  function byLine(l) {
    var who = [], seen = {};
    if (l.origin !== 'import' && st.owner) { who.push(st.owner); seen[st.owner.id] = 1; }
    (l.trace || []).forEach(function (x) { var id = x && x.by && x.by.id; if (id && !seen[id]) { seen[id] = 1; var p = st.people[id] || x.by; who.push({ id: id, name_ar: p.name_ar || x.by.name_ar, name_en: p.name_en || x.by.name_en, photo: p.photo }); } });
    if (!who.length) return null;
    return h('p', { class: 'les__by muted' }, h('span', { text: t('les.by') + ' ' }), who.map(person));
  }

  /* :export: export: the bridge writes NJ-QA-data\exports\NJ-QA-lessons-<date>.json and says where */
  function doExport() {
    if (st.busy || !N.bridge.up()) { if (!N.bridge.up()) N.toast(t('les.down'), { kind: 'error' }); return; }
    st.busy = true;
    N.bridge.call('lessons.export', {}).then(function (r) { st.busy = false; N.toast(t('les.io.exported', { n: r.lessons, path: r.path })); },
      function (e) { st.busy = false; N.toast('err.export', { kind: 'error', params: { why: pick(e) } }); });
  }
  /* :import: import: read the chosen file, ask the bridge for the summary (nothing written), show it; «أضف» applies, «إلغاء» drops it */
  function readFile(f) {
    if (!f) return;
    if (f.size > MAX_FILE) { N.toast(t('les.io.big'), { kind: 'error' }); return; }
    var fr = new FileReader();
    fr.onload = function () { plan(String(fr.result || ''), f.name); };
    fr.onerror = function () { N.toast(t('les.io.unread'), { kind: 'error' }); };
    fr.readAsText(f);
  }
  function plan(text, name) {
    N.bridge.call('lessons.import', { text: text, name: name, apply: false }).then(function (r) { st.imp = { text: text, name: name, r: r }; paint(); focusImp(); },
      function (e) { N.toast(pick(e), { kind: 'error' }); });
  }
  function applyImp() {
    if (!st.imp || st.busy) return;
    st.busy = true;
    N.bridge.call('lessons.import', { text: st.imp.text, name: st.imp.name, apply: true }).then(function (r) {
      st.busy = false; st.imp = null; N.toast(t('les.io.added', { n: r.new, m: r.merged })); return load();
    }, function (e) { st.busy = false; N.toast('err.import', { kind: 'error', params: { why: pick(e) } }); });
  }
  function focusImp() { var b = els && els.body.querySelector('.les-imp [data-act="imp-apply"], .les-imp [data-act="imp-close"]'); if (b) b.focus(); }
  function impPanel() {
    var r = st.imp.r, nothing = !r.new && !r.merged;
    var heads = ['les.io.who', 'les.io.new', 'les.io.merged', 'les.io.skipped'];
    return h('section', { class: 'les-imp', attrs: { role: 'region', 'aria-labelledby': 'les-imp-h' } },
      h('h3', { class: 'les-imp__t', id: 'les-imp-h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':import: '), h('span', { text: t('les.io.sumTitle') + ' ' }), h('bdi', { dir: 'ltr', class: 'code', text: r.file })),
      h('p', { class: 'les-imp__sum', role: 'status' }, h('span', { text: t('les.io.sum', { n: r.new, m: r.merged, s: r.skipped }) })),
      h('div', { class: 'table-card' }, h('table', null,
        h('thead', null, h('tr', null, heads.map(function (k, i) { return h('th', { scope: 'col', class: i ? 'num' : null, text: t(k) }); }))),
        h('tbody', null, r.by_contributor.map(function (p) {
          return h('tr', null, h('th', { scope: 'row' }, person(p)), [p.new, p.merged, p.skipped].map(function (v) { return h('td', { class: 'num' }, h('bdi', { dir: 'ltr', class: 'num', text: String(v) })); }));
        })))),
      h('p', { class: 'muted', text: t(nothing ? 'les.io.nothing' : 'les.io.note') }),
      h('div', { class: 'row' },
        nothing ? null : h('button', { type: 'button', class: 'btn btn--primary', data: { act: 'imp-apply' }, disabled: st.busy, on: { click: applyImp } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':done: '), h('span', { text: t('les.io.apply') })),
        h('button', { type: 'button', class: 'btn', data: { act: 'imp-close' }, on: { click: function () { st.imp = null; paint(); if (els.impBtn) els.impBtn.focus(); } } }, h('span', { text: t(nothing ? 'les.io.close' : 'les.edit.cancel') }))));
  }

  function pick(e) { return N.bridge.errText(e) || String(e); }
  function scopeText(l) { return SCOPE_KEYS.map(function (k) { return l.scope && l.scope[k]; }).filter(Boolean).join(' '); }
  function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function visible() {
    var f = st.flt, q = norm(f.q);
    return st.all.filter(function (l) {
      if (f.status && l.status !== f.status) return false;
      if (f.source && ((l.source && l.source.kind) || 'run') !== f.source) return false;
      if (f.scope === 'none') { if (scopeText(l)) return false; }
      else if (f.scope) { var kv = f.scope.split(':'), k = kv.shift(); if (String((l.scope && l.scope[k]) || '') !== kv.join(':')) return false; }
      return !q || norm(l.rule + ' ' + l.why + ' ' + scopeText(l) + ' ' + l.id).indexOf(q) >= 0;
    });
  }

  function load() {
    if (!N.bridge.up()) { st.state = 'down'; paint(); return Promise.resolve(); }
    if (st.state === 'idle') { st.state = 'loading'; paint(); }
    return N.bridge.call('lessons.list', {}).then(function (r) {
      st.all = r.lessons || []; st.counts = r.counts || st.counts; st.by_source = r.by_source || {}; st.scopes = r.scopes || [];
      st.owner = r.owner || null; st.people = {}; (r.people || []).forEach(function (p) { st.people[p.id] = p; });
      st.state = 'ok'; paint();
    }, function () { st.state = 'down'; paint(); });
  }
  function act(l, action, extra) {
    if (st.busy) return;
    st.busy = true;
    var args = { id: l.id, action: action };
    for (var k in (extra || {})) args[k] = extra[k];
    N.bridge.call('lessons.set', args).then(function () {
      st.busy = false; st.editing = null; N.toast(t('les.toast.' + action)); return load();
    }, function (e) { st.busy = false; N.toast('err.do', { kind: 'error', params: { why: pick(e) } }); });
  }

  function chip(key, value, extra) {
    return h('span', { class: 'les-chip' + (extra ? ' ' + extra : ''), data: { scope: key } },
      h('span', { class: 'les-chip__k', text: t('les.sc.' + key) }), h('bdi', { dir: 'auto', class: 'les-chip__v', text: String(value) }));
  }
  function fchip(label, emoji, count, on, click, group, value) {
    return h('button', { type: 'button', class: 'btn fchip les-f', attrs: { 'aria-pressed': on ? 'true' : 'false' }, data: { group: group, value: value == null ? '' : value }, on: { click: click } },
      emoji ? h('span', { class: 'fchip__emo', attrs: { 'aria-hidden': 'true' } }, emoji) : null,
      h('span', { class: 'fchip__w', text: label }), count != null ? h('bdi', { dir: 'ltr', class: 'num fchip__n', text: String(count) }) : null);
  }
  function setFilter(k, v) { st.flt[k] = st.flt[k] === v ? '' : v; st.shown = PAGE; paint(); }

  function editForm(l) {
    var rule = h('textarea', { class: 'input les-edit__rule', rows: 3, id: 'les-rule-' + l.id, attrs: { dir: 'auto' } }), why = h('textarea', { class: 'input les-edit__why', rows: 2, id: 'les-why-' + l.id, attrs: { dir: 'auto' } });
    rule.value = l.rule; why.value = l.why || '';
    var sc = {}, fields = SCOPE_KEYS.map(function (k) {
      var inp;
      if (k === 'role') {
        inp = h('select', { class: 'input', id: 'les-sc-' + k + '-' + l.id }, h('option', { value: '', text: t('les.role.any') }), ROLES.map(function (r) { return h('option', { value: r, text: r }); }));
      } else inp = h('input', { class: 'input', type: 'text', id: 'les-sc-' + k + '-' + l.id, attrs: { dir: 'auto', autocomplete: 'off' } });
      inp.value = (l.scope && l.scope[k]) || ''; sc[k] = inp;
      return h('div', { class: 'field' }, h('label', { class: 'field__label', for: inp.id, htmlFor: inp.id, text: t('les.sc.' + k) }), inp);
    });
    return h('form', { class: 'les-edit', on: { submit: function (e) { e.preventDefault(); } } },
      h('div', { class: 'field' }, h('label', { class: 'field__label', for: rule.id, htmlFor: rule.id, text: t('les.edit.rule') }), rule),
      h('div', { class: 'field' }, h('label', { class: 'field__label', for: why.id, htmlFor: why.id, text: t('les.edit.why') }), why),
      h('p', { class: 'muted', text: t('les.edit.scope') }), h('div', { class: 'les-edit__scope' }, fields),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn btn--primary les-act', data: { act: 'save' }, on: { click: function () {
          var scope = {}; SCOPE_KEYS.forEach(function (k) { if (sc[k].value.trim()) scope[k] = sc[k].value.trim(); });
          act(l, 'edit', { rule: rule.value, why: why.value, scope: scope });
        } } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':save: '), h('span', { text: t('les.edit.save') })),
        h('button', { type: 'button', class: 'btn les-act', data: { act: 'cancel' }, on: { click: function () { st.editing = null; paint(); } } }, h('span', { text: t('les.edit.cancel') }))));
  }

  function row(l) {
    var emo = (STATES.filter(function (s) { return s[0] === l.status; })[0] || ['', ''])[1];
    var btn = function (action, emoji, key, primary) {
      return h('button', { type: 'button', class: 'btn les-act' + (primary ? ' btn--primary' : ''), data: { act: action }, disabled: st.busy,
        on: { click: function () { if (action === 'edit') { st.editing = st.editing === l.id ? null : l.id; paint(); } else act(l, action); } } },
        h('span', { attrs: { 'aria-hidden': 'true' } }, emoji + ' '), h('span', { text: t(key) }));
    };
    var chips = SCOPE_KEYS.filter(function (k) { return l.scope && l.scope[k]; }).map(function (k) { return chip(k, l.scope[k]); });
    if (!chips.length) chips = [h('span', { class: 'les-chip les-chip--all', text: t('les.sc.none') })];
    var src = l.source || {};
    var ltr = function (s) { return '⁦' + s + '⁩'; };   /* a date inside an Arabic sentence keeps its order */
    var uses = l.hits ? t('les.hits', { n: ltr(l.hits) }) + ' · ' + t('les.hits.last', { at: ltr(String(l.last_used || '').slice(0, 10)) }) : t('les.hits.none');
    return h('li', { class: 'les les--' + l.status, data: { id: l.id, status: l.status } },
      h('div', { class: 'les__head' },
        h('span', { class: 'les__state' }, h('span', { attrs: { 'aria-hidden': 'true' } }, emo + ' '), h('span', { text: t('les.state.' + l.status) })),
        h('bdi', { dir: 'ltr', class: 'code les__id', text: l.id })),
      h('p', { class: 'les__rule' }, h('bdi', { dir: 'auto', text: l.rule })),
      l.why ? h('p', { class: 'les__why muted' }, h('strong', { text: t('les.why') + ': ' }), h('bdi', { dir: 'auto', text: l.why })) : null,
      h('div', { class: 'les__chips' }, chips,
        h('span', { class: 'les-chip les-chip--src', data: { source: src.kind || 'run' } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':pin: '),
          h('span', { class: 'les-chip__k', text: t('les.src.' + (src.kind || 'run')) }), src.ref ? h('bdi', { dir: 'ltr', class: 'les-chip__v', text: src.ref }) : null)),
      byLine(l),
      h('p', { class: 'les__use muted' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':preview-check: '), h('span', { text: uses }), ' · ', h('span', { class: 'num', text: t('les.at', { at: ltr(String(l.at || '').slice(0, 10)) }) })),
      st.editing === l.id ? editForm(l) : h('div', { class: 'row les__acts' },
        l.status === 'candidate' ? btn('accept', ':done:', 'les.accept', true) : null, btn('edit', ':edit:', 'les.edit'),
        l.status !== 'retired' ? btn('retire', ':archive:', 'les.retire') : btn('restore', ':undo:', 'les.restore', true)));
  }

  function paint() {
    if (!els) return;
    N.dom.clear(els.body); N.dom.clear(els.imp);
    if (st.imp) els.imp.appendChild(impPanel());
    els.n.textContent = st.state === 'ok' ? '(' + (st.counts.total || 0) + ')' : '';
    if (st.state === 'down') { els.body.appendChild(h('p', { class: 'les__note', role: 'status', text: ':plug: ' + t('les.down') })); return; }
    if (st.state !== 'ok') { els.body.appendChild(h('p', { class: 'les__note', role: 'status', text: ':waiting: ' + t('les.loading') })); return; }
    var c = st.counts, f = st.flt;
    /* 1 counts: the state chips, always the same three in the same order */
    var states = h('div', { class: 'les__row', attrs: { role: 'group', 'aria-label': t('les.state.label') } }, fchip(t('les.all'), '', c.total, !f.status, function () { f.status = ''; st.shown = PAGE; paint(); }, 'status', ''),
      STATES.map(function (s) { return fchip(t('les.state.' + s[0]), s[1], c[s[0]] || 0, f.status === s[0], function () { setFilter('status', s[0]); }, 'status', s[0]); }));
    var sources = h('div', { class: 'les__row', attrs: { role: 'group', 'aria-label': t('les.source.label') } }, fchip(t('les.all'), '', c.total, !f.source, function () { f.source = ''; st.shown = PAGE; paint(); }, 'source', ''),
      SOURCES.map(function (k) { return fchip(t('les.src.' + k), ':pin:', st.by_source[k] || 0, f.source === k, function () { setFilter('source', k); }, 'source', k); }));
    var scope = h('select', { class: 'input les-f les-scope', id: 'les-scope', attrs: { 'aria-label': t('les.scope.label') }, on: { change: function () { f.scope = scope.value; st.shown = PAGE; paint(); } } },
      h('option', { value: '', text: t('les.scope.all') }), h('option', { value: 'none', text: t('les.scope.none') }),
      st.scopes.map(function (s) { var kv = s.split(':'); return h('option', { value: s, text: t('les.sc.' + kv[0]) + ': ' + kv.slice(1).join(':') }); }));
    scope.value = f.scope;
    var q = h('input', { class: 'input les-f les-search', type: 'search', id: 'les-q', attrs: { 'aria-label': t('les.search'), placeholder: t('les.search.ph'), dir: 'auto', autocomplete: 'off' }, on: { input: function () { f.q = q.value; st.shown = PAGE; paintList(); } } });
    q.value = f.q;
    var list = h('ul', { class: 'les__list', id: 'les-list' });
    els.body.appendChild(states); els.body.appendChild(sources); els.body.appendChild(h('div', { class: 'les__row les__row--find' }, scope, q)); els.body.appendChild(list);
    els.list = list; paintList();
  }
  function paintList() {
    N.dom.clear(els.list);
    var vis = visible(), f = st.flt, shown = vis.slice(0, st.shown);
    if (!vis.length) {
      var any = f.status || f.source || f.scope || f.q;
      els.list.appendChild(h('li', { class: 'les__note' }, h('span', { text: (any ? ':search: ' + t('les.empty.filter') : ':book: ' + t('les.empty')) + ' ' }),
        any ? h('button', { type: 'button', class: 'btn les-f', on: { click: function () { st.flt = { status: '', source: '', scope: '', q: '' }; paint(); } } }, h('span', { text: t('les.clear') })) : null));
      return;
    }
    shown.forEach(function (l) { els.list.appendChild(row(l)); });
    if (vis.length > shown.length) els.list.appendChild(h('li', { class: 'les__more' }, h('button', { type: 'button', class: 'btn les-more', on: { click: function () { st.shown += PAGE; paintList(); } } }, h('span', { text: t('les.more', { n: vis.length - shown.length }) }))));
  }

  N.ui = N.ui || {};
  N.ui.lessonsRefresh = function () { if (els) load(); if (N.ui.knowledgeRefresh) N.ui.knowledgeRefresh(); };
  N.ui.lessonsCard = function () {
    els = { body: h('div', { class: 'les__body fold__body' }), n: h('bdi', { dir: 'ltr', class: 'num fold__n' }), imp: h('div', { class: 'les-imp-host' }) };
    /* :export: export · :import: import (2026-11-16): outside the fold, so they work with the list closed; the file input is hidden, the button opens it */
    var file = h('input', { type: 'file', id: 'les-import-file', hidden: true, accept: '.json,application/json', attrs: { tabindex: '-1', 'aria-hidden': 'true' }, on: { change: function () { var f = file.files && file.files[0]; file.value = ''; readFile(f); } } });
    els.impBtn = h('button', { type: 'button', class: 'btn', id: 'les-import', on: { click: function () { if (!N.bridge.up()) { N.toast(t('les.down'), { kind: 'error' }); return; } file.click(); } } },
      h('span', { attrs: { 'aria-hidden': 'true' } }, ':import: '), h('span', { data: { i18n: 'les.io.import' }, text: t('les.io.import') }));
    var io = h('div', { class: 'row les__io' },
      h('button', { type: 'button', class: 'btn', id: 'les-export', on: { click: doExport } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':export: '), h('span', { data: { i18n: 'les.io.export' }, text: t('les.io.export') })),
      els.impBtn, file);
    /* collapsed by default (Nader 2026-11-12): the title, the line under it and the total show; the list opens on demand */
    els.fold = h('details', { class: 'fold les-fold', id: 'lessons-fold' },
      h('summary', { class: 'fold__sum' }, h('span', { class: 'fold__chev', attrs: { 'aria-hidden': 'true' } }, N.dom.icon('chevron', 18)),
        h('span', { data: { i18n: 'les.show' }, text: t('les.show') }), els.n), els.body);
    /* «:brain: المعرفة» (2026-11-17): a second section beside the list; the lessons stay the first one, the knowledge panel is js/components/knowledge.js */
    var lesPane = h('div', { class: 'les-pane', id: 'les-pane' }, io, els.imp, els.fold), knPane = N.ui.knowledgePanel ? N.ui.knowledgePanel() : null;
    var tabs = knPane ? N.dom.seg('kn.tab.label', [{ value: 'les', key: 'kn.tab.les' }, { value: 'kn', key: 'kn.tab.kn' }], 'les', function (v) {
      lesPane.hidden = v !== 'les'; knPane.hidden = v !== 'kn'; if (v === 'kn' && N.ui.knowledgeRefresh) N.ui.knowledgeRefresh();
    }) : null;
    if (tabs) { tabs.el.classList.add('kn__tabs'); Array.prototype.forEach.call(tabs.el.querySelectorAll('.seg__o'), function (b) { b.classList.add('kn-tab'); }); }
    els.card = h('section', { class: 'card les-card', id: 'lessons', attrs: { 'aria-labelledby': 'lessons-h' } },
      h('header', { class: 'card__head' }, h('h2', { id: 'lessons-h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':book: '), h('span', { data: { i18n: 'les.title' }, text: t('les.title') })),
        h('p', { class: 'muted', data: { i18n: 'les.sub' }, text: t('les.sub') }), tabs ? tabs.el : null), lesPane, knPane);
    paint(); load();
    return els.card;
  };
  /* a lesson changed elsewhere (an MCP tool, another window), the bridge came up, the language changed */
  N.bridge.on('file', function (e) { if (els && e && /^lessons\//.test(e.rel || '') && e.by !== 'hub') load(); });
  N.bridge.onState(function (s) { if (els && s === 'up') load(); else if (els && s === 'down') { st.state = 'down'; paint(); } });
  N.i18n.onChange(function () { paint(); });
})(window.NJQA);
