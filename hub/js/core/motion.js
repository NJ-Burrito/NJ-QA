/* Motion glue for brand/motion.css: tab indicator, panel direction, theme fade, pause-when-hidden, toasts.
   Everything that moves is a CSS transition on transform/opacity (it retargets from the live value); JS only sets custom properties. */
(function (N) {
  'use strict';
  var h = N.dom.h;
  var root = document.documentElement;

  /* ----- pause when hidden: animations stop (motion.css), toasts are dropped ----- */
  function hiddenNow() { return document.visibilityState === 'hidden'; }
  function reduced() { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function syncPaused() {
    if (hiddenNow()) { root.setAttribute('data-paused', ''); clearToasts(); } else root.removeAttribute('data-paused');
  }

  /* ----- tab indicator: --tab-x (px from the inline start) and --tab-w; --tab-dir = +1 forward, -1 back ----- */
  var tabsEl = null;
  function indicatorFor(el) {
    if (!tabsEl || !el) return;
    var rtl = root.dir === 'rtl', c = tabsEl.getBoundingClientRect(), r = el.getBoundingClientRect();
    var x = rtl ? c.right - r.right : r.left - c.left;
    tabsEl.style.setProperty('--tab-x', String(Math.round(x * 100) / 100));
    tabsEl.style.setProperty('--tab-w', String(Math.round(r.width * 100) / 100));
  }

  /* ----- theme and language switch: ONE page transition, never a change per element ----- */
  /* Nader 2026-11-15: one cross-fade of the whole page (View Transitions: a single snapshot on the compositor), never a colour
     transition per element, which lagged and let some words change late. Transitions are off while it swaps.
     Nader 2026-12-07: smooth, not instant. Theme = a soft circle that grows from the pressed button (420 ms); language = a
     cross-fade (240 ms). Both are CSS on ::view-transition-new(root) (brand/motion.css, html[data-vt]); this code only sets the
     origin. Reduced motion: instant. No View Transitions: the theme eases colours for 280 ms, the language is instant. A second
     press mid-way skips the first (the browser ends it) and starts again from where the page is. */
  var swapId = 0, fadeTimer = 0;
  function swap(apply0, mode, from, commit) {
    var id = ++swapId;
    var apply = commit ? function () { commit(); apply0(); } : apply0;   /* commit: the segmented control's own state, inside the transition (dom.seg `late`) */
    var reduce = reduced();
    var settle = function () { requestAnimationFrame(function () { requestAnimationFrame(function () {
      if (id !== swapId) return;   /* a newer switch owns the classes now */
      root.classList.remove('theme-switching'); root.removeAttribute('data-vt');
    }); }); };
    if (!reduce && !document.startViewTransition) {   /* fallback: eased colours only (theme), then removed */
      if (mode !== 'fade-lang') { root.classList.add('theme-fade'); clearTimeout(fadeTimer); fadeTimer = setTimeout(function () { root.classList.remove('theme-fade'); }, 320); }   /* its own timer: a language press right after the theme took swapId and left the class on for good */
      apply(); return;
    }
    root.classList.add('theme-switching');
    if (reduce) { apply(); settle(); return; }
    var x, y, rad;
    if (mode === 'reveal') {
      var r = from && from.getBoundingClientRect ? from.getBoundingClientRect() : { left: innerWidth / 2, top: 0, width: 0, height: 0 };
      x = r.left + r.width / 2; y = r.top + r.height / 2;
      rad = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)));
    }
    root.setAttribute('data-vt', mode === 'reveal' ? 'reveal' : 'fade');
    try {
      var vt = document.startViewTransition(apply);
      vt.updateCallbackDone.catch(function (e) { console.error('[motion] switch', e); });
      vt.finished.then(settle, settle);
      vt.ready.catch(function () { /* skipped by a newer switch: expected, and an unhandled rejection shows as a console error */ });
      /* the circle is a Web Animation, not custom properties: a custom property set on <html> restyles the whole page (about 80 ms) */
      if (mode === 'reveal') vt.ready.then(function () {
        root.animate({ clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + rad + 'px at ' + x + 'px ' + y + 'px)'] },
          { duration: 420, easing: getComputedStyle(root).getPropertyValue('--ease-critical').trim() || 'ease-out', pseudoElement: '::view-transition-new(root)' });   /* motion-ok: one page-wide reveal, asked for at 350 to 450 ms */
      }, function () { /* skipped: handled above */ });
    } catch (e) { apply(); settle(); }
  }
  /* from = the pressed button: the circle grows out of it. */
  function setTheme(theme, from, commit) {
    swap(function () { N.prefs.set({ theme: theme }); N.applyEarly(); setLogo(); }, from ? 'reveal' : 'fade', from, commit);
  }
  function setLang(lang, commit) { swap(function () { N.i18n.set(lang); }, 'fade-lang', null, commit); }
  if (window.matchMedia) {
    var mq = matchMedia('(prefers-color-scheme: dark)');
    var onMq = function () { if (N.prefs.get().theme === 'system') swap(function () { root.setAttribute('data-eff', N.effTheme()); setLogo(); }, 'fade'); };
    if (mq.addEventListener) mq.addEventListener('change', onMq);
  }
  /* the header logo is the inline lockup (brand/logo/logo.js): colours follow the theme through tokens, so only the reading
     direction picks a variant. It draws itself in once at start (brand/interactions.css), never again on a re-mount. */
  var logoDrawn = false;
  function setLogo() {
    var host = document.getElementById('logo'); if (!host || !N.logo) return;
    N.logo.mount(host, { rtl: root.dir === 'rtl', intro: !logoDrawn, hover: host.parentNode });
    logoDrawn = true;
  }

  /* ----- toasts (motion #7): rise in 400 ms, out in 200 ms, 5 s, paused on hover/focus; dropped while hidden ----- */
  var stack = null, live = [];
  function ensureStack() {
    if (stack) return stack;
    stack = document.getElementById('toasts') || document.body.appendChild(h('div', { id: 'toasts' }));
    return stack;
  }
  function dismiss(t) {
    if (t.gone) return; t.gone = true; clearTimeout(t.timer);
    t.el.classList.remove('is-in'); t.el.classList.add('is-out');
    var done = function () { if (t.el.parentNode) t.el.parentNode.removeChild(t.el); };
    t.el.addEventListener('transitionend', done, { once: true });
    t.fallback = setTimeout(done, 400);
    var i = live.indexOf(t); if (i >= 0) live.splice(i, 1);
  }
  function clearToasts() { live.slice().forEach(function (t) { clearTimeout(t.timer); clearTimeout(t.fallback); if (t.el.parentNode) t.el.parentNode.removeChild(t.el); }); live = []; }
  /* toast(textOrKey, {kind:'ok'|'warn'|'error', ms}) ; a known i18n key is translated. */
  function toast(text, opts) {
    if (hiddenNow()) return null;
    if (N.demo && N.demo.isOpen && N.demo.isOpen()) { (N.demo.held = N.demo.held || []).push([text, opts]); return null; }   /* held during a demo, shown on close (js/demo/film.js) */
    opts = opts || {};
    var msg = N.i18n.has(text) ? N.t(text, opts.params) : text;
    /* the same words already on screen: that toast stays up longer, a second one is not stacked under it (owner's GIF 2026-12-10) */
    var same = live.filter(function (x) { return !x.gone && x.msg === msg && x.kind === (opts.kind || 'ok'); })[0];
    if (same) { same.rearm(); return same; }
    var icon = opts.kind === 'error' ? ':blocked:' : opts.kind === 'warn' ? ':warn:' : ':done:';
    var el = h('div', { class: 'toast toast--' + (opts.kind || 'ok'), role: 'status' },
      h('span', { class: 'toast__ico', attrs: { 'aria-hidden': 'true' } }, icon),
      /* a key toast keeps its key, so a language switch while it shows re-labels it (N.i18n.apply) */
      N.i18n.has(text) ? h('span', { class: 'toast__msg', data: opts.params ? { i18n: text, 'i18n-p': JSON.stringify(opts.params) } : { i18n: text } }, msg) : h('span', { class: 'toast__msg' }, msg));
    ensureStack().appendChild(el);
    var t = { el: el, timer: 0, gone: false, msg: msg, kind: opts.kind || 'ok' };
    live.push(t);
    void el.offsetWidth; el.classList.add('is-in');
    var ms = opts.ms || 5000;
    function arm() { clearTimeout(t.timer); t.timer = setTimeout(function () { dismiss(t); }, ms); }
    t.rearm = arm;
    el.addEventListener('pointerenter', function () { clearTimeout(t.timer); });
    el.addEventListener('pointerleave', arm);
    el.addEventListener('focusin', function () { clearTimeout(t.timer); });
    el.addEventListener('focusout', arm);
    arm();
    return t;
  }

  /* One-shot card-enter for a freshly built element (motion #2). */
  function enter(el, i) { el.style.setProperty('--i', String(i || 0)); el.classList.add('card-enter'); }

  N.motion = {
    bindTabs: function (el) { tabsEl = el; },
    indicator: indicatorFor,
    setTabDir: function (d) { root.style.setProperty('--tab-dir', String(d)); },
    setTheme: setTheme,
    setLang: setLang,
    setLogo: setLogo,
    reduced: reduced,
    hidden: hiddenNow,
    enter: enter,
    toast: toast,
    clearToasts: clearToasts
  };
  N.toast = toast;
  document.addEventListener('visibilitychange', syncPaused);
})(window.NJQA);
