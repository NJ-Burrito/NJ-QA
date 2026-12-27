/* the live demo page: opens the hub's own demo, starts it, and opens it again when the visitor closes it */
(function () {
  'use strict';
  var N = window.NJQA, L = N.demo.live, auto = new URLSearchParams(location.search).get('start') !== '0';
  N.applyEarly();
  function at(t) { L.seek(t); if (L.state().paused) { var b = [].filter.call(document.querySelectorAll('button'), function (x) { return /^(Resume|متابعة)$/.test(x.textContent.trim()); })[0]; if (b) b.click(); } }
  function go() { L.open(); if (auto) requestAnimationFrame(function () { var b = document.querySelector('.lv-form__start, [data-act="start"]') || [].filter.call(document.querySelectorAll('button'), function (x) { return x.textContent.trim() === N.t('demolive.start') || /^(Start|ابدأ)$/.test(x.textContent.trim()); })[0]; if (b) { b.click(); setTimeout(function () { if (L.state().phase === 'run') at(innerWidth < 700 ? 86 : 13); }, 60); } }); }
  go();
  setInterval(function () { if (!L.isOpen()) { auto = false; go(); } }, 600);
  addEventListener('message', function (e) { if (e.source !== parent || !e.data) return; if (e.data.njqa === 'seek') at(e.data.t); });
  window.NJQA_DEMO = L;
})();
