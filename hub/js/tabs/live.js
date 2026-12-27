/* «الآن / Live» (ARCHITECTURE 10.1, ui-spec 6.1). Fixed block order:
   needs-you strip · staleness chip · per active run: batch strip, crew (director + monitor), service cards
   (state line, estimate (finish clock, spent -> ~est. tokens per model), pause / resume / stop, 4 guard chips that open their detail,
   notes bar, budget bar with per-model split, agents, lease timers, walls, five tiles, folds),
   findings funnel, folded feed and lessons. Nothing running -> one calm card.
   Keyed rendering: a store change re-renders only the cards whose data changed. One 1 s ticker for lease figures,
   only while this tab is shown and the window is visible. */
(function (N) {
  'use strict';
  var h = N.dom.h;
  var ROLE_ORDER = { leader: 0, tester: 1, fast: 1, scavenger: 2, harvester: 3, automator: 3.5, judge: 3.6, scribe: 3.7, data: 3.8, regression: 3.85, security: 3.9, maintainer: 3.95, other: 4, monitor: 5, director: 6 };
  var LIVE_ST = { working: 1, sleeping: 1, walled: 1, reported: 1 };
  var root, els = {}, shown = false, tickT = 0, tickN = 0, unsub = [];

  function t(k, p) { return N.t(k, p); }
  var bdiNum = N.ui.bdiNum;
  function minsSince(iso) { return iso ? Math.max(0, Math.round((Date.now() - +new Date(iso)) / 60000)) : 0; }
  function fmtTok(n) { return n >= 1e6 ? N.fmt.num(n / 1e6, 2) + 'M' : N.fmt.num(Math.round(n / 1000)) + 'k'; }
  function sortAgents(list) {
    return list.slice().sort(function (a, b) {
      return (ROLE_ORDER[a.type] - ROLE_ORDER[b.type]) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    });
  }

  /* Status pills that changed state between renders play motion #3 (old colour fades out, ring, icon rise). */
  function carryPills(oldEl, newEl) {
    if (!oldEl) return;
    var old = Object.create(null);
    oldEl.querySelectorAll('[data-pid]').forEach(function (p) { old[p.getAttribute('data-pid')] = p; });
    newEl.querySelectorAll('[data-pid]').forEach(function (p) {
      var o = old[p.getAttribute('data-pid')];
      var pill = p.classList.contains('pill') ? p : p.querySelector('.pill');
      var opill = o && (o.classList.contains('pill') ? o : o.querySelector('.pill'));
      if (!pill || !opill || opill.getAttribute('data-st') === pill.getAttribute('data-st')) return;
      pill.style.setProperty('--pill-prev', getComputedStyle(opill).backgroundColor);
      pill.classList.add('is-changed');
    });
  }
  function pid(el, id) { el.setAttribute('data-pid', id); return el; }

  /* ------------------------------------------------------------ service card */
  function modelSplit(tk) {
    var m = { opus: 0, sonnet: 0, haiku: 0 };
    if (!tk) return m;
    var roles = tk.roles || {};
    for (var r in roles) for (var k in m) if (roles[r][k]) m[k] += roles[r][k].fresh || 0;
    return m;
  }

  /* ------------------------------------------------------------ estimate (2026-11-10): finish clock and tokens, spent -> ~est. */
  function fmtK(k) { return fmtTok((k || 0) * 1000); }
  function estimateBlock(s) {
    var e = s.estimate, head = h('h4', { class: 'blk__h' }, h('span', { class: 'blk__emo', attrs: { 'aria-hidden': 'true' } }, ':lease:'), t('card.est.title'));
    if (!e) return h('section', { class: 'svc__blk svc__est svc__est--none' }, head, h('p', { class: 'nothing', text: t('card.est.none') }));
    var halted = s.state === 'paused' || s.state === 'partial' || s.state === 'complete';
    var mins = Math.round((+new Date(e.finish_at) - Date.now()) / 60000);
    var late = !halted && e.slipped && e.slipped.finish;
    var fig = halted ? t('card.est.halted') : late ? ':warn: ' + t('card.est.late', { n: Math.max(1, -mins) }) : t('card.est.in', { n: Math.max(0, mins) });
    var rows = [['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku'], ['total', t('card.est.total')]].map(function (m) {
      var sp = (e.spent_k || {})[m[0]] || 0, es = (e.tokens_k || {})[m[0]] || 0, over = sp > es;
      return h('li', { class: 'est__row' + (m[0] === 'total' ? ' est__row--total' : '') + (over ? ' is-over' : ''), data: { model: m[0] } },
        h('span', { class: 'legend__w' }, m[1]),
        h('bdi', { dir: 'ltr', class: 'num est__fig' }, (over ? ':warn: ' : '') + fmtK(sp) + ' → ~' + fmtK(es)));
    });
    return h('section', { class: 'svc__blk svc__est' + (late || (e.slipped && e.slipped.tokens) ? ' is-slipped' : ''), data: { est: '1' } },
      h('div', { class: 'gauge-w__head' }, head,
        h('span', { class: 'gauge-w__end' }, h('bdi', { dir: 'ltr', class: 'num gauge-w__fig est__clock' }, '~' + N.fmt.hm(e.finish_at)), h('span', { class: 'est__rel', text: fig }))),
      /* estimate v2 (2026-11-16): a range, never one number; Nader's own waits; the budget against the worst case; one plain line why it moved */
      e.range ? h('p', { class: 'est__range' }, t('card.est.range', { likely: N.fmt.hm(e.range.likely_at), best: N.fmt.hm(e.range.best_at), worst: N.fmt.hm(e.range.worst_at) })) : null,
      e.tokens_range_k ? h('p', { class: 'est__range' }, t('card.est.tokrange', { likely: fmtK(e.tokens_range_k.likely), worst: fmtK(e.tokens_range_k.worst) })) : null,
      e.waits_min && e.waits_min.worst ? h('p', { class: 'muted est__waits' }, t('card.est.waits', { n: e.waits_min.likely || 0, m: e.waits_min.worst })) : null,
      e.budget && e.budget.worst_over ? h('p', { class: 'est__over' }, t('card.est.overstop', { worst: fmtK(e.budget.likely_over ? e.tokens_range_k.likely : e.tokens_range_k.worst), stop: fmtK(e.budget.stop_k) })) : null,
      e.orig && e.orig.finish_at && e.orig.finish_at !== e.finish_at ? h('p', { class: 'muted est__moved' }, t('card.est.moved', { time: N.fmt.hm(e.orig.finish_at) })) : null,
      e.why && (e.why.ar || e.why.en) ? h('p', { class: 'est__why' }, t('card.est.why', { why: (N.i18n.lang === 'ar' ? e.why.ar : e.why.en) || e.why.ar || e.why.en })) : null,
      h('ul', { class: 'est__rows' }, rows),
      h('p', { class: 'muted est__meta' }, t('card.est.by', { by: e.by || '?', time: N.fmt.hm(e.at) }),
        e.refreshed_at ? ' · ' + t('card.est.refreshed', { time: N.fmt.hm(e.refreshed_at) }) : '', e.basis ? ' · ' : '', e.basis ? h('bdi', { dir: 'auto' }, e.basis) : null));
  }

  /* ------------------------------------------------------------ pause / resume / stop (2026-11-10)
     Each button asks first (in place), then calls the bridge; the work stops at every agent's next lease check. */
  var ctlAsk = null;   /* {key, action}: the confirmation that is open */
  function controlBar(s, runId) {
    var c = s.control, st = s.state;
    if (st === 'complete' || (st === 'partial' && !(c && c.action === 'stop'))) return null;
    var wrap = h('div', { class: 'svc__ctl', data: { ctl: s.key } });
    function line() {
      var who = c && c.by ? c.by : '', time = c ? N.fmt.hm(c.at) : '';
      if (c && c.action === 'resume') return c.waiting ? t('control.resuming', { time: time }) : t('control.resumed', { time: time });
      if (c && c.action === 'stop') return c.settled ? t('control.stopped', { time: time, who: who }) : t('control.stopping', { n: (c.pending || []).length });
      if (c && c.action === 'pause' && !c.settled) return t('control.pausing', { n: (c.pending || []).length, names: (c.pending || []).join(', ') });
      if (st === 'paused') return t('control.paused', { time: time, who: who });
      return '';
    }
    function paint() {
      N.dom.clear(wrap);
      var up = N.bridge.state() === 'up', halted = (c && c.action !== 'resume') || st === 'paused';
      var txt = line();
      if (txt) wrap.appendChild(h('p', { class: 'ctl__line', text: txt }, c && c.handoffs && c.handoffs.length ? h('span', { class: 'muted' }, ' · ' + t('control.handoffs', { n: c.handoffs.length })) : null));
      if (ctlAsk && ctlAsk.key === s.key) {
        var a = ctlAsk.action;
        wrap.appendChild(h('p', { class: 'ctl__ask', attrs: { role: 'alert' } }, t('control.confirm.' + a, { key: s.key })));
        wrap.appendChild(h('div', { class: 'ctl__btns' },
          h('button', { type: 'button', class: 'btn btn--accent ctl__yes', data: { action: a }, on: { click: function (ev) {
            var b = ev.currentTarget; b.disabled = true;
            N.bridge.call('service.control', { run: runId, key: s.key, action: a, confirm: true }).then(function (r) {
              ctlAsk = null; paint();
              N.toast(r && r.noop ? 'control.noop' : 'control.done.' + a);
            }, function (e) {
              b.disabled = false;
              N.toast('control.failed', { params: { msg: N.bridge.errText(e) } });
            });
          } } }, t('control.yes')),
          h('button', { type: 'button', class: 'btn ctl__no', on: { click: function () { ctlAsk = null; paint(); } } }, t('control.no'))));
        return;
      }
      var defs = [];
      if (halted || (c && c.action === 'resume' && c.waiting)) { if (!(c && c.action === 'resume')) defs.push(['resume', ':play:']); }
      else defs.push(['pause', ':pause:']);
      if (!(c && c.action === 'stop') && st !== 'partial') defs.push(['stop', ':stop:']);
      if (!defs.length) return;
      wrap.appendChild(h('div', { class: 'ctl__btns' }, defs.map(function (d) {
        return h('button', { type: 'button', class: 'btn ctl__btn' + (d[0] === 'resume' ? ' btn--accent' : ''), data: { action: d[0] }, disabled: !up, title: up ? null : t('control.nobridge'),
          on: { click: function () { ctlAsk = { key: s.key, action: d[0] }; paint(); } } },
          h('span', { attrs: { 'aria-hidden': 'true' } }, d[1]), h('span', { text: t('control.' + d[0]) }));
      })));
      if (!up) wrap.appendChild(h('p', { class: 'muted ctl__hint', text: t('control.nobridge') }));
    }
    paint();
    return wrap;
  }

  /* ------------------------------------------------------------ test mode (2026-11-10; parts 2026-11-16)
     After the ticket harvest the director asks once (needs-nader-mode.md). The mode is a set of parts: notes · scavenge · script (Sani's
     automation package). «Full» is one exclusive pick (all three); the three «… only» toggles combine; Confirm sends the parts.
     The card then shows the chosen parts as one line. */
  var PARTS = [['notes', ':note:'], ['scavenge', ':scavenger:'], ['script', ':agent:']];
  function partsText(parts, fast) {
    return fast ? t('mode.fast') : parts.map(function (p) { return t('mode.part.' + p); }).join(' + ');
  }
  /* Nader 2026-12-07: :bolt: the card's badge, and the Review header's line, from s.fast {leaderless, harvest:{state,date}} (mcp/lib/project.mjs fastOf) */
  function fastHarvest(f) { return f && f.harvest && f.harvest.state === 'copied' ? t('mode.fast.harvest', { date: f.harvest.date }) : t('mode.fast.noharvest'); }
  function fastBadge(s) {
    if (!s.fast) return null;
    var lead = s.fast.leaderless === true ? ' · ' + t('mode.fast.lead') : s.fast.leaderless === false ? ' · ' + t('mode.fast.leader') : '';
    return h('p', { class: 'svc__fast', data: { leaderless: String(s.fast.leaderless) } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':bolt: '), t('mode.fast.badge') + lead + ' · ' + fastHarvest(s.fast));
  }
  N.ui.fastBadge = fastBadge;
  N.ui.batchHeads = function () { return document.querySelectorAll('.batch__head'); };   /* the batch header cards on Live (the crew section adds its faces to them) */
  function modeBlock(s, runId) {
    if (s.mode) {
      var parts = s.mode_parts || { notes: ['notes'], scavenge: ['scavenge'], full: ['notes', 'scavenge'], script: [], fast: ['notes'] }[s.mode] || [];
      return h('div', { class: 'svc__modewrap' }, h('p', { class: 'svc__mode svc__mode--set', data: { mode: s.mode, parts: parts.join(',') } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':flask: '),
        t('mode.label'), ': ', h('strong', { text: partsText(parts, s.mode === 'fast') }), s.mode_by ? h('span', { class: 'muted' }, ' · ' + s.mode_by) : null), fastBadge(s));
    }
    if (!s.mode_pending) return null;
    var up = N.bridge.state() === 'up';
    /* Nader 2026-12-07: four buttons, :bolt: first and alone; the other three combine (all three = the old «full»). Picking :bolt: clears the rest and the reverse. */
    var pick = {};   // {fast:true} or any of {notes, scavenge, script}
    var btns = {}, ok;
    var all = PARTS.map(function (p) { return p[0]; });
    function chosen() { return pick.fast ? ['fast'] : all.filter(function (p) { return pick[p]; }); }
    function sync() {
      Object.keys(btns).forEach(function (k) { btns[k].setAttribute('aria-pressed', pick[k] ? 'true' : 'false'); btns[k].classList.toggle('btn--accent', !!pick[k]); });
      ok.disabled = !up || !chosen().length;
    }
    function toggle(k) {
      if (k === 'fast') pick = pick.fast ? {} : { fast: true };
      else { delete pick.fast; pick[k] = !pick[k]; }
      sync();
    }
    var defs = [['fast', ':bolt:']].concat(PARTS);
    var row = h('div', { class: 'ctl__btns' }, defs.map(function (m) {
      var b = h('button', { type: 'button', class: 'btn', data: { mode: m[0] }, attrs: { 'aria-pressed': 'false' }, disabled: !up, title: up ? t('mode.' + m[0] + '.sub') : t('control.nobridge'),
        on: { click: function () { toggle(m[0]); } } },
        h('span', { attrs: { 'aria-hidden': 'true' } }, m[1] + ' '), h('span', { text: t('mode.' + m[0]) }),
        m[0] === 'fast' && s.fast_recommended ? h('span', { class: 'chip mode__rec', text: t('mode.rec') }) : null);
      btns[m[0]] = b;
      return b;
    }));
    ok = h('button', { type: 'button', class: 'btn btn--accent mode__ok', disabled: true, text: t('mode.confirm'),
      on: { click: function () {
        var parts = chosen(); if (!parts.length) return;
        ok.disabled = true;
        N.bridge.call('service.mode', pick.fast ? { run: runId, key: s.key, mode: 'fast' } : { run: runId, key: s.key, parts: parts }).then(function () {
          N.toast(N.t('mode.done', { mode: partsText(parts, pick.fast) }));
        }, function (e) { ok.disabled = false; N.toast('control.failed', { params: { msg: N.bridge.errText(e) } }); });
      } } });
    row.appendChild(ok);
    return h('section', { class: 'svc__blk svc__mode', attrs: { role: 'group', 'aria-labelledby': 'mode-h-' + s.key } },
      h('h4', { class: 'blk__h', id: 'mode-h-' + s.key }, h('span', { class: 'blk__emo', attrs: { 'aria-hidden': 'true' } }, ':flask:'), t('mode.ask')),
      row,
      s.fast_recommended && s.fast_reason ? h('p', { class: 'mode__why', lang: 'ar', dir: 'rtl', text: s.fast_reason }) : null,
      h('ul', { class: 'muted mode__subs' }, defs.map(function (m) { return h('li', null, h('strong', { text: t('mode.' + m[0]) }), ': ', t('mode.' + m[0] + '.sub')); })),
      up ? null : h('p', { class: 'muted ctl__hint', text: t('control.nobridge') }));
  }

  /* ------------------------------------------------------------ browser mode (2026-11-16): HEADED / HEADLESS per service, default HEADED.
     <S>/browser.json via the bridge (service.browser; MCP twin set_browser_mode). Reaches browsers opened after it. */
  function browserBlock(s, runId) {
    var up = N.bridge.state() === 'up', cur = s.browser === 'headless' ? 'headless' : 'headed';
    return h('div', { class: 'svc__browser', attrs: { role: 'group', 'aria-label': t('browser.label') } },
      h('div', { class: 'ctl__btns' }, ['headed', 'headless'].map(function (m) {
        return h('button', { type: 'button', class: 'btn' + (m === cur ? ' btn--accent' : ''), data: { browser: m }, attrs: { 'aria-pressed': m === cur ? 'true' : 'false' }, disabled: !up, title: up ? null : t('control.nobridge'),
          on: { click: function (ev) {
            if (m === cur) return;
            var b = ev.currentTarget; b.disabled = true;
            N.bridge.call('service.browser', { run: runId, key: s.key, mode: m }).then(function () {
              N.toast(N.t('browser.done', { mode: m.toUpperCase() }));
            }, function (e) { b.disabled = false; N.toast('control.failed', { params: { msg: N.bridge.errText(e) } }); });
          } } }, m.toUpperCase());
      })),
      h('p', { class: 'muted ctl__hint', text: t('browser.hint') }));
  }

  function serviceCard(s, ctx) {
    var tk = ctx.tokens && ctx.tokens.services ? ctx.tokens.services[s.key] : null;
    // 2026-12-09: the service's own budget (a per-task limit, tokens.py writes it on the service) before the run-wide default
    var budget = ((tk && tk.budget_k) || (ctx.tokens && ctx.tokens.budget_k) || 3000) * 1000, stop = ((tk && tk.stop_k) || (ctx.tokens && ctx.tokens.stop_k) || 4000) * 1000;
    var fresh = tk && tk.total ? tk.total.fresh : (s.tokens_total ? s.tokens_total * 1000 : 0);
    var vc = s.verdicts || {}, done = 0;
    N.verdicts.order.forEach(function (k) { done += vc[k] || 0; });
    var total = s.notes_total || done;
    var agents = sortAgents(ctx.agents.filter(function (a) { return a.service === s.key; }));
    var now = agents.filter(function (a) { return LIVE_ST[a.status]; });
    var past = agents.filter(function (a) { return !LIVE_ST[a.status]; });
    var walls = ctx.walls.filter(function (w) { return w.service === s.key; });
    var openW = walls.filter(function (w) { return w.state === 'open'; });
    var closedW = walls.filter(function (w) { return w.state !== 'open'; });
    var ran = minsSince(s.started);

    var head = h('header', { class: 'svc__head' },
      h('div', { class: 'svc__title' },
        h('h3', { class: 'svc__name', lang: 'ar', dir: 'rtl' }, s.name_ar || s.key),
        h('p', { class: 'svc__codes' }, h('bdi', { dir: 'ltr', class: 'code' }, s.key), s.code ? h('bdi', { dir: 'ltr', class: 'code' }, s.code) : null,
          s.task ? h('bdi', { dir: 'ltr', class: 'code muted' }, 'Task ' + s.task) : null)),
      h('div', { class: 'svc__verdict' }, pid(N.verdicts.pill(s.state), 'state:' + s.key),
        h('p', { class: 'svc__line' }, t('live.svc.line', { done: done, total: total, min: ran })), learnChip(s)));

    var split = modelSplit(tk);
    var pct = budget ? fresh / budget : 0;
    var word = fresh >= stop ? ':blocked: ' + t('live.tok.stop') : pct >= 1 ? ':not-fixed: ' + t('live.tok.over') : pct >= 0.8 ? ':warn: ' + t('live.tok.near') : '';
    var tok = h('section', { class: 'svc__blk' },
      h('div', { class: 'gauge-w__head' }, h('span', { class: 'gauge-w__label', text: t('live.tok.title') }),
        h('span', { class: 'gauge-w__end' }, h('span', { class: 'gauge-w__word' }, word), h('bdi', { dir: 'ltr', class: 'num gauge-w__fig' }, fmtTok(fresh) + ' / ' + fmtTok(budget)))),
      N.ui.stack([
        { key: 'opus', value: split.opus, tone: 'accent', label: 'Opus', text: fmtTok(split.opus) },
        { key: 'sonnet', value: split.sonnet, tone: 'st-running', label: 'Sonnet', text: fmtTok(split.sonnet) },
        { key: 'haiku', value: split.haiku, tone: 'ag-monitor', label: 'Haiku', text: fmtTok(split.haiku) }],
        Math.max(budget, fresh), { label: t('live.tok.title'), limit: budget }),
      s.guards && s.guards.budget && s.guards.budget.state === 'fail' ? h('p', { class: 'svc__stop' }, ':blocked: ', t('live.tok.stopLine', { k: fmtTok(stop) })) : null);

    var notes = h('section', { class: 'svc__blk' },
      h('div', { class: 'gauge-w__head' }, h('span', { class: 'gauge-w__label', text: t('live.notes.title') }),
        h('span', { class: 'gauge-w__end' }, h('bdi', { dir: 'ltr', class: 'num gauge-w__fig' }, done + ' / ' + total))),
      N.ui.stack(N.verdicts.shown.map(function (k) {
        var g = N.verdicts.get(k);
        return { key: k, value: vc[k] || 0, tone: 'st-' + g.token, label: N.verdicts.word(k), emoji: g.emoji };
      }), total, { label: t('live.notes.title') }));

    var agentsBlk = h('section', { class: 'svc__blk' },
      h('h4', { class: 'blk__h' }, h('span', { class: 'blk__emo', attrs: { 'aria-hidden': 'true' } }, ':people:'), t('live.agents.now'), ' ', bdiNum(now.length)),
      s.fast && s.fast.leaderless === true && now.length ? h('p', { class: 'muted svc__lead', text: ':bolt: ' + t('mode.fast.lead') }) : null,   /* no leader agent exists: the director leads (2026-12-07) */
      now.length ? h('div', { class: 'agents' }, now.map(function (a) { return pid(N.ui.agentCard(a, { needs: ctx.asking }), 'agent:' + a.name); }))
        : h('p', { class: 'nothing', text: t('live.agents.none') }),
      past.length ? N.ui.fold('past:' + s.key, t('live.agents.past'), past.length, function () {
        return h('div', { class: 'agents agents--c' }, past.map(function (a) { return N.ui.agentCard(a, { compact: true, needs: ctx.asking }); }));
      }) : null);

    var wallsBlk = h('section', { class: 'svc__blk' },
      h('h4', { class: 'blk__h' }, h('span', { class: 'blk__emo', attrs: { 'aria-hidden': 'true' } }, ':wall:'), t('live.walls.open'), ' ', bdiNum(openW.length)),
      openW.length ? h('div', { class: 'walls' }, openW.map(N.ui.wallCard)) : h('p', { class: 'nothing', text: t('live.walls.none') }),
      closedW.length ? N.ui.fold('walls:' + s.key, t('live.walls.closed'), closedW.length, function () { return h('div', { class: 'walls' }, closedW.map(N.ui.wallCard)); }) : null);

    var tiles = h('div', { class: 'tiles tiles--5' }, ['fixed', 'not-fixed', 'too-new', 'not-delivered', 'blocked'].map(function (k) {
      var g = N.verdicts.get(k);
      return N.ui.tile({ label: N.verdicts.word(k), emoji: g.emoji, value: vc[k] || 0, tone: g.token });
    }));

    var feed = ctx.feed.filter(function (e) { return e.service === s.key; });
    var lessons = ctx.lessons.filter(function (l) { return l.service === s.key; });
    var folds = h('div', { class: 'svc__folds' },
      N.ui.fold('routes:' + s.key, t('live.routes'), (s.routes || []).length, function () {
        return (s.routes || []).length ? h('ul', { class: 'routes' }, s.routes.map(function (r) {
          return h('li', null, h('bdi', { dir: 'ltr', class: 'code' }, r.id), ' · ', h('span', { class: 'read' }, r.title || ''), ' · ',
            h('span', { class: 'muted' }, t('live.routes.notes', { n: (r.notes || []).length })),
            (r.agents || []).length ? h('span', { class: 'muted' }, ' · ', h('bdi', { dir: 'ltr', class: 'code' }, r.agents.join(', '))) : null);
        })) : N.ui.nothing();
      }),
      N.ui.fold('feed:' + s.key, t('live.feed'), feed.length, function () { return feedList(feed); }),
      N.ui.fold('lessons:' + s.key, t('live.lessons'), lessons.length, function () { return lessonList(lessons); }));

    var openNeeds = (ctx.needs || []).filter(function (n) { return n.service === s.key && N.needs.live(n); });
    return h('article', { class: 'svc card', data: { service: s.key, state: s.state } },
      head, modeBlock(s, ctx.run), browserBlock(s, ctx.run), estimateBlock(s), controlBar(s, ctx.run),
      N.ui.guardChips(s.guards, { run: ctx.run, key: s.key, walls: openW, needs: openNeeds }), notes, tok, agentsBlk, wallsBlk, tiles, folds);
  }

  /* Nader 2026-11-17: the background learner, a small chip beside the state; nothing modal, nothing to click. */
  function learnChip(s) {
    var l = s.learn;
    if (!l) return null;
    var tip = l.state === 'done' ? t('live.learn.done.tip', { n: l.new || 0, u: l.updated || 0, d: l.drafts || 0 }) : '';
    return h('span', { class: 'rpill ' + (l.state === 'running' ? 'st-running' : l.state === 'failed' ? 'st-blocked' : 'st-fixed'), data: { learn: l.state }, attrs: tip ? { title: tip } : {} },
      t('live.learn.' + l.state));
  }

  function feedList(feed) {
    if (!feed.length) return N.ui.nothing();
    return h('ol', { class: 'feed' }, feed.slice().reverse().map(function (e) {
      return h('li', null, h('bdi', { dir: 'ltr', class: 'num muted' }, N.fmt.hm(e.at)), ' ', h('bdi', { dir: 'ltr', class: 'code feed__k' }, e.kind || ''), ' ', h('span', { dir: 'auto' }, N.fmt.msg(e)));
    }));
  }
  function lessonList(ls) {
    if (!ls.length) return N.ui.nothing();
    return h('ul', { class: 'lessons read' }, ls.map(function (l) {
      return h('li', null, h('bdi', { dir: 'ltr', class: 'code' }, l.cause || ''), (l.repeats > 1 ? h('span', { class: 'rpill st-not-fixed' }, ':refresh: ' + t('live.lesson.repeat', { n: l.repeats })) : null), ' ', l.rule);
    }));
  }

  /* ------------------------------------------------------------ the grid header (one for the app: its director and monitor) */
  function crew(run) {
    return N.ui.runCrew ? N.ui.runCrew(run) : null;   /* director and monitor, always while a work is open (crew-section.js) */
  }

  /* agents with an open Need in this run: their faces wave (brand/characters/reactions.js) */
  function askingOf(run) {
    var m = {};
    (run.needs || []).forEach(function (n) { if (N.needs.live(n)) { var w = N.ui.needsAsker(n); if (w) m[w] = true; } });
    return m;
  }

  function gridHead(items, crewRun) {
    var n = items.length, cnt = {};
    items.forEach(function (i) { cnt[i.vm.state] = (cnt[i.vm.state] || 0) + 1; });
    var done = cnt.done || 0;
    var g = N.ui.gauge({ label: t('work.st.done'), value: done, total: n, text: done + ' / ' + n, valuetext: t('live.batch.done', { n: done, total: n }) });
    var line = ['needs', 'running', 'wall', 'paused', 'done'].filter(function (k) { return cnt[k]; }).map(function (k) { return N.ui.workStates.emoji(k) + ' ' + N.ui.workStates.word(k) + ' ' + cnt[k]; }).join(' · ');
    return h('header', { class: 'batch__head card' },
      h('div', { class: 'batch__verdict' }, pid(N.verdicts.pill('running'), 'run:' + crewRun.id),
        h('div', null, h('h2', { class: 'batch__title' }, t('work.head.title', { n: n })), h('p', { class: 'muted', text: line }))),
      h('div', { class: 'batch__g' }, g), crew(crewRun));
  }

  function stale(on) {
    var hb = N.store.get('heartbeat'), at = hb && hb.monitor && hb.monitor.alive_at;
    var age = at ? (Date.now() - +new Date(at)) / 1000 : Infinity;
    if (!on || age <= 90) return null;
    return h('p', { class: 'stale', attrs: { role: 'note' } }, ':warn: ',
      at ? t('live.stale', { n: Math.round(age / 60) }) : t('live.stale.never'));
  }

  /* ------------------------------------------------------------ the :plus: button (one on the tab: in the tools row, or in the empty card when the row is hidden) */
  function newBtn() {
    return h('button', { type: 'button', class: 'btn btn--accent work-new', data: { act: 'work-new' }, on: { click: function () { N.ui.workNew(); } } },
      h('span', { attrs: { 'aria-hidden': 'true' } }, ':plus: '), h('span', { text: t('work.new') }));
  }

  /* ------------------------------------------------------------ empty state: no DEMO-only command, the :plus: button instead */
  var revAsked = Object.create(null);
  function emptyCard(withNew) {
    var hist = N.store.get('history', 'all') || N.store.get('history');
    var runs = (hist && hist.runs) || N.store.list('run').map(function (r) { return r.data; });
    runs = runs.filter(Boolean).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1; });
    var last = runs[0];
    var undec = last ? (last.undecided != null ? last.undecided : 0) : 0;
    var lastRun = last && N.store.get('run', last.id);
    /* waiting per service: the Review's own live count (decisions made since the run was indexed) when its page is loaded, else the run's */
    var RV = N.reviewS, wait = function (s) { var c = RV && RV.liveCounts ? RV.liveCounts(last.id, s.key) : null; return c ? c.need - c.decided : (s.decision_counts && s.decision_counts.undecided) || 0; };
    if (lastRun && lastRun.services && N.live && N.live.watch) lastRun.services.forEach(function (s) {   /* a cold open has no Review page loaded yet: ask for it once (same stem as history2.js) */
      var stem = 'review-' + last.id + '-' + s.key; if (!revAsked[stem]) { revAsked[stem] = 1; N.live.watch(stem); }
    });
    if (lastRun && lastRun.services) undec = lastRun.services.reduce(function (a, s) { return a + wait(s); }, 0);
    /* the button opens the first service that still has decisions waiting, not simply the first service */
    var withWork = lastRun && (lastRun.services || []).filter(wait)[0];
    var firstKey = withWork ? withWork.key : lastRun && lastRun.services && lastRun.services[0] ? lastRun.services[0].key : (last && last.services && last.services[0] ? last.services[0].key : null);
    var vc = last && last.verdicts ? last.verdicts : {};
    return h('section', { class: 'empty card' },
      h('div', { class: 'empty__face' }, N.ui.faceFig('monitor', 64, 'idle')),
      h('div', { class: 'empty__body' },
        h('h2', { class: 'empty__title' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':theme-dark: '), t('live.empty.title')),
        last ? h('p', { class: 'read' }, t('live.empty.last'), ' ', bdiNum(last.date), ' · ', last.title || '') : h('p', { class: 'read', text: t('live.empty.noRuns') }),
        last ? h('ul', { class: 'vcounts' }, N.verdicts.order.filter(function (k) { return vc[k]; }).map(function (k) {
          var g = N.verdicts.get(k);
          return h('li', { class: 'vcount st-' + g.token }, h('span', { attrs: { 'aria-hidden': 'true' } }, g.emoji), ' ', N.verdicts.word(k), ' ', bdiNum(vc[k]));
        })) : null,
        last && undec ? h('button', { type: 'button', class: 'btn btn--accent', data: { act: 'open-waiting' },
          on: { click: function () { N.router.go('review', { run: last.id, key: firstKey }); } } }, ':inbox: ', t('live.empty.waiting', { n: undec })) : null,
        withNew ? h('div', { class: 'empty__start' }, h('span', { class: 'muted', text: t('live.empty.start') }), newBtn()) : null));
  }

  /* ------------------------------------------------------------ filter clusters for the grid */
  function clustersOf(items) {
    var seen = { project: {}, type: {}, platform: {}, state: {} };
    items.forEach(function (i) {
      seen.project[i.vm.project] = 1; seen.type[i.vm.type] = 1; seen.state[i.vm.state] = 1;
      i.vm.platforms.forEach(function (p) { seen.platform[p] = 1; });
    });
    var W = N.ui.workTypes, P = N.ui.workPlats, S = N.ui.workStates;
    return [
      { id: 'project', label: t('work.flt.project'), chips: Object.keys(seen.project).sort().map(function (p) { return { value: p, emoji: ':folder:', word: p || '–' }; }) },
      { id: 'type', label: t('work.flt.type'), chips: W.order.filter(function (x) { return seen.type[x]; }).map(function (x) { return { value: x, emoji: W.emoji[x], word: W.word(x) }; }) },
      { id: 'platform', label: t('work.flt.platform'), chips: P.order.filter(function (x) { return seen.platform[x]; }).map(function (x) { return { value: x, emoji: P.emoji[x], word: P.word(x) }; }) },
      { id: 'state', label: t('work.flt.state'), chips: S.order.filter(function (x) { return seen.state[x]; }).map(function (x) { return { value: x, emoji: S.emoji(x), word: S.word(x) }; }) }
    ];
  }
  function facetsOf(i) { return { project: i.vm.project, type: i.vm.type, platform: i.vm.platforms, state: i.vm.state }; }

  /* ------------------------------------------------------------ the focus view: the full service card of ONE work, with Back */
  var unwatch = null, watching = '';
  function watchRun(id) {
    if (watching === id) return;
    if (unwatch) { unwatch(); unwatch = null; }
    watching = id || '';
    if (id && N.live && N.live.watch) unwatch = N.live.watch('run-' + id);   /* an older run is fetched only while it is open */
  }
  function cardItem(s, ctx) {
    /* the item carries everything the card shows, so its hash changes exactly when the card must */
    return { s: s, a: ctx.agents.filter(function (a) { return a.service === s.key; }), w: ctx.walls.filter(function (w) { return w.service === s.key; }),
      t: ctx.tokens && ctx.tokens.services ? ctx.tokens.services[s.key] : null, f: ctx.feed.filter(function (e) { return e.service === s.key; }).length,
      l: ctx.lessons.filter(function (l) { return l.service === s.key; }).length, lang: N.i18n.lang, key: s.key, up: N.bridge.state(),
      nd: ctx.needs.filter(function (n) { return n.service === s.key && N.needs.live(n); }).map(function (n) { return n.id; }).join(),
      n: ctx.agents.filter(function (a) { return a.service === s.key && ctx.asking[a.name]; }).map(function (a) { return a.name; }).join() };
  }
  function backLink() {
    return h('a', { class: 'btn btn--ghost work-back', href: N.router.href('live'), attrs: { 'aria-label': t('work.back.sr') }, on: { click: function (e) { e.preventDefault(); N.router.go('live'); } } }, t('work.back'));
  }
  function renderFocus(p) {
    watchRun(p.run);
    var run = N.store.get('run', p.run), s = run && (run.services || []).filter(function (x) { return x.key === p.key; })[0];
    root.setAttribute('data-focus', p.key);
    var holder = els.focus;
    if (!s) {
      var loaded = !!run;   /* the run is here and has no such work: it is gone; not here yet: wait for it */
      N.dom.list(holder, [{ key: 'msg', loaded: loaded, lang: N.i18n.lang }], 'key', function () {
        return h('section', { class: 'work-focus' }, backLink(), h('p', { class: 'read work-focus__msg', text: t(loaded ? 'work.focus.gone' : 'work.focus.wait') }));
      });
      return;
    }
    var ctx = { run: run.id, needs: run.needs || [], agents: run.agents || [], walls: run.walls || [], tokens: run.tokens, feed: run.feed || [], lessons: run.lessons || [], asking: askingOf(run) };
    N.dom.list(holder, [{ key: 'work:' + run.id + '/' + s.key, c: cardItem(s, ctx) }], 'key', function (it, old) {
      var sec = h('section', { class: 'work-focus' }, backLink(), serviceCard(s, ctx),
        h('section', { class: 'batch__fn card' }, h('h3', { class: 'sec__h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':search: '), t('live.funnel')), N.ui.funnel(s.funnel || {})));
      carryPills(old, sec);
      if (!old) N.motion.enter(sec.querySelector('.svc'), 0);
      return sec;
    });
  }

  /* «بريد Jira»: the Jira emails of Outlook Classic, opened as a page of Live (#/live/mail); absent until the first look at Outlook */
  function renderMail() {
    var d = N.store.get('inbox'); if (!d) return;
    var seen = N.ls.get('njqa:inbox-seen', ''), n = d.items.filter(function (m) { return m.seen > seen; }).length;
    var note = d.reason ? t('ibx.r.' + d.reason) : t('ibx.checked', { at: N.fmt.hm(d.scanned) });
    N.dom.list(els.mail, [{ k: 'mail', n: n, note: note, lang: N.i18n.lang }], 'k', function () { return h('button', { type: 'button', class: 'card jmail', data: { act: 'jira-mail' }, attrs: { 'aria-label': t('ibx.open') },
      on: { click: function () { N.router.go('live', { mail: true }); } } },
      N.dom.icon('mail', 24), h('span', { class: 'jmail__t', text: t('ibx.title') }),
      h('span', { class: n ? 'jmail__new' : 'muted', text: n ? t('ibx.new', { n: n }) : t('ibx.noNew') }),
      h('span', { class: 'muted', text: note }),
      h('span', { class: 'jmail__go', attrs: { 'aria-hidden': 'true' } }, N.dom.icon('next', 20))); });   /* redrawn only when it changes: a press is never lost to a redraw */
  }

  var mailView = null;
  function renderMailPage() {
    var d = N.store.get('inbox'), lang = N.i18n.lang;
    if (!mailView || mailView.lang !== lang) { mailView = N.ui.inboxView(backLink()); mailView.lang = lang; N.dom.clear(els.mailPage).appendChild(mailView.el); mailView.draw(); }
    else if (mailView.data !== d) mailView.draw();
    mailView.data = d;
  }

  /* ------------------------------------------------------------ render */
  function renderGrid(all) {
    watchRun('');
    root.removeAttribute('data-focus');
    var pool = N.ui.workItems(all);
    var fb = N.ui.filterBar({ tab: 'live', emoji: ':search:', label: t('work.flt.label'), items: pool, facets: facetsOf, clusters: clustersOf(pool), hide: { cluster: 'state', value: 'archived' }, onChange: function () { render(); } });
    var shown = N.ui.workSort(fb.items), live = pool.filter(function (i) { return i.vm.lc !== 'archived'; });
    // the monitor only beats while a batch runs: a work waiting to start, paused or done is no reason to warn; one that needs Nader (OTP) is (Nader 2026-12-07)
    var st = stale(live.some(function (i) { return ['running', 'wall', 'needs', 'otp'].indexOf(i.vm.state) >= 0; }) ? true : null); if (st) els.stale.appendChild(st);

    /* tools row: the filter bar and the :plus: button; hidden when there is nothing at all (the empty card holds the :plus:) */
    N.dom.clear(els.tools);
    els.tools.hidden = !pool.length;
    if (pool.length) { if (fb.el) els.tools.appendChild(fb.el); els.tools.appendChild(newBtn()); }

    /* header: one for the app, the director and monitor of the newest run that has an open work */
    var crewRun = live.map(function (i) { return i.run; }).sort(function (a, b) { return a.id < b.id ? 1 : -1; })[0];
    N.dom.clear(els.head);
    var act = fb.items.filter(function (i) { return i.vm.lc !== 'archived'; });
    if (crewRun && act.length) els.head.appendChild(gridHead(act, crewRun));

    /* the grid, keyed by run/key: a store change redraws only the cards whose view model changed */
    var i = 0;
    N.dom.list(els.grid, shown.map(function (x) { return { k: x.id, vm: x.vm }; }), 'k', function (it, oldCard) {
      var c = N.ui.workCard(it.vm);
      carryPills(oldCard, c);
      if (!oldCard) N.motion.enter(c, i++);
      return c;
    });
    N.dom.clear(els.fempty);
    var e = fb.emptyEl(); if (e) els.fempty.appendChild(e);

    /* empty state: nothing open and nothing filtered away */
    N.dom.clear(els.empty);
    if (!shown.length && !fb.active) { els.empty.appendChild(emptyCard(!pool.length)); root.setAttribute('data-empty', ''); } else root.removeAttribute('data-empty');

    /* findings, events and lessons of the works on show, together */
    N.dom.clear(els.foot);
    if (shown.length) {
      var runs = {}; shown.forEach(function (x) { runs[x.run.id] = x.run; });
      var keys = {}; shown.forEach(function (x) { keys[x.id] = 1; });
      var inShown = function (r) { return function (e) { return !e.service || keys[r.id + '/' + e.service]; }; };
      var feed = [], lessons = [], fsum = { found: 0, kept: 0, approved: 0, rejected: 0, questioned: 0, undecided: 0 };
      Object.keys(runs).forEach(function (id) { var r = runs[id]; feed = feed.concat((r.feed || []).filter(inShown(r))); lessons = lessons.concat((r.lessons || []).filter(inShown(r))); });
      shown.forEach(function (x) { var f = x.s.funnel || {}; for (var k in fsum) fsum[k] += f[k] || 0; });
      feed.sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
      els.foot.appendChild(h('div', { class: 'batch__foot' },
        h('section', { class: 'batch__fn card' }, h('h3', { class: 'sec__h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':search: '), t('live.funnel')), N.ui.funnel(fsum)),
        h('div', { class: 'batch__folds' },
          N.ui.fold('feed:all', t('live.feed.all'), feed.length, function () { return feedList(feed.slice(-200)); }),
          N.ui.fold('lessons:all', t('live.lessons.all'), lessons.length, function () { return lessonList(lessons); }))));
    }
  }

  function render() {
    if (!root) return;
    var all = N.store.list('run').map(function (r) { return r.data; }).filter(Boolean).sort(function (a, b) { return a.id < b.id ? -1 : 1; });
    /* the strip lists open needs from every run, past ones too, so it always matches the tab badge and the window title (QA-10) */
    var needs = [], names = {};
    all.forEach(function (r) { (r.needs || []).forEach(function (n) { if (N.needs.live(n)) needs.push(n); }); (r.services || []).forEach(function (s) { names[s.key] = s.name_ar; }); });
    /* a need from a run that is not running any more is still shown, but its face does not move: the idle Live loops nothing */
    var still = function (n) { return !all.some(function (r) { return r.active && (r.needs || []).indexOf(n) >= 0; }); };
    var strip = N.ui.needsStrip(needs, { services: names, still: still, onOpen: function (n) {
      var run = all.filter(function (r) { return (r.needs || []).indexOf(n) >= 0; })[0];
      /* a Review question opens the Review; every other request (a wall, a filing block, data, budget) opens the service's own Live page, where its
         walls, evidence and chips are; the Review is often not published yet then (Nader 2026-11-17: «افتح» led to «المراجعة لم تُنشر بعد») */
      N.router.go(n.kind === 'question' ? 'review' : 'live', { run: run && run.id, key: n.service });
    }, onDismiss: function (n) {
      var run = all.filter(function (r) { return (r.needs || []).indexOf(n) >= 0; })[0];
      var m = /^question\/[^/]+\/([^:]+):(.+)$/.exec(n.id);
      if (m) { var r = N.decide(run.id, n.service, m[1], m[2], { decision: null, note: '' }); return r && r.ok ? r : Promise.reject(new Error(r && r.error || 'decide')); }   /* a Review question: withdrawn, back to undecided */
      return N.bridge.call('need.dismiss', { run: run.id, key: n.service, id: n.id });
    }, onChange: function () { render(); if (N.needs.onChange) N.needs.onChange(); } });
    var hadStrip = !!els.needs.firstChild;
    N.dom.clear(els.needs);
    if (strip) { els.needs.appendChild(strip); if (!hadStrip) N.motion.enter(strip, 0); }
    N.dom.clear(els.stale);
    renderMail();

    var route = N.router.current(), focus = route.tab === 'live' && route.params.run && route.params.key ? route.params : null;
    var mail = route.tab === 'live' && !!route.params.mail;
    els.wrap.hidden = els.mail.hidden = !!focus || mail; els.focus.hidden = !focus; els.mailPage.hidden = !mail;
    if (!mail && mailView) { mailView = null; N.dom.clear(els.mailPage); }
    if (mail) {
      renderMailPage();
    } else if (focus) {
      renderFocus(focus);
    } else {
      renderGrid(all);
    }
    schedTick();
  }

  /* ------------------------------------------------------------ lease ticker (1 s figures, 5 s bars) */
  function schedTick() {
    clearTimeout(tickT); tickT = 0;
    if (!shown || document.visibilityState === 'hidden' || !root || !root.querySelector('.lease')) return;
    tickT = setTimeout(function () { tickN++; N.ui.lease.tick(root, tickN % 5 === 0); schedTick(); }, 1000);
  }

  function mount(el) {
    root = el;
    var page = h('div', { class: 'page tab-live' });
    el.appendChild(page); el = page;
    els.needs = h('div', { class: 'live__needs' });
    els.stale = h('div', { class: 'live__stale' });
    els.mail = h('div', { class: 'live__mail' });
    els.mailPage = h('div', { attrs: { hidden: true } });
    els.head = h('div', { class: 'live__head' });
    els.tools = h('div', { class: 'live__tools', attrs: { hidden: true } });
    els.fempty = h('div', { class: 'live__fempty' });
    els.grid = h('div', { class: 'work-grid', attrs: { 'aria-label': t('work.grid.label') } });
    els.empty = h('div', { class: 'live__empty' });
    els.foot = h('div', { class: 'live__foot' });
    els.wrap = h('section', { class: 'batch live__runs' }, els.head, els.tools, els.fempty, els.grid, els.empty, els.foot);
    els.focus = h('div', { class: 'live__focus', attrs: { hidden: true } });
    el.appendChild(h('h1', { class: 'page-title sr', text: t('tab.live') }));
    el.appendChild(els.needs); el.appendChild(els.stale); el.appendChild(els.mail); el.appendChild(els.mailPage); el.appendChild(els.wrap); el.appendChild(els.focus);
    var queued = 0;
    function soon() { if (!shown) return; if (queued) return; queued = requestAnimationFrame(function () { queued = 0; render(); }); }
    unsub.push(N.store.on('run', soon), N.store.on('history', soon), N.store.on('heartbeat', soon), N.store.on('env', soon), N.i18n.onChange(function () { if (shown) render(); }), N.hier.on(soon), N.decisions.on(soon), N.store.on('review', soon), N.store.on('inbox', soon));
    N.live.watch('inbox');
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && shown) render(); else schedTick(); });
  }

  N.tabs.register('live', {
    mount: mount,
    show: function () { shown = true; if (N.keys) N.keys.setScope && N.keys.setScope('live'); render(); },
    hide: function () { shown = false; clearTimeout(tickT); tickT = 0; watchRun(''); },
    render: render
  });
})(window.NJQA);
