/* Settings › «فريق الوكلاء / The crew» (docs/NOTIFICATIONS.md section 8): one card per agent character with its live face
   (brand/characters/reactions.js), name, role and persona, a :play: Listen button (the sound and a happy hop on the same frame), a switch
   per member, the master switch and «صوت العضو بدل صوت النوع». Placed by settings.js (N.ui.crewSettings), stored by sound.js.
   Also the Live hook: an agent's face whose state changes to needs / wall / done / failed plays its member's sound once
   (N.sound.crew: visible and focused window, quiet hours, master and member switches, never within 1.5 s of another sound).
   Also here: a persona's press (its sound; seven presses in a row = the annoyed easter egg) and N.ui.runCrew(run), the director and the
   Batch Monitor shown with a live status in the run's header even when no ledger line names them (docs/ARCHITECTURE.md "Personas"). */
(function (N) {
  'use strict';
  var h = N.dom.h, T = N.notifyTypes, F = window.NJQA_FACES;
  N.ui = N.ui || {};
  function t(k, p) { return N.t(k, p); }
  function info(c) { return (window.NJQA_CHARACTERS || {})[c] || {}; }
  function persona(c) { var i = info(c), ar = N.i18n.lang === 'ar'; return { name: ar ? i.ar : i.en, role: ar ? i.role_ar : i.role_en, line: ar ? i.persona_ar : i.persona_en }; }

  /* ---------------------------------------------------------------- Live: an update to a persona sounds once
     A new mood (any of them) or a new line from the agent (its `rev`, the time of its last event). The first sight of a face is silent. */
  var seen = Object.create(null);
  if (F && F.register) {
    var reg = F.register;
    F.register = function (svg, o) {
      var r = reg.apply(this, arguments), k = o && o.key;
      if (k && k.indexOf('agent:') === 0) {
        var st = o.state, was = seen[k]; seen[k] = { st: st, rev: o.rev || '' };
        var m = /\bnq-(?!s\b)(\w+)/.exec(svg.getAttribute('class') || '');
        if (was && m && N.sound && st !== 'rest' && (was.st !== st || (o.rev && was.rev && was.rev !== o.rev))) N.sound.crew(m[1], st);
      }
      return r;
    };
  }

  /* ---------------------------------------------------------------- press: its sound, and the annoyed easter egg
     Seven presses in a row on one persona (each within `gap` ms of the last, no other persona between) turn every face of that persona
     red for `ms` and show a popup naming it, in Arabic and English. N.ui.annoy holds the numbers so a test can shorten the 30 s. */
  var ANN = N.ui.annoy = { need: 7, gap: 3000, ms: 30000, popMs: 8000 };
  var annoyed = Object.create(null), calm = Object.create(null), streak = { c: null, n: 0, at: 0 };
  N.ui.isAnnoyed = function (c) { return (annoyed[c] || 0) > Date.now(); };
  function paint(c, on) {
    var all = document.querySelectorAll('svg.nq-' + c);
    for (var i = 0; i < all.length; i++) { if (on) all[i].setAttribute('data-annoyed', ''); else all[i].removeAttribute('data-annoyed'); }
  }
  function popHost() {
    var el = document.getElementById('crew-pops');
    if (!el) { el = h('div', { id: 'crew-pops', class: 'crew-pops', attrs: { role: 'region', 'aria-live': 'polite', 'aria-label': t('persona.pop.label') } }); document.body.appendChild(el); }
    return el;
  }
  function popup(c) {
    var i18 = info(c), pair = N.i18n.pair('persona.annoyed'), secs = Math.round(ANN.ms / 1000);
    var lines = { ar: String(pair.ar || '').replace('{name}', i18.ar || c).replace('{s}', secs), en: String(pair.en || '').replace('{name}', i18.en || c).replace('{s}', secs) };
    var line = function (l) { return h('p', { class: 'crew-pop__' + l, lang: l, dir: l === 'ar' ? 'rtl' : 'ltr', text: lines[l] }); };
    var el, gone = false, timer = 0;
    function close() { if (gone) return; gone = true; clearTimeout(timer); el.remove(); }
    function arm() { clearTimeout(timer); timer = setTimeout(close, ANN.popMs); }
    el = h('div', { class: 'crew-pop ag-' + c, data: { persona: c }, dir: N.i18n.isRtl() ? 'rtl' : 'ltr', attrs: { role: 'status' }, style: { '--ag': 'var(--ag-' + c + ')' } },
      h('span', { class: 'crew-pop__face' }, N.ui.face(c, 44, 'rest')),
      h('div', { class: 'crew-pop__txt' }, N.i18n.lang === 'ar' ? [line('ar'), line('en')] : [line('en'), line('ar')]),
      h('button', { type: 'button', class: 'icon-btn crew-pop__x', attrs: { 'aria-label': t('persona.pop.close') }, on: { click: close } }, h('span', { attrs: { 'aria-hidden': 'true' } }, '✕')));
    var host = popHost();
    while (host.children.length >= 3) host.firstChild.remove();
    host.appendChild(el);
    arm();
    el.addEventListener('pointerenter', function () { clearTimeout(timer); });
    el.addEventListener('pointerleave', arm);
    return el;
  }
  function annoy(c) {
    annoyed[c] = Date.now() + ANN.ms; paint(c, true); popup(c);
    clearTimeout(calm[c]);
    calm[c] = setTimeout(function () { annoyed[c] = 0; paint(c, false); }, ANN.ms);
  }
  /* rapid, double and triple presses must not select the text around the face: the browser starts a selection on mousedown with detail > 1 */
  document.addEventListener('mousedown', function (e) { if (e.detail > 1 && e.target.closest && e.target.closest('.face, .agent__name, .cname')) e.preventDefault(); });
  document.addEventListener('click', function (e) {
    var fb = e.target && e.target.closest ? e.target.closest('button.face') : null;   /* Enter/Space on the focused face click the button itself */
    var svg = fb ? fb.querySelector('svg') : e.target && e.target.closest ? e.target.closest('svg') : null, m = svg && /\bnq-(?!s\b)(\w+)/.exec(svg.getAttribute('class') || '');
    if (!m || !T.CREW[m[1]] || !N.sound) return;
    var c = m[1], now = Date.now();
    if (streak.c === c && now - streak.at <= ANN.gap) streak.n++; else { streak.c = c; streak.n = 1; }
    streak.at = now;
    var tips = streak.n >= ANN.need && !N.ui.isAnnoyed(c);
    N.sound.crewPress(c, tips);   /* the tipping press sounds the member's own annoyed clip */
    if (tips) { streak.n = 0; annoy(c); }
  });

  /* ---------------------------------------------------------------- the run's crew: director (Farid) and Batch Monitor (Nader)
     The projector stamps every agent with the service of the ledger it came from, so a service-less director or monitor never reached the
     run header. Here both are always shown while the run is active: what they posted (set_agent_status / lease events, any service), else a
     status derived from what the hub already holds (open Needs, the latest headline, the monitor's heartbeat). */
  function ts(a) { return (a && a.last && a.last.at) || ''; }
  function newest(list) { return list.slice().sort(function (a, b) { return ts(a) < ts(b) ? 1 : ts(a) > ts(b) ? -1 : 0; })[0]; }
  function clone(a) { var o = {}; for (var k in a) o[k] = a[k]; o.service = ''; return o; }
  function directorOf(run) {
    var own = newest((run.agents || []).filter(function (a) { return a.type === 'director'; }));
    var needs = (run.needs || []).filter(N.needs.live);
    var feed = (run.feed || []).filter(function (e) { return e.kind === 'headline' || e.kind === 'phase'; }), head = feed[feed.length - 1];
    var svc = run.services || [], live = svc.filter(function (s) { return s.state !== 'complete' && s.state !== 'partial' && s.state !== 'paused'; }).length;
    var a = own ? clone(own) : { name: 'director', type: 'director', character: 'director', model: 'opus', service: '', notes: [], status: 'working' };
    var asks = false;
    if (needs.length) {   /* waiting for the user: asleep, and the OTP word makes the face the otp mood */
      a.status = 'sleeping'; asks = true;
      a.last = { at: needs[0].at || ts(a), text: t(needs[0].kind === 'otp' ? 'crew.dir.otp' : 'crew.dir.needs', { n: needs.length }) };
    } else if (!own || (a.status === 'done' && run.active)) {
      a.status = run.active ? 'working' : 'done';
      a.last = { at: (head && head.at) || ts(a) || run.date || '', text: run.active ? t('crew.dir.running', { n: live, total: svc.length }) : t('crew.dir.idle') };   /* Nader 2026-11-15: its own work, short; another agent's headline (a wall) never shows here */
    }
    return { a: a, asks: asks };
  }
  function monitorOf(run) {
    var own = newest((run.agents || []).filter(function (a) { return a.type === 'monitor'; })), hb = N.store.get('heartbeat');
    var at = hb && hb.monitor && hb.monitor.alive_at, age = at ? (Date.now() - Date.parse(at)) / 1000 : Infinity;
    var a = own ? clone(own) : { name: 'monitor', type: 'monitor', character: 'monitor', model: 'haiku', service: '', notes: [], status: 'working' };
    /* Nader 2026-11-15: while it pulses, say what it is doing, never «N s ago» (inaccurate, and only liveness matters) */
    var work = own && own.last && own.last.text;
    if (age <= 90) { a.status = 'working'; a.last = { at: (own && own.last && own.last.at) || at, text: work ? t('crew.mon.watching.work', { w: work }) : t('crew.mon.watching') }; }
    else if (run.active) { a.status = 'sleeping'; a.last = { at: ts(a) || at || '', text: t(at ? 'crew.mon.stale' : 'crew.mon.none', { m: Math.round(age / 60) }) }; }
    else { a.status = 'done'; a.last = { at: ts(a) || '', text: t('crew.mon.idle') }; }
    return a;
  }
  N.ui.runCrew = function (run) {
    if (!run) return null;
    var d = directorOf(run), asking = {}; if (d.asks) asking[d.a.name] = true;
    return h('div', { class: 'agents agents--crew', data: { runcrew: run.id } },
      N.ui.agentCard(d.a, { compact: true, needs: asking }), N.ui.agentCard(monitorOf(run), { compact: true }));
  };
  /* Live's header takes the crew from N.ui.runCrew once js/tabs/live.js calls it; until then this fills a run header that has none */
  var mountQ = 0;
  function mountCrew() {
    mountQ = 0;
    var heads = N.ui.batchHeads();
    for (var i = 0; i < heads.length; i++) {
      var head = heads[i], pill = head.querySelector('[data-pid^="run:"]');
      if (head.querySelector('.agents--crew') || !pill) continue;
      var r = N.store.get('run', pill.getAttribute('data-pid').slice(4)), el = r && N.ui.runCrew(r);
      if (el) head.appendChild(el);
    }
  }
  if (window.MutationObserver) new MutationObserver(function () { if (!mountQ) mountQ = requestAnimationFrame(mountCrew); }).observe(document.body, { childList: true, subtree: true });

  /* ---------------------------------------------------------------- Settings card */
  function sw(id, checked, label, onChange) {
    var box = h('input', { type: 'checkbox', id: id, class: 'switch__box', role: 'switch', checked: !!checked, attrs: label ? { 'aria-label': label } : null, on: { change: function () { onChange(box.checked); } } });
    return { box: box, el: h('label', { class: 'switch', for: id, htmlFor: id }, box, h('span', { class: 'switch__track', attrs: { 'aria-hidden': 'true' } }, h('span', { class: 'switch__thumb' }))) };
  }
  function pref(id, titleKey, descKey, control) {
    return h('div', { class: 'pref' }, h('div', null, h('h3', null, h('label', { for: id, htmlFor: id, data: { i18n: titleKey }, text: t(titleKey) })),
      h('p', { class: 'muted', data: { i18n: descKey }, text: t(descKey) })), control);
  }
  /* the mood buttons: the member's recorded sound for that mood and the mood's animation start in the same frame (apple-design §13
     harmony), then the face rests again; reduced motion keeps the sound and the still expression. */
  var MOODS = [['done', ':done:'], ['working', ':settings:'], ['needs', ':needs-you:'], ['wall', ':wall:'], ['error', ':warn:'], ['failed', ':not-fixed:'], ['refused', ':reject:'], ['annoyed', ':bolt:'], ['click', ':target:']], MOOD_MS = 4000;
  function listen(c, svg, mood, btn) {
    [].forEach.call(btn.parentNode.children, function (b) { b.classList.toggle('is-on', b === btn); });
    requestAnimationFrame(function () {
      if (svg && F && svg.__nf) {
        clearTimeout(svg.__mood); svg.removeAttribute('data-annoyed'); F.set(svg, 'rest'); F.sync();
        if (mood === 'click') F.shut(svg);
        else if (mood === 'annoyed') svg.setAttribute('data-annoyed', '');
        else { F.set(svg, mood); F.sync(); }
        svg.__mood = setTimeout(function () { if (!N.ui.isAnnoyed(c)) svg.removeAttribute('data-annoyed'); F.set(svg, 'rest'); btn.classList.remove('is-on'); }, MOOD_MS);
      }
      N.sound.previewCrew(c, mood);
    });
  }
  function member(c) {
    var p = persona(c), id = 'crew-m-' + c;
    var fig = N.ui.face(c, 192, 'rest');
    var svg = fig.querySelector('svg');
    var s1 = sw(id, N.sound.get().crew.members[c] !== false, t('crew.member.on', { name: p.name }), function (v) { var m = {}; m[c] = v; N.sound.set({ crew: { members: m } }); });
    /* one tab stop per member: the arrow keys move between its moods */
    var moods = h('div', { class: 'crew-moods', attrs: { role: 'group', 'aria-label': t('crew.mood', { name: p.name }) }, on: { keydown: function (e) {
      var d = { ArrowRight: N.i18n.isRtl() ? -1 : 1, ArrowLeft: N.i18n.isRtl() ? 1 : -1 }[e.key]; if (!d) return;
      var b = [].slice.call(moods.children), n = b[(b.indexOf(document.activeElement) + d + b.length) % b.length];
      e.preventDefault(); b.forEach(function (x) { x.tabIndex = x === n ? 0 : -1; }); n.focus();
    } } }, MOODS.map(function (m, k) {
      return h('button', { type: 'button', class: 'chip crew-play', data: { crew: c, mood: m[0] }, attrs: { tabindex: k ? '-1' : '0' }, on: { click: function (e) { listen(c, svg, m[0], e.currentTarget); } } },
        h('span', { attrs: { 'aria-hidden': 'true' } }, m[1]), h('span', { text: t('crew.mood.' + m[0]) }));
    }));
    s1.el.dir = document.documentElement.dir;   /* the switch follows the page's direction, not the text's */
    return h('li', { class: 'crew-m ag-' + c, data: { crew: c, 'face-host': '' }, style: { '--ag': 'var(--ag-' + c + ')' } },
      h('span', { class: 'crew-m__face' }, fig),
      h('div', { class: 'crew-m__txt', dir: N.i18n.isRtl() ? 'rtl' : 'ltr' },   /* the words read in the language's own direction */
        h('div', { class: 'crew-m__top' }, h('p', { class: 'crew-m__who' }, N.ui.cname(c), h('span', { class: 'muted crew-m__role', text: p.role })), s1.el),
        h('p', { class: 'crew-m__line', text: p.line }),
        h('p', { class: 'muted crew-m__snd' }, h('span', { attrs: { 'aria-hidden': 'true' } }, '♪ '), h('span', { text: t('crew.snd.' + c) }))),
      moods);
  }
  N.ui.crewSettings = function () {
    var s = N.sound.get();
    var onSw = sw('crew-on', s.crew.on, null, function (v) { N.sound.set({ crew: { on: v } }); });
    var repSw = sw('crew-replace', s.crew.replace, null, function (v) { N.sound.set({ crew: { replace: v } }); });
    var list = h('ul', { class: 'crew-list', attrs: { role: 'list', 'aria-label': t('crew.title') } });
    function fill() { N.dom.clear(list); T.CREW_ORDER.forEach(function (c) { list.appendChild(member(c)); }); sync(N.sound.get()); }
    var card = h('section', { class: 'card crew', id: 'crew', attrs: { 'aria-labelledby': 'crew-h' } },
      h('header', { class: 'card__head' }, h('h2', { id: 'crew-h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':people: '), h('span', { data: { i18n: 'crew.title' }, text: t('crew.title') })),
        h('p', { class: 'muted', data: { i18n: 'crew.sub' }, text: t('crew.sub') })),
      h('div', { class: 'prefs' },
        pref('crew-on', 'crew.on', 'crew.on.desc', onSw.el),
        pref('crew-replace', 'crew.replace', 'crew.replace.desc', repSw.el),
        h('div', { class: 'pref pref--crew' }, list)));
    function sync(p) {
      onSw.box.checked = p.crew.on; repSw.box.checked = p.crew.replace;
      onSw.box.disabled = repSw.box.disabled = !p.on;
      T.CREW_ORDER.forEach(function (c) { var b = list.querySelector('#crew-m-' + c); if (b) { b.checked = p.crew.members[c] !== false; b.disabled = !p.on || !p.crew.on; } });
    }
    fill();
    N.sound.on(sync);
    N.i18n.onChange(fill);   /* role, persona and labels follow the language */
    return card;
  };
})(window.NJQA);
