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
  /* the opening: the wall and the eye are made from the crew below, so the names and rooms have one source */
  var crew = [].map.call(document.querySelectorAll('.crew li'), function (li) { var v = li.querySelector('video'); return { src: v.getAttribute('src'), poster: v.poster, name: li.querySelector('h3').textContent, job: li.querySelector('p').textContent }; });
  var look = $('.look'), lid = $('.lid'), wall = $('.wall'), who = $('.who'), at = 4, seenHero = true;
  var cells = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 4].map(function (n) { var c = document.createElement('i'); c.style.backgroundImage = 'url("' + crew[n].poster + '")'; wall.appendChild(c); return c; });
  ['ring', 'rim', 'see'].forEach(function (k) { var e = document.createElement('div'); e.className = k; lid.appendChild(e); });
  var see = document.createElement('video'); see.muted = true; see.loop = true; see.playsInline = true; see.setAttribute('playsinline', ''); lid.lastChild.appendChild(see); look.classList.add('on');
  function open(n) { at = n; var c = crew[n]; see.poster = c.poster; see.src = c.src; if (!still) play(see); who.firstChild.textContent = c.name; who.lastChild.textContent = c.job; cells.forEach(function (x, i) { x.classList.toggle('on', i === n); }); }
  open(at);
  if (!still) {
    new IntersectionObserver(function (es) { seenHero = es[0].isIntersecting; if (seenHero) play(see); else see.pause(); }).observe(look);
    setInterval(function () { if (!seenHero || document.hidden) return; lid.classList.add('shut'); setTimeout(function () { open((at + 5) % 14); setTimeout(function () { lid.classList.remove('shut'); }, 90); }, 140); }, 3600);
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
  /* the longer film, One night: a page of 24 MB, so it loads only when asked for and is let go on close */
  var n = $('.screen.long'), nf = n.querySelector('iframe');
  function night() { nf.src = nf.dataset.src; n.showModal(); }
  $('.night').addEventListener('click', night);
  n.querySelector('button').addEventListener('click', function () { n.close(); });
  n.addEventListener('click', function (e) { if (e.target === n) n.close(); });
  n.addEventListener('close', function () { nf.removeAttribute('src'); });
  addEventListener('message', function (e) {
    if (e.source !== nf.contentWindow || !e.data || !e.data.njqaDemo) return;
    if (e.data.close) n.close(); else nf.contentWindow.postMessage({ njqaDemo: 1, lang: document.documentElement.lang, glass: { '--sunken': '#05070F', '--overlay': '#10162A', '--text': '#E3E1DA', '--muted': '#B0B7CA', '--accent': '#D2A863', '--border': '#39435F', '--glass-edge': '#39435F', '--glass-shade': '#05070F' } }, '*');
  });
  if (location.hash === '#one-night') night();
})();

/* the header: it knows which part of the page is on screen, and when the opening has gone by */
(function () {
  const root = document.documentElement, links = [...document.querySelectorAll('.nav .sec')], parts = links.map((a) => document.querySelector(a.getAttribute('href')));
  let due = false;
  const look = () => { due = false; root.classList.toggle('past', scrollY > 60); let at = -1; parts.forEach((p, i) => { const r = p && p.getBoundingClientRect(); if (r && r.top < innerHeight * .45 && r.bottom > innerHeight * .25) at = i; }); links.forEach((a, i) => { if (i === at) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }); };
  addEventListener('scroll', () => { if (!due) { due = true; requestAnimationFrame(look); } }, { passive: true }); addEventListener('resize', look); look();
})();
