/* History at a glance: the four ideas Nader's own tournament picked out of sixteen (2026-12-03), in his order: the calendar (large), the last week,
   why testing stopped, and the line of the period. N.ui.glance(facts) -> an element, from N.story's facts; every number is live. Charts run left to right.
   The four answer the mouse together: pointing previews, a press keeps. Two choices drive everything: the day, and the measure («lens»): n, ok, bad, stuck,
   or a cause (tool, data, system, unknown). Both are kept while the tab redraws. */
(function (N) {
  'use strict';
  var h = N.dom.h, back = 0, picked = '', lens = 'n';   /* how many 4-week pages back the calendar is, the kept day, the kept measure */
  var STATES = ['ok', 'bad', 'stuck'], IC = { n: 'clipboard', ok: 'fixed', bad: 'not-fixed', stuck: 'blocked' }, CI = { tool: 'agent', data: 'flask', system: 'desktop', unknown: 'ask' };
  function t(k, p) { return N.t(k, p); }
  function own() { return N.i18n.lang === 'ar' ? 'rtl' : 'ltr'; }
  function tx(tag, cls, text) { return h(tag, { class: cls, dir: own(), text: text }); }
  function dm(d) { return +d.slice(8) + '/' + +d.slice(5, 7); }
  function iso(d) { var p = function (x) { return (x < 10 ? '0' : '') + x; }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function sunday(s) { var d = new Date(s + 'T12:00'); d.setDate(d.getDate() - d.getDay()); return d; }
  function sum(x) { return t('gl.sum', { n: x.n, ok: x.ok, bad: x.bad, st: x.stuck }); }
  function say(x) { return dm(x.d) + ': ' + sum(x); }
  function val(d, l) { return l in IC ? d[l] : d.cause[l] || 0; }
  function stateOf(l) { return l in IC ? l : 'stuck'; }   /* a cause is a reason for an unfinished test */
  function nameOf(l) { return t(l in IC ? 'gl.k.' + l : 'gl.cause.' + l); }
  function card(id, cls) { return h('section', { class: 'card gl ' + (cls || ''), attrs: { 'aria-labelledby': 'gl-' + id } }, h('header', { class: 'gl__h' }, h('div', null, h('h2', { class: 'gl__t', id: 'gl-' + id, dir: 'auto', text: t('gl.' + id) }), tx('p', 'gl__q', t('gl.' + id + '.q'))))); }
  var NS = 'http://www.w3.org/2000/svg';
  function s(tag, a) { var e = document.createElementNS(NS, tag); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); return e; }

  N.ui.glance = function (f) {
    var P = f.series, by = {}, overDay = '', overLens = '', paints = [], root = h('div', { class: 'gls' });
    P.forEach(function (d) { by[d.d] = d; });
    if (!by[picked]) { picked = P[P.length - 1].d; back = 0; }
    if (!(lens in IC) && !f.cause[lens]) lens = 'n';
    function day() { return by[overDay] || by[picked]; }
    function measure() { return overLens || lens; }
    function paint() {
      root.dataset.lens = stateOf(measure());
      [].forEach.call(root.querySelectorAll('[data-lens-of]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.lensOf === lens)); });
      paints.forEach(function (p) { p(); });
    }
    function pointDay(d) { if (d !== overDay) { overDay = d; paint(); } }
    function keepDay(d) { picked = d; overDay = ''; var w = Math.round((sunday(P[P.length - 1].d) - sunday(d)) / 6048e5); if (Math.floor(w / 4) !== back) back = Math.floor(w / 4); paint(); }
    /* a button that shows one measure in every chart; a second press goes back to all tests */
    function choice(l, cls) {
      return h('button', { type: 'button', class: cls, data: { lensOf: l }, attrs: { 'aria-pressed': 'false' }, on: {
        pointerenter: function (e) { if (e.pointerType === 'mouse') { overLens = l; paint(); } }, pointerleave: function () { if (overLens) { overLens = ''; paint(); } },
        click: function () { lens = lens === l ? 'n' : l; overLens = ''; paint(); } } });
    }

    function calendar() {
      var box = card('cal', 'gl--cal'), q = box.querySelector('.gl__q'), grid = h('div', { class: 'gl__grid', dir: 'ltr' }), side = h('div', { class: 'gl__side' }), range = h('b', { class: 'gl__range', dir: 'ltr' }), drawn = -1, listed = '';
      function nav(d, k, v) { return h('button', { type: 'button', class: 'btn gl__nav', attrs: { 'aria-label': t(k) }, on: { click: function () { back += d; paint(); } } }, h('i', { class: 'gl__v ' + v })); }
      var older = nav(1, 'gl.older', 'gl__v--l'), newer = nav(-1, 'gl.newer', '');
      box.firstChild.appendChild(h('div', { class: 'gl__pager', dir: 'ltr' }, older, range, newer));
      box.appendChild(h('div', { class: 'gl__cal' }, grid, side));
      function cellDay(e) { var b = e.target.closest('button'); return b ? b.dataset.day : ''; }
      grid.addEventListener('pointerover', function (e) { if (e.pointerType === 'mouse') pointDay(cellDay(e)); });
      grid.addEventListener('pointerleave', function () { pointDay(''); });
      grid.addEventListener('click', function (e) { var d = cellDay(e); if (d) keepDay(d); });
      function month() {
        var from = sunday(P[P.length - 1].d); from.setDate(from.getDate() - 21 - back * 28); drawn = back;
        N.dom.clear(grid);
        for (var w = 0; w < 7; w++) grid.appendChild(h('span', { class: 'gl__wd', attrs: { 'aria-hidden': 'true' }, text: t('gl.wd.' + w) }));
        for (var i = 0; i < 28; i++) {
          var c = new Date(from); c.setDate(from.getDate() + i); var k = iso(c), d = by[k], no = h('small', { text: c.getDate() });
          grid.appendChild(d ? h('button', { type: 'button', class: 'gl__d', data: { day: k }, attrs: { 'aria-label': say(d) } }, no, h('b'), d.bad ? h('span', { class: 'gl__b', text: d.bad }) : null) : h('span', { class: 'gl__d is-off' }, no));
        }
        var last = new Date(from); last.setDate(from.getDate() + 27); range.textContent = dm(iso(from)) + ' – ' + dm(iso(last));
        newer.disabled = back <= 0; older.disabled = from <= sunday(P[0].d);
      }
      function list(d, l) {
        var st = stateOf(l), rows = d.svc.filter(function (x) { return x[st]; }).sort(function (a, b) { return (st === 'n' ? b.bad - a.bad || b.stuck - a.stuck : 0) || b[st] - a[st]; });
        var head = tx('h3', 'gl__dt', t('gl.on', { d: dm(d.d), n: rows.length })), box2 = h('div', { class: 'gl__list', tabindex: '0', attrs: { role: 'group', 'aria-label': head.textContent } });
        head.appendChild(h('small', { text: l in IC ? sum(d) : t('gl.causeof', { k: nameOf(l), n: val(d, l), m: d.stuck }) })); N.dom.clear(side); side.appendChild(head); side.appendChild(box2);
        rows.forEach(function (x) {
          var k = st !== 'n' ? st : x.bad ? 'bad' : x.stuck ? 'stuck' : 'ok';
          box2.appendChild(h('a', { class: 'gl__row', href: N.router.href('review', { run: x.run, key: x.key }) }, h('span', { class: 'gl__n', dir: 'auto', text: x.name }), h('span', { class: 'gl__c is-' + k, dir: 'auto', text: t('gl.' + k, { n: x[k] }) })));
        });
        if (!rows.length) box2.appendChild(tx('p', 'gl__note', t('gl.none')));
      }
      paints.push(function () {
        var l = measure(), d = day(), max = Math.max.apply(null, P.map(function (x) { return val(x, l); })) || 1;
        if (drawn !== back) month();
        [].forEach.call(grid.querySelectorAll('button'), function (b) {
          var v = val(by[b.dataset.day], l);
          b.querySelector('b').textContent = v; b.style.setProperty('--m', (v ? 8 + v / max * 34 : 0).toFixed(1) + '%');
          b.classList.toggle('is-nil', !v); b.classList.toggle('is-over', b.dataset.day === overDay); b.setAttribute('aria-pressed', String(b.dataset.day === picked));
        });
        q.textContent = l === 'n' ? t('gl.cal.q') : t('gl.showing', { k: nameOf(l) });
        if (listed !== d.d + l) { listed = d.d + l; list(d, l); }
      });
      return box;
    }

    function week() {
      var w = {}; P.forEach(function (d) { var k = iso(sunday(d.d)), x = w[k] = w[k] || { n: 0, ok: 0, bad: 0, stuck: 0, days: 0 }; Object.keys(IC).forEach(function (m) { x[m] += d[m]; }); x.days++; });
      var ks = Object.keys(w).sort(); if (ks.length < 2) return null;
      var b = w[ks[ks.length - 1]], a = w[ks[ks.length - 2]], box = card('week'), g = h('div', { class: 'gl__tiles' });
      Object.keys(IC).forEach(function (k) {
        var up = b[k] > a[k], same = b[k] === a[k], el = choice(k, 'gl__tile');
        el.appendChild(h('span', { class: 'gl__k is-' + k, dir: own() }, N.dom.icon(IC[k], 20), t('gl.k.' + k))); el.appendChild(h('b', { dir: 'ltr', text: b[k] }));
        el.appendChild(h('span', { class: 'gl__was', dir: own() }, same ? null : h('i', { class: 'gl__v ' + (up ? 'gl__v--u' : 'gl__v--d'), attrs: { 'aria-hidden': 'true' } }), t(same ? 'gl.same' : 'gl.was', { n: a[k] })));
        g.appendChild(el);
      });
      box.appendChild(g); box.appendChild(tx('p', 'gl__note', t('gl.week.days', { a: b.days, b: a.days })));   /* a short week is not a drop */
      return box;
    }

    function why() {
      var ks = Object.keys(f.cause).sort(function (a, b) { return f.cause[b] - f.cause[a]; }); if (!ks.length) return null;
      var box = card('why'), g = h('div', { class: 'gl__whys' });
      box.appendChild(tx('p', 'gl__top', t('gl.why.top', { n: f.cause[ks[0]], m: f.stuck, k: t('gl.cause.' + ks[0]) })));
      ks.forEach(function (k) {
        var el = choice(k, 'gl__why'), v = f.cause[k], peak = P.reduce(function (x, d) { return (d.cause[k] || 0) > (x.cause[k] || 0) ? d : x; });
        el.appendChild(h('span', { class: 'gl__ic', attrs: { 'aria-hidden': 'true' } }, N.dom.icon(CI[k] || 'ask', 24)));
        el.appendChild(h('span', { class: 'gl__wn' }, tx('b', '', t('gl.cause.' + k)), tx('small', '', t('gl.peak', { d: dm(peak.d), n: peak.cause[k] }))));
        el.appendChild(h('span', { class: 'gl__days', dir: 'ltr', attrs: { 'aria-hidden': 'true' } }, P.map(function (d) { return h('i', { class: d.cause[k] ? '' : 'is-nil', style: { '--h': ((d.cause[k] || 0) / peak.cause[k]).toFixed(3) } }); })));   /* one bar per test day: when it happened; the tallest is the peak written beside it */
        el.appendChild(h('span', { class: 'gl__wv', dir: 'ltr' }, h('b', { text: v }), h('small', { text: Math.round(v / f.stuck * 100) + '%' })));
        g.appendChild(el);
      });
      box.appendChild(g); return box;
    }

    function trend() {
      var L = P.length - 1; if (L < 2) return null;
      var m = Math.max.apply(null, P.map(function (d) { return Math.max(d.ok, d.bad, d.stuck); })) || 1, box = card('line', 'gl--line'), lines = {}, pts = {};
      function x(i) { return (i / L * 100).toFixed(2); } function y(v) { return (100 - v / m * 100).toFixed(2); }
      function mark(cls, i, text) { return h('span', { class: cls, style: { '--x': x(i) + '%' }, dir: 'auto', text: text || '' }); }
      var g = h('div', { class: 'gl__plot', dir: 'ltr' }), svg = s('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', class: 'gl__svg', role: 'img', 'aria-label': t('gl.line') + '. ' + P.map(say).join('. ') });
      STATES.forEach(function (k) { svg.appendChild(lines[k] = s('path', { d: 'M' + P.map(function (d, i) { return x(i) + ' ' + y(d[k]); }).join('L'), class: 'gl__ln gl__ln--' + k })); });
      g.appendChild(svg);
      var ti = f.toolDay ? P.indexOf(by[f.toolDay.date]) : -1;
      if (ti >= 0) { g.appendChild(mark('gl__mk', ti)); g.appendChild(mark('gl__mt', ti, t('gl.broke'))); }
      var step = Math.ceil(P.length / 9); P.forEach(function (d, i) { if (i % step === 0) g.appendChild(mark('gl__ax', i, dm(d.d))); });
      var hair = mark('gl__hair', 0), read = tx('p', 'gl__note gl__read', ''); g.appendChild(hair);
      STATES.forEach(function (k) { g.appendChild(pts[k] = mark('gl__pt gl__pt--' + k, 0)); });
      function at(e) { var r = g.getBoundingClientRect(); return P[Math.max(0, Math.min(L, Math.round((e.clientX - r.left) / r.width * L)))].d; }
      g.addEventListener('pointermove', function (e) { pointDay(at(e)); });
      g.addEventListener('pointerleave', function () { pointDay(''); });
      g.addEventListener('click', function (e) { keepDay(at(e)); });
      paints.push(function () {
        var d = day(), i = P.indexOf(d), st = stateOf(measure());
        hair.style.setProperty('--x', x(i) + '%'); read.textContent = say(d);
        STATES.forEach(function (k) { pts[k].style.setProperty('--x', x(i) + '%'); pts[k].style.setProperty('--y', y(d[k]) + '%'); lines[k].classList.toggle('is-lit', k === st); });
      });
      var key = h('div', { class: 'gl__key', dir: own() });
      STATES.forEach(function (k) { var b = choice(k, 'is-' + k); b.appendChild(h('i', { attrs: { 'aria-hidden': 'true' } })); b.appendChild(document.createTextNode(t('gl.k.' + k))); key.appendChild(b); });
      box.firstChild.appendChild(key); box.appendChild(h('div', { class: 'gl__well' }, g)); box.appendChild(read); return box;
    }

    [calendar(), week(), why(), trend()].forEach(function (c) { if (c) root.appendChild(c); });
    paint();
    return root;
  };

  N.i18n.add({
    ar: { 'gl.cal': 'شهر على ورقة', 'gl.cal.q': 'الرقم الكبير فحوص اليوم، والنقطة الحمراء ما لا يعمل منها. اضغط يوماً لتثبيته.', 'gl.showing': 'المعروض الآن: {k}. اضغط الاختيار مرة ثانية لترى كل الفحوص.', 'gl.week': 'آخر أسبوع', 'gl.week.q': 'اضغط رقماً لترى أيامه في الشهر.', 'gl.why': 'لماذا توقفنا؟', 'gl.why.q': 'اضغط سبباً لترى متى حدث.', 'gl.line': 'خط الشهر', 'gl.line.q': 'مرّر المؤشر على الأيام، واضغط يوماً لتثبيته.',
      'gl.sum': '{n} فحص، {ok} تعمل، {bad} لا تعمل، {st} لم تكتمل', 'gl.older': 'أربعة أسابيع أقدم', 'gl.newer': 'أربعة أسابيع أحدث', 'gl.bad': '{n} لا تعمل', 'gl.stuck': '{n} لم تكتمل', 'gl.ok': '{n} تعمل', 'gl.on': 'يوم {d}، عدد الخدمات {n}', 'gl.none': 'لا شيء في هذا اليوم.', 'gl.k.n': 'فحوص', 'gl.k.ok': 'تعمل', 'gl.k.bad': 'لا تعمل', 'gl.k.stuck': 'لم تكتمل', 'gl.was': 'كانت {n}', 'gl.same': 'كما كانت', 'gl.week.days': 'أيام الفحص: {a} مقابل {b}', 'gl.broke': 'تعطّلت أداتنا',
      'gl.why.top': '{n} من {m} لم تكتمل بسبب: {k}', 'gl.peak': 'أكثرها يوم {d}: {n}', 'gl.causeof': '{k}: {n} من {m} لم تكتمل ذلك اليوم. القائمة لكل ما لم يكتمل.',
      'gl.cause.tool': 'أداتنا', 'gl.cause.data': 'بيانات اختبار ناقصة', 'gl.cause.system': 'النظام نفسه', 'gl.cause.unknown': 'سبب غير مسجّل',
      'gl.wd.0': 'أحد', 'gl.wd.1': 'إثنين', 'gl.wd.2': 'ثلاثاء', 'gl.wd.3': 'أربعاء', 'gl.wd.4': 'خميس', 'gl.wd.5': 'جمعة', 'gl.wd.6': 'سبت' },
    en: { 'gl.cal': 'A month on one page', 'gl.cal.q': 'The big number is the day’s tests, the red dot what was broken. Press a day to keep it.', 'gl.showing': 'Showing: {k}. Press your choice again to see every test.', 'gl.week': 'Last week', 'gl.week.q': 'Press a number to see its days in the month.', 'gl.why': 'Why did we stop?', 'gl.why.q': 'Press a reason to see when it happened.', 'gl.line': 'The line of the month', 'gl.line.q': 'Move over the days, and press one to keep it.',
      'gl.sum': '{n} tests, {ok} work, {bad} broken, {st} unfinished', 'gl.older': 'Four weeks earlier', 'gl.newer': 'Four weeks later', 'gl.bad': '{n} broken', 'gl.stuck': '{n} unfinished', 'gl.ok': '{n} work', 'gl.on': '{d}, services: {n}', 'gl.none': 'Nothing on this day.', 'gl.k.n': 'Tests', 'gl.k.ok': 'Work', 'gl.k.bad': 'Broken', 'gl.k.stuck': 'Unfinished', 'gl.was': 'was {n}', 'gl.same': 'unchanged', 'gl.week.days': 'Test days: {a}, against {b}', 'gl.broke': 'Our tool broke',
      'gl.why.top': '{n} of {m} unfinished because of: {k}', 'gl.peak': 'Most on {d}: {n}', 'gl.causeof': '{k}: {n} of the day’s {m} unfinished. The list shows all of them.',
      'gl.cause.tool': 'Our own tool', 'gl.cause.data': 'Missing test data', 'gl.cause.system': 'The system itself', 'gl.cause.unknown': 'Not recorded',
      'gl.wd.0': 'Sun', 'gl.wd.1': 'Mon', 'gl.wd.2': 'Tue', 'gl.wd.3': 'Wed', 'gl.wd.4': 'Thu', 'gl.wd.5': 'Fri', 'gl.wd.6': 'Sat' }
  });
})(window.NJQA);
