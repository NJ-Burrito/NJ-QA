/* «اذهب / Go to» (docs/NOTIFICATIONS.md): N.goto(target, {token}) switches tab through the router, opens the folds that hide the
   target, scrolls it into view, rings it in the type's colour (a soft pulse that fades in ~1.6 s; reduced motion: a static outline
   for 3 s) and moves keyboard focus to it. target = {tab, run?, service?, note|finding|ticket|agent|wall|need|batch?}.
   Deep links (#/review/<run>/<KEY>/note/<id> …, router.js) and the launcher's goto file (a toast clicked while the hub is open) end
   here too. Other modules join through two window events: `njqa:goto` (detail = target) before the search, so a filter can clear
   itself, and `njqa:reveal` on a found element that sits inside something hidden. */
(function (N) {
  'use strict';
  var T = N.notifyTypes, KINDS = T.KINDS;
  var esc = function (s) { return window.CSS && CSS.escape ? CSS.escape(String(s)) : String(s).replace(/["\\]/g, '\\$&'); };
  function kindOf(tg) { for (var i = 0; i < KINDS.length; i++) if (tg[KINDS[i]] != null) return KINDS[i]; return null; }

  /* a review target needs its run: from the target, else the newest run with that service (waits up to 6 s for live data) */
  function withRun(tg) {
    if ((tg.tab !== 'review' && tg.tab !== 'live') || tg.run || !tg.service) return Promise.resolve(tg);
    return new Promise(function (res) {
      var done = false, off = null, t = 0;
      function tryIt() { var r = N.store.newestRunWith(tg.service); if (r && !done) { done = true; if (off) off(); clearTimeout(t); var o = {}; for (var k in tg) o[k] = tg[k]; o.run = r; res(o); } }
      tryIt(); if (done) return;
      off = N.store.on('run', tryIt);
      t = setTimeout(function () { if (!done) { done = true; off(); res(tg); } }, 6000);
    });
  }

  /* the element for a target, most specific first; `fallback` = the container to ring when the item itself never shows */
  function selectors(tg) {
    var k = kindOf(tg), id = k ? tg[k] : null, P = '#panel-' + tg.tab + ' ', s = tg.service ? '[data-service="' + esc(tg.service) + '"]' : '';
    var list = [];
    if (k === 'note' || k === 'finding' || k === 'ticket') list.push(P + '[data-item="' + k + ':' + esc(id) + '"]');
    else if (k === 'wall') list.push(P + '[data-wall="' + esc(id) + '"]');
    else if (k === 'agent') { if (s) list.push(P + s + ' [data-agent="' + esc(id) + '"]'); list.push(P + '[data-agent="' + esc(id) + '"]'); }
    else if (k === 'need') list.push(P + '[data-need="' + esc(id) + '"]');
    else if (k === 'batch') list.push(P + '.batch');
    if (tg.tab === 'history' && tg.run && N.h2tab && N.h2tab.openAll) N.h2tab.openAll();
    if (tg.tab === 'history' && tg.run) list.push(P + '[data-run="' + esc(tg.run) + '"]');
    var fallback = tg.tab === 'review' ? [P + '.rv-head'] : tg.tab === 'live' && s ? [P + 'article' + s, P + '.batch'] : [P + 'h1', P + '.page'];
    return { exact: list.length ? list : fallback, fallback: fallback };
  }
  /* folds that hold a target which is not drawn until they open (closed walls, past agents) */
  function folds(tg) {
    var k = kindOf(tg), P = '#panel-' + tg.tab + ' ', svc = tg.service ? esc(tg.service) : '';
    if (k === 'wall' && svc) return [P + 'details[data-fold="walls:' + svc + '"]'];
    if (k === 'agent' && svc) return [P + 'details[data-fold="past:' + svc + '"]'];
    return [];
  }
  function first(sels) { for (var i = 0; i < sels.length; i++) { var el = document.querySelector(sels[i]); if (el) return el; } return null; }

  function find(tg, ms) {
    var s = selectors(tg), fl = folds(tg), opened = false, t0 = Date.now();
    return new Promise(function (res) {
      (function poll() {
        var el = first(s.exact);
        if (el) return res({ el: el, exact: true });
        if (!opened && fl.length) { opened = true; fl.forEach(function (q) { var d = document.querySelector(q); if (d && !d.open) d.open = true; }); }
        if (Date.now() - t0 > ms) return res({ el: first(s.fallback), exact: false });
        setTimeout(poll, 80);
      })();
    });
  }

  function reveal(el) {
    for (var d = el.parentElement; d; d = d.parentElement) if (d.tagName === 'DETAILS' && !d.open) d.open = true;
    if (el.tagName === 'DETAILS' && !el.open && el.classList.contains('frow')) el.open = true;
    if (el.closest('[hidden]') || el.offsetParent === null) el.dispatchEvent(new CustomEvent('njqa:reveal', { bubbles: true }));
  }
  var hlTimer = new WeakMap();
  function highlight(el, token) {
    var still = N.motion.reduced();
    clearTimeout(hlTimer.get(el));
    el.classList.remove('nq-hl', 'nq-hl--static');
    el.style.setProperty('--hl-c', 'var(--' + (token || 'accent') + ')');
    void el.offsetWidth;
    el.classList.add(still ? 'nq-hl--static' : 'nq-hl');
    hlTimer.set(el, setTimeout(function () { el.classList.remove('nq-hl', 'nq-hl--static'); }, still ? 3000 : 1700));
  }
  function focusOn(el) {
    var f = el.tagName === 'DETAILS' ? el.querySelector('summary') : el;
    if (!f.matches('a[href],button,input,select,textarea,summary,[tabindex]')) f.setAttribute('tabindex', '-1');
    try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); }
  }

  var seq = 0;
  /* N.goto(target, {token, ms}) -> Promise<{ok, exact, el}> */
  function go(target, o) {
    o = o || {};
    if (!target || !target.tab) return Promise.resolve({ ok: false });
    var my = ++seq;
    try { window.dispatchEvent(new CustomEvent('njqa:goto', { detail: target })); } catch (e) { /* old engine */ }
    return withRun(target).then(function (tg) {
      if (my !== seq) return { ok: false, stale: true };
      if (tg.tab === 'review') N.router.go('review', tg.run && tg.service ? { run: tg.run, key: tg.service } : null, o.replace !== false);
      else if (tg.tab === 'live' && tg.run && tg.service) N.router.go('live', { run: tg.run, key: tg.service }, o.replace !== false);   /* a service on Live = the focus view of that work (P2) */
      else if (tg.mail) { N.router.go('live', { mail: true }, o.replace !== false); return { ok: true, exact: true }; }   /* «بريد Jira»: the page itself is the place */
      else N.router.go(tg.tab, null, o.replace !== false);
      return find(tg, o.ms || 4000).then(function (r) {
        if (my !== seq || !r.el) return { ok: false, exact: false };
        reveal(r.el);
        r.el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: N.motion.reduced() ? 'auto' : 'smooth' });
        highlight(r.el, o.token);
        focusOn(r.el);
        /* a tab that renders again just after arriving (Review's first load restores its own scroll and focus) must not take the
           place away: once the scroll has settled, put the item back in view and in focus if it was moved */
        var el = r.el;
        setTimeout(function () {
          if (my !== seq) return;
          /* a tab that rebuilt itself (History redraws when the run and review files arrive) replaced the element: find it again */
          var again = el.isConnected ? Promise.resolve({ el: el }) : find(tg, 1500);
          again.then(function (x) {
            if (my !== seq || !x || !x.el) return;
            var e = x.el, b = e.getBoundingClientRect();
            if (e !== el) highlight(e, o.token);
            if (b.bottom <= 0 || b.top >= innerHeight) e.scrollIntoView({ block: 'center', inline: 'nearest' });
            if (!e.contains(document.activeElement)) focusOn(e);
          });
        }, 900);
        return { ok: true, exact: r.exact, el: r.el };
      });
    });
  }

  /* a route that carries an item (or a service on Live) is a deep link: go there and ring it */
  function targetOf(route) {
    var p = route.params || {}, tg = { tab: route.tab };
    if (route.tab === 'review') { if (!p.key) return null; tg.service = p.key; if (p.run) tg.run = p.run; if (!p.item && p.run) return null; }
    else if (route.tab === 'live') { if (!p.item) return null; if (p.run) tg.run = p.run; if (p.key) tg.service = p.key; }   /* P2: a plain #/live/<run>/<key> is the focus view, nothing to ring; goto itself must not be overridden by the route it just set */
    else if (route.tab === 'history') { if (!p.run) return null; tg.run = p.run; }
    else return null;
    if (p.item) { var i = p.item.indexOf(':'), k = p.item.slice(0, i); if (KINDS.indexOf(k) >= 0) tg[k] = p.item.slice(i + 1); }
    return tg;
  }
  function follow(route) {
    var tg = targetOf(route); if (!tg) return;
    go(tg, { token: 'accent' }).then(function (r) {
      /* keep the address plain once the item is shown, so F5 does not ring it again */
      if (r.ok && /\/(note|finding|ticket|agent|wall|need|batch)\//.test(location.hash) && tg.tab === 'review' && tg.run) history.replaceState(null, '', N.router.href('review', { run: tg.run, key: tg.service }));
    });
  }
  N.router.on(function (route) { follow(route); });
  /* the first route (a reload, or the boot hash's `go` from a toast click) never fires router.on: follow it once the shell is up */
  document.addEventListener('njqa:scripts', function () { if (N.ready && N.boot) follow(N.router.current()); });

  /* the launcher's goto file (a toast clicked while this window was open): newer than a minute, once per nonce */
  if (N.live && N.live.watch) N.live.watch('goto');
  N.store.on('goto', function (id, d) {
    if (!d || !d.hash || !/^#\/[A-Za-z0-9%._:~\-\/]+$/.test(d.hash)) return;
    if (Date.now() - +new Date(d.at) > 60000 || N.ls.get('njqa:goto-nonce', '') === d.nonce) return;
    N.ls.set('njqa:goto-nonce', d.nonce);
    if (d.hash === '#/notifications') { var nb = document.getElementById('nbell'); if (nb && !document.querySelector('#ncenter:not([hidden])')) nb.click(); return; }   /* the tray menu's «الإشعارات» */
    if (location.hash === d.hash) follow(N.router.current()); else location.hash = d.hash;
  });

  go.href = T.href;
  go.highlight = highlight;
  go.targetOf = targetOf;
  go.follow = follow;
  N.goto = go;
})(window.NJQA);
