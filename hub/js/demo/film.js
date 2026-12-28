/* Demo stage: a film, «One night» or «Note 07» (both put in hub/film/ by hub/dev/demo-night.mjs), plays in a frame over the hub, in the hub's language and colours.
   No bridge call, no store, no router. Hub toasts and sounds are held while a demo is open (core/motion.js and core/sound.js ask N.demo.isOpen()).
   N.demo.open('film' | 'note') · N.demo.close() · N.demo.isOpen() */
(function () {
  var N = window.NJQA, D = N.demo = N.demo || {}, root = null, back = null, id = 'film';
  var PAGE = { film: 'one-night', note: 'note-07' };
  var GLASS = ['--sunken', '--overlay', '--text', '--muted', '--accent', '--border', '--glass-edge', '--glass-shade'];
  function lang() { return N.i18n.lang === 'en' ? 'en' : 'ar'; }
  function look() { var c = getComputedStyle(document.documentElement), g = {}; GLASS.forEach(function (k) { g[k] = c.getPropertyValue(k).trim(); }); return { njqaDemo: 1, lang: lang(), glass: g }; }
  function tell() { if (root) { root.querySelector('iframe').contentWindow.postMessage(look(), '*'); root.querySelector('b').textContent = N.t('demo.' + id); root.querySelector('button').setAttribute('aria-label', N.t('demo.close')); } }
  function heard(e) { if (root && e.source === root.querySelector('iframe').contentWindow && e.data && e.data.njqaDemo) { if (e.data.close) D.close(); else tell(); } }
  function keys(e) { if (e.key === 'Escape') { e.preventDefault(); D.close(); } else if (e.key === 'Tab') { e.preventDefault(); (document.activeElement.tagName === 'IFRAME' ? root.querySelector('button') : root.querySelector('iframe')).focus(); } }
  D.isOpen = function () { return !!root || !!(D.live && D.live.isOpen && D.live.isOpen()); };
  /* toasts that arrived during a demo are shown when it closes */
  D.release = function () { var held = D.held || []; D.held = []; held.forEach(function (a) { N.toast.apply(null, a); }); };
  D.open = function (which) {
    if (root) return; id = PAGE[which] ? which : 'film'; back = document.activeElement;
    root = N.dom.h('div', { class: 'njd-stage', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': N.t('demo.' + id) } },
      N.dom.h('header', null, N.dom.h('b'), N.dom.h('button', { class: 'btn', attrs: { type: 'button' } }, ':close:')), N.dom.h('iframe', { attrs: { allow: 'autoplay; fullscreen' } }));
    var f = root.querySelector('iframe'); f.title = N.t('demo.' + id); f.onload = tell; f.src = 'film/' + PAGE[id] + '.html#hub-' + lang();
    root.querySelector('button').onclick = D.close; document.body.appendChild(root); tell(); root.querySelector('button').focus();
    addEventListener('message', heard); document.addEventListener('keydown', keys, true);
  };
  D.close = function () {
    if (!root) return; removeEventListener('message', heard); document.removeEventListener('keydown', keys, true);
    root.remove(); root = null; D.release(); if (back && back.isConnected) back.focus();
  };
  new MutationObserver(tell).observe(document.documentElement, { attributes: true, attributeFilter: ['data-lang', 'data-theme', 'lang'] });
})();
