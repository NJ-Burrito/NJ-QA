/* Workbench Search panel (Ctrl+Shift+F): find in the files of every added folder (bridge op wb.fs.grep, MCP twin workbench_file_ops). Plain text or a regular
   expression, match case; results grouped by file, a click or Enter opens the file on that line. ↓ from the box goes to the results, arrows walk them.
     N.wbShell.search(host, { open(folder, rel, line, col) }) -> { focus(), query(text) }                                                     */
(function (N) {
  'use strict';
  var h = N.dom.h, t = function (k, p) { return N.t(k, p); };

  function attach(host, api) {
    var seq = 0, timer = 0, caseOn = false, reOn = false, last = null;
    var q = h('input', { type: 'text', class: 'wb-input wb-search__q', attrs: { 'aria-label': t('wb.sh.search.q'), 'data-i18n-aria': 'wb.sh.search.q', placeholder: t('wb.sh.search.q'), dir: 'auto', autocomplete: 'off', spellcheck: 'false' } });
    function opt(cls, label, key, get, set) {
      var b = h('button', { type: 'button', class: 'wb-search__opt ' + cls, attrs: { 'aria-pressed': 'false', 'aria-label': t(key), 'data-i18n-aria': key, title: t(key) }, on: { click: function () { set(!get()); b.setAttribute('aria-pressed', get() ? 'true' : 'false'); go(true); } } }, h('span', { attrs: { 'aria-hidden': 'true' }, text: label }));
      return b;
    }
    var bCase = opt('wb-search__case', 'Aa', 'wb.sh.search.case', function () { return caseOn; }, function (v) { caseOn = v; });
    var bRe = opt('wb-search__re', '.*', 'wb.sh.search.re', function () { return reOn; }, function (v) { reOn = v; });
    var sum = h('p', { class: 'muted wb-search__sum', attrs: { role: 'status' } });
    var res = h('div', { class: 'wb-search__res' });
    host.appendChild(h('section', { class: 'wb-search', attrs: { 'aria-label': t('wb.sh.search.aria'), 'data-i18n-aria': 'wb.sh.search.aria' } },
      h('header', { class: 'wb-files__head' }, h('h3', { class: 'wb-files__title', data: { i18n: 'wb.sh.search.title' }, text: t('wb.sh.search.title') })),
      h('div', { class: 'wb-search__bar' }, q, h('div', { class: 'wb-search__opts' }, bCase, bRe)), sum, res));

    function mark(m) {
      var i = m.col - 1 - (m.cut || 0), a = Math.max(0, i), b = Math.min(m.text.length, i + m.len);
      return [m.text.slice(0, a), h('mark', { class: 'wb-search__hit', text: m.text.slice(a, b) }), m.text.slice(b)];
    }
    function draw(r) {
      N.dom.clear(res); last = r;
      if (!r.matches.length) { sum.textContent = t('wb.sh.search.none', { q: r.query }); return; }
      sum.textContent = t('wb.sh.search.sum', { n: r.matches.length, f: r.files }) + (r.truncated ? ' · ' + t('wb.sh.search.more') : '');
      var by = {}, order = [];
      r.matches.forEach(function (m) { var k = m.folder + '/' + m.rel; if (!by[k]) { by[k] = []; order.push(k); } by[k].push(m); });
      order.forEach(function (k) {
        var ms = by[k], g = h('div', { class: 'wb-search__f', attrs: { role: 'group' } }), body = h('div', { class: 'wb-search__ms' });
        var head = h('button', { type: 'button', class: 'wb-search__fh', attrs: { 'aria-expanded': 'true' }, on: { click: function () { var o = head.getAttribute('aria-expanded') === 'true'; head.setAttribute('aria-expanded', o ? 'false' : 'true'); body.hidden = o; } } },
          h('span', { class: 'wb-search__fn', dir: 'auto', text: ms[0].rel.split('/').pop() }), h('span', { class: 'wb-search__fd muted', dir: 'ltr', text: ms[0].rel.indexOf('/') > 0 ? ms[0].rel.slice(0, ms[0].rel.lastIndexOf('/')) : '' }), h('span', { class: 'wb-search__fc num', text: String(ms.length) }));
        ms.forEach(function (m) {
          body.appendChild(h('button', { type: 'button', class: 'wb-search__m', data: { path: k, line: m.line }, on: { click: function () { api.open(m.folder, m.rel, m.line, m.col); } } },
            h('span', { class: 'wb-search__ln num', text: String(m.line) }), h('span', { class: 'wb-search__tx', dir: 'auto' }, mark(m))));
        });
        g.appendChild(head); g.appendChild(body); res.appendChild(g);
      });
    }
    function go(now) {
      clearTimeout(timer);
      var v = q.value; if (!v.trim()) { seq++; N.dom.clear(res); sum.textContent = ''; return; }
      timer = setTimeout(function () {
        var my = ++seq; sum.textContent = t('wb.sh.search.busy');
        N.bridge.call('wb.fs.grep', { query: v, matchCase: caseOn, regex: reOn }).then(function (r) { if (my === seq) draw(r); }, function (e) { if (my === seq) { N.dom.clear(res); sum.textContent = N.bridge.errText(e) || t('wb.sh.search.fail'); } });
      }, now ? 0 : 250);
    }
    q.addEventListener('input', function () { go(false); });
    q.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); go(true); } else if (e.key === 'ArrowDown') { var f = res.querySelector('.wb-search__m'); if (f) { f.focus(); e.preventDefault(); } }
    });
    res.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      var all = [].slice.call(res.querySelectorAll('.wb-search__fh, .wb-search__ms:not([hidden]) .wb-search__m')), i = all.indexOf(document.activeElement); if (i < 0) return;
      if (e.key === 'ArrowUp' && i === 0) q.focus(); else (all[Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]).focus();
      e.preventDefault();
    });
    N.wb.on('folders', function () { if (q.value.trim()) go(true); });
    return { focus: function () { q.focus(); q.select(); }, query: function (text) { q.value = text; go(true); }, el: q };
  }

  N.wbShell.search = attach;
})(window.NJQA);
