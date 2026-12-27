/* NJ-QA opening intro runtime (classic script, in <head> after ns.js; the animation itself is CSS: brand/intro.css).
   Decides whether this load shows the splash, measures where the lockup hands over to (the header's logo), listens for skip, and removes
   the splash when it ends. A load is a fresh start of the page: tab switches are hash routes and never reach this.
   Off when: localStorage 'njqa:intro' is 'off', or an automated browser drives the page (navigator.webdriver) unless 'njqa:intro' is
   'on' (the intro's own tests set it). A window that is hidden when it loads (Windows occludes a window that opens behind another)
   waits and plays the moment it is first shown, if that is within 30 s of the load; one that hides mid-splash drops it.

   Root cause of «the splash never shows when NJ-QA.exe opens the hub» (2026-12-01): the backstop timer (1.9 s) was armed when this
   script ran, but a CSS animation only starts at the first PAINTED frame, and a cold app window (profile start-up, 25 render-blocking
   style sheets, antivirus on file://) can paint its first frame later than that. The backstop then removed the splash before it had
   ever been drawn. Now the backstop is armed from the first painted frame (requestAnimationFrame), and the only clock that starts
   earlier is a long failsafe for a window that never paints at all.
   Nothing runs after the splash is gone: two timers (both cleared on removal), one requestAnimationFrame, no polling.

   Order of a launch (Nader, 2026-12-02: «the window shows the empty background until the tool is up, then the intro starts, so the intro signals
   the tool is running»): 1. HOLD: html.nq-hold keeps the page invisible, so the window shows only the plain theme ground while the scripts load
   (the splash used to play over a hub that was still loading); 2. the hub calls NJQA.intro.ready() once its scripts have run and the first live read
   has settled (js/app.js; the boot card too); 3. two frames later the splash starts (START: hold off, nq-intro-on), plays once, and reveals the hub.
   A hub that never calls ready() (a script error) is shown plain after WAIT_READY, with no splash. */
(function (w) {
  'use strict';
  var d = w.document, h = d.documentElement, on = false, timer = 0, fail = 0, hold = 0, el = null, mode = '', t0 = w.performance && w.performance.now ? w.performance.now() : 0;
  var isReady = false, framed = false, over = false, N = (w.NJQA = w.NJQA || {});
  var BACKSTOP = 3000, FAILSAFE = 9000, WAIT_VISIBLE = 30000, WAIT_READY = 12000;   /* the splash's own clock is 2000 ms (nqi-life in intro.css); the backstop counts from the first frame */
  try { mode = w.localStorage.getItem('njqa:intro') || ''; } catch (e) { /* blocked storage: default behaviour */ }
  /* the logo's sound (Nader 2026-12-03, the tournament winner: wind chimes, no bell): brand/sounds/intro.ogg, credits in brand/sounds/intro.CREDITS.json.
     It plays with the splash under the hub's sound switches (master on, outside quiet hours, at its volume: Settings › Notifications); a skip or a hidden window fades it out. */
  var SND = ((d.currentScript && d.currentScript.src) || '').replace(/intro\.js(\?.*)?$/, '') + 'sounds/intro.ogg', snd = null, pre = null;
  function sound() {
    try {
      var S = N.sound, p = S && S.get ? S.get() : null;
      if (!p || !p.on || (S.inQuiet && S.inQuiet())) return;
      snd = pre || new w.Audio(SND); snd.volume = Math.max(0, Math.min(1, p.volume / 100));
      var pr = snd.play(); if (pr && pr.catch) pr.catch(function () { snd = null; });
    } catch (e) { snd = null; }
  }
  function hush() {
    if (!snd) return; var a = snd, v = a.volume; snd = null;
    var i = w.setInterval(function () { v -= 0.1; if (v <= 0) { w.clearInterval(i); a.pause(); } else a.volume = v; }, 16);   /* ~160 ms fade, never a cut */
  }
  if (mode === 'off' || (w.navigator && w.navigator.webdriver && mode !== 'on')) { h.classList.remove('nq-hold'); d.addEventListener('DOMContentLoaded', gone); return; }
  pre = new w.Audio(SND);   /* loaded during the hold, so the sound starts with the splash on a slow disk too */
  /* the hub tells us it is up: two frames later (it has painted under the hold) the splash may start */
  N.intro = { ready: function () {
    if (isReady) return; isReady = true;
    w.requestAnimationFrame(function () { w.requestAnimationFrame(function () { framed = true; tryStart(); }); });
  } };
  if (d.visibilityState === 'hidden') {   /* opened behind another window: it stays held (static class in index.html) and starts when first shown, if that is within 30 s of the load */
    d.addEventListener('visibilitychange', function again() {
      if (d.visibilityState !== 'visible') return;
      d.removeEventListener('visibilitychange', again);
      if (over) return;
      if (!d.getElementById('intro')) { drop(); return; }
      holdOn(); tryStart();
    });
    return;
  }
  holdOn();

  function gone() { var n = d.getElementById('intro'); if (n) n.remove(); }
  function stop() {
    d.removeEventListener('pointerdown', skip, true); d.removeEventListener('keydown', skip, true); d.removeEventListener('visibilitychange', hide);
    if (timer) { w.clearTimeout(timer); timer = 0; }
    if (fail) { w.clearTimeout(fail); fail = 0; }
  }
  function done() {
    if (!on) return; on = false; stop(); gone();
    h.classList.remove('nq-intro-on');
    release();
  }
  /* nq-intro-delay stays while the header logo is still drawing in (removing it then would fast-forward that animation), and goes with it */
  function release() {
    var lg = d.getElementById('logo');
    if (!h.classList.contains('nq-intro-delay')) return;
    if (!lg || !lg.querySelector('.is-intro')) { h.classList.remove('nq-intro-delay'); return; }
    function end() {
      if (lg.querySelector('.is-intro')) return;
      lg.removeEventListener('animationend', end); lg.removeEventListener('animationcancel', end); h.classList.remove('nq-intro-delay');
    }
    lg.addEventListener('animationend', end); lg.addEventListener('animationcancel', end);
  }
  /* skip: a quick fade; the header logo starts at once (its delay class goes, the animation catches up) */
  function skip(e) {
    if (!on || !el || el.classList.contains('is-skip')) return;
    if (e.type === 'keydown' && /^(Shift|Control|Alt|Meta|CapsLock|Tab)$/.test(e.key)) return;
    el.classList.add('is-skip'); h.classList.remove('nq-intro-delay'); hush();
    if (e.type === 'pointerdown') e.stopPropagation();   /* the press that ends the splash goes no further; the hub underneath is not hit by it */
  }
  function hide() { if (d.visibilityState === 'hidden') { h.classList.remove('nq-intro-delay'); hush(); done(); } }

  /* hand-over geometry: the lockup is centred in the window; the header's logo is where it lands (layout sizes, so the animations do not matter) */
  function measure() {
    el = d.getElementById('intro');
    if (!on) return;
    if (!el) { h.classList.remove('nq-intro-delay'); done(); return; }
    el.addEventListener('animationend', function (e) { if (e.target === el) done(); });
    var lock = el.querySelector('.ni-lock');
    var logo = [].filter.call(d.querySelectorAll('#logo svg.nq-logo'), function (r) { return r.getBoundingClientRect().width > 0; })[0];
    if (logo && lock && lock.offsetWidth) {
      var r = logo.getBoundingClientRect(), c = lock.getBoundingClientRect();
      el.style.setProperty('--fx', (r.left + r.width / 2 - (c.left + c.width / 2)).toFixed(1) + 'px');
      el.style.setProperty('--fy', (r.top + r.height / 2 - (c.top + c.height / 2)).toFixed(1) + 'px');
      el.style.setProperty('--fs', (r.width / lock.offsetWidth).toFixed(4));
    }
  }

  /* HOLD: the page is invisible (css: html.nq-hold), so the window shows the plain theme ground until the hub is up; a hub that never says so is shown plain */
  function holdOn() {
    if (over || hold) return;
    hold = w.setTimeout(function () { hold = 0; drop(); }, WAIT_READY);
    h.classList.add('nq-hold');
  }
  function tryStart() {
    if (over || on || !isReady || !framed || d.visibilityState === 'hidden') return;
    if ((w.performance && w.performance.now ? w.performance.now() : 0) - t0 > WAIT_VISIBLE) { drop(); return; }   /* long after the load: it is not a fresh open any more */
    start();
  }
  /* no splash (the hub never came up, or the window was shown too late): the hold goes, the hub is there as it is */
  function drop() {
    over = true; if (hold) { w.clearTimeout(hold); hold = 0; }
    h.classList.remove('nq-hold', 'nq-intro-delay'); gone();
  }

  function start() {
    over = true; on = true;
    if (hold) { w.clearTimeout(hold); hold = 0; }
    /* the header logo was held (css) and interactions.js already took its is-intro off, since nothing was running: put it back, so its load animation starts now,
       behind the hand-over delay (its own animationend listener from the mount removes the class again) */
    var lg = d.querySelector('#logo svg.nq-logo');
    if (lg && !lg.classList.contains('is-intro') && !(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches)) lg.classList.add('is-intro');
    h.classList.remove('nq-hold'); h.classList.add('nq-intro-on', 'nq-intro-delay');   /* one turn: the page is never seen between the ground and the splash */
    d.addEventListener('pointerdown', skip, true); d.addEventListener('keydown', skip, true); d.addEventListener('visibilitychange', hide);
    /* the backstop for a splash that cannot end itself: counted from the first painted frame, because that is when its clock starts */
    w.requestAnimationFrame(function () { if (on && !timer) timer = w.setTimeout(function () { timer = 0; h.classList.remove('nq-intro-delay'); done(); }, BACKSTOP); });
    fail = w.setTimeout(function () { fail = 0; h.classList.remove('nq-intro-delay'); done(); }, FAILSAFE);   /* a window that never paints */
    measure();
    sound();   /* reduced motion keeps the sound too: it is not motion */
  }
})(window);
