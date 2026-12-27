/* Live work demo («عمل حيّ»): a full-screen stage that acts out one NJ-QA job in 85 s, then hands the Review to the person.
   Isolation (the old demo's rules): own state in this closure, no bridge call, no store write, no router, no localStorage, nothing submitted;
   hub toasts are held while it is open (core/motion.js asks N.demo.isOpen()) and shown on close.
   One clock: every picture of the run (windows, cursors, typing, rings, thumbnails, notes) is a pure function of the time t, so pause, 2x and seek are free.
   Phases: form (not timed) -> run (0..RUN s) -> review (not timed) -> end (3 s) -> closed.
   N.demo.live = { open(), close(), isOpen(), seek(s), state() } */
(function (N) {
  'use strict';
  var D = N.demo = N.demo || {}, LD = D.liveData, PG = D.livePages, h = N.dom.h;
  var RUN = 85, POP = 0.9, CLOSE = 1.1, FLY0 = 80, STAMP0 = 62, CW = 1440, CH = 800, WW = 576, WK = WW / PG.W;   /* WK: a window's page scale */
  var CHROME = 60;   /* the drawn browser bar and address row, in px */
  var st = null, root = null, lastFocus = null, mo = null, raf = 0, endTimer = 0, seqN = 0;
  var RM = false;

  function lang() { return N.i18n.lang === 'en' ? 'en' : 'ar'; }
  function t(k, p) { return N.t(k, p); }
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ramp(x, a, b) { return clamp((x - a) / (b - a)); }
  function easeOut(p) { return 1 - Math.pow(1 - p, 3); }
  function E(p) { return RM ? (p > 0 ? 1 : 0) : easeOut(p); }
  function fmt(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function pair(x) { return PG.tx(x, lang()); }
  function C(c) { return (window.NJQA_CHARACTERS || {})[c] || {}; }
  function who(c) { var x = C(c); return lang() === 'ar' ? x.ar : x.en; }
  /* cached writers: a frame only touches the DOM for what changed */
  function S(el, p, v) { var c = el.__s || (el.__s = {}); if (c[p] !== v) { c[p] = v; el.style[p] = v; } }
  function K(el, cls, on) { on = !!on; var c = el.__c || (el.__c = {}); if (c[cls] !== on) { c[cls] = on; el.classList.toggle(cls, on); } }
  function X(el, s) { if (el.__x !== s) { el.__x = s; el.textContent = s; } }
  function el(tag, cls, kids) { return h(tag, cls ? { class: cls } : null, kids); }

  /* ------------------------------------------------------------------ the cast and the windows */
  var CREW = ['director', 'leader', 'harvester', 'tester', 'scavenger', 'automator', 'judge'];
  var ARRIVE = { director: 0.5, leader: 3, harvester: 6, tester: 6.5, scavenger: 7, automator: 7.5, judge: 8 };
  var WINS = [
    { role: 'harvester', ag: 'harvester-h1', t0: 8, tc: 70, kinds: ['form'], inv: true },
    { role: 'tester', ag: 'tester-r1', t0: 15, tc: 73, kinds: ['form', 'confirm', 'summary', 'queue', 'paper'] },
    { role: 'scavenger', ag: 'scavenger-s1', t0: 30, tc: 76, kinds: ['form'] },
    { role: 'automator', ag: 'automator-sani', t0: 44, tc: 79, kinds: ['run'] }
  ];
  var COLOUR = { harvester: '#DDB8FF', tester: '#FFA23A', scavenger: '#7CA9F8', automator: '#F09A72' };   /* the halo table of nj-agent-halo (HALO-TABLE) */

  /* ---- the script of one window: [op, ...] steps run one after another from t0. Zero-length ops (pg, vis, hide, ring, shot) happen at the current time.
     go key dur · click · type key text dur · vis key [dur] · hide key · ring key [dur] · shot id key [dur] · prog key from to dur · w dur */
  function compile(t0, steps, kinds) {
    var tt = t0, pg = 0, ev = [], path = [], clicks = [], pages = [{ t: -1, i: 0 }], shots = [], acts = [], open = {}, lastKey = null;
    steps.forEach(function (s) {
      var op = s[0];
      if (op === 'pg') { pg = s[1]; pages.push({ t: tt, i: pg }); }
      else if (op === 'go') { var d = s[2] || 0.8; path.push({ t0: tt, t1: tt + d, key: s[1], pg: pg }); acts.push(tt); lastKey = s[1]; tt += d; }
      else if (op === 'click') { clicks.push(tt); acts.push(tt); ev.push({ k: 'foc', pg: pg, key: lastKey, t0: tt, t1: tt + 1.6 }); tt += 0.25; }
      else if (op === 'type') { ev.push({ k: 'type', pg: pg, key: s[1], text: s[2], t0: tt, t1: tt + s[3] }); acts.push(tt); tt += s[3]; }
      else if (op === 'vis') { var e = { k: 'vis', pg: pg, key: s[1], t0: tt, t1: s[2] ? tt + s[2] : Infinity }; ev.push(e); open[pg + ':' + s[1]] = e; }
      else if (op === 'hide') { var o = open[pg + ':' + s[1]]; if (o) o.t1 = tt; }
      else if (op === 'ring') ev.push({ k: 'ring', pg: pg, key: s[1], t0: tt, t1: tt + (s[2] || 1.4) });
      else if (op === 'shot') { ev.push({ k: 'ring', pg: pg, key: s[2], t0: tt, t1: tt + (s[3] || 1.4) }); shots.push({ id: s[1], t: tt, pg: pg, key: s[2], kind: kinds[pg] }); acts.push(tt); }
      else if (op === 'prog') ev.push({ k: 'prog', pg: pg, key: s[1], from: s[2], to: s[3], t0: tt, t1: tt + s[4] });
      else if (op === 'w') tt += s[1];
    });
    return { ev: ev, path: path, clicks: clicks, pages: pages, shots: shots, acts: acts, end: tt };
  }

  function scripts(fam, L) {
    var c = LD.fam[fam], f = c.form.f, tx = function (x) { return PG.tx(x, L); }, sel = f[2].sel, pick = tx(sel[1]), name = tx(f[1].v), sq = c.confirm;
    var fill = function (z) { return [['type', 'f1', f[0].v, z], ['type', 'f2', name, z], ['type', 'f3', pick, z], ['type', 'f4', f[3].v, z]]; };
    var scan = [['pg', 0], ['go', 'title', 0.9], ['w', 0.4]];
    f.forEach(function (x, i) { var k = 'f' + (i + 1); scan.push(['go', k, 0.7], ['vis', 'i' + (i + 1)], ['w', 0.95]); });
    scan.push(['go', 'inv', 0.8], ['w', 0.6], ['shot', 'H1', 'inv', 1.4], ['w', 1.8]);
    var tester = [['pg', 0], ['go', 'f1', 0.9], ['click'], ['type', 'f1', f[0].bad, 1.0], ['vis', 'f1e'], ['w', 0.7], ['shot', 'T1a', 'f1', 1.5], ['w', 1.6],
      ['click'], ['hide', 'f1e'], ['type', 'f1', f[0].v, 0.9], ['vis', 'f1k'], ['w', 0.3],
      ['go', 'f2', 0.8], ['click'], ['type', 'f2', name, 1.5], ['vis', 'f2k'], ['w', 0.3],
      ['go', 'f3', 0.8], ['click'], ['vis', 'f3list'], ['w', 0.6], ['go', 'f3o1', 0.7], ['vis', 'f3o1'], ['click'], ['type', 'f3', pick, 0.3], ['hide', 'f3list'], ['vis', 'f3k'], ['w', 0.3],
      ['go', 'f4', 0.7], ['click'], ['type', 'f4', f[3].v, 0.9], ['vis', 'f4k'], ['go', 'f5', 0.7], ['click'], ['type', 'f5', f[4].v, 0.9], ['vis', 'f5k'], ['w', 0.3],
      ['go', 'f6', 0.8], ['click'], ['vis', 'f6a'], ['vis', 'f6e'], ['w', 0.8], ['shot', 'T2a', 'f6a', 1.5], ['w', 1.6], ['hide', 'f6a'], ['hide', 'f6e'], ['click'], ['vis', 'f6b'], ['vis', 'f6k'], ['w', 0.6],
      ['go', 'send', 0.9], ['click'], ['w', 0.6],
      ['pg', 1], ['w', 0.4], ['go', 'c1', 0.8], ['click'], ['type', 'c1', '••••••', 0.8], ['go', 'c2', 0.6], ['click'], ['type', 'c2', '••••••••', 0.9], ['go', 'c3', 0.6], ['click'], ['type', 'c3', '••••', 0.6],
      ['go', 'go', 0.7], ['click'], ['vis', 'ok'], ['w', 1.3],
      ['pg', 2], ['w', 0.5], ['go', 'pay', 1.0], ['click'], ['vis', 'paid'], ['w', 0.7], ['shot', 'T3a', 'paid', 1.2], ['w', 1.4],
      ['pg', 3], ['type', 'st', tx(c.queue.pending), 0.001], ['w', 0.6], ['go', 'row1', 0.9], ['click'], ['w', 0.5], ['go', 'approve', 0.9], ['click'], ['type', 'st', tx(c.queue.approved), 0.3], ['vis', 'st'], ['w', 1.3],
      ['pg', 4], ['w', 0.5], ['go', 'cut', 1.0], ['w', 0.6], ['shot', 'T3b', 'cut', 1.6], ['w', 2.2]];
    var odd = [['pg', 0]].concat(fill(0.001), [['type', 'f5', f[4].v, 0.001], ['go', 'f1', 0.9], ['click'], ['type', 'f1', '-9;<>', 0.9], ['vis', 'f1e'], ['w', 1.1], ['hide', 'f1e'], ['click'], ['type', 'f1', f[0].v, 0.5],
      ['go', 'f5', 0.8], ['click'], ['type', 'f5', f[4].bad, 1.0], ['vis', 'f5k'], ['w', 0.8], ['go', 'send', 0.8], ['click'], ['w', 0.7], ['shot', 'N1', 'f5', 1.6], ['w', 2.0]]);
    var steps = c.run.steps, script = [['pg', 0], ['w', 0.4]];
    steps.forEach(function (s, i) { script.push(['go', 's' + (i + 1), 0.5], ['vis', 's' + (i + 1) + 'k'], ['prog', 'bar', i / steps.length, (i + 1) / steps.length, 0.9], ['w', 1.05]); });
    script.push(['vis', 'sum'], ['w', 0.4], ['shot', 'A1', 'sum', 1.4], ['w', 1.2]);
    void sq;
    return [scan, tester, odd, script];
  }

  /* ------------------------------------------------------------------ the notes and the captions (words from i18n) */
  function tickets() { return LD.tickets(st.fam); }

  /* ------------------------------------------------------------------ faces: the hub's own, still unless a window is the one acting */
  function face(c, size, state, key) {
    var b = N.ui.face(c, size, state, { still: true, key: 'lv:' + key }); b.tabIndex = -1; b.removeAttribute('aria-label'); b.setAttribute('aria-hidden', 'true'); b.__s = state; return b;
  }
  function setFace(b, state, moving) {
    var svg = b.querySelector('svg'), tag = state + (moving ? '+' : ''); if (!svg || b.__f === tag) return; b.__f = tag;
    if (window.NJQA_FACES) window.NJQA_FACES.register(svg, { state: state, key: svg.__nf && svg.__nf.key, still: RM || !moving }); else svg.setAttribute('data-state', state);
  }

  /* ------------------------------------------------------------------ the run view */
  function arrow(c) {
    return '<svg class="lv-cur__a" viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M4 2l15 9-6.5 1.6L9 19z" fill="' + c + '" stroke="#05030A" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  }
  function eye(c) {
    return "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cpath d='M6 32A30.03 30.03 0 0 1 58 32A30.03 30.03 0 0 1 6 32Z' fill='none' stroke='%23ECEAE3' stroke-width='4.6' stroke-linejoin='round'/%3E%3Ccircle cx='32' cy='32' r='11' fill='none' stroke='%23" + c.slice(1) + "' stroke-width='4'/%3E%3Cpolygon points='36.25,33.76 33.76,36.25 30.24,36.25 27.75,33.76 27.75,30.24 30.24,27.75 33.76,27.75 36.25,30.24' fill='%23ECEAE3'/%3E%3C/svg%3E\")";
  }
  function mkWin(w, i, L, fam) {
    var col = COLOUR[w.role];
    w.i = i; w.pages = w.kinds.map(function (k) { var p = PG.build(k, fam, L, { inv: w.inv && k === 'form' }); p.style.transform = 'scale(' + WK + ')'; return p; });
    w.halo = h('div', { class: 'lv-halo', style: { '--c': col, '--eye': eye(col) } },
      el('i', 'lv-halo__rim'), h('div', { class: 'lv-halo__tab', dir: 'ltr' }, el('i', 'lv-halo__eye'), w.hf = face(w.role, 36, 'rest', 'h' + w.role), h('b', { class: 'lv-halo__type', text: w.role === 'automator' ? 'AUTOMATOR:' : w.role.toUpperCase() + ':' }), h('span', { class: 'lv-halo__who', text: w.ag })));
    w.cur = h('div', { class: 'lv-cur', style: { '--c': col } }, el('i', 'lv-cur__r')); w.cur.insertAdjacentHTML('beforeend', arrow(col));
    w.flash = el('div', 'lv-flash');
    w.el = h('div', { class: 'lv-win', data: { 'lv-win': w.role }, attrs: { 'aria-hidden': 'true' }, style: { '--c': col } },
      h('div', { class: 'lv-win__bar' }, el('span', 'lv-win__dots', [el('i'), el('i'), el('i')]), w.tab = el('span', 'lv-win__tab')),
      h('div', { class: 'lv-win__addr', dir: 'ltr' }, w.url = el('span', 'lv-win__url')),
      h('div', { class: 'lv-win__pg' }, w.pages, w.halo, w.flash, w.cur));
    return w.el;
  }
  function thumbHost(sh) {   /* the picture of a shot at the moment it was taken: the same page function, applied at that time, ring on the key */
    var w = st.run.wins[sh.wi], pg = PG.build(sh.kind, st.fam, lang(), { inv: w.inv && sh.kind === 'form' }), evs = w.ev.filter(function (e) { return e.pg === sh.pg; });
    pg.classList.add('is-cur'); PG.apply(pg, evs, sh.t + 0.05);
    return h('div', { class: 'lv-pic lv-still' }, pg);
  }
  function mkJob(R) {
    var j = st.job, T = N.ui.workTypes, pill = h('span', { class: 'pill st-running' }, ':dot: ', R.stateW = el('span', 'lv-statew'));
    var chips = [0, 1, 2].map(function (i) { return h('span', { class: 'chip lv-route lv-v', data: { r: i } }, h('bdi', { dir: 'ltr', class: 'code', text: 'R' + (i + 1) + ' · ' + tickets()[i].id })); });
    R.routes = chips;
    R.crew = {}; var faces = CREW.map(function (c) {
      var chip = h('span', { class: 'lv-crew__i lv-v', data: { who: c }, style: { '--ag': 'var(--ag-' + c + ')' } }, face(c, 28, 'idle', 'c' + c)); R.crew[c] = chip; return chip;
    });
    R.items = N.ui.gauge({ label: t('work.items'), value: 0, total: 3, text: '0 / 3' });
    return h('article', { class: 'work card lv-job', data: { state: 'running' }, attrs: { 'aria-label': j.name } },
      h('div', { class: 'work__r work__state' }, pill, h('span', { class: 'work__type' }, T.emoji[j.type] + ' ' + T.word(j.type)), h('span', { class: 'work__stage lv-stage' }, R.stageW = el('span', 'lv-stagew'))),
      h('h3', { class: 'work__r work__name' }, h('span', { class: 'work__open' }, j.proj ? h('span', { class: 'work__proj', dir: 'auto', text: j.proj + ' ›' }) : null, h('span', { class: 'work__title', dir: 'auto', text: j.name }))),
      h('div', { class: 'work__r lv-crew', attrs: { role: 'group', 'aria-label': t('work.crew.label') } }, faces),
      h('div', { class: 'work__r lv-routes' }, chips),
      h('div', { class: 'work__r work__items' }, R.items));
  }
  function buildRun() {
    var L = lang(), fam = st.fam, R = st.run = { wins: [], slots: [], notes: [], caps: [] }, sc = scripts(fam, L), tk = tickets();
    R.cv = h('div', { class: 'lv-cv', dir: L === 'ar' ? 'rtl' : 'ltr' });
    R.wrap = h('div', { class: 'lv-wins' });
    WINS.forEach(function (w0, i) {
      var w = R.wins[i] = { role: w0.role, ag: w0.ag, t0: w0.t0, tc: w0.tc, kinds: w0.kinds, inv: w0.inv }, c = compile(w0.t0 + POP + 0.2, sc[i], w0.kinds);
      w.ev = c.ev; w.path = c.path; w.clicks = c.clicks; w.pgs = c.pages; w.acts = c.acts; w.end = c.end; w.shots = c.shots;
      R.wrap.appendChild(mkWin(w, i, L, fam));
      w.evBy = w.pages.map(function (p, k) { return w.ev.filter(function (e) { return e.pg === k; }); });
      w.pages.forEach(function (p, k) { p.classList.add('lv-pg--abs'); });
    });
    var all = []; R.wins.forEach(function (w, wi) { w.shots.forEach(function (s) { s.wi = wi; s.role = w.role; all.push(s); }); });
    all.sort(function (a, b) { return a.t - b.t; }); R.shots = all;
    /* the words of each picture, and the ticket it proves */
    var tid = { T1a: 0, T2a: 1, T3b: 2, N1: 3 };
    all.forEach(function (s, i) {
      s.i = i; s.tk = tid[s.id] != null ? tk[tid[s.id]] : null; s.stampT = STAMP0 + 0.95 * i;
      s.cap = s.id === 'H1' ? t('dl.n.read', { n: LD.fam[fam].form.f.length }) : s.id === 'T3a' ? t('dl.n.paid') : s.id === 'A1' ? t('dl.n.script') : t(s.id === 'N1' ? 'dl.n.new' : s.id === 'T3b' ? 'dl.n.notfixed' : 'dl.n.fixed', { t: pair(s.tk.t) });
    });
    R.side = h('aside', { class: 'lv-side' });
    R.side.appendChild(mkJob(R));
    R.evh = h('h4', { class: 'lv-sec__h' }, N.dom.icon('evidence', 18), ' ', h('span', { text: t('dl.ev') }), ' ', R.evn = h('bdi', { dir: 'ltr', class: 'num muted', text: '0 / ' + all.length }));
    R.evg = h('div', { class: 'lv-ev' }, all.map(function (s) {
      s.base = thumbHost(s); var inner = h('div', { class: 'lv-slot__in' }, s.base.cloneNode(true), s.seal = h('i', { class: 'lv-seal2', attrs: { 'aria-hidden': 'true' } }, N.dom.icon('done', 14)));
      s.in = inner; s.slot = h('div', { class: 'lv-slot' }, inner); R.slots.push(s.slot);
      return h('figure', { class: 'lv-fig' }, s.slot, h('figcaption', { class: 'lv-fig__c' }, h('bdi', { dir: 'ltr', class: 'num', text: fmt(s.t) })));
    }));
    R.side.appendChild(h('section', { class: 'lv-panel' }, R.evh, R.evg));
    /* notes: the plan, then one line per picture */
    var notes = [{ t: 2.5, c: 'director', s: t('dl.n.plan', { n: 3 }) }, { t: 5.2, c: 'leader', s: t('dl.n.routes') }];
    all.forEach(function (s) { notes.push({ t: s.t + 1.2, c: s.role, s: s.cap }); });
    notes.sort(function (a, b) { return a.t - b.t; });
    R.nl = h('ol', { class: 'lv-notes' }, notes.map(function (n) {
      n.el = h('li', { class: 'lv-note', style: { '--c': 'var(--ag-' + n.c + ')', '--ci': 'var(--ag-' + n.c + '-ink)' } }, h('b', { class: 'lv-note__w', text: who(n.c) }), h('span', { text: n.s }), h('bdi', { dir: 'ltr', class: 'num muted lv-note__t', text: fmt(n.t) }));
      return n.el;
    })); R.notes = notes;
    R.side.appendChild(h('section', { class: 'lv-panel lv-panel--notes' }, h('h4', { class: 'lv-sec__h' }, N.dom.icon('note', 18), ' ', h('span', { text: t('dl.notes') })), h('div', { class: 'lv-notes__clip' }, R.nl)));
    /* the caption under the windows: who does what now */
    var caps = [[0, 'director', 'plan'], [3, 'leader', 'split'], [6, 'leader', 'crew'], [8, 'harvester', 'read'], [15, 'tester', 'form'], [30, 'scavenger', 'odd'], [44, 'automator', 'script'], [STAMP0, 'judge', 'judge'], [70, 'leader', 'close']];
    var tw = R.wins[1]; ['sign', 'pay', 'desk', 'out'].forEach(function (k, i) { caps.push([tw.pgs[i + 2].t, 'tester', k]); });
    R.caps = caps.sort(function (a, b) { return a[0] - b[0]; });
    R.cap = h('div', { class: 'lv-cap', attrs: { 'aria-live': 'off' } }, R.capW = h('b', { class: 'cname' }), R.capT = el('span'));
    R.main = h('div', { class: 'lv-main' }, R.wrap, R.cap);
    R.cv.appendChild(R.main); R.cv.appendChild(R.side);
    R.fit = h('div', { class: 'lv-fit' }, R.cv);
    /* the sounds of the run: soft, the crew's own clips, only on a forward step */
    R.cues = [[0.5, 'director', 'click'], [3, 'leader', 'click']];
    R.wins.forEach(function (w) { R.cues.push([w.t0, w.role, 'working'], [w.end, w.role, 'done']); });
    R.shots.forEach(function (s) { R.cues.push([s.t, s.role, 'click']); R.cues.push([s.stampT, 'judge', 'click']); });
    R.cues.sort(function (a, b) { return a[0] - b[0]; });
    return R.fit;
  }

  function winActive(w, t0) {   /* the window that acted last, while it is still busy */
    var a = -1, i; for (i = 0; i < w.acts.length; i++) if (w.acts[i] <= t0) a = w.acts[i]; else break;
    if (a < 0 || t0 - a >= 2.2 || t0 >= w.tc) return -1;
    /* a window taking a picture comes first, then the one that carries the request on, so the key moments are never covered */
    var shot = w.shots.some(function (s) { return t0 > s.t - 1 && t0 < s.t + 1.6; }), on = w.pgs.filter(function (p) { return p.t <= t0; }).pop();
    return a + (shot ? 20 : on && on.i > 0 ? 6 : 0);
  }
  function fstate(c, t0) {
    var w = st.run.wins.filter(function (x) { return x.role === c; })[0];
    if (c === 'director') return t0 < 3 ? 'working' : t0 < 8 ? 'waiting' : t0 < RUN ? 'rest' : 'done';
    if (c === 'leader') return t0 < 3 ? 'rest' : t0 < 8 ? 'working' : t0 < 70 ? 'waiting' : t0 < RUN ? 'done' : 'done';
    if (c === 'judge') return t0 < STAMP0 ? 'idle' : t0 < STAMP0 + 7 ? 'working' : 'done';
    return t0 < w.t0 ? 'idle' : t0 < w.end ? 'working' : 'done';
  }
  function off(n, top) { var x = 0, y = 0; while (n && n !== top) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; } return { x: x, y: y }; }

  function draw(t0) {
    var R = st.run, i, w, k = st.k, act = -1, ai = -1;
    if (!R) return;
    X(st.clock, fmt(t0) + ' / ' + fmt(RUN)); S(st.bar, 'transform', 'scaleX(' + clamp(t0 / RUN).toFixed(4) + ')');
    for (i = 0; i < R.wins.length; i++) { var a = winActive(R.wins[i], t0); if (a > act) { act = a; ai = i; } }
    /* windows */
    R.wins.forEach(function (w, wi) {
      var pop = E(ramp(t0, w.t0, w.t0 + POP)), cl = E(ramp(t0, w.tc, w.tc + CLOSE)), a = pop * (1 - cl), on = t0 >= w.t0 && t0 < w.tc + CLOSE, isA = wi === ai;
      S(w.el, 'visibility', on ? 'visible' : 'hidden'); S(w.el, 'opacity', a.toFixed(3));
      S(w.el, 'transform', 'translateY(' + (RM ? 0 : ((1 - a) * 28).toFixed(1)) + 'px) scale(' + ((RM ? 1 : 0.6 + 0.4 * a) * (isA ? 1.035 : 1)).toFixed(4) + ')');
      S(w.el, 'zIndex', isA ? 20 : 2 + wi); K(w.el, 'is-active', isA);
      var pi = 0, pgs = w.pgs; for (var q = 0; q < pgs.length; q++) if (pgs[q].t <= t0) pi = pgs[q].i;
      w.pages.forEach(function (p, pk) { K(p, 'is-cur', pk === pi); });
      var site = PG.site(st.fam, w.kinds[pi]); X(w.tab, pair(site[0])); X(w.url, site[1]);
      PG.apply(w.pages[pi], w.evBy[pi], t0);
      var P = w.path, s = null, sj = -1; for (q = 0; q < P.length; q++) if (P[q].t0 <= t0) sj = q; else break;
      var pos = { x: PG.W - 70, y: PG.H - 50 };
      if (sj >= 0) {
        s = P[sj]; var to = s.pos || (s.pos = PG.pos(w.pages[s.pg], s.key)), from = sj > 0 && P[sj - 1].pg === s.pg ? (P[sj - 1].pos || (P[sj - 1].pos = PG.pos(w.pages[s.pg], P[sj - 1].key))) : pos, u = RM ? (t0 >= s.t0 ? 1 : 0) : E(ramp(t0, s.t0, s.t1));
        pos = { x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u };
      }
      S(w.cur, 'transform', 'translate(' + (pos.x * WK).toFixed(1) + 'px,' + (pos.y * WK).toFixed(1) + 'px)');
      S(w.cur, 'opacity', t0 >= w.t0 + POP && t0 < w.tc ? '1' : '0');
      var ck = -1; for (q = 0; q < w.clicks.length; q++) if (w.clicks[q] <= t0) ck = w.clicks[q];
      var ru = ck >= 0 ? clamp((t0 - ck) / 0.45) : 1; w.cur.firstChild.style.opacity = ru < 1 ? ((1 - ru) * 0.7).toFixed(2) : '0'; w.cur.firstChild.style.transform = 'scale(' + (0.4 + ru * 1.3).toFixed(2) + ')';
      var fl = 0; w.shots.forEach(function (sh) { if (t0 >= sh.t && t0 < sh.t + 0.3) fl = (1 - (t0 - sh.t) / 0.3) * 0.75; }); S(w.flash, 'opacity', fl.toFixed(2));
      setFace(w.hf, fstate(w.role, t0), isA && !RM);
    });
    var stg = t0 < 8 ? 'dl.st.plan' : t0 < STAMP0 ? 'dl.st.test' : t0 < 70 ? 'dl.st.judge' : t0 < RUN ? 'dl.st.close' : 'dl.st.wait'; X(R.stageW, t(stg)); X(R.stateW, t(t0 < RUN ? 'work.st.running' : 'work.st.needs'));
    R.routes.forEach(function (r, ri) { K(r, 'on', t0 >= 4.2 + 0.6 * ri); });
    CREW.forEach(function (c) { K(R.crew[c], 'on', t0 >= ARRIVE[c]); var f = R.crew[c].firstChild; if (f) setFace(f, fstate(c, t0), false); });
    var dn = 0; R.shots.forEach(function (s) { if (s.tk && s.tk.verdict !== 'new' && t0 >= s.t + 0.5) dn++; });
    if (R.items.__n !== dn) { R.items.__n = dn; N.ui.gauge.set(R.items, { value: dn, total: 3, text: dn + ' / 3', label: t('work.items') }); }
    var cp = R.caps[0]; R.caps.forEach(function (c) { if (c[0] <= t0) cp = c; });
    X(R.capW, who(cp[1])); R.capW.style.setProperty('--agc', 'var(--ag-' + cp[1] + '-ink)'); X(R.capT, t('dl.c.' + cp[2]));
    /* the evidence: a thumbnail flies from its window into the strip, Adil stamps it, at the end it flies on into the Review */
    var cvr = R.cv, landed = 0, flown = 0;
    R.shots.forEach(function (s, si) {
      var w = R.wins[s.wi], p = E(ramp(t0, s.t + 0.25, s.t + 1.25)), q = E(ramp(t0, FLY0 + 0.15 * si, FLY0 + 0.15 * si + 2.4)), vis = t0 >= s.t + 0.25 && q < 1;
      if (p >= 1) landed++; if (q >= 1) flown++;
      S(s.in, 'visibility', vis ? 'visible' : 'hidden'); if (!vis) S(s.in, 'opacity', '0');
      if (vis) {
        var so = off(s.slot, cvr), wo = off(w.el, cvr), sx = s.slot.offsetWidth, sy = s.slot.offsetHeight;
        var fx = wo.x + WW / 2 - (so.x + sx / 2), fy = wo.y + CHROME + PG.H * WK / 2 - (so.y + sy / 2), tg = st.rvTarget || { x: 0, y: 0 };
        var ox = tg.x - (so.x + sx / 2), oy = tg.y - (so.y + sy / 2);
        var sc = (1 + (WW * 0.55 / sx - 1) * (1 - p)) * (1 - 0.75 * q);
        S(s.in, 'transform', 'translate(' + (fx * (1 - p) + ox * q).toFixed(1) + 'px,' + (fy * (1 - p) + oy * q).toFixed(1) + 'px) scale(' + sc.toFixed(3) + ')');
        S(s.in, 'opacity', (clamp((t0 - s.t - 0.25) / 0.2) * (1 - q * q)).toFixed(3)); S(s.in, 'zIndex', p < 1 || q > 0 ? 30 : 1);
      }
      K(s.slot, 'is-full', t0 >= s.t + 0.25 && q < 0.5); K(s.slot, 'is-gone', q >= 0.5); K(s.in, 'is-stamped', t0 >= s.stampT);
      S(s.seal, 'opacity', t0 >= s.stampT ? '1' : '0'); S(s.seal, 'transform', 'scale(' + (RM ? 1 : 1 + 0.9 * (1 - E(ramp(t0, s.stampT, s.stampT + 0.35)))).toFixed(2) + ')');
    });
    X(R.evn, landed + ' / ' + R.shots.length); X(st.rvN, flown ? String(flown) : '');
    var seen = 0; R.notes.forEach(function (n) { if (t0 >= n.t) seen++; });
    var room = R.nl.parentNode.clientHeight, need = seen ? R.notes[seen - 1].el.offsetTop + R.notes[seen - 1].el.offsetHeight - room : 0, so = 0;   /* the newest note stays in view, the top one is cut between two notes */
    if (need > 0) for (var ni = 0; ni < R.notes.length; ni++) if (R.notes[ni].el.offsetTop >= need) { so = R.notes[ni].el.offsetTop; break; }
    S(R.nl, 'transform', 'translateY(-' + so + 'px)');
    R.notes.forEach(function (n) { var p = E(ramp(t0, n.t, n.t + 0.45)), o = 1 - ramp(t0, FLY0, FLY0 + 2) * 0.55; S(n.el, 'opacity', (p * o).toFixed(3)); S(n.el, 'transform', 'translateY(' + (RM ? 0 : ((1 - p) * 10).toFixed(1)) + 'px)'); });
    st.drawn = t0;
  }

  /* ------------------------------------------------------------------ sound: the crew's own clips, quiet, on a forward step only */
  var lastSnd = 0;
  function sound(prev, now) {
    var R = st.run; if (!R || st.paused || now <= prev || now - prev > 0.5 || !N.sound || !N.sound.get) return;
    R.cues.forEach(function (c) {
      if (c[0] <= prev || c[0] > now) return;
      var s = N.sound.get(), at = Date.now(); if (!s.on || (N.sound.crewBlocked && N.sound.crewBlocked(c[1])) || at - lastSnd < 400) return; lastSnd = at;
      try { var a = new Audio('../brand/sounds/crew/' + c[1] + '/' + c[2] + '.ogg'); a.volume = Math.min(0.35, s.volume / 100 * 0.4); var pr = a.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) { /* no sound is fine */ }
    });
  }

  /* ------------------------------------------------------------------ the clock */
  function now() { return performance.now(); }
  function cur() { return st.paused ? st.base.t : Math.min(RUN, st.base.t + (now() - st.base.at) / 1000 * st.speed); }
  function rebase(tt) { st.base = { t: tt, at: now() }; }
  function tick() {
    raf = 0; if (!st || st.phase !== 'run') return;
    var tt = cur(), prev = st.drawn == null ? tt : st.drawn;
    draw(tt); sound(prev, tt);
    if (tt >= RUN) { toReview(); return; }
    raf = requestAnimationFrame(tick);
  }
  function loop() { if (!raf && st && st.phase === 'run') raf = requestAnimationFrame(tick); }
  function setPaused(p) {
    if (!st || st.phase !== 'run' || st.paused === p) return;
    if (p) rebase(cur()); else rebase(st.base.t);
    st.paused = p; syncBtns(); if (!p) loop();
  }
  function setSpeed(x) { if (!st) return; if (st.phase === 'run') rebase(cur()); st.speed = x; syncBtns(); }
  function syncBtns() {
    if (!st) return;
    var run = st.phase === 'run';
    st.bPause.hidden = !run; st.bSpeed.hidden = !run; st.clockBox.hidden = !run; st.rvChip.hidden = !run;
    N.dom.clear(st.bPause); st.bPause.appendChild(N.dom.icon(st.paused ? 'play' : 'pause', 20)); st.bPause.appendChild(h('span', { text: t(st.paused ? 'dl.resume' : 'dl.pause') }));
    st.bSpeed.setAttribute('aria-pressed', st.speed === 2 ? 'true' : 'false'); st.bSpeed.textContent = '2x';
    st.bSpeed.setAttribute('aria-label', t('dl.speed'));
  }

  /* a picture is the page at its logical size, scaled to the box it sits in */
  function fitPics(box) { [].forEach.call(box.querySelectorAll('.lv-pic'), function (p) { var w = p.parentNode.clientWidth; if (w) p.style.setProperty('--s', (w / PG.W).toFixed(4)); }); }

  /* ------------------------------------------------------------------ fit: the run is drawn on one fixed canvas, scaled to the window */
  function fit() {
    if (!st || !st.run) return;
    var f = st.run.fit, w = f.clientWidth, hh = f.clientHeight; if (!w || !hh) return;
    var k = Math.min(w / CW, hh / CH); st.k = k; if (!st.run.fitted) { st.run.fitted = 1; fitPics(st.run.cv); }
    S(st.run.cv, 'transform', 'translate(' + ((w - CW * k) / 2).toFixed(1) + 'px,' + ((hh - CH * k) / 2).toFixed(1) + 'px) scale(' + k.toFixed(4) + ')');
    var r = st.rvChip.getBoundingClientRect(), c = st.run.cv.getBoundingClientRect();
    st.rvTarget = { x: (r.left + r.width / 2 - c.left) / k, y: (r.top + r.height / 2 - c.top) / k };
  }

  /* ------------------------------------------------------------------ the start form: a copy of «Start another work» */
  var FORM = {
    web: { loc: 'url', plats: ['web'], on: ['web'] }, saas: { loc: 'url', plats: ['web'], on: ['web'] }, mobile: { loc: 'free', plats: ['android', 'ios'], on: ['android'] },
    desktop: { loc: 'path', plats: ['windows', 'macos', 'linux'], on: ['windows'] }, cli: { loc: 'path', plats: ['windows', 'macos', 'linux'], on: ['windows'] },
    skill: { loc: 'path', plats: [], on: [] }, library: { loc: 'path', plats: [], on: [] }, document: { loc: 'path', plats: [], on: [] }, media: { loc: 'free', plats: [], on: [] },
    idea: { loc: 'free', plats: [], on: [] }, other: { loc: 'free', plats: ['web', 'windows', 'macos', 'linux', 'android', 'ios'], on: [] }
  };
  function defaults(type) { var c = LD.fam[LD.famOf(type)], u = FORM[type].loc === 'url'; return { proj: pair(c.proj), name: pair(c.work), loc: u || FORM[type].loc === 'path' ? c.loc : pair(c.work) }; }
  function viewForm() {
    var T = N.ui.workTypes, P = N.ui.workPlats, f = st.form, cur = f.type, touched = f.touched, ui = {};   /* the demo keeps its own form state; its arrow-key handling below mirrors work-card.js (types) */
    var types = h('div', { class: 'work-form__types', attrs: { role: 'radiogroup', 'aria-label': t('work.new.type') } }, T.order.map(function (x) {
      return h('button', { type: 'button', class: 'work-form__type', data: { type: x }, attrs: { role: 'radio', 'aria-checked': x === cur ? 'true' : 'false' }, on: { click: function () { setType(x); } } },
        h('span', { class: 'work-form__type-e', attrs: { 'aria-hidden': 'true' }, text: T.emoji[x] }), h('span', { text: T.word(x) }));
    }));
    function hint(x) { return h('span', { class: 'work-form__hint muted', dir: 'auto', text: x }); }
    var typeHint = hint(''), nameHint = hint(t('work.new.name.hint')), locHint = hint(''), locLbl = el('span', 'field__label');
    var proj = h('input', { class: 'input', type: 'text', attrs: { maxlength: '60', dir: 'auto', 'aria-label': t('work.new.project'), autocomplete: 'off' } });
    var name = h('input', { class: 'input', type: 'text', attrs: { maxlength: '120', dir: 'auto', 'aria-label': t('work.new.name'), autocomplete: 'off', 'aria-required': 'true' } });
    var loc = h('input', { class: 'input', type: 'text', attrs: { maxlength: '500', dir: 'ltr', autocomplete: 'off', spellcheck: 'false' } });
    var plats = h('div', { class: 'work-form__plats', attrs: { role: 'group', 'aria-label': t('work.new.platforms') } }, P.order.map(function (x) {
      return h('label', { class: 'work-form__plat', data: { plat: x } }, h('input', { type: 'checkbox', value: x }), h('span', null, h('span', { attrs: { 'aria-hidden': 'true' } }, P.emoji[x] + ' '), P.word(x)));
    }));
    var platsF = h('div', { class: 'work-form__f' }, h('span', { class: 'field__label', text: t('work.new.platforms') }), plats), sum = h('p', { class: 'work-form__sum', dir: 'auto', attrs: { 'aria-live': 'polite' } });
    ui = { proj: proj, name: name, loc: loc };
    function fillSum() { sum.textContent = t('dl.f.sum', { project: proj.value.trim() || name.value.trim() || '…', name: name.value.trim() || '…', type: T.emoji[cur] + ' ' + T.word(cur) }); N.dom.setText(sum, sum.textContent); }
    function setType(x, keep) {
      cur = f.type = x; var m = FORM[x], d = defaults(x);
      [].forEach.call(types.children, function (b) { b.setAttribute('aria-checked', b.dataset.type === x ? 'true' : 'false'); b.tabIndex = b.dataset.type === x ? 0 : -1; });
      typeHint.textContent = t('work.new.t.' + x);
      ['proj', 'name', 'loc'].forEach(function (k) { if (!touched[k]) { f[k] = d[k]; ui[k].value = d[k]; } else ui[k].value = f[k]; });
      locLbl.textContent = t('work.new.loc.' + x); loc.setAttribute('aria-label', locLbl.textContent); locHint.textContent = t('work.new.loc.hint.' + x); loc.placeholder = t('work.new.loc.ex.' + x);
      [].forEach.call(plats.children, function (l) { var p = l.dataset.plat, ok = m.plats.indexOf(p) >= 0; l.hidden = !ok; l.querySelector('input').checked = ok && (keep && f.plats ? f.plats.indexOf(p) >= 0 : m.on.indexOf(p) >= 0); });
      platsF.hidden = !m.plats.length; fillSum();
    }
    ['proj', 'name', 'loc'].forEach(function (k) { ui[k].addEventListener('input', function () { touched[k] = true; f[k] = ui[k].value; ui[k].removeAttribute('aria-invalid'); fillSum(); }); });
    types.addEventListener('keydown', function (e) {
      var i = T.order.indexOf(cur), d = { ArrowRight: -1, ArrowLeft: 1, ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d === undefined) return;
      if (lang() === 'en' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) d = -d;
      e.preventDefault(); setType(T.order[(i + d + T.order.length) % T.order.length]); types.querySelector('[aria-checked="true"]').focus();
    });
    function go() {
      if (!name.value.trim()) { name.setAttribute('aria-invalid', 'true'); name.focus(); return; }
      if (FORM[cur].loc === 'url' && loc.value.trim() && !/^https?:\/\/\S+$/i.test(loc.value.trim())) { loc.setAttribute('aria-invalid', 'true'); loc.focus(); return; }
      f.plats = [].slice.call(plats.querySelectorAll('label:not([hidden]) input:checked')).map(function (i) { return i.value; }); f.proj = proj.value.trim(); f.name = name.value.trim(); f.loc = loc.value.trim();
      start();
    }
    [name, loc, proj].forEach(function (i) { i.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } }); });
    function step(n, lbl, ctl, extra) { return h('div', { class: 'work-form__f' }, h('span', { class: 'field__label' }, h('span', { class: 'work-form__n num', attrs: { 'aria-hidden': 'true' }, text: n }), lbl), ctl, extra || null); }
    var body = h('div', { class: 'tsheet__form work-form' }, step('1', t('work.new.type'), types, typeHint), step('2', t('work.new.project'), proj, hint(t('work.new.project.hint'))), step('3', t('work.new.name'), name, nameHint),
      h('div', { class: 'work-form__f' }, h('span', { class: 'field__label' }, h('span', { class: 'work-form__n num', attrs: { 'aria-hidden': 'true' }, text: '4' }), locLbl), h('div', { class: 'work-form__loc' }, loc), locHint), platsF, sum,
      null);
    var foot = h('footer', { class: 'lv-sheet__foot' }, st.goBtn = h('button', { type: 'button', class: 'btn btn--primary', data: { act: 'lv-start' }, on: { click: go } }, t('work.new.create')), h('button', { type: 'button', class: 'btn', on: { click: close } }, t('work.new.cancel')));
    setType(cur, true);
    return h('div', { class: 'lv-sheet', attrs: { role: 'group', 'aria-labelledby': 'lv-fh' } }, h('header', { class: 'sheet__head' }, h('h2', { id: 'lv-fh', text: t('work.new.title') })), h('div', { class: 'sheet__body' }, body), foot);
  }

  /* ------------------------------------------------------------------ the review: the hub's own cards, four of them */
    function openPic(list, i, from) {
    var lb = st.lb; lb.list = list; lb.at = i; lb.from = from; lb.el.hidden = false; showPic(); lb.close.focus();
  }
  function showPic() {
    var lb = st.lb, s = lb.list[lb.at]; N.dom.clear(lb.fig);
    var box = h('div', { class: 'lv-lb__pic' }, s.base.cloneNode(true)); lb.fig.appendChild(box); lb.fig.appendChild(h('figcaption', { class: 'lv-lb__cap', text: s.cap }));
    var k = Math.min((root.clientWidth * 0.86) / PG.W, (root.clientHeight * 0.66) / PG.H, 2); box.style.inlineSize = PG.W * k + 'px'; box.style.blockSize = PG.H * k + 'px'; fitPics(box);
    X(lb.n, (lb.at + 1) + ' / ' + lb.list.length); lb.prev.hidden = lb.next.hidden = lb.list.length < 2;
  }
  function closePic() { var lb = st.lb; lb.el.hidden = true; if (lb.from && lb.from.isConnected) lb.from.focus(); lb.from = null; }
  function thumbs(list) {
    return h('ul', { class: 'thumbs' }, list.map(function (s, i) {
      var pic = s.base.cloneNode(true);
      return h('li', { class: 'thumb' }, h('button', { class: 'thumb__btn', type: 'button', attrs: { 'aria-label': t('lb.open') + ': ' + s.cap }, on: { click: function (e) { openPic(list, i, e.currentTarget); } } }, pic), h('span', { class: 'thumb__cap', text: s.cap }));
    }));
  }
  function proofOf(i) { var id = ['T1a', 'T2a', 'T3b', 'N1'][i]; return st.run && st.run.shots.filter(function (s) { return s.id === id; })[0]; }
  function cardOf(i) {
    var tk = tickets()[i], L = lang(), d = st.dec[tk.id], c = LD.fam[st.fam], who0 = L === 'ar' ? 'أنت' : 'You', card;
    function save(k, note) { st.dec[tk.id] = { decision: k, note: note || '', ts: new Date().toISOString(), who: who0 }; var nc = cardOf(i); card.replaceWith(nc); fitPics(nc); progress(); nc.focus({ preventScroll: true }); }
    if (tk.verdict === 'new') {
      var steps = [t('dl.s1'), t('dl.s2', { v: '⁦' + c.form.f[4].bad + '⁩' }), t('dl.s3')];
      card = N.ui.ticketCard({ id: tk.id, key: '', summary: pair(tk.t), priority: 'Medium', severity: 'Minor', problem: [pair(tk.saw)], steps: steps, expected: [pair(tk.exp)], actual: [pair(tk.saw)], images: [],
        raw: pair(tk.t) + '\n' + pair(tk.saw), refs: [{ label: t('dl.from.l'), text: t('dl.from.new', { who: who('scavenger') }) }] }, { decision: d, onSave: save, findings: ['SANA-1'] });
    } else {
      var f = tk.verdict === 'fixed';
      card = N.ui.noteCard({ id: tk.id, title: pair(tk.t), headline: pair(tk.means), verdict: tk.verdict, stage_order: i + 1, expected: pair(tk.exp), test_action: t('dl.did'), current: pair(tk.saw),
        criteria: [{ text: pair(tk.exp), result: f ? 'pass' : 'fail' }], proposed_action: { kind: f ? 'comment-done' : 'reopen', text: t(f ? 'dl.next.fixed' : 'dl.next.not') }, jira: { status: 'In QA' },
        source: pair(tk.t) + '\n' + t('dl.from.jira'), evidence: [], interp: [] }, { itemKey: 'note:' + tk.id, decision: d, onSave: save });
    }
    /* what it means and where it came from, right under the head; the proof picture in the evidence block */
    var head = card.querySelector('header'), line = h('p', { class: 'lv-from muted' }, N.dom.icon('target', 16), ' ', h('span', { text: tk.verdict === 'new' ? t('dl.from.new', { who: who('scavenger') }) : t('dl.from.jira') }));
    if (tk.verdict === 'new') head.appendChild(h('p', { class: 'ncard__line lv-means', text: pair(tk.means) }));
    head.parentNode.insertBefore(line, head.nextSibling);
    var ev = card.querySelector('.blk--ev'), pf = proofOf(i); if (ev && pf && pf.base) { ev.lastChild.replaceWith(thumbs([pf])); }
    card.addEventListener('click', function (e) {   /* the note box opens empty: give it a sample the person can keep, edit or replace */
      var b = e.target.closest && e.target.closest('.dbar__b'); if (!b || !b.dataset.dec || b.dataset.dec === 'approve') return;
      var ta = card.querySelector('.dbar__ta'), fill = function () { ta = ta || card.querySelector('.dbar__ta'); if (ta && !ta.value) ta.value = t('dl.note.' + b.dataset.dec); card.querySelector('.dbar').scrollIntoView({ block: 'nearest' }); };
      if (ta) fill(); else setTimeout(fill, 0);
    });
    /* four cards on one screen: what we saw, the picture, the buttons */
    [].forEach.call(card.querySelectorAll('.blk'), function (b, j) { if (j === (tk.verdict === 'new' ? 0 : 2)) b.classList.add('lv-keep'); });
    if (d) card.insertBefore(stampEl(d.decision), card.firstChild);
    return card;
  }
  function stampEl(k) { return h('div', { class: 'lv-stampc', data: { dec: k }, attrs: { 'aria-hidden': 'true' } }, N.dom.icon(k === 'approve' ? 'approve' : k === 'reject' ? 'reject' : k === 'edit' ? 'edit' : 'ask', 26), ' ', h('b', { text: t('dec.done.' + k) })); }
  function progress() {
    var n = Object.keys(st.dec).length; if (!st.rvP) return;
    X(st.rvP, t('dl.rv.progress', { n: n })); st.rvDone.hidden = n < 4; if (n === 4 && !st.rvDone.__shown) { st.rvDone.__shown = true; st.rvDone.focus(); }
  }
  function viewReview() {
    var j = st.job, c = LD.fam[st.fam], cards = h('div', { class: 'cards lv-cards' }, [0, 1, 2, 3].map(cardOf));
    st.rvP = el('span', 'lv-rv__p muted'); st.rvDone = h('button', { type: 'button', class: 'btn btn--primary lv-rv__done', data: { act: 'lv-complete' }, on: { click: complete } }, N.dom.icon('flag', 20), h('span', { text: t('dl.rv.complete') })); st.rvDone.hidden = true;
    var v = h('div', { class: 'lv-rv', attrs: { tabindex: '-1' } },
      h('div', { class: 'lv-rv__in' },
        h('header', { class: 'rv-head' }, h('div', { class: 'rv-head__top' }, h('div', null, h('h1', { class: 'rv-head__name', dir: 'auto', text: j.name }),
          h('p', { class: 'rv-head__codes' }, h('bdi', { dir: 'auto', class: 'code', text: j.proj || pair(c.proj) }), h('span', { class: 'chip', text: N.ui.workTypes.emoji[j.type] + ' ' + N.ui.workTypes.word(j.type) }), h('span', { class: 'chip lv-demochip', text: t('dl.tag') }))))),
        h('section', { class: 'rv-sec', data: { group: 'decide' } }, h('h2', { class: 'rv-sec__h' }, t('dl.rv.title')), h('p', { class: 'muted rv-sec__sub', text: t('dl.rv.sub') }), cards)),
      h('footer', { class: 'lv-rv__foot' }, h('div', { class: 'lv-rv__bar' }, N.dom.icon('clipboard', 20), st.rvP, st.rvDone)));
    progress(); return v;
  }
  function complete() {
    if (!st || st.phase !== 'review') return;
    st.phase = 'end'; var n = st.run ? st.run.shots.length : 7;
    var e = h('div', { class: 'lv-end', attrs: { role: 'status' } }, h('div', { class: 'lv-end__c' }, h('span', { class: 'lv-end__stamp' }, N.dom.icon('done', 44)), h('h2', { text: t('dl.end.title') }), h('p', { text: t('dl.end.sum', { n: n, time: fmt(RUN) }) })));
    root.appendChild(e); root.setAttribute('data-phase', 'end'); st.endEl = e; endTimer = setTimeout(close, 3000);
  }

  /* ------------------------------------------------------------------ phases */
  function show(view, phase) {
    N.dom.clear(st.slot); st.slot.appendChild(view); st.phase = phase; root.setAttribute('data-phase', phase); syncBtns();
  }
  function start() {
    st.paused = false; st.speed = 1; st.job = { proj: st.form.proj, name: st.form.name, type: st.form.type, loc: st.form.loc }; st.fam = LD.famOf(st.form.type); st.dec = {};
    show(buildRun(), 'run'); fit(); rebase(0); st.drawn = null; draw(0); loop(); syncBtns();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (st && st.phase === 'run') draw(st.drawn || 0); });
  }
  function toReview() {
    if (!st || st.phase !== 'run') return;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    draw(RUN); show(viewReview(), 'review'); fitPics(root); var first = root.querySelector('.lv-rv .dbar__b'); if (first) first.focus({ preventScroll: true });
  }
  function rebuild() {   /* language or theme changed: the same phase again, from the same state */
    if (!st) return; var tt = st.phase === 'run' ? cur() : null; root.setAttribute('dir', lang() === 'ar' ? 'rtl' : 'ltr'); root.setAttribute('lang', lang());
    N.dom.clear(st.title); st.title.appendChild(N.dom.icon('film', 20)); st.title.appendChild(h('span', { text: t('dl.title') })); st.bClose.setAttribute('aria-label', t('dl.close'));
    st.rvW.textContent = t('dl.rv.chip'); st.lb.prev.textContent = t('lb.prev'); st.lb.next.textContent = t('lb.next'); st.lb.close.lastChild.textContent = t('lb.close');
    if (st.phase === 'form') show(viewForm(), 'form');
    else if (st.phase === 'run') { if (raf) cancelAnimationFrame(raf), raf = 0; show(buildRun(), 'run'); fit(); rebase(tt); st.drawn = null; draw(tt); loop(); }
    else if (st.phase === 'review') { var sc = root.querySelector('.lv-rv'), y = sc ? sc.scrollTop : 0; buildRun(); show(viewReview(), 'review'); fitPics(root); var n = root.querySelector('.lv-rv'); if (n) n.scrollTop = y; }
    syncBtns();
  }

  /* ------------------------------------------------------------------ keyboard */
  function focusable(box) { return [].filter.call(box.querySelectorAll('button:not([disabled]), [href], input:not([type="hidden"]), select, textarea, summary, [tabindex]:not([tabindex="-1"])'), function (x) { return x.offsetParent !== null && !x.closest('[hidden]'); }); }
  function onKey(e) {
    if (!st) return;
    var inside = root.contains(e.target), typing = /^(TEXTAREA|INPUT|SELECT)$/.test(e.target.tagName), btn = e.target.tagName === 'BUTTON' || e.target.tagName === 'SUMMARY';
    if (e.key === 'Escape') {
      if (e.defaultPrevented) return;
      e.preventDefault(); if (st.lb && !st.lb.el.hidden) closePic(); else close(); e.stopPropagation(); return;
    }
    if (e.key === ' ' && st.phase === 'run' && !typing && !btn) { e.preventDefault(); setPaused(!st.paused); e.stopPropagation(); return; }
    if (st.lb && !st.lb.el.hidden && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && st.lb.list.length > 1) { var d = (e.key === 'ArrowRight') === (lang() === 'en') ? 1 : -1; st.lb.at = (st.lb.at + d + st.lb.list.length) % st.lb.list.length; showPic(); e.preventDefault(); }
    if (e.key === 'Tab') {
      var box = st.lb && !st.lb.el.hidden ? st.lb.el : root, f = focusable(box); if (!f.length) { e.preventDefault(); return; }
      var a = f[0], z = f[f.length - 1], ae = document.activeElement;
      if (!box.contains(ae)) { e.preventDefault(); a.focus(); } else if (e.shiftKey && ae === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && ae === z) { e.preventDefault(); a.focus(); }
    }
    if (inside) e.stopPropagation();   /* no hub shortcut acts behind the stage */
  }

  /* ------------------------------------------------------------------ open / close */
  function mount() {
    RM = N.motion.reduced();
    var L = lang();
    st.bPause = h('button', { type: 'button', class: 'btn lv-b', data: { act: 'lv-pause' }, on: { click: function () { setPaused(!st.paused); } } });
    st.bSpeed = h('button', { type: 'button', class: 'btn lv-b lv-b--x2', data: { act: 'lv-x2' }, on: { click: function () { setSpeed(st.speed === 2 ? 1 : 2); } } });
    st.bClose = h('button', { type: 'button', class: 'btn lv-b', data: { act: 'lv-close' }, attrs: { 'aria-label': t('dl.close') }, on: { click: close } }, N.dom.icon('x', 20));
    st.title = h('span', { class: 'lv-bar__title' }); st.clock = el('bdi', 'num lv-bar__t'); st.clock.dir = 'ltr'; st.bar = el('b'); st.clockBox = h('div', { class: 'lv-bar__clock' }, st.clock, h('div', { class: 'lv-prog' }, st.bar));
    st.rvN = el('bdi', 'num lv-rvchip__n'); st.rvW = el('span'); st.rvChip = h('span', { class: 'lv-rvchip' }, N.dom.icon('review', 18), st.rvW, st.rvN);
    st.slot = el('div', 'lv-slotv');
    st.lb = { prev: h('button', { type: 'button', class: 'btn btn--ghost', on: { click: function () { st.lb.at = (st.lb.at - 1 + st.lb.list.length) % st.lb.list.length; showPic(); } } }),
      next: h('button', { type: 'button', class: 'btn btn--ghost', on: { click: function () { st.lb.at = (st.lb.at + 1) % st.lb.list.length; showPic(); } } }), n: el('bdi', 'num lv-lb__n'), fig: el('figure', 'lv-lb__fig') };
    st.lb.close = h('button', { type: 'button', class: 'btn', on: { click: closePic } }, N.dom.icon('x', 20), el('span'));
    st.lb.el = h('div', { class: 'lv-lb', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': t('lb.title') }, hidden: true }, h('div', { class: 'lv-lb__bar' }, st.lb.n, el('span', 'lv-grow'), st.lb.prev, st.lb.next, st.lb.close), st.lb.fig);
    st.lb.el.addEventListener('click', function (e) { if (e.target === st.lb.el) closePic(); });
    root = h('div', { class: 'lv', dir: L === 'ar' ? 'rtl' : 'ltr', lang: L, attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': t('dl.title'), tabindex: '-1' }, data: { phase: 'form' } },
      h('header', { class: 'lv-bar' }, st.title, el('span', 'lv-grow'), st.rvChip, st.clockBox, st.bPause, st.bSpeed, st.bClose), st.slot, st.lb.el);
    root.addEventListener('keydown', onKey); document.addEventListener('keydown', docKey);
    document.body.appendChild(root);
    window.addEventListener('resize', onResize); document.addEventListener('visibilitychange', vis);
    mo = new MutationObserver(function () { if (st && !st.pend) { st.pend = true; requestAnimationFrame(function () { if (st) { st.pend = false; rebuild(); } }); } });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-lang', 'lang', 'data-eff', 'data-theme'] });
  }
  function onResize() { fit(); if (st && st.phase === 'review') fitPics(root); }
  function docKey(e) { if (st && !root.contains(e.target) && (e.key === 'Escape' || e.key === 'Tab')) onKey(e); }   /* focus that slipped outside still reaches the stage */
  function vis() { if (!st || st.phase !== 'run') return; if (document.hidden) { st.auto = !st.paused; if (st.auto) setPaused(true); } else if (st.auto) { st.auto = false; setPaused(false); } }
  function open() {
    if (st) close();
    lastFocus = document.activeElement; var type = 'web', d = defaults(type);
    st = { phase: 'form', form: { type: type, proj: d.proj, name: d.name, loc: d.loc, plats: ['web'], touched: {} }, dec: {}, paused: false, speed: 1, base: { t: 0, at: now() }, k: 1 };
    mount(); rebuild(); root.classList.add('is-open');
    var first = root.querySelector('.work-form__type[aria-checked="true"]'); (first || root).focus();
    return true;
  }
  function close() {
    if (!st) return;
    if (raf) { cancelAnimationFrame(raf); raf = 0; } if (endTimer) { clearTimeout(endTimer); endTimer = 0; }
    if (mo) { mo.disconnect(); mo = null; }
    window.removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', vis); document.removeEventListener('keydown', docKey);
    if (root && root.parentNode) root.parentNode.removeChild(root);
    root = null; st = null;
    var held = D.held || []; D.held = []; held.forEach(function (a) { N.toast.apply(null, a); });   /* toasts that arrived during the demo (core/motion.js) */
    if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus(); lastFocus = null;
  }
  function seek(s) {
    if (!st) return false;
    if (st.phase === 'form') start();
    if (st.phase !== 'run') return false;
    s = Math.max(0, Math.min(RUN, +s || 0)); st.paused = true; st.base = { t: s, at: now() }; st.drawn = null; draw(s); syncBtns();
    if (s >= RUN) toReview(); return true;
  }
  function state() {
    if (!st) return { open: false, phase: 'closed' };
    var R = st.run, t0 = st.phase === 'run' ? cur() : st.phase === 'form' ? 0 : RUN;
    return { open: true, phase: st.phase, t: +t0.toFixed(2), speed: st.speed, paused: !!st.paused, lang: lang(), family: st.fam || null, job: st.job || null, run: RUN,
      windows: R ? R.wins.map(function (w) { var a = E(ramp(t0, w.t0, w.t0 + POP)) * (1 - E(ramp(t0, w.tc, w.tc + CLOSE))); return { role: w.role, name: w.ag, open: a > 0.02, visible: a > 0.98, active: w.el.classList.contains('is-active'), t0: w.t0, tc: w.tc }; }) : [],
      evidence: R ? R.shots.filter(function (s) { return t0 >= s.t + 1.25; }).length : 0, shots: R ? R.shots.map(function (s) { return { id: s.id, t: +s.t.toFixed(2) }; }) : [], notes: R ? R.notes.filter(function (n) { return t0 >= n.t + 0.45; }).length : 0,
      decided: Object.keys(st.dec || {}).length, total: 4 };
  }
  D.live = { open: open, close: close, isOpen: function () { return !!st; }, seek: seek, state: state, RUN: RUN };
})(window.NJQA);
