/* NJ-QA character reactions (classic script, no dependencies). The faces' looks live in each SVG's own CSS
   (brand/tools/build_characters.py): data-state picks the expression, data-motion="on" lets it move,
   data-once plays a one-shot (<= 600 ms), data-press a happy blink, data-shut the click shutter (the eight blades close over the face and open again, 560 ms).
   This file only decides WHICH faces may move:
   - only faces in the viewport and in the shown tab (IntersectionObserver), at most CAP (16) at once, most urgent first;
   - nothing while the window is hidden (motion off, no timers; rAF never runs hidden);
   - a state change on the same key (agent) plays a short cross-fade + one-shot instead of a hard cut;
   - hover / keyboard focus: the eyes look toward the pointer or the focused control (<= 2 units); press or Enter/Space: the shutter closes and opens.
   Reduced motion: expressions still change, nothing moves (the SVG CSS drops animations and transitions); the shutter becomes a 300 ms opacity dip. */
(function () {
  'use strict';
  var CAP = 16;   /* Nader 2026-12-02: every face in view keeps its normal loop (prop, blink, breath); 16 covers a full crew of 14 on one screen. Was 6. */
  var PRI = { needs: 0, otp: 0, wall: 1, error: 1, failed: 2, refused: 2, done: 2, working: 3, waiting: 4, paused: 5, idle: 5 };
  var LOOP = { rest: 1, working: 1, waiting: 1, needs: 1, otp: 1, idle: 1 };
  var ONCE = { wall: 1, done: 1, failed: 1, error: 1, refused: 1 };
  var HOST = '.agent, .needs__i, .achip, .cfig, [data-face-host]';
  var faces = [];                       /* {svg, state, key, still, visible, from, order} */
  var prev = Object.create(null);       /* key -> last state shown, so a re-rendered card can transition */
  var seq = 0, queued = 0;
  var reduce = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(onIO) : null;

  function hidden() { return document.visibilityState === 'hidden'; }
  function inShownPanel(svg) { return !svg.closest('.panel:not(.is-active), [hidden], details:not([open]) > :not(summary)'); }

  function sweep() {
    for (var i = faces.length - 1; i >= 0; i--) {
      var f = faces[i];
      if (!f.svg.isConnected && f.seen) { if (io) io.unobserve(f.svg); f.svg.__nf = null; faces.splice(i, 1); }
    }
  }

  /* register(svg, {state, key, still}) : called by the hub for every inline face it builds. */
  function register(svg, o) {
    o = o || {};
    if (faces.length > 40) sweep();
    var f = svg.__nf || { svg: svg, order: ++seq };
    f.state = o.state || 'rest'; f.key = o.key || null; f.still = !!o.still;   /* Nader 2026-12-03: a face at rest loops too (prop, blink, breath), so every place shows the crew alive */
    f.visible = !io; f.seen = false;
    var p = f.key ? prev[f.key] : null;
    f.from = p && p !== f.state && !reduce.matches ? p : null;
    if (f.key) prev[f.key] = f.state;
    svg.setAttribute('data-state', f.from || f.state);
    svg.setAttribute('data-motion', 'off');
    svg.removeAttribute('data-once');
    if (!svg.__nf) {
      svg.__nf = f; faces.push(f);
      svg.addEventListener('animationend', onEnd);
      if (io) io.observe(svg);
    }
    schedule();
    return f;
  }

  /* replay(svg) : play the face's state change again (rest -> state), e.g. a click in the preview. */
  function replay(svg) {
    var f = svg && svg.__nf; if (!f || reduce.matches) return;
    svg.setAttribute('data-state', 'rest'); f.from = 'rest'; schedule();
  }

  /* set(svg, state) : change the state of a face that stays on the page. */
  function set(svg, state) {
    var f = svg && svg.__nf; if (!f || f.state === state) return;
    f.from = reduce.matches ? null : f.state; f.state = state;
    if (f.key) prev[f.key] = state;
    if (!f.from) svg.setAttribute('data-state', state);
    schedule();
  }

  function onEnd(e) {
    var n = e.animationName || '', svg = e.currentTarget;
    if (n.indexOf('-o-') > 0) { if (!onceLeft(svg)) { svg.removeAttribute('data-once'); schedule(); } }   /* a one-shot is several parts (hop + sparkles, slam + stars + drip): wait for the last */
    else if (n.indexOf('-p-joy') > 0) svg.removeAttribute('data-press');
    else if (n.indexOf('-shut') > 0 || n.indexOf('-close') > 0 || n.indexOf('-dip') > 0) svg.removeAttribute('data-shut');
  }

  function onceLeft(svg) {
    var a = svg.getAnimations ? svg.getAnimations({ subtree: true }) : [];
    for (var i = 0; i < a.length; i++) if ((a[i].animationName || '').indexOf('-o-') > 0 && a[i].playState === 'running') return true;
    return false;
  }

  function onIO(entries) {
    for (var i = 0; i < entries.length; i++) { var f = entries[i].target.__nf; if (f) { f.visible = entries[i].isIntersecting; f.seen = true; } }
    schedule();
  }

  /* a large face (96 px and more) is a heavy drawing: while the page scrolls it holds still, so scrolling stays smooth; its loop resumes 180 ms after the last scroll */
  var scrolling = 0;
  document.addEventListener('scroll', function () {
    if (!scrolling) schedule(); else clearTimeout(scrolling);
    scrolling = setTimeout(function () { scrolling = 0; schedule(); }, 180);
  }, { passive: true, capture: true });
  function heavy(svg) { return +svg.getAttribute('width') >= 96; }

  function schedule() {
    if (hidden()) { sync(); return; }        /* rAF does not run in a hidden window: stop at once */
    if (!queued) queued = requestAnimationFrame(sync);
  }

  function sync() {
    if (queued) { cancelAnimationFrame(queued); queued = 0; }
    var off = hidden(), want = [], i, f;
    for (i = 0; i < faces.length; i++) {
      f = faces[i];
      var shown = !off && f.svg.isConnected && f.visible && inShownPanel(f.svg);
      f.on = false;
      if (f.from && !off && !f.seen) continue;   /* wait for the first IntersectionObserver report before deciding */
      if (f.from) {                           /* pending transition: from the old state's look to the new one */
        if (shown) { f.svg.getBoundingClientRect(); f.svg.setAttribute('data-state', f.state); if (ONCE[f.state]) f.svg.setAttribute('data-once', f.state); }
        else f.svg.setAttribute('data-state', f.state);
        f.from = null;
      }
      if (!shown) { f.svg.removeAttribute('data-once'); f.svg.removeAttribute('data-press'); f.svg.removeAttribute('data-shut'); }
      if (shown && !reduce.matches && (f.svg.hasAttribute('data-once') || (!f.still && LOOP[f.state] && !(scrolling && heavy(f.svg))))) want.push(f);
    }
    want.sort(function (a, b) {
      var oa = a.svg.hasAttribute('data-once') || a.svg === looking ? -1 : 0, ob = b.svg.hasAttribute('data-once') || b.svg === looking ? -1 : 0;
      return (oa - ob) || ((PRI[a.state] == null ? 9 : PRI[a.state]) - (PRI[b.state] == null ? 9 : PRI[b.state])) || (a.order - b.order);
    });
    for (i = 0; i < want.length && i < CAP; i++) want[i].on = true;
    for (i = 0; i < faces.length; i++) {
      f = faces[i];
      var v = f.on ? 'on' : 'off';
      if (f.svg.getAttribute('data-motion') !== v) f.svg.setAttribute('data-motion', v);
      if (!f.on && f.svg.hasAttribute('data-once')) f.svg.removeAttribute('data-once');
    }
  }

  /* ---------------------------------------------------------------- user reactions */
  function faceIn(host) { var s = host && host.querySelector('svg[data-state]'); return s && s.__nf ? s : null; }
  function aim(svg, x, y) {
    var r = svg.getBoundingClientRect(), dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2);
    var d = Math.sqrt(dx * dx + dy * dy);
    var k = d < 1 ? 0 : Math.min(1, d / (r.width * 1.5)) * 2 / d;   /* at most 2 user units, softer when close */
    svg.style.setProperty('--lx', (dx * k).toFixed(2) + 'px');
    svg.style.setProperty('--ly', (dy * k).toFixed(2) + 'px');
  }
  function rest(svg) { if (svg) { svg.style.removeProperty('--lx'); svg.style.removeProperty('--ly'); } }
  var looking = null, lastE = null, mq = 0;
  function look() {
    mq = 0; var e = lastE; if (!e) return;
    var host = e.target && e.target.closest ? e.target.closest(HOST) : null, svg = faceIn(host);
    if (looking && looking !== svg) rest(looking);
    if (looking !== svg) { looking = svg; schedule(); }   /* the face under the pointer jumps the queue of the 16 */
    if (svg) aim(svg, e.clientX, e.clientY);
  }
  document.addEventListener('pointermove', function (e) {
    if (reduce.matches || e.pointerType === 'touch') return;
    lastE = e; if (!mq) mq = requestAnimationFrame(look);
  }, { passive: true });
  document.addEventListener('pointerout', function (e) { if (!e.relatedTarget && looking) { rest(looking); looking = null; } });
  /* the click shutter: the avatar's own CSS animates the eight blades (reduced motion: a 300 ms dip), so it is set even then; a click during
     a shutter restarts it. A drawing without blades (the 24 px chip) keeps the old happy blink, at most once per 700 ms. */
  function shut(svg) { svg.removeAttribute('data-shut'); svg.getBoundingClientRect(); svg.setAttribute('data-shut', ''); }
  function press(host) {
    var svg = faceIn(host);
    if (!svg) return;
    if (svg.querySelector('.shutter')) { shut(svg); return; }
    if (reduce.matches) return;
    var f = svg.__nf, now = Date.now();
    if (f.pressAt && now - f.pressAt < 700) return;
    f.pressAt = now;
    svg.removeAttribute('data-press'); svg.getBoundingClientRect(); svg.setAttribute('data-press', '');
  }
  /* a mood button (Settings › The crew) shows its own animation: the shutter must not close over it */
  function pressed(e) { var t = e.target; if (t && t.closest && !t.closest('[data-mood]')) press(t.closest(HOST)); }
  document.addEventListener('pointerdown', pressed, { passive: true });
  document.addEventListener('click', function (e) { if (e.detail === 0) pressed(e); });   /* Enter / Space on the focused face */
  document.addEventListener('focusin', function (e) {
    if (reduce.matches) return;
    var host = e.target.closest ? e.target.closest(HOST) : null, svg = faceIn(host);
    if (!svg) return;
    var r = e.target.getBoundingClientRect();
    if (e.target === host) aim(svg, r.left + r.width / 2, r.bottom + 400);   /* the card itself: look out at the user */
    else aim(svg, r.left + r.width / 2, r.top + r.height / 2);
  });
  document.addEventListener('focusout', function (e) { var svg = faceIn(e.target.closest ? e.target.closest(HOST) : null); if (svg && svg !== looking) rest(svg); });

  document.addEventListener('visibilitychange', schedule);
  window.addEventListener('hashchange', function () { requestAnimationFrame(schedule); });
  document.addEventListener('toggle', schedule, true);
  if (reduce.addEventListener) reduce.addEventListener('change', schedule);

  window.NJQA_FACES = {
    CAP: CAP,
    register: register,
    set: set,
    replay: replay,
    shut: shut,
    sync: sync,
    stats: function () {
      var on = 0, vis = 0; sweep();
      faces.forEach(function (f) { if (f.svg.getAttribute('data-motion') === 'on') on++; if (f.visible) vis++; });
      return { faces: faces.length, visible: vis, moving: on, cap: CAP };
    }
  };
})();
