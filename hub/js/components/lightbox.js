/* Evidence lightbox: a modal <dialog> (focus trapped by the platform), Esc closes, ←/→ follow the reading direction.
   The full image loads only here and is released on close (ARCHITECTURE 11). */
(function (N) {
  'use strict';
  var h = N.dom.h;
  N.ui = N.ui || {};
  var dlg, img, vid, cap, count, items = [], at = 0;
  function isVid(it) { return /\.(webm|mp4)$/i.test((it && (it.path || it.url)) || ''); }   /* 2.0.6: screen recordings play here */

  function build() {
    img = h('img', { class: 'lb__img', alt: '', decoding: 'async' });
    vid = h('video', { class: 'lb__vid', attrs: { controls: '', preload: 'metadata', playsinline: '' } }); vid.hidden = true;
    cap = h('p', { class: 'lb__cap' });
    count = h('bdi', { dir: 'ltr', class: 'num lb__n' });
    var prev = h('button', { class: 'btn btn--ghost lb__prev', type: 'button', on: { click: function () { step(-1); } } },
      h('span', { data: { i18n: 'lb.prev' }, text: N.t('lb.prev') }));
    var next = h('button', { class: 'btn btn--ghost lb__next', type: 'button', on: { click: function () { step(1); } } },
      h('span', { data: { i18n: 'lb.next' }, text: N.t('lb.next') }));
    var close = h('button', { class: 'btn lb__close', type: 'button', on: { click: function () { dlg.close(); } } },
      N.dom.icon('x', 20), h('span', { data: { i18n: 'lb.close' }, text: N.t('lb.close') }));
    dlg = h('dialog', { class: 'lb', attrs: { 'aria-label': N.t('lb.title') } },
      h('div', { class: 'lb__bar' }, count, h('span', { class: 'lb__sp' }), prev, next, close),
      h('figure', { class: 'lb__fig' }, img, vid, cap));
    dlg.addEventListener('close', function () { img.onerror = null; img.removeAttribute('src'); vid.pause(); vid.removeAttribute('src'); vid.load(); items = []; });   /* no fallback after close */
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('keydown', function (e) {
      if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
        var fwd = e.code === 'ArrowRight';
        if (document.documentElement.dir === 'rtl') fwd = !fwd;   /* forward = reading direction */
        step(fwd ? 1 : -1); e.preventDefault(); e.stopPropagation();
      } else if (e.code === 'Space' && !vid.hidden && e.target !== vid) {   /* Space plays / pauses a clip */
        if (vid.paused) vid.play().catch(function () {}); else vid.pause();
        e.preventDefault();
      }
    });
    document.body.appendChild(dlg);
  }
  function show() {
    var it = items[at] || {};
    var v = isVid(it); vid.hidden = !v; img.hidden = v;
    cap.textContent = it.caption || '';
    count.textContent = (at + 1) + ' / ' + items.length;
    if (v) { img.onerror = null; img.removeAttribute('src'); vid.src = it.url || ''; vid.setAttribute('aria-label', it.caption || ''); return; }
    vid.pause(); vid.removeAttribute('src');
    /* the full picture can be absent (fixtures and shared copies keep thumbnails only): fall back to the thumbnail */
    img.onerror = it.thumb_url && it.url ? function () { img.onerror = null; img.src = it.thumb_url; } : null;
    img.src = it.url || it.thumb_url || '';
    img.alt = it.caption || '';
    cap.textContent = it.caption || '';
    count.textContent = (at + 1) + ' / ' + items.length;
  }
  function step(d) { if (!items.length) return; at = (at + d + items.length) % items.length; show(); }

  N.ui.lightbox = {
    open: function (list, i) {
      if (!dlg) build();
      items = (list || []).filter(function (e) { return e && (e.url || e.thumb_url); });
      if (!items.length) return;
      at = Math.max(0, Math.min(i || 0, items.length - 1));
      show();
      if (!dlg.open) dlg.showModal();
    },
    isOpen: function () { return !!(dlg && dlg.open); }
  };

  /* thumbs(evidenceList) : strip of lazy 160 px thumbnails, each captioned, each opens the lightbox. */
  N.ui.thumbs = function (list) {
    list = list || [];
    if (!list.length) return h('p', { class: 'nothing', data: { i18n: 'common.nothing' }, text: N.t('common.nothing') });
    return h('ul', { class: 'thumbs' }, list.map(function (e, i) {
      var clip = isVid(e), src = e.thumb_url || (clip ? '' : e.url);   /* a clip's thumbnail is its poster; never the .webm in an <img> */
      return h('li', { class: 'thumb' },
        h('button', { class: 'thumb__btn', type: 'button', attrs: { 'aria-label': N.t('lb.open') + ': ' + (e.caption || '') },
          on: { click: function () { N.ui.lightbox.open(list, i); } } },
          src ? h('img', { src: src, alt: '', loading: 'lazy', decoding: 'async', width: 160, height: 100, class: 'thumb__img' })
            : h('span', { class: 'thumb__missing', data: { i18n: 'ev.missing' }, text: N.t('ev.missing') }),
          clip ? h('span', { class: 'thumb__play', attrs: { 'aria-hidden': 'true' }, text: ':play:' }) : null),
        h('span', { class: 'thumb__cap' }, e.caption || N.fmt.basename(e.path)));
    }));
  };
})(window.NJQA);
