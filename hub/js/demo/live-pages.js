/* Live work demo, the simulated pages (hub/js/demo/live.js). Six templates drawn in HTML and CSS, all text from live-data.js, every node that
   the run touches carries data-k (a target) and, where text is typed into it, data-t. Nothing here is an <input>: agents do the typing.
   N.demo.livePages = { W, H, tx(x, L), build(kind, fam, L, opts), apply(page, events, t), pos(page, key) } */
(function (N) {
  'use strict';
  var D = N.demo = N.demo || {};
  var W = 640, H = 400;   /* the logical size of every page; a window scales it, a picture scales it */

  function tx(x, L) { return x && typeof x === 'object' ? x[L] : x; }
  function e(tag, cls, kids, k) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (k) el.setAttribute('data-k', k);
    (Array.isArray(kids) ? kids : kids == null ? [] : [kids]).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  function t(tag, cls, text, k) { var el = e(tag, cls, text == null ? null : String(text), k); return el; }
  function tick() { var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('class', 'lv-tick'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', 'M3 8.5l3.2 3.2L13 4.8'); s.appendChild(p); return s; }
  function vis(el, k) { el.classList.add('lv-v'); el.setAttribute('data-k', k); return el; }

  /* ---- the field: label, a box that shows the typed text, an error line and a tick (both hidden until the run shows them) */
  function field(i, f, L, opt) {
    var k = 'f' + i, box = e('div', 'lv-f__in', [t('span', 'lv-f__v', '', null), t('i', 'lv-caret')], k);
    box.firstChild.setAttribute('data-t', k);
    var el = e('div', 'lv-f', [t('span', 'lv-f__l', tx(f.l, L)), box]);
    if (f.sel) { box.appendChild(t('b', 'lv-f__chev', '')); el.classList.add('lv-f--sel');
      var list = e('div', 'lv-menu', f.sel.map(function (o, j) { return t('span', 'lv-o', tx(o, L), 'f3o' + j); })); vis(list, 'f3list'); el.appendChild(list); }
    if (f.file) {
      box.classList.add('lv-f__in--file'); box.firstChild.textContent = '';
      box.appendChild(t('span', 'lv-attach', N.t('dl.attach')));
      box.appendChild(e('div', 'lv-chips', [vis(e('span', 'lv-chip', [t('b', '', tx(f.file[0], L)), t('small', '', '8 MB')]), 'f6a'), vis(e('span', 'lv-chip', [t('b', '', tx(f.file[1], L)), t('small', '', f.small)]), 'f6b')]));
      el.appendChild(vis(t('span', 'lv-f__e', tx(f.big, L)), 'f6e'));
    } else if (f.err) el.appendChild(vis(t('span', 'lv-f__e', tx(f.err, L)), k + 'e'));
    el.appendChild(vis(e('span', 'lv-f__ok', tick()), k + 'k'));
    return el;
  }

  var T = {
    form: function (c, L, o) {
      var f = c.form, fl = e('div', 'lv-fields', f.f.map(function (x, i) { return field(i + 1, x, L); }));
      var body = e('div', 'lv-form', [t('h3', 'lv-h', tx(f.title, L), 'title'), fl, t('div', 'lv-btn', tx(f.send, L), 'send')]);
      if (o.inv) {   /* the harvester's side panel: the list of fields it has read */
        var items = f.f.map(function (x, i) { return vis(e('li', 'lv-inv__i', [t('b', '', tx(x.l, L)), t('small', '', x.file ? N.t('dl.inv.file') : x.sel ? N.t('dl.inv.pick') : N.t('dl.inv.text'))]), 'i' + (i + 1)); });
        body.classList.add('lv-form--inv');
        body.appendChild(e('aside', 'lv-inv', [t('h4', '', N.t('dl.inv.title')), e('ul', '', items)], 'inv'));
      }
      return body;
    },
    confirm: function (c, L) {
      var f = c.confirm;
      return e('div', 'lv-conf', [e('div', 'lv-card', [t('h3', 'lv-h', tx(f.title, L), 'title')].concat(f.rows.map(function (r, i) {
        var box = e('div', 'lv-f__in', [t('span', 'lv-f__v', '')], 'c' + (i + 1)); box.firstChild.setAttribute('data-t', 'c' + (i + 1));
        return e('div', 'lv-f', [t('span', 'lv-f__l', tx(r, L)), box]);
      }), [t('div', 'lv-btn', tx(f.btn, L), 'go'), vis(e('div', 'lv-ok', [tick(), tx(f.ok, L)]), 'ok')]))]);
    },
    summary: function (c, L) {
      var f = c.summary;
      return e('div', 'lv-conf', [e('div', 'lv-card lv-card--wide', [t('h3', 'lv-h', tx(f.title, L), 'title'),
        e('table', 'lv-tbl', f.rows.concat([f.total]).map(function (r, i, a) { return e('tr', i === a.length - 1 ? 'lv-tbl__t' : '', [t('td', '', tx(r[0], L)), t('td', 'lv-num', tx(r[1], L))]); })),
        t('div', 'lv-btn', tx(f.btn, L), 'pay'), vis(t('div', 'lv-stamp', tx(f.stamp, L)), 'paid')])]);
    },
    queue: function (c, L) {
      var f = c.queue;
      var rows = f.rows.map(function (r, i) {
        var st = t('span', 'lv-pill', '', i === 0 ? 'st' : null); if (i === 0) st.setAttribute('data-t', 'st');
        else st.textContent = tx(f.pending, L);
        return e('tr', i === 0 ? 'lv-row--on' : '', [t('td', 'lv-num', r[0], i === 0 ? 'row1' : null), t('td', '', tx(r[1], L)), e('td', '', st)]);
      });
      return e('div', 'lv-queue', [e('ul', 'lv-nav2', f.nav.map(function (n, i) { return t('li', i === 0 ? 'on' : '', tx(n, L)); })),
        e('div', 'lv-main2', [t('h3', 'lv-h', tx(f.title, L), 'title'), e('table', 'lv-tbl', [e('tr', 'lv-tbl__h', f.cols.map(function (x) { return t('th', '', tx(x, L)); }))].concat(rows)),
          e('div', 'lv-btns', [t('div', 'lv-btn', tx(f.approve, L), 'approve'), t('div', 'lv-btn lv-btn--ghost', tx(f.ret, L), 'ret')])])]);
    },
    paper: function (c, L) {
      var f = c.paper, cut = e('div', 'lv-kv lv-kv--cut', [t('span', '', tx(f.cut[0], L)), e('span', 'lv-cutw', t('b', f.cutKind === 'ellipsis' ? 'lv-cutv' : 'lv-plain', tx(f.cut[1], L)), 'cut')]);
      return e('div', 'lv-paperwrap', [e('div', 'lv-paper', [e('div', 'lv-paper__h', [t('i', 'lv-seal'), t('h3', 'lv-h', tx(f.title, L), 'title')]),
        e('div', 'lv-paper__b', f.kv.map(function (r) { return e('div', 'lv-kv', [t('span', '', tx(r[0], L)), t('b', '', tx(r[1], L))]); }).concat([cut])),
        t('p', 'lv-paper__n', tx(f.note, L))])]);
    },
    run: function (c, L) {
      var f = c.run, bar = e('div', 'lv-bar2', [t('b', '', '')], 'bar'), n = f.steps.length;
      return e('div', 'lv-run2', [t('h3', 'lv-h', tx(f.title, L), 'title'), bar,
        e('ol', 'lv-steps', f.steps.map(function (s, i) { return e('li', '', [e('span', 'lv-step__t', vis(tick(), 's' + (i + 1) + 'k')), t('span', '', tx(s, L)), t('small', '', (0.6 + ((i * 7) % 9) / 10).toFixed(1) + ' s')], 's' + (i + 1)); })),
        vis(e('div', 'lv-ok', [tick(), tx(f.done, L)]), 'sum')]);
    }
  };

  /* the name and address of the site a page belongs to */
  function site(fam, kind) { var c = D.liveData.fam[fam]; return (c.sites && c.sites[kind]) || [c.brand, c.addr]; }

  /* build(kind, fam, L, {inv}) -> .lv-pg, fixed W x H */
  function build(kind, fam, L, o) {
    o = o || {};
    var c = D.liveData.fam[fam], top = e('div', 'lv-pg__top', [t('i', 'lv-pg__mark'), t('b', '', tx(site(fam, kind)[0], L)), t('span', 'lv-pg__demo', N.t('dl.tag'))]);
    var pg = e('div', 'lv-pg lv-pg--' + kind + (o.inv ? ' lv-pg--hasinv' : ''), [top, e('div', 'lv-pg__body', T[kind](c, L, o))]);
    pg.setAttribute('dir', L === 'ar' ? 'rtl' : 'ltr'); pg.setAttribute('lang', L);
    return pg;
  }

  /* ---- state of a page at time t, from its events (a pure function of t: seeking backwards works, so does a picture taken at the moment of a shot)
     event: { k: 'type'|'vis'|'ring'|'foc'|'prog', key, t0, t1, text, from, to } */
  function keymap(pg) {
    var m = pg.__m; if (m) return m; m = pg.__m = { k: {}, t: {} };
    [].forEach.call(pg.querySelectorAll('[data-k]'), function (x) { (m.k[x.getAttribute('data-k')] = m.k[x.getAttribute('data-k')] || []).push(x); });
    [].forEach.call(pg.querySelectorAll('[data-t]'), function (x) { m.t[x.getAttribute('data-t')] = x; });
    return m;
  }
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function toggle(els, cls, on) { for (var i = 0; i < els.length; i++) if (els[i].classList.contains(cls) !== on) els[i].classList.toggle(cls, on); }
  function apply(pg, evs, t) {
    var m = keymap(pg), s = { type: {}, on: {}, ring: {}, foc: {}, prog: {} }, ks = pg.__ks, i, ev, k;
    if (!ks) { ks = pg.__ks = { type: {}, on: {}, ring: {}, foc: {}, prog: {} }; evs.forEach(function (x) { ks[x.k === 'vis' ? 'on' : x.k][x.key] = 1; }); }
    for (i = 0; i < evs.length; i++) {
      ev = evs[i];
      if (ev.k === 'type') { if (ev.t0 <= t) s.type[ev.key] = ev; }
      else if (ev.k === 'prog') { if (ev.t0 <= t) s.prog[ev.key] = ev; }
      else { var b = ev.k === 'vis' ? s.on : ev.k === 'ring' ? s.ring : s.foc; if (ev.t0 <= t && t < ev.t1) b[ev.key] = 1; }
    }
    for (k in ks.type) {
      ev = s.type[k]; var n = ev ? clamp((t - ev.t0) / Math.max(0.001, ev.t1 - ev.t0)) : 0, txt = ev ? ev.text.slice(0, Math.round(ev.text.length * n)) : '';
      if (m.t[k] && m.t[k].__x !== txt) { m.t[k].textContent = txt; m.t[k].__x = txt; }
      if (m.k[k]) toggle(m.k[k], 'is-typing', !!ev && n > 0 && n < 1);
      if (m.k[k]) toggle(m.k[k], 'has-v', txt.length > 0);
    }
    for (k in ks.on) if (m.k[k]) toggle(m.k[k], 'on', !!s.on[k]);
    for (k in ks.ring) if (m.k[k]) toggle(m.k[k], 'lv-ring', !!s.ring[k]);
    for (k in ks.foc) if (m.k[k]) toggle(m.k[k], 'is-foc', !!s.foc[k]);
    for (k in ks.prog) { ev = s.prog[k]; var v = ev ? ev.from + (ev.to - ev.from) * clamp((t - ev.t0) / Math.max(0.001, ev.t1 - ev.t0)) : 0, b2 = m.k[k] && m.k[k][0] && m.k[k][0].firstChild;
      if (b2 && b2.__p !== v) { b2.style.transform = 'scaleX(' + v.toFixed(3) + ')'; b2.__p = v; } }
  }

  /* where a key sits in the page's own pixels (the unscaled layout): the cursor goes there */
  function pos(pg, key) {
    var el = pg.querySelector('[data-k="' + key + '"]'); if (!el) return { x: W / 2, y: H / 2 };
    var x = 0, y = 0, n = el; while (n && n !== pg) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    var rtl = pg.getAttribute('dir') === 'rtl', box = el.classList.contains('lv-f__in');
    return { x: x + el.offsetWidth * (box ? (rtl ? 0.72 : 0.28) : 0.5), y: y + el.offsetHeight * 0.55 };
  }

  D.livePages = { W: W, H: H, tx: tx, build: build, site: site, apply: apply, pos: pos };
})(window.NJQA);
