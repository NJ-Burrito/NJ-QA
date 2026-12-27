/* films play while they are on screen and start over when pointed at; the live demo loads when it comes near */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); }, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var films = [].slice.call(document.querySelectorAll('.cut, .crew video')), play = function (v) { var p = v.play(); if (p) p.catch(function () {}); };
  if (still) films.forEach(function (v) { v.removeAttribute('autoplay'); v.pause(); });
  else {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) play(e.target); else e.target.pause(); }); }, { threshold: .25 });
    films.forEach(function (v) { io.observe(v); });
    document.querySelectorAll('.crew li').forEach(function (li) { li.addEventListener('pointerenter', function () { var v = li.querySelector('video'); v.currentTime = 0; play(v); }); });
  }
  /* the app needs room: on a small screen it is drawn at its smallest good width and scaled to fit */
  var stage = $('.stage'), fr = stage.querySelector('iframe'), MIN = 1024;
  function fit() { var w = stage.clientWidth, h = stage.clientHeight, k = Math.min(1, w / MIN); if (w < 700) k = Math.min(1, w / 460); fr.style.width = w / k + 'px'; fr.style.height = h / k + 'px'; fr.style.transform = 'scale(' + k + ')'; }
  fit(); addEventListener('resize', fit);
  function load() { if (!fr.src) fr.src = fr.dataset.src + '&theme=' + (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'); }
  new IntersectionObserver(function (es, o) { if (es[0].isIntersecting) { o.disconnect(); load(); } }, { rootMargin: '300px' }).observe(stage);
  $('.skip').addEventListener('click', function () { stage.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' }); fr.contentWindow.postMessage({ njqa: 'seek', t: 86 }, '*'); });
  var d = $('.screen'), full = d.querySelector('video');
  $('.film').addEventListener('click', function () { d.showModal(); full.currentTime = 0; play(full); });
  d.querySelector('button').addEventListener('click', function () { d.close(); });
  d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
  d.addEventListener('close', function () { full.pause(); });
})();
