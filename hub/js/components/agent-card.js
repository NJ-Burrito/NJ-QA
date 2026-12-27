/* Agent card (ui-spec 8.2), agent chip, lease timer (8.4).
   The face is the agent type's character (brand/characters) in its halo colour; the state is a pill, never the halo.
   Each face shows the agent's state (brand/characters/reactions.js decides which faces may move) and always has its name beside it. */
(function (N) {
  'use strict';
  var h = N.dom.h;
  N.ui = N.ui || {};
  var STATUS = { working: [':play:', 'running'], sleeping: [':theme-dark:', 'waiting'], walled: [':wall:', 'wall'], reported: [':note:', 'too-new'],
    done: [':flag:', 'waiting'], timeout: [':clock:', 'not-fixed'], blocked: [':blocked:', 'blocked'] };
  var seq = 0;

  var charOf = N.ui.charOf;
  function info(c) { var all = window.NJQA_CHARACTERS || N.characters || {}; return all[c] || null; }
  function guessType(name) {
    name = String(name || '');
    if (/^(t-|tester)/.test(name)) return 'tester';
    if (/^scav/.test(name)) return 'scavenger';
    if (/^harv/.test(name)) return 'harvester';
    if (/^(sani|automat)/i.test(name)) return 'automator';
    if (/^lead/.test(name)) return 'leader';
    if (/^dir/.test(name)) return 'director';
    if (/^mon/.test(name)) return 'monitor';
    if (/^(adil|judge)/i.test(name)) return 'judge';
    if (/^(katib|scribe)/i.test(name)) return 'scribe';
    if (/^(amin|data)/i.test(name)) return 'data';
    if (/^(hafiz|regress)/i.test(name)) return 'regression';
    if (/^(awn|secur)/i.test(name)) return 'security';
    if (/^(wafi|maint)/i.test(name)) return 'maintainer';
    return 'silver';
  }

  /* Agent status (contract 3.5) -> the face's mood (brand/characters/reactions.js). Every face smiles by default (rest, waiting, done, idle);
     the rest of the table is docs/ARCHITECTURE.md "Moods": working -> focused smile, sleeping -> waiting, OTP asked -> otp, walled/blocked -> wall,
     report refused -> refused, reported/done -> done, timeout -> failed, paused -> paused, error -> error. */
  var FACE_ST = { working: 'working', sleeping: 'waiting', walled: 'wall', blocked: 'wall', reported: 'done', done: 'done', timeout: 'failed', paused: 'paused', error: 'error' };
  function faceState(a, needs) {
    if (!a) return 'idle';
    var txt = (a.last && a.last.text) || '', asks = !!(needs && needs[a.name]);
    if ((asks || a.status === 'sleeping') && /\botp\b|رمز التحقق/i.test(txt)) return 'otp';
    if (asks) return 'needs';
    if (a.refused || (a.status === 'reported' && /refus|رُفض|مرفوض/i.test(txt))) return 'refused';
    return FACE_ST[a.status] || 'idle';
  }

  /* The drawing a face of `size` px uses (brand/characters/characters.md "Size classes"): 96 and more = full, 36 to 95 = live (same person, heavier
     lines, still has every mood and the shutter), under 36 = s24 (static chip). Each variant is baked per theme; ids are made unique per face. */
  function variantOf(size) { return size >= 96 ? 'full' : size >= 36 ? 'live' : 's24'; }
  function drawing(ci, c, size) {
    var th = N.effTheme() === 'dark' ? 'dark' : 'light', v = variantOf(size), pre = 'nq-' + c + '-' + th + '-' + (v === 'full' ? 'full' : v === 'live' ? '48' : '24');
    return { th: th, html: ci.svg[th][v].split(pre).join(pre + '-' + (++seq)) };   /* trusted brand constant, not agent text */
  }
  function retitle(svg, c) {
    /* the drawing's own <title> is bilingual; the tooltip shows the current language only */
    var tt = svg.querySelector('title'); if (tt) { var pp = persona(c); tt.textContent = pp.name + ' · ' + pp.role; }
  }

  /* face(character, size, state, {key, still}) : inline SVG when the classic character table is loaded, else <img>.
     state: 'working'|'waiting'|'wall'|'needs'|'done'|'failed'|'idle'|'rest' (true = working, false = rest, a still face). */
  function face(c, size, state, o) {
    o = o || {};
    if (state === true) state = 'working'; else if (!state) state = 'rest';
    var ci = info(c), el;
    if (ci && ci.svg) {
      /* a real button: focusable, Enter/Space press it, a focus ring; the press itself (sound, the 7-press egg) is crew-section.js */
      el = h('button', { type: 'button', class: 'face', data: { char: c }, style: { '--sz': size + 'px' }, attrs: { 'aria-label': persona(c).name } });
      var d = drawing(ci, c, size);
      el.innerHTML = d.html;
      var svg = el.firstElementChild;
      if (svg) { svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('aria-hidden', 'true'); svg.removeAttribute('role');
        svg.__nqf = { c: c, size: size, th: d.th };
        retitle(svg, c);
        if (N.ui.isAnnoyed && N.ui.isAnnoyed(c)) svg.setAttribute('data-annoyed', '');   /* the easter egg, crew-section.js */
        var small = variantOf(size) === 's24';   /* the chip drawing has no moods: it never takes one of the 6 moving places */
        if (window.NJQA_FACES) window.NJQA_FACES.register(svg, { state: state, key: o.key, still: o.still || small, rev: o.rev });
        else { svg.setAttribute('data-state', state); svg.setAttribute('data-motion', 'off'); } }
    } else {
      el = h('img', { class: 'face', style: { '--sz': size + 'px' }, src: '../brand/characters/assets/' + c + '-' + (N.effTheme() === 'dark' ? 'dark' : 'light') + '-48.svg', width: size, height: size, alt: '', decoding: 'async' });
    }
    return el;
  }

  /* theme switch (html[data-eff]): every face is redrawn in the other theme's colours inside the same <svg> element, so its state, its
     registration in NJQA_FACES and a running animation survive; the swap happens inside the page's cross-fade. */
  function retheme() {
    var th = N.effTheme() === 'dark' ? 'dark' : 'light', svgs = document.querySelectorAll('button.face > svg');
    for (var i = 0; i < svgs.length; i++) {
      var svg = svgs[i], f = svg.__nqf, ci = f && info(f.c);
      if (!ci || !ci.svg || f.th === th) continue;
      var d = drawing(ci, f.c, f.size), tmp = document.createElement('div');
      tmp.innerHTML = d.html;
      var ns = tmp.firstElementChild;
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      while (ns.firstChild) svg.appendChild(ns.firstChild);
      f.th = th; retitle(svg, f.c);
    }
    var imgs = document.querySelectorAll('img.face[src*="characters/assets/"]');
    for (var j = 0; j < imgs.length; j++) imgs[j].src = imgs[j].getAttribute('src').replace(/-(dark|light)-48\.svg$/, '-' + th + '-48.svg');
  }
  if (window.MutationObserver) new MutationObserver(retheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-eff'] });

  /* cname(character) : the character's name in the current language, in its halo ink; relabelled live on a language switch. */
  function cname(c, extra) {
    return h('span', { class: 'cname' + (extra ? ' ' + extra : ''), data: { char: c }, style: { '--agc': 'var(--ag-' + c + '-ink)' }, text: persona(c).name });
  }
  /* faceFig(character, size, state, opts) : a face with its name under it (empty states, small slots). */
  function faceFig(c, size, state, o) {
    return h('span', { class: 'cfig ag-' + c }, face(c, size, state, o), cname(c));
  }
  if (N.i18n && N.i18n.onChange) N.i18n.onChange(function () {
    var els = document.querySelectorAll('.cname[data-char]');
    for (var i = 0; i < els.length; i++) els[i].textContent = persona(els[i].getAttribute('data-char')).name;
    var fs = document.querySelectorAll('button.face[data-char]');
    for (var j = 0; j < fs.length; j++) fs[j].setAttribute('aria-label', persona(fs[j].getAttribute('data-char')).name);
  });

  function persona(c) {
    var ci = info(c);
    if (!ci) return { name: N.t('agent.persona.' + c), role: N.t('agent.type.' + c) };
    return { name: N.i18n.lang === 'ar' ? ci.ar : ci.en, role: N.i18n.lang === 'ar' ? ci.role_ar : ci.role_en };
  }

  function statusPill(st) {
    var s = STATUS[st] || STATUS.done;
    return h('span', { class: 'pill st-' + s[1], data: { st: 'agent-' + st } },
      h('span', { class: 'pill__ico', attrs: { 'aria-hidden': 'true' } }, s[0]),
      h('span', { class: 'pill__word', data: { i18n: 'agent.st.' + st }, text: N.t('agent.st.' + st) }));
  }

  /* lease timer: route + draining bar + "12 min left" ; updated by N.ui.lease.tick(root) */
  function lease(a) {
    if (!a.lease || !a.lease.deadline) return null;
    var fill = h('span', { class: 'lease__fill' });
    var fig = h('bdi', { dir: 'ltr', class: 'num lease__fig' });
    var word = h('span', { class: 'lease__word' });
    var el = h('div', { class: 'lease', data: { start: a.lease.start || '', deadline: a.lease.deadline } },
      h('div', { class: 'lease__head' }, h('span', { class: 'lease__lbl' }, a.route ? h('bdi', { dir: 'ltr', class: 'code' }, a.route) : N.t('agent.lease')), word, fig),
      h('div', { class: 'lease__bar' }, fill));
    el._p = { fill: fill, fig: fig, word: word };
    tickOne(el, Date.now(), true);
    return el;
  }
  function tickOne(el, now, bar) {
    var p = el._p; if (!p) return;
    var end = +new Date(el.getAttribute('data-deadline')), start = +new Date(el.getAttribute('data-start')) || end - 30 * 60000;
    var left = end - now, total = Math.max(1, end - start), frac = Math.max(0, Math.min(1, left / total));
    var st = left <= 0 ? 'expired' : frac <= 0.2 ? 'soon' : 'ok';
    el.setAttribute('data-st', st);
    var s = Math.max(0, Math.round(left / 1000));
    p.fig.textContent = left <= 0 ? '00:00' : (Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2));
    p.word.textContent = st === 'expired' ? ':blocked: ' + N.t('lease.expired') : st === 'soon' ? ':clock: ' + N.t('lease.soon') : N.t('lease.left');
    if (bar) p.fill.style.setProperty('--v', String(frac));
  }
  /* tick(root, withBar) : figures every second, bars every 5 s (ui-spec 8.4). */
  lease.tick = function (root, withBar) {
    var els = root.querySelectorAll('.lease'), now = Date.now();
    for (var i = 0; i < els.length; i++) tickOne(els[i], now, withBar);
    return els.length;
  };

  /* agentCard(agent, {compact}) */
  /* agentCard(agent, {compact, needs: {agentName: true}}) ; an agent with an open Need waves (state 'needs'). */
  function agentCard(a, o) {
    o = o || {};
    var c = charOf(a), p = persona(c), working = a.status === 'working';
    var faceWrap = h('span', { class: 'agent__face' + (working ? ' agent-live' : ''), style: { '--ag': 'var(--ag-' + c + ')' } },
      face(c, o.compact ? 48 : 64, faceState(a, o.needs), { key: 'agent:' + (a.service || '') + ':' + a.name, rev: a.last && a.last.at }));
    var model = a.model ? h('span', { class: 'agent__model' }, h('bdi', { dir: 'ltr', class: 'code' }, a.model)) : null;
    return h('article', { class: 'agent card' + (o.compact ? ' agent--c' : '') + ' ag-' + c, data: { agent: a.name, status: a.status } },
      faceWrap,
      h('div', { class: 'agent__main' },
        h('div', { class: 'agent__name' }, cname(c, 'agent__persona'), h('span', { class: 'agent__sep', attrs: { 'aria-hidden': 'true' } }, '·'), h('bdi', { dir: 'ltr', class: 'code agent__id' }, a.name)),
        h('div', { class: 'agent__role' }, a.type === 'fast' ? N.t('agent.fast.role') : p.role, model),   /* Faddi: «فادي · الاختبار السريع» (2026-12-07) */
        statusPill(a.status || 'done'),
        a.last && a.last.text ? h('p', { class: 'agent__doing', title: N.fmt.msg(a.last), dir: 'auto' }, N.fmt.msg(a.last)) : h('p', { class: 'agent__doing muted', text: N.t('common.nothing') })),
      lease(a));
  }

  /* agentChip(name or agent) : character at 32 px + name */
  function agentChip(x) {
    var a = typeof x === 'string' ? { name: x, type: guessType(x) } : (x || {});
    var names = String(a.name || '').split(/,\s*/);
    var c = charOf(a.character ? a : { type: guessType(names[0]) });
    return h('span', { class: 'achip ag-' + c, style: { '--ag': 'var(--ag-' + c + ')' } }, face(c, 28, a.state || false), cname(c), h('bdi', { dir: 'ltr', class: 'code achip__id' }, a.name || ''));
  }

  N.ui.agentCard = agentCard;
  N.ui.agentChip = agentChip;
  N.ui.lease = lease;
  N.ui.face = face;
  N.ui.faceFig = faceFig;
  N.ui.cname = cname;
  N.ui.faceState = faceState;
  N.ui.guessType = guessType;
  N.ui.persona = persona;
})(window.NJQA);
