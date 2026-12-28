/* App shell: header (logo, tabs with an animated indicator, language and theme), panels, banners, footer, boot handling, shortcuts.
   Tab files register themselves with N.tabs.register(name, {mount(panel), show(params), hide()}) - see docs/handoffs/B-requests.md. */
(function (N) {
  'use strict';
  var h = N.dom.h, ic = N.dom.icon, ORDER = N.router.order;

  var boot = N.router.init();
  if (!boot) { bootCard(); return; }

  var $ = function (id) { return document.getElementById(id); };
  var tabsEl = $('tabs'), panelsEl = $('panels'), indicator = $('indicator'), bannersEl = $('banners'), footerEl = $('footer');
  var tabBtn = {}, panels = {}, mounted = {}, current = null, lastReview = null, needsBadge = null;

  /* ---------- header ---------- */
  ORDER.forEach(function (name) {
    var btn = h('button', { class: 'tab', type: 'button', role: 'tab', id: 'tab-' + name, data: { tab: name }, attrs: { 'aria-controls': 'panel-' + name, 'aria-selected': 'false', tabindex: '-1' },
      on: { click: function () { goTab(name); } } }, ic(name, 20), h('span', { data: { i18n: 'tab.' + name }, text: N.t('tab.' + name) }));
    ['pointerenter', 'focus', 'pointerdown'].forEach(function (ev) { btn.addEventListener(ev, function () { wake(name); }); });
    tabBtn[name] = btn; tabsEl.insertBefore(btn, indicator);
    var panel = h('section', { class: 'panel', id: 'panel-' + name, role: 'tabpanel', attrs: { 'aria-labelledby': 'tab-' + name, inert: '' }, data: { tab: name } });
    panels[name] = panel; panelsEl.appendChild(panel);
  });
  tabsEl.addEventListener('keydown', function (e) {
    var rtl = document.documentElement.dir === 'rtl', i = ORDER.indexOf(document.activeElement && document.activeElement.getAttribute('data-tab'));
    if (i < 0) return;
    var d = e.key === 'ArrowRight' ? (rtl ? -1 : 1) : e.key === 'ArrowLeft' ? (rtl ? 1 : -1) : 0, n = -1;
    if (d) n = (i + d + ORDER.length) % ORDER.length; else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = ORDER.length - 1;
    if (n >= 0) { tabBtn[ORDER[n]].focus(); e.preventDefault(); }
  });
  N.motion.bindTabs(tabsEl);
  /* the lens under the selected tab is that tab's own box: a badge, a new language or a late font changes the width, and the lens follows at once (it used to keep the width it had at the last switch) */
  if (window.ResizeObserver) { var tabRO = new ResizeObserver(function () { placeIndicator(true); }); ORDER.forEach(function (n) { tabRO.observe(tabBtn[n]); }); }

  var segLang = N.dom.seg('lang.label', [{ value: 'ar', key: 'lang.ar' }, { value: 'en', key: 'lang.en' }], N.prefs.get().lang, function (v, b, commit) { N.motion.setLang(v, commit); }, true);
  var segTheme = N.dom.seg('theme.label', [{ value: 'light', key: 'theme.light' }, { value: 'dark', key: 'theme.dark' }, { value: 'system', key: 'theme.system' }], N.prefs.get().theme, function (v, b, commit) { N.motion.setTheme(v, b, commit); }, true);
  /* the user's avatar and name (Profile tab); initials in an accent circle until a photo is set */
  var me = h('a', { class: 'me', href: '#/profile', on: { click: function (e) { e.preventDefault(); N.router.go('profile'); } } });
  function paintMe() {
    var old = me.querySelector('.avatar:not(.avatar--old)'), n = N.profile.name(), av = N.profile.avatar(32);
    N.dom.clear(me);
    me.appendChild(av);
    if (n) me.appendChild(h('span', { class: 'me__name', dir: 'auto', title: n }, n));   /* no name yet: the avatar alone (the Profile tab is next to it) */
    me.setAttribute('aria-label', N.t('tab.profile') + (n ? ': ' + n : ''));
    me.title = N.t('tab.profile');
    if (N.fx) N.fx.crossfade(av, old);   /* a new photo or new initials fades over the old face */
    fitName();
  }
  /* the name takes the room the header really has: shown whole, and capped only by what the header would overflow (css/layout.css says why) */
  function fitName() {
    var nm = me.querySelector('.me__name'), hd = $('header');
    if (!nm || !hd) return;
    nm.style.maxInlineSize = '';
    if (getComputedStyle(nm).display === 'none') return;
    var cs = getComputedStyle(hd), kids = [].filter.call(hd.children, function (k) { var s = getComputedStyle(k); return s.display !== 'none' && s.position !== 'absolute' && s.position !== 'fixed'; });
    var used = kids.reduce(function (sum, k) { return sum + k.getBoundingClientRect().width; }, 0) + (parseFloat(cs.columnGap) || 0) * Math.max(0, kids.length - 1);
    var room = hd.clientWidth - (parseFloat(cs.paddingInlineStart) || 0) - (parseFloat(cs.paddingInlineEnd) || 0) - used;
    if (room < 0) nm.style.maxInlineSize = Math.max(0, Math.floor(nm.getBoundingClientRect().width + room) - 1) + 'px';
  }
  if (window.ResizeObserver) { var fitRO = new ResizeObserver(function () { fitName(); }); fitRO.observe($('header')); [].forEach.call($('header').children, function (k) { fitRO.observe(k); }); fitRO.observe(me); }   /* the tabs, the tools and the name itself: a wider tab label, a switch in the other language or a new name re-fit it; the cap it sets ends where it started, so the observer settles */
  $('tools').appendChild(me);
  $('tools').appendChild(segLang.el); $('tools').appendChild(segTheme.el);
  paintMe(); N.profile.on(paintMe);
  N.prefs.on(function (p) { segLang.set(p.lang); segTheme.set(p.theme); });
  N.motion.setLogo();

  function goTab(name) {
    if (name === 'review' && lastReview) N.router.go('review', lastReview); else N.router.go(name);
  }

  /* ---------- tabs ---------- */
  function placeIndicator(instant) {
    var el = current && tabBtn[current]; if (!el) return;
    if (instant) { indicator.style.transition = 'none'; N.motion.indicator(el); void indicator.offsetWidth; indicator.style.transition = ''; } else N.motion.indicator(el);
  }
  /* a tab that left the screen is parked once its exit transition is over: css/layout.css gives [data-idle] content-visibility: hidden, so its
     subtree costs no style or layout work while it is away; showing it again removes the flag first */
  var parkT = {};
  function park(n) { clearTimeout(parkT[n]); parkT[n] = setTimeout(function () { if (current !== n) panels[n].setAttribute('data-idle', ''); }, 4000); }   /* 4 s: going back and forth between two tabs stays instant */
  function wake(n) { clearTimeout(parkT[n]); if (panels[n].hasAttribute('data-idle')) panels[n].removeAttribute('data-idle'); }   /* the pointer on a tab, or its focus, lays the panel out before the click lands */
  function mountTab(name) {
    var mod = N.tabs.get(name), panel = panels[name];
    if (mounted[name] || !mod) return !!mounted[name];
    try { mod.mount(panel); mounted[name] = true; } catch (e) { console.error('[tab] mount ' + name, e); panel.appendChild(h('p', { class: 'soon' }, N.t('toast.error'))); mounted[name] = true; }
    N.i18n.apply(panel);
    [].slice.call(panel.querySelectorAll('.card')).forEach(function (c, i) { N.motion.enter(c, i); });
    return true;
  }
  function soon(name) {
    var p = panels[name];
    if (!p.firstChild) p.appendChild(h('p', { class: 'soon', data: { i18n: 'tab.soon' }, text: N.t('tab.soon') }));
  }
  function show(route, prev) {
    var name = route.tab, prevName = current;
    if (name === 'review' && route.params.run) lastReview = route.params;
    var forward = prevName ? ORDER.indexOf(name) >= ORDER.indexOf(prevName) : true;
    N.motion.setTabDir(forward ? 1 : -1);
    if (prevName && prevName !== name) { var pm = N.tabs.get(prevName); if (pm && mounted[prevName] && pm.hide) try { pm.hide(); } catch (e) { console.error(e); } }
    current = name;
    ORDER.forEach(function (n) {
      var on = n === name;
      tabBtn[n].setAttribute('aria-selected', on ? 'true' : 'false'); tabBtn[n].tabIndex = on ? 0 : -1;
      if (on) { clearTimeout(parkT[n]); panels[n].removeAttribute('data-idle'); } else if (mounted[n] && n === prevName) park(n);
      panels[n].classList.toggle('is-active', on);
      if (on) panels[n].removeAttribute('inert'); else panels[n].setAttribute('inert', '');
    });
    var mod = N.tabs.get(name);
    if (!mountTab(name)) soon(name);   /* a tab file that did not load leaves a placeholder, not an empty panel */
    if (mod && mounted[name] && mod.show) try { mod.show(route.params); } catch (e) { console.error('[tab] show ' + name, e); }
    N.keys.setScope(name);
    placeIndicator(!prevName);
    updateTitle();
  }
  N.router.on(show);

  /* ---------- needs badge and title ---------- */
  function openNeeds() {
    var n = 0;
    N.store.list('run').forEach(function (r) { ((r.data && r.data.needs) || []).forEach(function (x) { if (N.needs.live(x)) n++; }); });
    return n;
  }
  function updateBadge() {
    var n = openNeeds(), btn = tabBtn.live;
    if (n > 0) {
      if (!needsBadge) { needsBadge = h('span', { class: 'badge' }); btn.appendChild(needsBadge); }
      needsBadge.textContent = String(n); needsBadge.setAttribute('aria-label', N.t('needs.badge', { n: n })); needsBadge.title = N.t('needs.badge', { n: n });
    } else if (needsBadge) { needsBadge.remove(); needsBadge = null; }
    if (N.logo) N.logo.busy(N.store.list('run').some(function (r) { return r.data && r.data.active; }));   /* orbit shimmer while a batch runs */
    updateTitle();
  }
  function updateTitle() {
    var n = openNeeds();
    document.title = (n > 0 ? '(' + n + ') ' : '') + 'NJ-QA · ' + N.t('tab.' + (current || 'live'));
  }
  N.store.on('run', updateBadge);
  N.needs.onChange = updateBadge;
  if (N.hier && N.hier.on) N.hier.on(updateBadge);   /* a deleted ticket's needs leave the count at once */

  /* ---------- footer ---------- */
  function updateFooter() {
    var L = N.live.state, t = L.heartbeatAt;
    N.dom.clear(footerEl);
    footerEl.appendChild(h('span', { class: 'num' }, t ? N.t('footer.updated', { t: N.fmt.time(t) }) : N.t('footer.never')));
    footerEl.appendChild(h('span', null, N.t('footer.data') + ': ', h('bdi', { dir: 'ltr', class: 'code' }, N.fmt.basename(boot.data) || '—')));
    footerEl.appendChild(h('span', null, N.t('footer.version') + ': ', h('bdi', { dir: 'ltr', class: 'code' }, 'v' + N.version)));
    if (N.links) footerEl.insertBefore(N.links.el, footerEl.firstChild);   /* the three link chips (js/components/link-status.js) outlive every repaint of the footer */
  }
  /* --hdr / --ftr = the header's and footer's real heights (the header takes two rows when its tools wrap): the sticky side panels
     and the scroll padding sit between them (css/layout.css, css/review.css). */
  [['header', '--hdr'], ['footer', '--ftr']].forEach(function (p) {
    var el = document.getElementById(p[0]);
    if (el && window.ResizeObserver) new ResizeObserver(function () { document.documentElement.style.setProperty(p[1], el.offsetHeight + 'px'); }).observe(el);
  });

  /* ---------- banners: unsaved decisions, permission, update ---------- */
  function banners() {
    var items = [], s = N.fsa.state(), n = N.journal.count(), bs = N.bridge.link();   /* 'down' only after the bridge's grace: a hand-over or a refresh never flashes the banner */
    if (N.bridge.downFor() && bs === 'wait') { clearTimeout(banners.t); banners.t = setTimeout(banners, N.bridge.grace + 100 - N.bridge.downFor()); }
    if (N.live.state.reload) items.push({ id: 'reload', text: N.t('banner.reload'), btn: N.t('banner.reloadBtn'), act: 'reload' });
    if (N.live.state.outdated) items.push({ id: 'update', text: N.t('banner.update'), btn: null });
    var rel = N.update && N.update.offer();   /* a newer version on GitHub (js/components/update-card.js) */
    if (rel) items.push({ id: 'release', text: N.t('banner.release', { v: rel }), btn: N.t('banner.releaseBtn'), act: 'release', later: N.t('banner.later') });
    /* the bridge is NJ-QA's own helper process (reads and writes the folders, holds the folder picker); without it live data still
       updates, and saving to files waits: one line says so, once the first attempt has failed */
    if (bs === 'down') items.push({ id: 'bridge', text: N.t('banner.bridgeDown'), btn: N.t('banner.retry'), act: 'bridge' });
    if (n > 0 && s !== 'granted') items.push({ id: 'unsaved', text: n === 1 ? N.t('banner.unsaved1') : N.t('banner.unsaved', { n: n }), btn: bs === 'down' ? null : N.t('banner.connect'), act: 'settings' });
    else if (n > 0 && N.journal.state.lastError) items.push({ id: 'unsaved', text: (n === 1 ? N.t('banner.unsaved1') : N.t('banner.unsaved', { n: n })), btn: N.t('banner.retry'), act: 'flush' });
    N.dom.list(bannersEl, items, 'id', function (it) {
      return h('div', { class: 'banner', role: 'status', data: { id: it.id } }, h('p', null, it.text),
        it.btn ? h('button', { class: 'btn', type: 'button', on: { click: function () {
          /* reload: decisions already sit in the localStorage journal (written at once, flushed to the file later), so nothing is lost */
          if (it.act === 'reload') location.reload(); else if (it.act === 'bridge') N.bridge.retryNow(); else if (it.act === 'flush') N.journal.flush(); else if (it.act === 'release') N.router.go('settings/update'); else N.router.go('settings');
        } } }, it.btn) : null,
        it.later ? h('button', { class: 'btn', type: 'button', on: { click: function () { N.update.later(); } } }, it.later) : null);
    });
  }
  N.fsa.on(banners); N.bridge.onState(banners); N.journal.on(banners); N.live.onState(function () { banners(); updateFooter(); }); if (N.update) N.update.on(banners);

  /* ---------- language ---------- */
  N.i18n.onChange(function () {
    N.motion.setLogo(); updateBadge(); updateFooter(); banners(); paintMe(); placeIndicator(true);
    document.documentElement.setAttribute('data-lang', N.i18n.lang);
    if (N.keys && document.getElementById('shortcuts') && document.getElementById('shortcuts').open) N.keys.sheet();
  });

  /* ---------- keys (physical, so they work on the Arabic layout) ---------- */
  ORDER.forEach(function (name, i) {
    N.keys.bind('Digit' + (i + 1), function () { goTab(name); }, 'global', i === 0 ? 'keys.tabs' : null, i === 0 ? '1-' + ORDER.length : null);
    N.keys.bind('Alt+Digit' + (i + 1), function () { goTab(name); }, 'global');
  });
  N.keys.bind('Shift+Slash', function () { N.keys.sheet(); }, 'global', 'keys.help');
  N.keys.bind('Ctrl+KeyE', function () {
    var r = N.router.current();
    N.exportDecisions(r.tab === 'review' && r.params.run && r.params.key ? { run: r.params.run, key: r.params.key } : null);
  }, 'global', 'keys.export');

  /* ---------- go ---------- */
  N.i18n.apply(document);
  updateFooter(); banners(); updateBadge();
  N.fsa.init().then(function () {
    banners(); if (N.journal.count()) N.journal.flush();
    return N.profile.load().then(welcome);
  });
  /* first run: launched fresh, the data folder connected (now or at start) and no profile yet -> the Profile tab opens first,
     once per data folder, and only while the user has not moved away from the start page */
  var moved = false;
  N.router.on(function (r, prev) { if (prev && prev.path !== r.path) moved = true; });
  function welcome() {
    var k = 'njqa:profile-welcomed:' + ((N.boot && N.boot.data) || '');
    if (N.profile.state() === 'missing' && N.router.fresh && !moved && !N.ls.get(k, false) && N.router.current().tab === 'live') { N.ls.set(k, true); N.router.go('profile', null, true); }
  }
  N.profile.on(welcome);
  show(N.router.current());
  N.live.start();
  N.ready = true;
  document.documentElement.setAttribute('data-ready', '1');
  N.t1 = performance.now();
  /* the opening splash (brand/intro.js) waits for this: until now the window showed only the page ground. "Up" = every script has run and the first live
     read has settled (or 1.5 s has passed, so a slow or missing live folder never holds the launch) */
  if (N.intro) Promise.race([N.live.tick(), new Promise(function (r) { setTimeout(r, 1500); })]).then(N.intro.ready, N.intro.ready);

  function bootCard() {
    var root = document.getElementById('bootcard'), app = document.getElementById('app');
    if (app) app.hidden = true;
    root.hidden = false;
    var dark = N.effTheme() === 'dark';
    var lockup = h('span', { class: 'nq-logo-host bootcard__logo' });
    root.appendChild(h('section', { class: 'card' }, N.logo && N.logos ? lockup : h('img', { src: '../brand/logo/' + (dark ? 'mark-animated-dark' : 'mark-animated') + '.svg', alt: '' }),
      h('h1', { data: { i18n: 'boot.title' }, text: N.t('boot.title') }), h('p', { class: 'muted', data: { i18n: 'boot.body' }, text: N.t('boot.body') })));
    if (N.logo && N.logos) N.logo.mount(lockup, { rtl: document.documentElement.dir === 'rtl', intro: true });   /* the splash: the lockup draws in */
    document.title = 'NJ-QA';
    N.ready = true; document.documentElement.setAttribute('data-ready', 'boot');
    if (N.intro) N.intro.ready();
  }
})(window.NJQA);
