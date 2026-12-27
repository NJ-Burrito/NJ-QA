/* NJ-QA interactions runtime (classic script: no fetch, no modules, works on file:// under the hub's CSP). Pairs with interactions.css.
   N.logo.mount(host, {rtl, intro, hover}) puts the inline lockup (logo/logo.js) in host; N.logo.busy(on) starts or stops the orbit shimmer.
   N.fx.seg(el) gives a segmented control its sliding thumb; N.fx.crossfade(newAvatar, oldAvatar) fades a changed face;
   N.fx.shake(el) / N.fx.tick(input) are the validation answers.
   Delegated once, for the whole page: icon motion (entering or focusing an icon's host plays its hover one-shot, a press or Enter / Space its click one-shot), and an
   aria-invalid watcher (shake when an error appears, tick when it clears). No timers and no requestAnimationFrame anywhere: every
   one-shot ends on its own animationend, so a hidden window has nothing scheduled and an idle one costs nothing. */
(function (w) {
  'use strict';
  var N = w.NJQA = w.NJQA || {}, doc = w.document, SVGNS = 'http://www.w3.org/2000/svg';
  var mq = w.matchMedia ? w.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function reduced() { return !!(mq && mq.matches); }
  function hidden() { return doc.visibilityState === 'hidden'; }
  /* on screen: not in a closed fold or an inactive panel (animations there never run, so a one-shot class would stay) */
  function shown(el) { return el.isConnected && (el.checkVisibility ? el.checkVisibility({ contentVisibilityAuto: false, visibilityProperty: true }) : el.offsetParent !== null); }

  /* remove cls from el once no finite animation under it is still playing (infinite loops, like the shimmer, do not count) */
  function finiteRunning(el) {
    return el.getAnimations({ subtree: true }).some(function (a) {
      return a.playState === 'running' && a.effect && a.effect.getTiming().iterations !== Infinity;
    });
  }
  function untilDone(el, cls) {
    function end() {
      var busy = el.getAnimations({ subtree: true }).some(function (a) {
        return a.playState === 'running' && a.effect && a.effect.getTiming().iterations !== Infinity;
      });
      if (busy) return;
      el.classList.remove(cls); el.removeEventListener('animationend', end); el.removeEventListener('animationcancel', end);
    }
    el.addEventListener('animationend', end); el.addEventListener('animationcancel', end);
  }
  untilDone.check = function (el, cls) { if (!finiteRunning(el)) el.classList.remove(cls); };   /* it may already be over */

  /* ---------------- logo ---------------- */
  var logos = [], busyOn = false, uid = 0;
  function parse(src) {   /* trusted generated constant (logo/logo.js), parsed as XML, never as HTML */
    var d = new DOMParser().parseFromString(src, 'image/svg+xml').documentElement;
    return d && d.nodeName === 'svg' ? doc.importNode(d, true) : null;
  }
  function pulse(el) {
    if (!el || hidden() || el.classList.contains('is-intro') || el.classList.contains('is-pulse')) return;   /* reduced motion: CSS keeps only the tint */
    el.classList.add('is-pulse'); untilDone(el, 'is-pulse');
  }
  /* click on the eye: one blink (CSS .is-blink, 260 ms); a click while it plays queues exactly one more (a double click blinks twice). A hidden
     window (html[data-paused]) never blinks; reduced motion gets the opacity dim from the CSS. */
  function blink(el) {
    if (!el || hidden()) return;
    if (el.classList.contains('is-blink')) { el.__nqagain = true; return; }
    el.classList.add('is-blink'); untilDone(el, 'is-blink');
    el.addEventListener('animationend', function again() {
      if (el.classList.contains('is-blink')) return;   /* the dim or another part of the blink is still playing */
      el.removeEventListener('animationend', again);
      if (el.__nqagain) { el.__nqagain = false; el.getAnimations(); blink(el); }   /* getAnimations() flushes style, so the class really is off before it goes on again */
    });
  }
  function mount(host, o) {
    o = o || {};
    var v = o.rtl ? 'rtl' : 'ltr', src = N.logos && N.logos[v], el;
    var cur = host.querySelector('svg.nq-logo');
    if (host.__nqv === v && cur) return cur;
    var pre = host.__nqv === undefined && host.querySelector('svg.nq-logo[data-v="' + v + '"]');
    if (pre) {   /* the page shipped the lockup inline (hub index.html), already drawing in: adopt it, drop the other variant */
      [].forEach.call(host.querySelectorAll('svg.nq-logo'), function (s) { if (s !== pre) s.remove(); });
      host.__nqv = v; host.setAttribute('data-variant', v); el = pre;
      if (!o.intro || reduced() || hidden()) el.classList.remove('is-intro'); else { untilDone(el, 'is-intro'); untilDone.check(el, 'is-intro'); }
    }
    if (!pre && !src) return null;
    if (!pre) {
      el = parse(src.split('@ID@').join('nql-mask-' + (++uid)));
      while (host.firstChild) host.removeChild(host.firstChild);
      host.appendChild(el); host.__nqv = v; host.setAttribute('data-variant', v);
      if (o.intro && !reduced() && !hidden()) { el.classList.add('is-intro'); untilDone(el, 'is-intro'); }
    }
    logos = logos.filter(function (x) { return x.isConnected; }).concat(el);
    el.classList.toggle('is-busy', busyOn);
    if (!host.__nqhover) {   /* the whole lockup is one hit area: hover or keyboard focus on it plays the pass */
      host.__nqhover = true;
      var t = o.hover || host;
      t.addEventListener('pointerenter', function () { pulse(host.querySelector('svg.nq-logo')); });
      t.addEventListener('focus', function () { if (t.matches(':focus-visible')) pulse(host.querySelector('svg.nq-logo')); });
      host.addEventListener('click', function () { blink(host.querySelector('svg.nq-logo')); });   /* owner 2026-12-01: a click anywhere on the logo blinks */
    }
    return el;
  }
  function busy(on) {
    busyOn = !!on;
    logos.forEach(function (el) { el.classList.toggle('is-busy', busyOn); });
  }
  N.logo = { mount: mount, busy: busy, pulse: pulse, blink: blink };

  /* ---------------- icons: one-shot hover and click, started from the HOST, ended by animationend ----------------
     Owner, 2026-12-01 (second round): the motion starts from anywhere on the icon's host (the tab, button, chip or a row marked data-icon-host), never from
     the glyph alone; it always completes, even if the pointer leaves or the press is released at once; it never holds a pose and never replays by itself.
     So nothing here is :hover or :active. The class goes on the icon's own <svg> (.nq-hov or .nq-act: brand/icons/icons.css has one block per icon) and comes
     off when its last keyframe animation ends. A hidden or paused window starts nothing; an icon that is looping under .nq-live is left to its loop. */
  var HOST = 'button, a[href], summary, label.btn, [role="tab"], [role="button"], [role="switch"], [role="checkbox"], [role="radio"], [role="menuitem"], [role="option"], [data-icon-host], [data-icon-hover]';   /* data-icon-hover: the older name, still used by brand/preview.html */
  function iconHost(t) {
    var h = t && t.closest ? t.closest(HOST) : null;
    if (!h || h.disabled || h.getAttribute('aria-disabled') === 'true') return null;
    return h;
  }
  /* the host's OWN icons: not those of a host nested inside it (a button in a row), at most four (one thing moves at a time) */
  function ownIcons(h) {
    return [].filter.call(h.querySelectorAll('.nq-i'), function (s) { return s.closest(HOST) === h && !s.closest('.nq-live'); }).slice(0, 4);
  }
  function still() { return hidden() || doc.documentElement.hasAttribute('data-paused'); }
  function oneShot(s, cls) {
    function busy() {   /* keyframe animations only: the outline/fill cross-fade is a transition and ends with no animationend */
      return s.getAnimations({ subtree: true }).some(function (a) {
        return a.animationName && a.playState !== 'finished' && a.playState !== 'idle' && a.effect && a.effect.getTiming().iterations !== Infinity;
      });
    }
    function end() {
      if (busy()) return;
      s.classList.remove(cls); s.removeEventListener('animationend', end); s.removeEventListener('animationcancel', end);
    }
    s.classList.add(cls);
    s.addEventListener('animationend', end); s.addEventListener('animationcancel', end);
    end();   /* nothing started (the icon is not drawn): the class must not stay */
  }
  function hover(h) {
    if (still()) return;
    ownIcons(h).forEach(function (s) {
      if (s.classList.contains('nq-hov') || s.classList.contains('nq-act')) return;   /* a motion in flight finishes first */
      oneShot(s, 'nq-hov');
    });
  }
  function play(h) {   /* a press is owed an answer at once: it takes over from a hover in flight and restarts a press in flight */
    if (still()) return;
    ownIcons(h).forEach(function (s) {
      s.classList.remove('nq-hov', 'nq-act'); s.getBoundingClientRect();   /* flush, so the same class restarts its animation */
      oneShot(s, 'nq-act');
    });
  }
  /* Only a pointer that MOVED onto a host is a hover. When the page changes under a still pointer (a tab switch puts a button there, a list scrolls), the
     browser also sends pointerover, at the coordinates of the last move: that must not play anything. A real crossing sends pointerover before its pointermove. */
  var px = -1, py = -1;
  doc.addEventListener('pointermove', function (e) { px = e.clientX; py = e.clientY; }, { capture: true, passive: true });
  doc.addEventListener('pointerover', function (e) {
    if (e.pointerType === 'touch' || (e.clientX === px && e.clientY === py)) return;
    var h = iconHost(e.target);
    if (!h || (e.relatedTarget && h.contains(e.relatedTarget))) return;   /* only on entering the host, from anywhere on it */
    hover(h);
  }, true);
  doc.addEventListener('focusin', function (e) {   /* keyboard focus is the keyboard's hover */
    var h = iconHost(e.target);
    if (h && h === e.target && h.matches(':focus-visible')) hover(h);
  }, true);
  doc.addEventListener('pointerdown', function (e) { var h = iconHost(e.target); if (h) play(h); }, true);
  doc.addEventListener('keydown', function (e) {
    if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
    var h = iconHost(e.target); if (h && h === e.target) play(h);
  }, true);

  /* ---------------- fields: shake on a new error, tick when it is fixed ---------------- */
  function shake(el) {
    var t = (el.closest && el.closest('.field__ctl')) || el;
    if (reduced() || hidden() || !shown(t)) return;
    t.classList.remove('is-shake'); void t.offsetWidth; t.classList.add('is-shake');
    t.addEventListener('animationend', function f(e) { if (e.target === t) { t.classList.remove('is-shake'); t.removeEventListener('animationend', f); } });
  }
  function tick(el) {
    var box = el.closest && el.closest('.field__ctl');
    if (!box || hidden() || !el.value || !shown(box)) return;
    var old = box.querySelector('.vtick'); if (old) old.remove();
    var s = doc.createElementNS(SVGNS, 'svg'), p = doc.createElementNS(SVGNS, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '3'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    p.setAttribute('d', 'M5 12.5l4.5 4.5L19 7'); s.appendChild(p);
    var v = doc.createElement('span'); v.className = 'vtick'; v.setAttribute('aria-hidden', 'true'); v.appendChild(s);
    box.appendChild(v);
    v.addEventListener('animationend', function () { v.remove(); }, { once: true });
  }
  new MutationObserver(function (recs) {
    recs.forEach(function (r) {
      var el = r.target, now = el.getAttribute('aria-invalid');
      if (now === 'true' && r.oldValue !== 'true') shake(el);
      else if (r.oldValue === 'true' && now !== 'true') tick(el);
    });
  }).observe(doc.documentElement, { subtree: true, attributes: true, attributeFilter: ['aria-invalid'], attributeOldValue: true });
  /* a committed edit (blur after typing) on a validated field that passes: a brief tick */
  doc.addEventListener('change', function (e) {
    var el = e.target;
    if (el && el.getAttribute && el.getAttribute('aria-invalid') === 'false' && el.matches('.input')) tick(el);
  }, true);

  /* ---------------- segmented control: sliding thumb ---------------- */
  function seg(el) {
    if (!el || el.__thumb) return;
    var th = doc.createElement('span'); th.className = 'seg__thumb'; th.setAttribute('aria-hidden', 'true');
    el.insertBefore(th, el.firstChild); el.classList.add('has-thumb'); el.__thumb = th;
    function place(animate) {
      var on = el.querySelector('[aria-checked="true"]');
      if (!on || !el.offsetWidth) return;
      var rtl = w.getComputedStyle(el).direction === 'rtl', c = el.getBoundingClientRect(), r = on.getBoundingClientRect();
      var x = (rtl ? c.right - r.right : r.left - c.left) - el.clientLeft;
      if (!animate) th.style.transition = 'none';
      th.style.setProperty('--seg-x', String(Math.round(x * 100) / 100));
      th.style.setProperty('--seg-w', String(Math.round(r.width * 100) / 100));
      if (!animate) { void th.offsetWidth; th.style.transition = ''; }
      placed = true;
    }
    /* a pick re-labels the control and bolds the chosen word, which can change the box by a pixel or two: that resize must not cut the slide
       short, so only the very first placement (and a hidden-to-shown one) snaps; later size changes glide like a pick. */
    var placed = false;
    new MutationObserver(function () { place(!hidden()); }).observe(el, { subtree: true, attributes: true, attributeFilter: ['aria-checked'] });
    if (w.ResizeObserver) new w.ResizeObserver(function () { place(placed && !hidden()); }).observe(el);
    place(false);
  }

  /* ---------------- avatar crossfade ---------------- */
  function crossfade(av, old) {
    if (!av || !old || old === av || !av.parentNode || hidden() || old.getAttribute('data-sig') === av.getAttribute('data-sig')) return;
    old.classList.add('avatar--old'); old.removeAttribute('id');
    old.style.left = av.offsetLeft + 'px'; old.style.top = av.offsetTop + 'px';
    av.parentNode.appendChild(old);
    old.addEventListener('animationend', function () { old.remove(); }, { once: true });
  }

  N.fx = { seg: seg, crossfade: crossfade, shake: shake, tick: tick, play: play, hover: hover };
})(window);
