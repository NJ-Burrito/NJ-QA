/* «السجل / History», v2 (docs/HISTORY-DESIGN.md). Fixed block order, verdict first:
   head + export → filters → six KPIs (value, state, target, sparkline) → run timeline → seven charts (each with «how to read
   it», a hover tooltip, click-through to Review and the same numbers as a table) → Project › Group › Service roll-up → run cards.
   Built for crowded data (2026-12-01, the owner's real history: 42 runs, 89 services, names up to 114 characters; and 165 runs):
   run-level charts bucket by day / week / month past 30 runs, service-level charts keep the top rows + «others», the tables build when
   opened and page 40 rows, the roll-up scrolls under a sticky header with search and sort, the run cards page by 12, the redraw key is
   the store revisions (not a stringified model), and the model is built once per redraw. Icons and swatches, never emoji.
   Layout is RTL in both languages (owner rule 2026-11-09); only text direction follows the language. Charts and flows are LTR.
   Registers as tab "history" (replaces tabs/history.js at integration). */
(function (N) {
  'use strict';
  var h = N.dom.h, U = N.chartSpecs.util, tok = U.tok, RUN_PAGE = 12;
  var FKEY = 'njqa:h2-filter';
  var root, shown = false, charts = [], unwatch = {}, reviewsWanted = false, lastHash = null, q = 0, soonT = 0, sig = '', runsShown = 12;
  /* filter = {period: last|30|90|all (one), scopes: null|[project or group ids], services: null|[keys]}; null = everything (the default),
     [] = nothing chosen (the list says which filter emptied it). The old single scope / service of earlier versions is migrated. */
  var filter = (function () {
    var o = N.ls.get(FKEY, {}) || {};
    function pick(v, old) { return Array.isArray(v) ? v.slice() : v === undefined && old ? [old] : null; }
    return { period: o.period || 'all', scopes: pick(o.scopes, o.scope), services: pick(o.services, o.service) };
  })();
  var pop = null;   // the open dropdown: {id, idx, more, el, btn, menu}; kept across the redraw a pick causes

  function t(k, p) { return N.t(k, p); }
  function L() { return N.i18n.lang === 'ar' ? 'rtl' : 'ltr'; }
  /* a text leaf: its direction follows the language, the layout around it does not */
  function tx(tag, props) { props = props || {}; props.dir = props.dir || L(); props.lang = props.lang || N.i18n.lang; var a = [tag, props].concat([].slice.call(arguments, 2)); return h.apply(null, a); }
  function nm(s) { return h('bdi', { dir: 'rtl', lang: 'ar', class: 'h2-name' }, s || ''); }
  function code(s) { return h('bdi', { dir: 'ltr', class: 'code' }, s); }
  function ltr(s) { return '⁦' + s + '⁩'; }   // a date inside Arabic text keeps its order: 2026-11-29, not 29-11-2026
  function n(v) { return h('bdi', { dir: 'ltr', class: 'num' }, v == null ? '–' : String(v)); }

  function fmtKpi(v, unit) {
    if (v == null) return '–';
    if (unit === 'tokens') return tok(v);
    if (unit === '%') return N.fmt.num(v, v % 1 ? 1 : 0) + '%';
    if (unit === 'min') return N.fmt.num(v, v % 1 ? 1 : 0);   // the unit is a separate word, outside the LTR number
    return N.fmt.num(v);
  }

  function src() {
    var hist = N.store.get('history', 'all') || N.store.get('history');
    return { history: (hist && hist.runs) || [], run: function (id) { return N.store.get('run', id); },
      review: function (r, k) { return N.store.get('review', r + '/' + k); }, hier: N.hier.get(), now: new Date() };
  }

  /* ---- loading the detail files the charts need (only while the tab is shown) ---- */
  function watchRuns(rows) {
    if (!N.live || !N.live.watch) return;
    rows.slice(-24).forEach(function (r) { var stem = 'run-' + r.id; if (!unwatch[stem]) unwatch[stem] = N.live.watch(stem); });
  }
  function watchReviews(m) {
    if (!reviewsWanted || !N.live || !N.live.watch) return;
    var c = 0;
    m.runs.slice().reverse().forEach(function (r) { r.services.forEach(function (s) {
      if (c++ >= 12) return;   // ponytail: at most 12 review files (≈1 MB each cap) for turnaround and causes; older runs show "not loaded"
      var stem = 'review-' + r.id + '-' + s.key; if (!unwatch[stem]) unwatch[stem] = N.live.watch(stem);
    }); });
  }
  function unwatchAll() { Object.keys(unwatch).forEach(function (k) { try { unwatch[k](); } catch (e) { /* ignore */ } }); unwatch = {}; }

  /* ---- pieces ---- */
  /* ---- filters: one calm bar (same language as the shared .fchip bar) ----
     Period = chips of one choice (only periods that hold a run show inline, the empty ones fold into «＋ N»).
     Project and Service = compact dropdown buttons («المشروع: الكل ▾», «2 من 5 ▾») that open a checklist with counts, «الكل / لا شيء»
     at the top and the options with no run folded under «＋ N». Counts follow the other filters, so they stay true as you pick. */
  var PERIODS = ['last', '30', '90', 'all'];
  function keySet(run) { var o = {}; run.services.forEach(function (s) { o[s.key] = 1; }); return o; }
  function cnt(runs, keys) { return keys == null ? runs.length : runs.filter(function (r) { return keys.some(function (k) { return r[k]; }); }).length; }
  function inter(a, b) { if (a == null) return b; if (b == null) return a; var o = {}; b.forEach(function (k) { o[k] = 1; }); return a.filter(function (k) { return o[k]; }); }
  function clean(sel, known) { if (sel == null) return null; if (!sel.length) return []; var k = sel.filter(function (v) { return known.indexOf(v) >= 0; }); return k.length ? k : null; }   // a remembered value that no longer exists is ignored, never erased
  /* the model for a period and a set of service keys (null = all): the keys go in as one synthetic group, so derive.js needs no change */
  function modelOf(period, keys, s) {
    if (keys == null) return N.hdata.model({ period: period, scope: '', service: '' }, s);
    return N.hdata.model({ period: period, scope: '__sel', service: '' }, Object.assign({}, s, { hier: { projects: [{ id: '__sel', groups: [{ id: '__g', services: keys }] }] } }));
  }
  function plan(s) {
    var hier = s.hier, scopeItems = [];
    if (hier && hier.projects) hier.projects.forEach(function (p) {
      scopeItems.push({ value: p.id, text: p.name, depth: 0, keys: N.hdata.scopeKeys(hier, p.id) || [] });
      p.groups.forEach(function (g) { scopeItems.push({ value: g.id, text: g.name, depth: 1, keys: N.hdata.scopeKeys(hier, g.id) || [] }); });
    });
    var all = N.hdata.model({ period: 'all' }, s);
    var svcItems = all.allServices.map(function (x) { return { value: x.key, text: (x.name_ar ? x.name_ar + ' · ' : '') + x.key }; });
    var scopes = clean(filter.scopes, scopeItems.map(function (i) { return i.value; })), services = clean(filter.services, svcItems.map(function (i) { return i.value; }));
    var A = null; if (scopes) { A = []; scopeItems.forEach(function (i) { if (scopes.indexOf(i.value) >= 0) A = A.concat(i.keys); }); }
    var keys = inter(A, services), PR = {};
    PERIODS.forEach(function (p) { PR[p] = N.hdata.inPeriod(all.runs, p, s.now).map(keySet); });   // counted from the one model: it was built once per period
    var per = filter.period;
    scopeItems.forEach(function (i) { i.count = cnt(PR[per], inter(i.keys, services)); });
    svcItems.forEach(function (i) { i.count = cnt(PR[per], inter(A, [i.value])); });
    var perItems = PERIODS.map(function (p) { return { value: p, text: t('h2.p.' + p), count: cnt(PR[p], keys) }; });
    var m = keys == null && per === 'all' ? all : modelOf(per, keys, s);
    return { scopeItems: scopeItems, svcItems: svcItems, perItems: perItems, scopes: scopes, services: services, A: A, keys: keys, PR: PR, m: m };
  }
  function resetAll() { setFilter({ period: 'all', scopes: null, services: null }); }

  /* ---- popover: a button that opens a role=menu of checkbox (or radio) items ---- */
  function closePop(ret) {
    if (!pop) return;
    var p = pop; pop = null;
    if (p.menu) p.menu.hidden = true;
    if (p.btn) { p.btn.setAttribute('aria-expanded', 'false'); if (ret) p.btn.focus(); }
  }
  function popItems(menu) { return [].filter.call(menu.querySelectorAll('[role^="menuitem"]'), function (e) { return !e.closest('[hidden]'); }); }
  function focusAt(i) { if (!pop || !pop.menu) return; var l = popItems(pop.menu); if (l.length) l[Math.max(0, Math.min(i, l.length - 1))].focus({ preventScroll: true }); }
  function place(menu) {   // flip to the other edge when it would leave the window
    menu.classList.remove('is-flip');
    var r = menu.getBoundingClientRect();
    if (r.left < 8 || r.right > window.innerWidth - 8) menu.classList.add('is-flip');
  }
  function popover(o) {
    var open = !!pop && pop.id === o.id, menuId = 'h2-pop-' + o.id, wrap, btn, menu;
    function keep(el) { pop = Object.assign(pop || {}, { id: o.id, el: wrap, btn: btn, menu: menu, idx: pop && pop.id === o.id ? pop.idx : 0, more: pop && pop.id === o.id ? !!pop.more : false }); }
    function openIt() { closePop(false); pop = { id: o.id, idx: 0, more: false }; keep(); menu.hidden = false; btn.setAttribute('aria-expanded', 'true'); place(menu); focusAt(0); }
    function remember(el) { if (!pop) return; var i = popItems(menu).indexOf(el); pop.idx = i < 0 ? 0 : i; }
    function item(it) {
      var on = o.isOn(it.value);
      var b = h('button', { type: 'button', class: 'btn h2-pop__i' + (it.depth ? ' h2-pop__i--d1' : '') + (!it.count && !on ? ' is-zero' : ''), data: { value: it.value },
        attrs: { role: o.mode === 'radio' ? 'menuitemradio' : 'menuitemcheckbox', 'aria-checked': on ? 'true' : 'false', tabindex: '-1', 'aria-label': it.text + ', ' + it.count },
        on: { click: function () { remember(b); if (o.mode === 'radio') { pop = null; } o.onToggle(it.value); } } },
        h('span', { class: 'h2-pop__box', attrs: { 'aria-hidden': 'true' } }, on ? N.dom.icon('check', 16) : null),
        tx('span', { class: 'h2-pop__t', dir: 'auto' }, it.text),
        h('span', { class: 'h2-pop__n' }, h('bdi', { dir: 'ltr', class: 'num' }, String(it.count))));
      return b;
    }
    var pin = o.pinned || o.isOn;   // a checklist folds every zero-count option, ticked or not (its state shows on the button and in the folded list); a radio keeps the chosen one in sight
    var main = o.items.filter(function (i) { return o.flat || i.count > 0 || pin(i.value); }), zero = o.items.filter(function (i) { return !(o.flat || i.count > 0 || pin(i.value)); });
    var kids = [];
    /* header: the filter's name at the reading start, «الكل · لا شيء» quiet text buttons at the end (not a pill) */
    kids.push(h('div', { class: 'h2-pop__head', attrs: { role: 'none' } }, tx('span', { class: 'h2-pop__title' }, o.title || ''),
      o.bulk ? h('span', { class: 'ftools', attrs: { role: 'none' } }, [['all', 'hf.all'], ['none', 'hf.none']].map(function (x, i) {
        var b = h('button', { type: 'button', class: 'ftool', data: { bulk: x[0] }, attrs: { role: 'menuitem', tabindex: '-1' }, on: { click: function () { remember(b); o.onBulk(x[0]); } } }, tx('span', null, t(x[1])));
        return i ? [h('span', { class: 'ftools__dot', attrs: { 'aria-hidden': 'true' } }, '·'), b] : b;
      }).reduce(function (a, x) { return a.concat(x); }, [])) : null));
    main.forEach(function (i) { kids.push(item(i)); });
    if (zero.length) {
      var more = !!(open && pop.more);
      var zw = h('div', { class: 'h2-pop__zero', attrs: { role: 'group', 'aria-label': t('hf.zero') } }, zero.map(item)); zw.hidden = !more;
      var mb = h('button', { type: 'button', class: 'btn h2-pop__more', data: { more: '1' }, attrs: { role: 'menuitem', tabindex: '-1', 'aria-expanded': more ? 'true' : 'false' },
        on: { click: function () { var x = zw.hidden; zw.hidden = !x; mb.setAttribute('aria-expanded', x ? 'true' : 'false'); if (pop) pop.more = x; place(menu); } } },
        tx('span', null, t('hf.zeroToggle', { n: zero.length })));
      kids.push(mb, zw);
    }
    menu = h('div', { id: menuId, class: 'h2-pop', dir: L(), attrs: { role: 'menu', 'aria-label': o.aria } }, kids);
    if (!open) menu.hidden = true;
    btn = h('button', { type: 'button', dir: L(), class: 'btn fchip h2-dd__btn' + (o.cls ? ' ' + o.cls : ''), data: { dd: o.id }, attrs: { 'aria-haspopup': 'menu', 'aria-expanded': open ? 'true' : 'false', 'aria-controls': menuId, 'aria-label': o.aria },
      on: { click: function () { if (pop && pop.id === o.id) closePop(false); else openIt(); } } },
      o.trigger, N.dom.icon('chevron', 16, 'h2-dd__car'));
    wrap = h('div', { class: 'h2-dd', data: { dd: o.id }, on: { keydown: function (e) {
      var l = pop && pop.id === o.id ? popItems(menu) : [], i = l.indexOf(document.activeElement);
      if (e.key === 'Escape' && pop && pop.id === o.id) { e.preventDefault(); e.stopPropagation(); closePop(true); }
      else if (e.target === btn && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); if (!(pop && pop.id === o.id)) openIt(); else focusAt(0); }
      else if (i >= 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); }
      else if (i >= 0 && e.key === 'Home') { e.preventDefault(); l[0].focus(); }
      else if (i >= 0 && e.key === 'End') { e.preventDefault(); l[l.length - 1].focus(); }
      else if (i >= 0 && e.key === 'Tab') closePop(false);
    } } }, btn, menu);
    if (open) keep();
    return wrap;
  }
  function toggleIn(sel, all, v) {
    var cur = sel == null ? all.slice() : sel.slice(), i = cur.indexOf(v);
    if (i >= 0) cur.splice(i, 1); else cur.push(v);
    return cur.length === all.length ? null : cur;
  }
  function valueWord(sel, items) {
    if (sel == null) return t('hf.all');
    if (!sel.length) return t('hf.none');
    if (sel.length === 1) { var x = items.filter(function (i) { return i.value === sel[0]; })[0]; return x ? x.text : sel[0]; }
    return t('hf.some', { n: sel.length, m: items.length });
  }
  function multi(id, label, items, sel, key) {
    var all = items.map(function (i) { return i.value; });
    var vw = valueWord(sel, items);
    return popover({ id: id, mode: 'check', items: items, title: label, aria: label + ': ' + vw, cls: sel == null ? '' : 'is-set',
      trigger: [tx('span', { class: 'h2-dd__l muted' }, label + ':'), tx('span', { class: 'h2-dd__v', dir: 'auto' }, vw)],
      isOn: function (v) { return sel == null || sel.indexOf(v) >= 0; }, pinned: function () { return false; },
      onToggle: function (v) { var p = {}; p[key] = toggleIn(sel, all, v); setFilter(p); },
      bulk: true, onBulk: function (w) { var p = {}; p[key] = w === 'all' ? null : []; setFilter(p); } });
  }
  function setFilter(patch) { Object.assign(filter, patch); N.ls.set(FKEY, filter); lastHash = null; runsShown = RUN_PAGE; render(); }

  function chip(it, on, click) {
    return h('button', { type: 'button', class: 'btn fchip h2-chip', data: { value: it.value }, attrs: { 'aria-pressed': on ? 'true' : 'false', 'aria-label': it.text + ', ' + it.count }, on: { click: click } },
      on ? h('span', { class: 'fchip__ck', attrs: { 'aria-hidden': 'true' } }, N.dom.icon('check', 16)) : null,
      tx('span', { class: 'fchip__w' }, it.text), h('bdi', { dir: 'ltr', class: 'num fchip__n' }, String(it.count)));
  }
  function periodGroup(pl) {
    var cur = filter.period, inline = pl.perItems.filter(function (i) { return i.count > 0 || i.value === cur; }), rest = pl.perItems.filter(function (i) { return inline.indexOf(i) < 0; });
    var g = h('div', { class: 'h2-chips', attrs: { role: 'group', 'aria-label': t('h2.period') }, on: { keydown: function (e) {
      var bs = [].slice.call(g.querySelectorAll('.h2-chip')), i = bs.indexOf(document.activeElement); if (i < 0) return;
      var rtl = document.documentElement.dir === 'rtl', d = e.key === 'ArrowRight' ? (rtl ? -1 : 1) : e.key === 'ArrowLeft' ? (rtl ? 1 : -1) : 0;
      if (!d) return; e.preventDefault(); bs[(i + d + bs.length) % bs.length].focus();
    } } }, tx('span', { class: 'h2-chips__l muted' }, t('h2.period') + ':'));
    inline.forEach(function (i) { g.appendChild(chip(i, i.value === cur, function () { setFilter({ period: i.value }); })); });
    if (rest.length) g.appendChild(popover({ id: 'period', mode: 'radio', flat: true, items: rest, title: t('h2.period'), aria: t('hf.moreAria', { n: rest.length }), cls: 'h2-more fchip--more', trigger: [h('bdi', { dir: L(), class: 'h2-dd__v' }, h('bdi', { dir: 'ltr', class: 'num fchip__plus' }, '+' + rest.length), ' ' + t('flt.moreW'))],   /* «+4 more» / «+٤ أخرى»: the plus before the number, never flipped */
      isOn: function (v) { return v === cur; }, onToggle: function (v) { setFilter({ period: v }); } }));
    return g;
  }

  function filters(m, pl) {
    var active = filter.period !== 'all' || pl.scopes != null || pl.services != null;
    return h('div', { class: 'card h2-filters', attrs: { role: 'search' } },
      periodGroup(pl),
      pl.scopeItems.length ? multi('scope', t('hf.project'), pl.scopeItems, pl.scopes, 'scopes') : null,
      pl.svcItems.length ? multi('svc', t('h2.service'), pl.svcItems, pl.services, 'services') : null,
      h('div', { class: 'h2-filters__end' },
        tx('span', { class: 'muted', attrs: { 'aria-live': 'polite' } }, t('h2.showing', { n: m.runs.length, total: m.totalRuns })),
        active ? h('button', { type: 'button', class: 'btn btn--ghost', on: { click: resetAll } }, N.dom.icon('x', 20), tx('span', null, t('h2.clear'))) : null));
  }

  /* nothing matches: say which filter emptied it, calmly, with one click back */
  function emptyFilter(pl) {
    var none = [], by = [];
    if (pl.scopes && !pl.scopes.length) none.push(t('hf.project'));
    if (pl.services && !pl.services.length) none.push(t('h2.service'));
    if (!none.length) {
      var per = filter.period;
      if (pl.scopes && cnt(pl.PR[per], inter(null, pl.services)) > 0) by.push(t('hf.project'));
      if (pl.services && cnt(pl.PR[per], inter(pl.A, null)) > 0) by.push(t('h2.service'));
      if (per !== 'all' && cnt(pl.PR.all, pl.keys) > 0) by.push(t('h2.period'));
    }
    var why = none.length ? t('hf.empty.none', { which: none.join(' · ') }) : by.length ? t('hf.empty.by', { which: by.join(' · ') }) : t('hf.empty.all');
    return h('div', { class: 'fempty', attrs: { role: 'status' }, data: { empty: 'filter' } },
      tx('span', { class: 'fempty__why' }, why),
      h('button', { type: 'button', class: 'btn btn--ghost', data: { act: 'clear-filter' }, on: { click: resetAll } }, N.dom.icon('x', 20), tx('span', null, t('hf.restore'))));
  }

  /* ---- icons (the hub's icon set; no emoji): a name -> a 16 / 20 / 24 px svg. Names the set lacks draw nothing, never a wrong glyph ---- */
  function ic(name, size, cls) { return N.dom.icon(name, size || 20, cls); }
  /* a title: icon + text on one line */
  function ti(name, text) { return h('span', { class: 'h2-ti' }, ic(name, 24, 'h2-ti__i'), tx('span', null, text)); }
  var KPI_ICO = { tokens_per_service: 'tokens', resolved_share: 'fixed', blocked_share: 'blocked', funnel_kept_approved: 'funnel', nader_minutes: 'waiting', repeat_lessons: 'refresh' };
  /* a swatch that wears the same colour (and texture) as the mark it names */
  function vsw(k) { return h('span', { class: 'h2-sw h2-v-' + k, attrs: { 'aria-hidden': 'true' } }); }
  function csw(i) { return h('span', { class: 'h2-sw h2-cat-' + (i + 1), attrs: { 'aria-hidden': 'true' } }); }
  function withSw(sw, text) { return h('span', { class: 'h2-lab' }, sw, tx('span', null, text)); }
  function verdictLabel(k) { return withSw(vsw(k), N.verdicts.word(k)); }
  /* a name that never grows a row: two lines at most, the whole text on hover */
  function clampName(s) { return h('span', { class: 'h2-clamp', title: s || '' }, nm(s)); }

  function kpiRow(m) {
    var last = m.last, cur = N.hdata.latestKpis(m.runs), nOk = 0, nMeasured = 0;
    N.hdata.KPI_DEFS.forEach(function (d) { var c = cur[d.id]; if (c) { nMeasured++; if (c.k.state === 'ok') nOk++; } });
    return h('section', { class: 'h2-sec', attrs: { 'aria-labelledby': 'h2-kpis' } },
      h('div', { class: 'h2-sec__head' }, h('h2', { class: 'sec__h', id: 'h2-kpis' }, ti('budget', t('h2.kpis'))),
        tx('p', { class: 'muted h2-sec__sub' }, t('h2.kpisOf', { date: ltr(last.date) }), ' · ', t('h2.kpi.onTarget', { n: nOk, m: nMeasured }))),
      h('div', { class: 'h2-kpis' }, N.hdata.KPI_DEFS.map(function (d) {
        var c = cur[d.id], k = c ? c.k : { state: 'na', value: null, target: d.target, cmp: d.cmp, unit: d.unit };   // the newest run that measured it, not the newest run
        var st = k.state === 'ok' ? 'ok' : k.state === 'warn' ? 'warn' : 'na';
        var pts = m.runs.map(function (r) { var x = r.kpis[d.id]; return { value: x ? x.value : null, ok: x && x.state === 'ok' }; });
        return h('article', { class: 'card h2-kpi is-' + st, data: { kpi: d.id } },
          h('div', { class: 'h2-kpi__head' }, h('span', { class: 'h2-kpi__emo', attrs: { 'aria-hidden': 'true' } }, ic(KPI_ICO[d.id], 24)), tx('h3', { class: 'h2-kpi__label' }, t('h2.kpi.' + d.id))),
          h('div', { class: 'h2-kpi__val' }, h('span', { dir: L() }, n(fmtKpi(k.value, k.unit)), d.unit === 'min' && k.value != null ? h('span', { class: 'h2-kpi__unit muted' }, t('h2.unit.min')) : null),
            c && c.run !== last ? tx('span', { class: 'h2-kpi__from muted' }, t('h2.kpi.from', { date: ltr(c.run.date) })) : null),
          h('div', { class: 'h2-kpi__row' },
            h('span', { class: 'pill ' + (st === 'ok' ? 'st-fixed' : st === 'warn' ? 'st-blocked' : 'st-waiting') },
              h('span', { class: 'pill__ico', attrs: { 'aria-hidden': 'true' } }, ic(st === 'ok' ? 'fixed' : st === 'warn' ? 'blocked' : 'waiting', 16)), tx('span', { class: 'pill__word' }, t('h2.kpi.' + st))),
            tx('span', { class: 'muted h2-kpi__target' }, t('h2.kpi.target') + ' ', n((d.cmp === '<=' ? '≤ ' : '≥ ') + fmtKpi(d.target, d.unit)), d.unit === 'min' ? ' ' + t('h2.unit.min') : '')),
          h('div', { class: 'h2-kpi__spark', dir: 'ltr', title: t('h2.kpi.trend') }, N.charts.spark(pts, { target: d.target, label: t('h2.kpi.' + d.id) + ' · ' + t('h2.kpi.trend') })));
      })));
  }

  /* ---- tables: built when first opened, scroll inside their own box under a sticky header, and show 40 rows at a time ----
     A 165-row table under each of six charts was 42 000 nodes before anyone opened one. */
  var PAGE = 40;
  function tbl(heads, rows, numCols, foot) {
    var isNum = function (i) { return numCols.indexOf(i) >= 0; };
    var cell = function (r) { return h('tr', null, r.map(function (c, i) { return h(i ? 'td' : 'th', { scope: i ? null : 'row', class: isNum(i) ? 'num' : null }, typeof c === 'object' && c ? c : (isNum(i) ? n(c) : tx('span', null, c == null ? '–' : String(c)))); })); };
    var body = h('tbody', null), shown = 0, more = null;
    function next() {
      var to = Math.min(rows.length, shown + PAGE);
      for (var i = shown; i < to; i++) body.insertBefore(cell(rows[i]), more);
      shown = to;
      if (more) { if (shown >= rows.length) { more.remove(); more = null; } else more.querySelector('.h2-pg__n').textContent = String(rows.length - shown); }
    }
    if (rows.length > PAGE) {
      var btn = h('button', { type: 'button', class: 'btn btn--ghost h2-pg__b', on: { click: next } }, tx('span', null, t('h2.more'), ' '), h('bdi', { dir: 'ltr', class: 'num h2-pg__n' }, String(rows.length)));
      more = h('tr', { class: 'h2-pg' }, h('td', { attrs: { colspan: String(heads.length) } }, btn));
      body.appendChild(more);
    }
    next();
    return h('div', { class: 'table-card h2-tbl' }, h('table', null,
      h('thead', null, h('tr', null, heads.map(function (x, i) { return h('th', { scope: 'col', class: isNum(i) ? 'num' : null }, typeof x === 'object' ? x : tx('span', null, x)); }))),
      body,
      foot ? h('tfoot', null, h('tr', null, foot.map(function (c, i) { return h(i ? 'td' : 'th', { scope: i ? null : 'row', class: isNum(i) ? 'num' : null }, isNum(i) ? n(c) : tx('span', null, c)); }))) : null));
  }
  /* the folded «numbers as a table»: the table itself is built on the first open */
  function foldTable(build) {
    var d = h('details', { class: 'fold h2-fold' }, tx('summary', { class: 'fold__sum' }, t('h2.table')));
    d.addEventListener('toggle', function () { if (d.open && !d.__built) { d.__built = true; d.appendChild(build()); } });
    return d;
  }

  /* a chart card: title, «how to read it», the chart (fixed height, LTR), optional extra block, the table folded */
  function chartCard(id, ico, m, extra, table, wide, height) {
    var host = h('div', { class: 'h2-chart', dir: 'ltr', style: { 'block-size': (height || 320) + 'px' }, data: { chart: id } });
    var card = h('article', { class: 'card h2-card' + (wide ? ' h2-card--wide' : ''), data: { card: id }, attrs: { 'aria-labelledby': 'h2c-' + id } },
      h('h3', { class: 'h2-card__t', id: 'h2c-' + id }, ti(ico, t('h2.c.' + id))),
      howTo(id), host, extra || null, table ? foldTable(table) : null);
    charts.push(N.charts.mount(host, N.chartSpecs[id], m, { sig: sig }));
    return card;
  }
  function howTo(id) { return tx('p', { class: 'h2-how' }, h('span', { class: 'h2-how__i', attrs: { 'aria-hidden': 'true' } }, ic('question', 16)), h('strong', null, t('h2.howPrefix')), ' ', t('h2.how.' + id)); }

  /* the row head of a run-level table: a run's date and name, or a bucket's span and how many runs it holds */
  function runHead(r) {
    if (r.bucket && r.n > 1) return h('span', null, n(r.from === r.to ? r.from : r.from + ' → ' + r.to), ' ', tx('span', { class: 'muted' }, t('h2.nRuns', { n: r.n })));
    var x = r.bucket ? r.runs[0] : r;
    return h('span', null, n(x.date), ' ', tx('span', null, x.title));
  }

  function chartsBlock(m) {
    var runs = U.rowsOf(m), V = N.hdata.VERDICTS, models = N.hdata.MODELS, per = function (r) { return r.bucket ? r.n : 1; };
    var vkeys = V.filter(function (k) { return runs.some(function (r) { return r.verdicts[k]; }); });
    var cards = [];
    cards.push(chartCard('verdicts', 'review', m, null, function () { return tbl([t('h2.runs')].concat(vkeys.map(verdictLabel)).concat([t('h2.total')]),
      runs.map(function (r) { var tot = 0; return [runHead(r)].concat(vkeys.map(function (k) { tot += r.verdicts[k]; return r.verdicts[k]; })).concat([tot]); }),
      vkeys.map(function (k, i) { return i + 1; }).concat([vkeys.length + 1])); }));
    cards.push(chartCard('cost', 'budget', m, null, function () { return tbl([t('h2.runs'), t('h2.cost.perNote'), t('h2.cost.perDefect'), t('h2.cost.fresh'), t('h2.cost.notes'), t('h2.cost.approved')],
      runs.map(function (r) { return [runHead(r), tok(r.perNote), tok(r.perDefect), tok(r.tokens.total), r.notes, r.funnel.approved || 0]; }), [1, 2, 3, 4, 5]); }));
    /* tokens: chart (the biggest spenders + «others») + stage totals table (visible: the report rule asks for it) + every service folded */
    var latest = U.latestPerService(m), roleTot = {}, trows = U.tokenRows(m, t);
    latest.forEach(function (s) { Object.keys(s.tokens.roles).forEach(function (rk) { var x = roleTot[rk] || (roleTot[rk] = { opus: 0, sonnet: 0, haiku: 0 }); models.forEach(function (mm) { x[mm] += s.tokens.roles[rk][mm]; }); }); });
    var roleKeys = N.hdata.ROLES.filter(function (rk) { return roleTot[rk]; });
    var sum = function (o) { return o.opus + o.sonnet + o.haiku; };
    var colTot = { opus: 0, sonnet: 0, haiku: 0 }; roleKeys.forEach(function (rk) { models.forEach(function (mm) { colTot[mm] += roleTot[rk][mm]; }); });
    var allSvc = U.tokenRows(m, t, true).length;
    var stages = h('div', { class: 'h2-stages' }, trows.length < allSvc ? tx('p', { class: 'muted h2-note', data: { note: 'top' } }, t('h2.tok.top', { n: trows.length, total: allSvc })) : null, h('h4', { class: 'h2-stages__t' }, ti('tokens', t('h2.tok.stages'))),
      tbl([t('h2.tok.stage')].concat(models.map(function (mm, i) { return withSw(csw(i), U.MEMO[mm]); })).concat([t('h2.total')]),
        roleKeys.map(function (rk) { return [t('h2.role.' + rk)].concat(models.map(function (mm) { return tok(roleTot[rk][mm]); })).concat([tok(sum(roleTot[rk]))]); }),
        [1, 2, 3, 4], [t('h2.total')].concat(models.map(function (mm) { return tok(colTot[mm]); })).concat([tok(sum(colTot))])));
    cards.push(chartCard('tokens', 'tokens', m, stages, function () { return tbl([t('h2.r.service')].concat(models.map(function (mm, i) { return withSw(csw(i), U.MEMO[mm]); })).concat([t('h2.total'), t('h2.tok.perNote')]),
      U.tokenRows(m, t, true).map(function (s) { return [h('span', { class: 'h2-r__svc' }, clampName(s.name_ar), code(s.key))].concat(models.map(function (mm) { return tok(s.tokens[mm]); })).concat([tok(s.tokens.total), tok(s.notes_total ? Math.round(s.tokens.total / s.notes_total) : null)]); }),
      [1, 2, 3, 4, 5]); }, true, Math.max(220, 110 + trows.length * 58)));
    var f = { found: 0, kept: 0, approved: 0, rejected: 0, questioned: 0, undecided: 0 };
    m.runs.forEach(function (r) { Object.keys(f).forEach(function (k) { f[k] += r.funnel[k] || 0; }); });
    cards.push(chartCard('funnel', 'funnel', m, null, function () {
      return tbl([t('h2.runs'), t('h2.fn.found'), t('h2.fn.kept'), t('h2.fn.approved'), t('h2.fn.rejected'), t('h2.fn.question'), t('h2.fn.undecided')], runs.map(function (r) { return [runHead(r), r.funnel.found || 0, r.funnel.kept || 0, r.funnel.approved || 0, r.funnel.rejected || 0, r.funnel.questioned || 0, r.funnel.undecided || 0]; }), [1, 2, 3, 4, 5, 6], [t('h2.total'), f.found, f.kept, f.approved, f.rejected, f.questioned, f.undecided]); }, false, 330));
    cards.push(chartCard('blocked', 'blocked', m, null, function () { return tbl([t('h2.runs')].concat(N.hdata.CAUSES.map(function (c, i) { return withSw(csw(i), t('h2.cause.' + c)); })).concat([t('h2.total')]),
      runs.map(function (r) { var bc = r.blockedCauses; return [runHead(r)].concat(N.hdata.CAUSES.map(function (c) { return bc ? bc[c] : (c === 'unknown' ? r.blockedTotal : 0); })).concat([r.blockedTotal]); }), [1, 2, 3, 4, 5]); }));
    var tr = U.turnRows(m, t);
    cards.push(tr.length ? chartCard('turnaround', 'waiting', m, null, function () { return tbl([t('h2.r.service'), t('h2.ta.count'), t('h2.ta.median'), 'max'],
      U.turnRows(m, t, true).map(function (r) { return [h('span', { class: 'h2-r__svc' }, clampName(r.name_ar), code(r.key)), r.points.length, r.median, Math.max.apply(null, r.points.concat([0]))]; }), [1, 2, 3]); }, true, Math.max(250, 140 + tr.length * 56))
      : placeholder('turnaround', 'waiting', reviewsWanted ? t('h2.ta.none') : t('h2.loading'), !reviewsWanted));
    cards.push(chartCard('interventions', 'needs-you', m, null, function () { return tbl([t('h2.runs')].concat(['otp', 'data', 'question', 'other'].map(function (k, i) { return withSw(csw(i), t('h2.need.' + k)); })).concat([t('h2.total')]),
      runs.map(function (r) { var p = per(r), a = function (x) { return p > 1 ? Math.round(x / p * 10) / 10 : x; }; return [runHead(r), a(r.needs.otp), a(r.needs.data), a(r.needs.question), a(r.needs.other), a(r.needsTotal)]; }), [1, 2, 3, 4, 5]); }, true, 300));
    var grid = h('div', { class: 'h2-grid' }, cards);
    /* turnaround and causes need the review files: ask for them only once this block is near the viewport */
    if (!reviewsWanted && 'IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); reviewsWanted = true; watchReviews(m); schedule(); } }, { rootMargin: '300px 0px' });
      io.observe(grid);
    } else if (!reviewsWanted) { reviewsWanted = true; watchReviews(m); }
    return h('section', { class: 'h2-sec', attrs: { 'aria-labelledby': 'h2-charts' } }, h('h2', { class: 'sec__h', id: 'h2-charts' }, ti('funnel', t('h2.charts'))), runs.length !== m.runs.length ? tx('p', { class: 'muted h2-sec__sub' }, t('h2.bucketed', { n: m.runs.length, b: runs.length, unit: t('h2.unit.' + runs[0].level) })) : null, grid);
  }
  function placeholder(id, ico, text, busy) {   /* busy: the details are still loading (the waiting grammar of css/base.css; the 220 px stay reserved) */
    return h('article', { class: 'card h2-card h2-card--wide', data: { card: id } }, h('h3', { class: 'h2-card__t' }, ti(ico, t('h2.c.' + id))), howTo(id),
      h('div', { class: 'h2-chart h2-chart--empty', style: { 'block-size': '220px' }, attrs: { 'aria-busy': busy ? 'true' : 'false' } }, tx('p', { class: 'muted' }, (busy ? ':waiting: ' : '') + text)));
  }

  /* verdict mix as a thin LTR bar + swatch counts (never colour alone) */
  function mix(v) {
    var keys = N.hdata.VERDICTS.filter(function (k) { return v[k]; }), tot = keys.reduce(function (a, k) { return a + v[k]; }, 0);
    var label = keys.map(function (k) { return N.verdicts.word(k) + ' ' + v[k]; }).join(' · ');
    return h('div', { class: 'h2-mixw' },
      h('div', { class: 'h2-mix', dir: 'ltr', role: 'img', attrs: { 'aria-label': label }, title: label },
        keys.map(function (k) { return h('span', { class: 'h2-mix__s h2-v-' + k, style: { 'flex-grow': String(v[k]) } }); }), tot ? null : h('span', { class: 'h2-mix__s h2-mix__none' })),
      h('ul', { class: 'h2-vc', dir: 'ltr' }, keys.map(function (k) { return h('li', { title: N.verdicts.word(k) }, vsw(k), h('span', { class: 'sr' }, N.verdicts.word(k)), ' ', n(v[k])); })));
  }

  /* ---- roll-up: Project › Group › Service, in its own scroll box under a sticky header, with a search and sortable columns ----
     Typing and sorting redraw only this table (never the tab). 89 services of long Arabic names: a name takes two lines at most
     (the whole text on hover), 50 services show at first, the rest on «show more». A sort flattens the groups into one ranked list. */
  var ROLL_PAGE = 50;
  var rollQ = '', rollSort = null, rollShown = ROLL_PAGE;
  var ROLL_COLS = [['h2.r.service', 'name', 0], ['h2.r.runs', 'runs', 1, 'lo'], ['h2.r.notes', 'notes', 1], ['h2.r.mix', null, 0], ['h2.r.tokens', 'tokens', 1], ['h2.r.perNote', 'perNote', 1, 'lo'], ['h2.r.undecided', 'undecided', 1], ['h2.r.open', null, 0]];
  function sval(s, k) { return k === 'name' ? (s.name_ar || s.key) : k === 'runs' ? s.runs.length : k === 'perNote' ? (s.notes ? s.tokens / s.notes : -1) : s[k]; }
  function rollups(m) {
    var groups = N.ui.groupOrder ? N.ui.groupOrder(m.services) : [{ id: 'all', project: '', group: t('h2.ungrouped'), items: m.services }];
    return groups;
  }
  function svcRow(s) {
    return h('tr', { data: { svc: s.key } },
      h('th', { scope: 'row' }, h('div', { class: 'h2-r__svc' }, clampName(s.name_ar), code(s.key))),
      h('td', { class: 'num h2-col--lo' }, n(s.runs.length)), h('td', { class: 'num' }, n(s.notes)), h('td', null, mix(s.verdicts)), h('td', { class: 'num' }, n(tok(s.tokens))),
      h('td', { class: 'num h2-col--lo' }, n(s.notes ? tok(Math.round(s.tokens / s.notes)) : null)),
      h('td', { class: 'num' }, n(s.undecided)),
      h('td', null, h('a', { class: 'btn btn--ghost', href: U.svcLink(s.last, s.key) }, tx('span', null, t('h2.r.openBtn')))));
  }
  function grpRow(g, list) {
    var tot = { notes: 0, tokens: 0, und: 0, v: {} };
    list.forEach(function (s) { tot.notes += s.notes; tot.tokens += s.tokens; tot.und += s.undecided; N.hdata.VERDICTS.forEach(function (k) { tot.v[k] = (tot.v[k] || 0) + (s.verdicts[k] || 0); }); });
    return h('tr', { class: 'h2-r__grp', data: { grp: g.id } },
      h('th', { scope: 'rowgroup' }, tx('span', { class: 'h2-r__path' }, g.project ? g.project + ' › ' : '', h('span', { dir: 'auto' }, g.group)), ' ', n('(' + list.length + ')')),
      h('td', { class: 'num h2-col--lo' }, ''), h('td', { class: 'num' }, n(tot.notes)), h('td', null, mix(tot.v)), h('td', { class: 'num' }, n(tok(tot.tokens))),
      h('td', { class: 'num h2-col--lo' }, n(tot.notes ? tok(Math.round(tot.tokens / tot.notes)) : null)), h('td', { class: 'num' }, n(tot.und)), h('td', null, ''));
  }
  function rollup(m) {
    var groups = rollups(m), total = m.services.length;
    var tbody = h('tbody', null), count = tx('span', { class: 'muted h2-roll__n', attrs: { 'aria-live': 'polite' } }), headRow = h('tr', null);
    function match(s) { return !rollQ || ((s.name_ar || '') + ' ' + s.key).toLowerCase().indexOf(rollQ) >= 0; }
    function heads() {
      N.dom.clear(headRow);
      ROLL_COLS.forEach(function (c, i) {
        var on = rollSort && rollSort.col === c[1], th = h('th', { scope: 'col', class: (c[2] === 1 ? 'num ' : '') + (c[3] ? 'h2-col--lo' : ''), attrs: c[1] ? { 'aria-sort': on ? (rollSort.dir > 0 ? 'ascending' : 'descending') : 'none' } : null });
        if (!c[1]) th.appendChild(tx('span', null, t(c[0])));
        else th.appendChild(h('button', { type: 'button', class: 'h2-sort' + (on ? ' is-on' : ''), data: { sort: c[1] }, on: { click: function () { sortBy(c[1]); } } }, tx('span', null, t(c[0])),
          h('span', { class: 'h2-sort__d', data: { dir: on ? (rollSort.dir > 0 ? 'asc' : 'desc') : '' }, attrs: { 'aria-hidden': 'true' } })));
        headRow.appendChild(th);
      });
    }
    function sortBy(col) {   // none → high first → low first → none
      rollSort = !rollSort || rollSort.col !== col ? { col: col, dir: col === 'name' ? 1 : -1 } : rollSort.dir === (col === 'name' ? 1 : -1) ? { col: col, dir: -(col === 'name' ? 1 : -1) } : null;
      rollShown = ROLL_PAGE; draw();
    }
    function draw() {
      N.dom.clear(tbody); heads();
      var shown = 0, matched = 0, left = 0;
      if (rollSort) {
        var list = []; groups.forEach(function (g) { g.items.forEach(function (s) { if (match(s)) list.push(s); }); });
        list.sort(function (a, b) { var x = sval(a, rollSort.col), y = sval(b, rollSort.col); return (typeof x === 'string' ? x.localeCompare(y) : x - y) * rollSort.dir || (a.key < b.key ? -1 : 1); });
        matched = list.length;
        list.slice(0, rollShown).forEach(function (s) { tbody.appendChild(svcRow(s)); shown++; });
      } else {
        groups.forEach(function (g) {
          var items = g.items.filter(match); if (!items.length) return;
          matched += items.length;
          var room = rollShown - shown; if (room <= 0) return;
          tbody.appendChild(grpRow(g, items));
          items.slice(0, room).forEach(function (s) { tbody.appendChild(svcRow(s)); shown++; });
        });
      }
      left = matched - shown;
      if (left > 0) tbody.appendChild(h('tr', { class: 'h2-pg' }, h('td', { attrs: { colspan: String(ROLL_COLS.length) } },
        h('button', { type: 'button', class: 'btn btn--ghost h2-pg__b', data: { more: 'roll' }, on: { click: function () { rollShown += ROLL_PAGE; draw(); } } }, tx('span', null, t('h2.more'), ' '), h('bdi', { dir: 'ltr', class: 'num' }, String(left))))));
      if (!matched) tbody.appendChild(h('tr', { class: 'h2-pg' }, h('td', { attrs: { colspan: String(ROLL_COLS.length) } }, tx('span', { class: 'muted' }, t('h2.roll.none')))));
      count.textContent = t('h2.roll.count', { n: matched, total: total });
    }
    var search = h('input', { type: 'search', class: 'input h2-roll__q', value: rollQ, attrs: { placeholder: t('h2.roll.search'), 'aria-label': t('h2.roll.search'), dir: 'auto', autocomplete: 'off' } });
    var timer = 0; search.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { rollQ = search.value.trim().toLowerCase(); rollShown = ROLL_PAGE; draw(); }, 120); });
    draw();
    return h('section', { class: 'h2-sec', attrs: { 'aria-labelledby': 'h2-roll' } },
      h('div', { class: 'h2-sec__head' }, h('h2', { class: 'sec__h', id: 'h2-roll' }, ti('folder', t('h2.rollup'))), h('div', { class: 'h2-roll__tools' }, search, count)),
      h('div', { class: 'card table-card h2-roll' }, h('table', null, h('thead', null, headRow), tbody)));
  }

  /* ---- run cards: the newest 12, then 12 more at a time (165 cards were a 58 000 px page) ---- */
  function runCard(r, models) {
    var good = r.kpiMeasured && r.kpiOk === r.kpiMeasured, max = Math.max(1, r.tokens.opus, r.tokens.sonnet, r.tokens.haiku);
    return h('article', { class: 'card h2-run', id: 'h2-run-' + r.id, data: { run: r.id } },
      h('header', { class: 'h2-run__head' },
        h('div', { class: 'h2-run__id' }, n(r.date), tx('h3', { class: 'h2-run__t' }, r.title)),
        r.active ? N.verdicts.pill('running') : null,
        h('span', { class: 'pill ' + (good ? 'st-fixed' : 'st-blocked') }, h('span', { class: 'pill__ico', attrs: { 'aria-hidden': 'true' } }, ic(good ? 'fixed' : 'blocked', 16)),
          tx('span', { class: 'pill__word' }, t('h2.kpi.onTarget', { n: r.kpiOk, m: r.kpiMeasured })))),
      r.detail ? null : tx('p', { class: 'muted h2-note' }, ic('info', 16), ' ', t('h2.run.partial')),
      h('div', { class: 'h2-run__blk' }, tx('h4', { class: 'h2-run__l muted' }, t('h2.run.mix')), mix(r.verdicts)),
      h('div', { class: 'h2-run__blk' }, tx('h4', { class: 'h2-run__l muted' }, t('h2.run.tokens')),
        h('ul', { class: 'h2-mb', dir: 'ltr' }, models.map(function (mm, i) {
          return h('li', { class: 'h2-mb__r' }, h('span', { class: 'h2-mb__l' }, U.MEMO[mm]),
            h('span', { class: 'h2-mb__bar' }, h('span', { class: 'h2-mb__fill h2-cat-' + (i + 1), style: { '--v': String(r.tokens[mm] / max) } })), n(tok(r.tokens[mm])));
        }).concat([h('li', { class: 'h2-mb__r h2-mb__tot' }, tx('span', { class: 'h2-mb__l' }, t('h2.total')), h('span'), n(tok(r.tokens.total)))]))),
      r.services.length ? h('div', { class: 'h2-run__blk' }, tx('h4', { class: 'h2-run__l muted' }, t('h2.run.services')),
        h('ul', { class: 'h2-run__svcs' }, r.services.map(function (s) {
          return h('li', null, h('div', { class: 'h2-r__svc' }, clampName(s.name_ar), code(s.key)),
            s.undecided ? tx('span', { class: 'h2-wait h2-st' }, ic('waiting', 16), t('h2.run.waiting', { n: s.undecided })) : tx('span', { class: 'muted h2-st' }, ic('fixed', 16), t('h2.run.noWaiting')),
            h('a', { class: 'btn btn--ghost', href: U.svcLink(r.id, s.key) }, tx('span', null, t('h2.r.openBtn'))));
        }))) : null,
      h('footer', { class: 'h2-run__foot' }, h('button', { type: 'button', class: 'btn', on: { click: function () { exportReport({ runId: r.id }); } } }, N.dom.icon('download', 20), tx('span', null, t('h2.exportRun')))));
  }
  function runCards(m) {
    var models = N.hdata.MODELS, list = m.runs.slice().reverse(), grid = h('div', { class: 'h2-runs' }), foot = h('div', { class: 'h2-runs__more' }), shown = 0;
    function more(to) {   // draw cards up to `to`
      to = Math.min(list.length, to);
      for (var i = shown; i < to; i++) grid.appendChild(runCard(list[i], models));
      shown = to; runsShown = Math.max(RUN_PAGE, shown);
      N.dom.clear(foot);
      if (shown < list.length) {
        foot.appendChild(h('button', { type: 'button', class: 'btn', data: { more: 'runs' }, on: { click: function () { more(shown + RUN_PAGE); } } }, tx('span', null, t('h2.more'), ' '), h('bdi', { dir: 'ltr', class: 'num' }, String(list.length - shown))));
        if (list.length - shown > RUN_PAGE) foot.appendChild(h('button', { type: 'button', class: 'btn btn--ghost', data: { more: 'runs-all' }, on: { click: function () { more(list.length); } } }, tx('span', null, t('h2.showAll'))));
      }
    }
    more(Math.max(RUN_PAGE, runsShown));   // the pages the user had opened before a redraw stay open
    return h('section', { class: 'h2-sec', attrs: { 'aria-labelledby': 'h2-runs' } },
      h('div', { class: 'h2-sec__head' }, h('h2', { class: 'sec__h', id: 'h2-runs' }, ti('live', t('h2.runs') + ' '), ' ', n('(' + m.runs.length + ')'))), grid, foot);
  }

  /* the people block: per person the lessons added, by state, kind, type and role, and when imported (bridge lessons.people) */
  var people = null;
  /* the tokens KPI target and the budget line follow the configured per-ticket stop limit (settings budget.default) */
  function loadBudget() {
    if (!N.bridge || !N.bridge.up || !N.bridge.up()) return;
    N.bridge.call('budget.get').then(function (v) { if (v && v.default && N.hdata.setBudget(v.default)) { lastHash = null; schedule(); } }, function () {});
  }
  function loadPeople() {
    if (!N.bridge || !N.bridge.up()) return;
    N.bridge.call('lessons.people', {}).then(function (r) { people = r; lastHash = null; schedule(); }, function () { /* no bridge: the block stays out */ });
  }
  function peopleBlock() {
    var list = people && people.people ? people.people.filter(function (p) { return p.lessons; }) : [];
    if (!list.length) return null;
    var mapText = function (o, word) { return Object.keys(o).sort().map(function (k) { return (word ? word(k) : k) + ' ' + o[k]; }).join(' · ') || '–'; };
    var srcWord = function (k) { return t('les.src.' + k); }, anyWord = function (k) { return k === '(any)' ? t('les.m.any') : k; };
    var rows = list.map(function (p) {
      var name = (N.i18n.lang === 'ar' ? p.name_ar || p.name_en : p.name_en || p.name_ar) || t('les.by.noname');
      var who = h('span', { class: 'les-by__p' }, p.photo ? h('img', { class: 'les-by__ph', src: p.photo, alt: '', attrs: { width: '24', height: '24', 'aria-hidden': 'true' } }) : h('span', { class: 'les-by__ph', attrs: { 'aria-hidden': 'true' } }, ic('agent', 20)),
        h('bdi', { dir: 'auto', text: name }), p.owner ? tx('span', { class: 'muted' }, ' · ' + t('les.m.own')) : null);
      var when = p.first_import ? ltr(String(p.first_import).slice(0, 10)) + (p.last_import && p.last_import.slice(0, 10) !== p.first_import.slice(0, 10) ? ' → ' + ltr(String(p.last_import).slice(0, 10)) : '') : '–';
      var roles = {}; Object.keys(p.by_type).forEach(function (k) { roles[anyWord(k)] = p.by_type[k]; });
      return [who, p.lessons, p.status.active || 0, p.status.candidate || 0, p.status.retired || 0, mapText(p.by_kind, srcWord), mapText(roles) + ' / ' + mapText(p.by_role, anyWord), when];
    });
    return h('section', { class: 'h2-sec', attrs: { 'aria-labelledby': 'h2-people' } },
      h('div', { class: 'h2-sec__head' }, h('h2', { class: 'sec__h', id: 'h2-people' }, ti('agent', t('les.m.title')))),
      tx('p', { class: 'h2-how' }, t('les.m.how')),
      tbl([t('les.io.who'), t('les.m.n'), withSw(vsw('fixed'), t('les.state.active')), withSw(vsw('dropped'), t('les.state.candidate')), withSw(vsw('no-system-change'), t('les.state.retired')), t('les.m.kinds'), t('les.m.types'), t('les.m.when')], rows, [1, 2, 3, 4]));
  }

  function emptyAll() {
    return h('div', { class: 'card empty h2-empty' }, h('div', { class: 'empty__face' }, N.ui.faceFig ? N.ui.faceFig('harvester', 64, 'idle') : null),
      h('div', { class: 'empty__body' }, tx('h2', { class: 'empty__title' }, t('h2.empty.title')), tx('p', { class: 'read' }, t('h2.empty.body')),
        h('div', { class: 'empty__start' }, h('button', { type: 'button', class: 'btn btn--accent work-new', data: { act: 'work-new' }, on: { click: function () { location.hash = N.router.href('live', {}); if (N.ui.workNew) N.ui.workNew(); } } },
          tx('span', null, t('work.new'))))));
  }

  /* report.js words one service and one project/group; several are left out of its «scope» line */
  function reportFilter(pl) { var f = { period: filter.period }; if (pl.services && pl.services.length === 1) f.service = pl.services[0]; if (pl.scopes && pl.scopes.length === 1) f.scope = pl.scopes[0]; return f; }
  function exportReport(o) {
    var s = src(), pl = o && o.runId ? null : plan(s), m = pl ? pl.m : N.hdata.model({ period: 'all' }, s);
    if (o && o.runId) m.runs = m.runs.filter(function (r) { return r.id === o.runId; }), m.last = m.runs[0], m.turnaround = m.turnaround.filter(function (x) { return x.run === o.runId; });
    N.hreport.download(m, { filter: o && o.runId ? { period: 'run', run: o.runId } : reportFilter(pl) }).then(function (name) {
      N.toast('h2.exported', { params: { name: name } });
    }, function (e) { console.error(e); N.toast('h2.exportFail', { kind: 'error' }); });
  }

  /* ---- render ---- */
  function dispose() { charts.forEach(function (c) { c.dispose(); }); charts = []; }
  /* What the tab shows is a function of these and nothing else, so they are the redraw key. (It used to be JSON.stringify of the whole
     model, megabytes on a crowded folder and run on every file that arrived; and the model was built six times before the key was even tried.) */
  function revSig() {
    var o = [N.store.rev('history', 'all') || N.store.rev('history')];
    ['run', 'review'].forEach(function (k) { N.store.ids(k).forEach(function (id) { o.push(k[0] + id + ':' + N.store.rev(k, id)); }); });
    return o.join(',');
  }
  /* the old dashboard (filters, KPIs, charts, tables) sits folded under the charts, built only while open; the choice is remembered */
  var OPEN = 'njqa:h2-all', allOpen = !!(N.ls && N.ls.get(OPEN, false));
  function render() {
    if (!root || !shown) return;
    var s = src(), dayKey = N.fmt.date(s.now);
    var key = [revSig(), JSON.stringify(filter), N.i18n.lang, reviewsWanted, JSON.stringify(N.hier.get() || 0), JSON.stringify(people || 0), N.hdata.tokenTarget(), dayKey, allOpen,
      N.effTheme ? N.effTheme() : ''].join('|');
    if (key === lastHash) return;   // the data did not change: nothing is rebuilt
    lastHash = key; sig = key;
    var pl = plan(s), m = pl.m;
    watchRuns(s.history); watchReviews(m);
    var y = window.scrollY;
    dispose(); N.dom.clear(root);
    root.appendChild(h('header', { class: 'h2-head' },
      h('div', { class: 'h2-head__txt' }, tx('h1', { class: 'page-title' }, t('h2.title')), tx('p', { class: 'muted h2-lead' }, t('h2.lead'))),
      s.history.length ? h('button', { type: 'button', class: 'btn btn--primary h2-export', on: { click: function () { exportReport(); } } }, N.dom.icon('download', 20), tx('span', null, t('h2.export'))) : null));
    var pb = peopleBlock();
    if (!s.history.length) { root.appendChild(emptyAll()); if (pb) root.appendChild(pb); return; }
    var ids = {}; m.runs.forEach(function (r) { ids[r.id] = 1; });
    var facts = N.story(s.history.filter(function (r) { return ids[r.id]; }));
    if (facts.checks) root.appendChild(N.ui.glance(facts));   /* the answers first, then every number */
    var all = h('details', { class: 'h2-all', open: allOpen, on: { toggle: function () { if (all.open === allOpen) return; allOpen = all.open; if (N.ls) N.ls.set(OPEN, allOpen); render(); } } }, h('summary', { class: 'h2-all__b' },
      h('span', { class: 'h2-all__i', attrs: { 'aria-hidden': 'true' } }, ti('budget', '')), h('span', { class: 'h2-all__t' }, tx('b', null, t('h2.allNumbers')), tx('small', null, t('h2.allNumbers.sub'))),
      tx('span', { class: 'btn h2-all__do' }, t(allOpen ? 'h2.all.hide' : 'h2.all.show'), h('i', { class: 'h2-all__v', attrs: { 'aria-hidden': 'true' } }))));
    root.appendChild(all);
    if (!allOpen) { if (pb) root.appendChild(pb); window.scrollTo(0, y); return; }
    all.appendChild(filters(m, pl));
    if (pop && pop.menu && root.contains(pop.menu)) focusAt(pop.idx);   // the redraw a pick causes keeps the list open and the focus where it was
    if (!m.runs.length) { all.appendChild(emptyFilter(pl)); if (pb) root.appendChild(pb); return; }
    all.appendChild(kpiRow(m));
    var tl = h('div', { class: 'h2-chart', dir: 'ltr', style: { 'block-size': '260px' } });
    charts.push(N.charts.mount(tl, N.chartSpecs.timeline, m, { sig: sig }));
    all.appendChild(h('section', { class: 'card h2-tl', attrs: { 'aria-labelledby': 'h2-tl' } }, h('h2', { class: 'h2-card__t', id: 'h2-tl' }, ti('history', t('h2.timeline'))),
      howTo('timeline'), tl));
    all.appendChild(chartsBlock(m));
    all.appendChild(rollup(m));
    all.appendChild(runCards(m));
    if (pb) root.appendChild(pb);
    root.appendChild(tx('p', { class: 'muted h2-credit' }, t('h2.credit')));
    window.scrollTo(0, y);
  }
  function schedule() { if (!shown || q) return; q = requestAnimationFrame(function () { q = 0; render(); }); }
  /* files arriving from the live folder (a run, a review, the history) come in bursts: one redraw after the burst, not one per file */
  function soon() { if (!shown) return; clearTimeout(soonT); soonT = setTimeout(schedule, 140); }

  /* i18n the shared strings do not carry: new words, and the lines that held an emoji (this tab draws icons and swatches instead) */
  N.i18n.add({
    ar: { 'h2.howPrefix': 'كيف تقرؤه:', 'h2.nRuns': '{n} تشغيلاً', 'h2.perRun': 'لكل تشغيل', 'h2.more': 'أظهر المزيد', 'h2.showAll': 'أظهر الكل', 'h2.others': '{n} خدمات أخرى', 'h2.others.hint': 'مجموع الخدمات الباقية؛ كلها في الجدول تحت الرسم', 'h2.tok.top': 'يعرض الرسم أكثر {n} خدمات استهلاكاً من {total}. كل الخدمات في الجدول أدناه.',
      'h2.kpi.from': 'قياس {date}', 'h2.unit.day': 'يوم', 'h2.unit.week': 'أسبوع', 'h2.unit.month': 'شهر', 'h2.bucketed': '{n} تشغيلاً تُرسم في {b} أعمدة، عمود لكل {unit}. أرقام كل تشغيل في الجداول وبطاقات التشغيلات.',
      'h2.roll.search': 'ابحث في الخدمات بالاسم أو الرمز', 'h2.roll.count': '{n} من {total} خدمة', 'h2.roll.none': 'لا خدمة تطابق بحثك.',
      'h2.how.verdicts': 'عمود لكل تشغيل (أو لكل يوم أو أسبوع حين تكثر التشغيلات)، مقسّم حسب الحكم. الأخضر يجب أن يكبر، ولون «محجوب» يجب أن يصغر. المخطّط بخطوط = حالات متشابهة اللون.',
      'h2.how.blocked': 'لكل تشغيل: كم ملاحظة حُجبت ولماذا. سبب «بيانات الاختبار» يُصلح قبل التشغيل؛ الهدف ألا يبقى منه شيء.' },
    en: { 'h2.howPrefix': 'How to read it:', 'h2.nRuns': '{n} runs', 'h2.perRun': 'per run', 'h2.more': 'Show more', 'h2.showAll': 'Show all', 'h2.others': '{n} other services', 'h2.others.hint': 'The rest of the services added together; every one is in the table under the chart', 'h2.tok.top': 'The chart shows the {n} services that spent most, of {total}. Every service is in the table below.',
      'h2.kpi.from': 'measured {date}', 'h2.unit.day': 'day', 'h2.unit.week': 'week', 'h2.unit.month': 'month', 'h2.bucketed': '{n} runs drawn as {b} bars, one per {unit}. Every run’s numbers are in the tables and the run cards.',
      'h2.roll.search': 'Search services by name or code', 'h2.roll.count': '{n} of {total} services', 'h2.roll.none': 'No service matches your search.',
      'h2.how.verdicts': 'One bar per run (per day or week when there are many runs), split by verdict. Green should grow and the blocked colour should shrink. Hatched segments mark the look-alike colours.',
      'h2.how.blocked': 'Per run: how many notes were blocked, and why. Test-data causes are fixable before the run; the target is none.' }
  });

  N.h2tab = N.tabs.register('history', {   /* N.h2tab.setFilter / getFilter: hub_command history.filter */
    mount: function (el) {
      /* the layout is RTL in both languages; text leaves carry their own dir */
      root = h('div', { class: 'page tab-h2', dir: 'rtl' }); el.appendChild(root);
      ['history', 'run', 'review'].forEach(function (k) { N.store.on(k, soon); });
      document.addEventListener('pointerdown', function (e) { if (pop && pop.el && !pop.el.contains(e.target)) closePop(false); }, true);
      N.i18n.onChange(function () { lastHash = null; schedule(); });
      N.hier.on(function () { lastHash = null; schedule(); });
      if (N.bridge) { N.bridge.on('file', function (e) { if (shown && e && /^(lessons\/|profile\.json)/.test(e.rel || '')) loadPeople(); }); N.bridge.onState(function (s) { if (shown && s === 'up') { loadPeople(); loadBudget(); } }); }
    },
    show: function () { shown = true; lastHash = null; render(); loadPeople(); loadBudget(); },
    hide: function () { shown = false; clearTimeout(soonT); closePop(false); dispose(); unwatchAll(); lastHash = null; },
    render: function () { lastHash = null; render(); },
    openAll: function () { if (!allOpen) { allOpen = true; lastHash = null; render(); } },   /* a link to one run, the filter commands: what they point at is in the folded part */
    setFilter: function (patch) { this.openAll(); setFilter(patch || {}); },   /* hub_command history.filter: {period?, scopes?, services?} (null = all, [] = none) */
    getFilter: function () { return JSON.parse(JSON.stringify(filter)); },
    exportReport: exportReport
  });
})(window.NJQA);
