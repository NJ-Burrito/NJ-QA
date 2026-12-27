/* review.js, part 2 of 2: code moved unchanged from the same file (split 2026-11-28 to keep each file readable); the parts share their state through NJQA.reviewS (`RV` below). Load order is fixed in index.html. */
(function (N) {
  'use strict';
  var RV = N.reviewS || (N.reviewS = {});
  var h = N.dom.h;
  function t(k, p) { return N.t(k, p); }
  var bdiNum = N.ui.bdiNum;
  function fileStem(run, key) { return 'review-' + run + '-' + key; }
  var runOf = RV.runOf;
  var serviceOf = RV.serviceOf, focusEl = RV.focusEl, taskMap = RV.taskMap, solid = RV.solid;
  function barOf(el) { var b = el && el.querySelector('.dbar'); return b && b._bar; }
  var FKEY = RV.FKEY;
  function fget(key) { return (N.ls.get(FKEY, {}) || {})[key] || {}; }

  /* ------------------------------------------------------------ parts that have landed (Nader 2026-11-17)
     review.parts / review.automation come from mcp/lib/automation-review.mjs: the automation script (handover + package README), and the notes and
     scavenging results so far. A service with no review.json yet gets a partial review (rv.partial) that shows only these; a published review
     shows the automation script after its notes. Visible words are Arabic and plain; file names sit in the collapsed technical detail. */
  function li(text, cls) { return h('li', { class: cls || null }, text); }
  function partState(rv, id) { var x = (rv.parts || []).filter(function (q) { return q.id === id; })[0]; return x ? x.state : null; }
  function automationSection(a, rv) {
    var c = a.check || {}, rs = (a.routes || []).filter(function (r) { return /موافق عليه|approved/i.test(r.status || ''); });
    var proven = (a.proven || []).filter(function (x) { return x.mark === ':done:'; }).length, np = (a.not_proven || []).length;
    var tf = a.tfs || {}, st = a.running ? 'running' : a.ready ? 'done' : 'partial';
    var rows = [li(t(a.running ? 'rv.auto.running' : a.ready ? 'rv.auto.ready' : 'rv.auto.partial')),
      li(t(c.state === 'pass' ? (c.final ? 'rv.auto.check.pass' : 'rv.auto.check.passNotFinal') : c.state === 'fail' ? 'rv.auto.check.fail' : 'rv.auto.check.none')),
      li(rs.length ? t('rv.auto.routes.n', { n: rs.length }) : t('rv.auto.routes.zero'))];
    if (rs.length && (rs[0].date || rs[0].time)) rows.push(h('li', { class: 'muted' }, ':clock: ', h('bdi', { dir: 'ltr', class: 'num' }, [rs[0].date, rs[0].time].filter(Boolean).join(' '))));
    if ((a.tickets || []).length) rows.push(h('li', { class: 'muted' }, ':doc: ' + t('rv.auto.tickets') + ': ', h('bdi', { dir: 'ltr', class: 'num' }, a.tickets.join(', '))));
    if (proven) rows.push(li(t('rv.auto.proven.n', { n: proven })));
    rows.push(li(np ? t('rv.auto.notproven.n', { n: np }) : t('rv.auto.notproven.zero')));
    rows.push(h('li', null, t(tf.state === 'pushed' ? 'rv.auto.tfs.pushed' : 'rv.auto.tfs.not'), (tf.pushes || []).length ? ': ' : null,
      (tf.pushes || []).length ? h('bdi', { dir: 'ltr', class: 'num' }, tf.pushes.map(function (q) { return [q.branch, q.sha].filter(Boolean).join(' '); }).join(' · ')) : null));
    var tech = [['rv.auto.t.handover', a.files && a.files.handover], ['rv.auto.t.readme', a.files && a.files.readme], ['rv.auto.t.package', a.files && a.files.package], ['rv.auto.t.check', c.text]]
      .filter(function (x) { return x[1]; });
    var folds = h('div', { class: 'rv-auto__folds' },
      (a.proven || []).length ? N.ui.fold('autoproven:' + RV.cur.key, t('rv.auto.f.proven'), a.proven.length, function () {
        return h('ul', { class: 'read' }, a.proven.map(function (x) { return li(x.mark + ' ' + x.text); })); }) : null,
      np ? N.ui.fold('autonot:' + RV.cur.key, t('rv.auto.f.notproven'), np, function () { return h('ul', { class: 'read' }, a.not_proven.map(function (x) { return li(':ring: ' + x); })); }) : null,
      tech.length ? N.ui.fold('autotech:' + RV.cur.key, t('rv.auto.f.tech'), null, function () {
        return h('ul', { class: 'read' }, tech.map(function (x) { return h('li', null, t(x[0]) + ': ', h('bdi', { dir: 'ltr', class: 'path' }, x[1])); })); }) : null);
    return h('section', { class: 'rv-sec rv-auto', data: { group: 'automation', st: st } },
      h('h2', { class: 'rv-sec__h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':agent: '), h('span', { text: t('rv.auto.title') }), ' ', h('span', { class: 'chip', text: t('rv.part.st.' + (partState(rv, 'script') || st)) })),
      h('div', { class: 'card' }, h('ul', { class: 'rv-auto__list read' }, rows), folds));
  }
  /* The runs of the automation package (EVIDENCE-PROPOSALS P10): per route, newest first, each with its state, result line, counts, request numbers,
     time, the first failure with its picture, and a link that opens the run's own index.html (RUN.md beside it). Everything printed from run.json
     is text (it comes from the portal and the server); the links are file URLs the projector already checked sit inside the service folder.
     A run made before the summary existed shows its link only; a run with neither link nor summary is not listed. */
  var RUN_ST = { passed: [':done:', 'rv.run.st.passed'], blocked: [':not-fixed:', 'rv.run.st.blocked'], stopped: [':dot:', 'rv.run.st.stopped'], unknown: [':ring:', 'rv.run.st.unknown'] };
  function link(url, text, cls) { return url ? h('a', { class: 'rv-run__a' + (cls ? ' ' + cls : ''), href: url, target: '_blank', rel: 'noopener', text: text }) : null; }
  function runCard(r) {
    var st = RUN_ST[r.state] || RUN_ST.unknown, c = r.counts, f = r.failure;
    var meta = [];
    if (c) {
      meta.push(t('rv.run.n.cp', { n: c.checkpoints }));
      if (c.failed) meta.push(t('rv.run.n.failed', { n: c.failed }));
      if (c.pictures) meta.push(t('rv.run.n.pic', { n: c.pictures }));
      if (c.pdfs) meta.push(t('rv.run.n.pdf', { n: c.pdfs }));
      if (c.videos) meta.push(t('rv.run.n.vid', { n: c.videos }));
      if (c.netFailed) meta.push(t('rv.run.n.net', { n: c.netFailed }));
      if (c.consoleErrors) meta.push(t('rv.run.n.con', { n: c.consoleErrors }));
      if (c.ms) meta.push(t('rv.run.n.min', { n: Math.max(1, Math.round(c.ms / 60000)) }));
    }
    return h('li', { class: 'rv-run', data: { run: r.label, st: r.state } },
      h('div', { class: 'rv-run__top' },
        h('span', { class: 'chip rv-run__chip', text: st[0] + ' ' + t(st[1]) }),
        r.at ? h('bdi', { dir: 'ltr', class: 'num rv-run__at' }, r.at) : null,
        r.version ? h('bdi', { dir: 'ltr', class: 'code muted' }, r.version) : null,
        r.env ? h('bdi', { dir: 'ltr', class: 'code muted' }, r.env) : null),
      r.result ? h('p', { class: 'rv-run__res read', text: r.result }) : h('p', { class: 'rv-run__res muted', text: t('rv.run.legacy') }),
      meta.length ? h('p', { class: 'rv-run__meta muted', text: meta.join(' · ') }) : null,
      (r.tickets || []).length ? h('p', { class: 'rv-run__meta muted' }, ':doc: ' + t('rv.auto.tickets') + ': ', h('bdi', { dir: 'ltr', class: 'num' }, r.tickets.join(', '))) : null,
      f ? h('div', { class: 'rv-run__fail', data: { failure: f.id } },
        f.picture_url ? h('a', { class: 'rv-run__thumb', href: f.picture_url, target: '_blank', rel: 'noopener', attrs: { 'aria-label': t('rv.run.openPic') } }, h('img', { src: f.picture_url, alt: '', attrs: { loading: 'lazy' } })) : null,
        h('div', { class: 'rv-run__failtxt' },
          h('strong', { text: ':not-fixed: ' + (f.title || f.id) }),
          f.wording ? h('p', { class: 'read', text: f.wording }) : null,
          f.serverSaid ? h('p', { class: 'muted' }, t('rv.run.server') + ': ', h('bdi', { dir: 'ltr', class: 'code', text: f.serverSaid })) : null,
          h('p', { class: 'rv-run__links' }, link(f.md_url, t('rv.run.failMd')), link(f.video_url, t('rv.run.failVideo'))))) : null,
      h('p', { class: 'rv-run__links' }, link(r.index_url, t('rv.run.open'), 'btn btn--ghost'), link(r.md_url, 'RUN.md', 'btn btn--ghost'), link(r.proof_url, t('rv.run.proof'), 'btn btn--ghost')));
  }
  function runsSection(a) {
    var groups = (a && a.runs || []).map(function (g) {
      return h('div', { class: 'rv-runs__route', data: { route: g.route } },
        h('h3', { class: 'rv-sub__h' }, ':route: ', h('bdi', { dir: 'ltr', class: 'code' }, g.route), g.route_name ? ' · ' + g.route_name : '', ' ', bdiNum('(' + g.total + ')')),
        h('ul', { class: 'rv-runs__list' }, g.runs.map(runCard)),
        g.total > g.runs.length ? h('p', { class: 'muted' }, t('rv.run.more', { n: g.total - g.runs.length })) : null);
    });
    return groups.length ? h('section', { class: 'rv-sec rv-runs', data: { group: 'runs' } },
      h('h2', { class: 'rv-sec__h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':film: '), t('rv.run.title')), h('div', { class: 'card' }, groups)) : null;
  }
  /* the notes and scavenging parts as far as they have landed; the script part is the automation section */
  function partsSection(rv) {
    var rows = (rv.parts || []).filter(function (x) { return x.id !== 'script'; }).map(function (x) {
      var v = x.verdicts || {}, keys = Object.keys(v).sort(function (a, b) { return N.verdicts.rank(a) - N.verdicts.rank(b); });
      var line = x.id === 'notes' ? (x.tested ? t('rv.part.notes.line', { tested: x.tested, total: x.total }) : t('rv.part.notes.zero'))
        : (x.found ? t('rv.part.scavenge.line', { n: x.found }) : t('rv.part.scavenge.zero'));
      return h('li', { data: { part: x.id, st: x.state } }, h('strong', { text: t('rv.part.' + x.id) + ' ' }), h('span', { class: 'chip', text: t('rv.part.st.' + x.state) }), ' ', line,
        keys.length ? h('span', { class: 'muted' }, ' · ', keys.map(function (k, i) { return (i ? '، ' : '') + N.verdicts.word(k) + ' ' + v[k]; }).join('')) : null);
    });
    return rows.length ? h('section', { class: 'rv-sec', data: { group: 'parts' } }, h('h2', { class: 'rv-sec__h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':puzzle: '), t('rv.part.title')),
      h('div', { class: 'card' }, h('ul', { class: 'rv-auto__list read' }, rows))) : null;
  }
  function partialHeader(p) {
    var s = p.review.service || {}, svcRun = serviceOf(RV.cur.run, RV.cur.key), guards = p.guards || (svcRun && svcRun.guards) || {};
    return h('header', { class: 'rv-head' },
      h('div', { class: 'rv-head__top' },
        h('div', null, h('h1', { class: 'rv-head__name', lang: 'ar', dir: 'rtl' }, s.name_ar || RV.cur.key),
          h('p', { class: 'rv-head__codes' }, h('bdi', { dir: 'ltr', class: 'code' }, s.key || RV.cur.key), s.code ? h('bdi', { dir: 'ltr', class: 'code' }, s.code) : null,
            s.task ? h('bdi', { dir: 'ltr', class: 'code muted' }, 'Task ' + s.task) : null,
            svcRun && svcRun.mode ? h('span', { class: 'chip', data: { mode: svcRun.mode } }, ':flask: ' + t('mode.' + svcRun.mode)) : null)),
        h('div', { class: 'rv-head__export', attrs: { role: 'group', 'aria-label': t('rv.close') } },
          h('button', { type: 'button', class: 'btn btn--ghost', data: { act: 'close-preview' }, on: { click: closePreview } }, N.dom.icon('x', 20), h('span', { text: t('rv.close') })))),
      RV.taskBar(), N.ui.guardChips(guards));
  }
  /* ------------------------------------------------------------ still processing (Nader 2026-11-24)
     A service the leader has not published yet is no longer an empty page: mcp/lib/review-partial.mjs gives it rv.progress (the stage, routes done of
     total, the estimate) and rv.draft_notes (every note known from the plan, with the verdict and evidence the testers have reported so far).
     Decision buttons are drawn but off, with the reason as their tooltip. A blocked preview lists its problems in plain words. The page redraws
     by itself because the live file moves (N.live.watch in enterService), so there is no polling of its own here. */
  var LIVE_STAGES = ['intake', 'planning', 'preflight', 'testing', 'judging', 'publishing', 'blocked', 'paused'];
  function when(key, x) { return x ? h('span', { text: t(key, { t: '⁦' + N.fmt.dt(x) + '⁩' }) }) : null; }   /* the date is an isolated LTR run inside the Arabic line */
  function progressBanner(pr, svcRun) {
    var live = LIVE_STAGES.indexOf(pr.stage) >= 0, rows = [];
    if (pr.routes_total) rows.push(h('li', { data: { k: 'routes' } }, t('rv.prog.routes', { done: pr.routes_done, total: pr.routes_total }),
      pr.routes_running && pr.routes_running.length ? h('span', { class: 'muted' }, ' · ', t('rv.prog.running', { ids: pr.routes_running.join('، ') })) : null));
    if (pr.notes_total) rows.push(h('li', { data: { k: 'notes' } }, t('rv.prog.notes', { n: pr.notes_reported, total: pr.notes_total })));
    var times = [when('rv.prog.started', pr.started), pr.estimate && live ? when('rv.prog.eta', pr.estimate.finish_at) : null, when('rv.prog.last', svcRun && svcRun.last_at)].filter(Boolean);
    if (times.length) rows.push(h('li', { class: 'muted', data: { k: 'times' } }, times.map(function (x, i) { return [i ? ' · ' : '', x]; })));
    var probs = pr.problems || [];
    return h('section', { class: 'rv-prog card' + (pr.stage === 'blocked' ? ' rv-prog--blocked' : ''), data: { stage: pr.stage }, attrs: { role: probs.length ? 'alert' : 'status', 'aria-live': 'polite' } },
      h('h2', { class: 'rv-prog__h' }, live ? [t(pr.retest ? 'rv.prog.title.retest' : 'rv.prog.title'), h('span', { class: 'rv-prog__sep', attrs: { 'aria-hidden': 'true' } }, ' · ')] : null, h('span', { class: 'rv-prog__stage', text: t('rv.prog.stage.' + pr.stage) })),
      live ? h('p', { class: 'read muted rv-prog__sub', text: t(pr.retest ? 'rv.prog.sub.retest' : 'rv.prog.sub') }) : null,
      rows.length ? h('ul', { class: 'rv-prog__list read' }, rows) : null,
      probs.length ? h('div', { class: 'rv-prog__probs' }, h('p', { class: 'read', text: t('rv.prog.blocked') }), h('ol', { class: 'rv-blocked__list read' }, probs.map(function (x) { return h('li', null, x); }))) : null,
      live ? h('p', { class: 'muted rv-prog__why' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':lock: '), t(pr.retest ? 'rv.prog.why.retest' : 'rv.prog.why')) : null);
  }
  function offBar() {
    return h('div', { class: 'dbar dbar--off', attrs: { role: 'group', 'aria-label': t('dec.label') } },
      h('div', { class: 'dbar__btns' }, ['approve', 'edit', 'reject', 'question'].map(function (k) {
        return h('button', { type: 'button', class: 'btn dbar__b', disabled: true, title: t('rv.draft.off'), attrs: { 'aria-disabled': 'true' } },
          h('span', { class: 'dbar__emo', attrs: { 'aria-hidden': 'true' } }, N.ui.decisionBar.EMOJI[k] + ' '), h('span', { text: t('dec.' + k) }));
      })));
  }
  function draftCard(n) {
    var v = N.verdicts.get(n.verdict || 'none');
    return h('article', { class: 'ncard card rv-draft st-' + v.token, attrs: { 'aria-label': n.id }, data: { draft: n.state, note: n.id } },
      h('header', { class: 'ncard__head' },
        h('div', { class: 'ncard__verdict' }, n.verdict ? N.verdicts.pill(n.verdict) : null, h('span', { class: 'chip rv-draft__st', data: { st: n.state }, text: t('rv.draft.st.' + n.state) })),
        h('p', { class: 'ncard__meta muted' }, h('bdi', { dir: 'ltr', class: 'code' }, n.id), n.title ? [' · ', h('span', { text: n.title })] : null)),
      n.seen ? N.ui.block(':preview-check:', 'note.saw', N.ui.para(n.seen)) : null,
      n.interpretation ? h('p', { class: 'read muted rv-draft__int', text: n.interpretation }) : null,
      n.evidence && n.evidence.length ? N.ui.block(':evidence:', 'note.evidence', N.ui.thumbs(n.evidence), 'blk--ev') : null,
      offBar());
  }
  function draftSection(rv) {
    var list = rv.draft_notes || [], pr = rv.progress || {}, routes = pr.routes || [];
    var hasNotesPart = (rv.parts || []).some(function (x) { return x.id === 'notes'; });
    if (!list.length && !hasNotesPart) return null;
    if (!list.length) return h('section', { class: 'rv-sec', data: { group: 'draft' } }, h('h2', { class: 'rv-sec__h' }, ':note: ', t('rv.draft.title')), h('p', { class: 'nothing', text: t('rv.draft.none') }));
    var ids = routes.map(function (r) { return r.id; });
    list.forEach(function (n) { if (ids.indexOf(n.route || '') < 0) ids.push(n.route || ''); });
    return h('section', { class: 'rv-sec', data: { group: 'draft' } },
      h('h2', { class: 'rv-sec__h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':note: '), h('span', { text: t('rv.draft.title') }), ' ', bdiNum('(' + list.length + ')')),
      ids.map(function (id) {
        var mine = list.filter(function (n) { return (n.route || '') === id; }); if (!mine.length) return null;
        var rt = routes.filter(function (r) { return r.id === id; })[0];
        return h('div', { class: 'rv-draft__route', data: { route: id } },
          id ? h('h3', { class: 'rv-sub__h' }, ':route: ', t('rv.draft.route', { id: id }), rt && rt.title ? h('span', { class: 'muted', text: ' · ' + rt.title }) : null) : null,
          h('div', { class: 'cards' }, mine.map(draftCard)));
      }));
  }
  function renderPartial(p) {
    var rv = p.review, pr = rv.progress, open = (rv.parts || []).some(function (x) { return x.state !== 'done'; });
    RV.els.page.appendChild(partialHeader(p));
    if (pr) RV.els.page.appendChild(progressBanner(pr, serviceOf(RV.cur.run, RV.cur.key)));
    else if (open) RV.els.page.appendChild(h('p', { class: 'rv-partial muted', role: 'status', text: t('rv.part.banner') }));
    var ds = draftSection(rv); if (ds) RV.els.page.appendChild(ds);
    var ps = partsSection(rv); if (ps) RV.els.page.appendChild(ps);
    if (rv.automation) RV.els.page.appendChild(automationSection(rv.automation, rv));
    var rs = runsSection(rv.automation); if (rs) RV.els.page.appendChild(rs);
  }

  /* ------------------------------------------------------------ the page keeps its parts (Nader 2026-11-19: «don't move me»)
     The page used to be torn down and built again on every redraw: a decision, a filter chip, and the live refresh every 3 s while a run
     is active. That threw away the focus, the scroll anchor, loaded pictures and every fold the reader had opened. Now one skeleton is laid
     per open service (and language); a redraw replaces only the parts whose content changed and leaves every other node where it is.
       pg.part[name]  the node now in that place (a comment while the part is absent)
       pg.box[row]    the five card lists; N.dom.list redraws only the cards whose data changed
       pg.sig[name]   what a part with lazy folds or a stateful build (the filter bar) was last drawn from
       pg.out         the card held on screen although the filter no longer shows it (see leave()) */
  function sigOf(x) { try { return JSON.stringify(x); } catch (e) { return String(Math.random()); } }
  function swap(name, el) { var old = RV.pg.part[name]; old.parentNode.replaceChild(el, old); RV.pg.part[name] = el; }
  /* a part with nothing lazy inside: kept when the new one is the same node or node for node equal */
  function put(name, el) { el = el || document.createComment(name); var old = RV.pg.part[name]; if (old !== el && !old.isEqualNode(el)) swap(name, el); }
  /* a part that is built only when what it is drawn from changed */
  function putBy(name, from, build) { var sg = sigOf(from); if (RV.pg.sig[name] === sg) return; RV.pg.sig[name] = sg; swap(name, build() || document.createComment(name)); }
  /* pages without cards (waiting for the review, partial, blocked by the preview check): one block, redrawn only when its data changed */
  function whole(id, from, build) {
    var sg = sigOf(from);
    if (RV.pg && RV.pg.id === id && RV.pg.sig.whole === sg && RV.els.page.firstChild) return;
    RV.pg = { id: id, part: {}, box: {}, sig: { whole: sg }, out: null };
    N.dom.clear(RV.els.page); build();
  }
  function skeleton(id) {
    RV.pg = { id: id, part: {}, sig: {}, out: null, box: {
      notes: h('div', { class: 'cards' }), findings: h('div', { class: 'frows' }), tickets: h('div', { class: 'cards' }), info: h('div', { class: 'cards' }), wait: h('div', { class: 'cards' }) } };
    function at(name) { return (RV.pg.part[name] = document.createComment(name)); }
    function sec(group, sub, body) { return h('section', { class: 'rv-sec', data: { group: group } }, at(group + '.h'), sub ? h('p', { class: 'muted rv-sec__sub' }, t(sub)) : null, body); }
    N.dom.clear(RV.els.page);
    [at('prog'), at('head'), at('sm'), at('fbar'),
      sec('decide', null, h('div', null, at('notes.h'), at('notes'), at('findings.h'), h('p', { class: 'muted rv-sec__sub', text: t('rv.g.findingsSub') }), at('findings'), at('tickets.h'), at('tickets'))),
      sec('info', 'rv.g.infoSub', at('info')), sec('wait', 'rv.g.waitSub', at('wait')),
      at('auto'), at('runs'), at('metrics'), at('existing')].forEach(function (n) { RV.els.page.appendChild(n); });
  }

  function renderPage() {
    var p = RV.payload(RV.cur.run, RV.cur.key), id = RV.cur.run + '/' + RV.cur.key + '/' + N.i18n.lang;
    var svc = serviceOf(RV.cur.run, RV.cur.key), st = stateOf(RV.cur.key);
    if (!p) {
      whole(id + '/waiting', 0, function () {
        RV.els.page.appendChild(h('div', { class: 'empty card' }, h('div', { class: 'empty__face' }, N.ui.faceFig('leader', 64, false)),
          h('div', { class: 'empty__body' }, h('h2', { class: 'empty__title' }, ':waiting: ', t('rv.waiting.title')), h('p', { class: 'read' }, t('rv.waiting.body', { key: RV.cur.key })))));
      });
      return;
    }
    var rv = p.review;
    if (rv.partial) { whole(id + '/partial', [p, svc, st], function () { renderPartial(p); }); return; }
    var g = RV.groups(rv);
    var probs = (p.problems && p.problems.length ? p.problems : null) ||
      (p.guards && p.guards.preview_check && p.guards.preview_check.state === 'fail' ? (p.guards.preview_check.problems || [p.guards.preview_check.text]) : null) ||
      (svc && svc.guards && svc.guards.preview_check && svc.guards.preview_check.state === 'fail' ? (svc.guards.preview_check.problems || [svc.guards.preview_check.text]) : null);
    if (probs) {
      whole(id + '/blocked', [p, svc, st, N.decisions.get(RV.cur.run, RV.cur.key)], function () { RV.els.page.appendChild(RV.header(p, g)); RV.els.page.appendChild(RV.problems(probs)); });
      return;
    }
    if (!RV.pg || RV.pg.id !== id + '/cards' || RV.pg.part.head.parentNode !== RV.els.page) skeleton(id + '/cards');
    RV.pg.out = null;
    put('head', RV.header(p, g));
    RV.RT = (rv.retest && rv.retest.notes) || {};
    put('prog', rv.progress && rv.progress.retest ? progressBanner(rv.progress, svc) : null);
    put('sm', RV.serviceMetrics(g, svc));

    var F = RV.facets(g), S = fget(RV.cur.key); RV.S0 = S;
    /* the filter decides what shows; the card just decided stays through one more redraw so it can leave calmly (leave()) */
    function pass(row, kind) {
      return function (x) {
        if (N.ui.filterMatch(S[row], F[row](x))) return true;
        if (RV.leaving !== kind + ':' + x.id) return false;
        RV.pg.out = RV.leaving; return true;
      };
    }
    var fd = { decide: g.decide.filter(pass('notes', 'note')), info: g.info.filter(pass('notes', 'note')), wait: g.wait.filter(pass('notes', 'note')),
      findings: g.findings.filter(pass('findings', 'finding')), tickets: g.tickets.filter(pass('tickets', 'ticket')) };
    /* the filter bar keeps an open checklist across its own redraws, so it is built only when a count, a choice or a word changed */
    var allNotes = g.decide.concat(g.info, g.wait);
    putBy('fbar', [S, allNotes.map(F.notes), g.findings.map(F.findings), g.tickets.map(F.tickets), RV.presetWords(), RV.pg.out], function () { return RV.filterBar(g, F, S); });
    RV.noteList(RV.pg.box.notes, fd.decide, true);
    N.dom.list(RV.pg.box.findings, fd.findings.map(function (f) { return { f: f, d: RV.eff(f.draft ? 'ticket' : 'finding', f.draft || f.id), lang: N.i18n.lang, id: f.id }; }), 'id', function (it) {
      return N.ui.findingRow(it.f, { decision: it.d, onSave: function (dec, note) { RV.save('finding', it.f.id, dec, note); },
        onOpenDraft: function (tid) { RV.focusItem('ticket:' + tid); } });
    });
    N.dom.list(RV.pg.box.tickets, fd.tickets.map(function (x) { return { x: x, d: RV.eff('ticket', x.id), from: g.findings.filter(function (f) { return f.draft === x.id; }).map(function (f) { return f.id; }), lang: N.i18n.lang, id: x.id }; }), 'id', function (it, old) {
      return solid(N.ui.ticketCard(it.x, { decision: it.d, findings: it.from, onSave: function (dec, note) { RV.save('ticket', it.x.id, dec, note); } }), old);
    });
    RV.noteList(RV.pg.box.info, fd.info, false);
    RV.noteList(RV.pg.box.wait, fd.wait, false);
    function body(name, total, shown, row) { put(name, RV.listOr(total, shown, RV.pg.box[name], row)); }
    put('decide.h', RV.secHead(':inbox:', 'rv.g.decide', RV.decidables(g).length));
    put('notes.h', h('h3', { class: 'rv-sub__h' }, ':note: ', RV.tw('rv.g.notes'), ' ', bdiNum('(' + g.decide.length + ')')));
    body('notes', g.decide.length, fd.decide.length, 'notes');
    put('findings.h', h('h3', { class: 'rv-sub__h' }, ':search: ', t('rv.g.findings'), ' ', bdiNum('(' + g.findings.length + ')')));
    body('findings', g.findings.length, fd.findings.length, 'findings');
    put('tickets.h', h('h3', { class: 'rv-sub__h' }, ':bug: ', RV.tw('rv.g.tickets'), ' ', bdiNum('(' + g.tickets.length + ')')));
    body('tickets', g.tickets.length, fd.tickets.length, 'tickets');
    put('info.h', RV.secHead(':info:', 'rv.g.info', g.info.length));
    body('info', g.info.length, fd.info.length, 'notes');
    put('wait.h', RV.secHead(':waiting:', 'rv.g.wait', g.wait.length));
    body('wait', g.wait.length, fd.wait.length, 'notes');
    /* the runs are their own keyed part: a run that lands redraws only that section, never the script section above it */
    putBy('auto', [rv.automation ? Object.assign({}, rv.automation, { runs: 0 }) : null, rv.parts || null], function () { return rv.automation ? automationSection(rv.automation, rv) : null; });
    putBy('runs', rv.automation ? rv.automation.runs || null : null, function () { return runsSection(rv.automation); });
    put('metrics', RV.metrics(g, p));
    putBy('existing', rv.existing || null, function () {
      return (rv.existing || []).length ? N.ui.fold('existing:' + RV.cur.key, t('rv.existing'), rv.existing.length, function () {
        return h('ul', { class: 'read' }, rv.existing.map(function (e) { return h('li', null, h('bdi', { dir: 'ltr', class: 'code' }, e.key), ' · ', e.status || '', ' · ', e.sum || '', e.why ? h('span', { class: 'muted' }, ' · ' + e.why) : null); }));
      }) : null;
    });
  }

  /* ------------------------------------------------------------ nothing in preview */
  function stateOf(key) { var s = N.hier.services().filter(function (x) { return x.key === key; })[0]; return s ? N.hier.taskOf(s) : 'active'; }
  function inFilter(key) { return stateOf(key) === N.hier.taskFilter(); }
  function later(fn) { setTimeout(fn, 0); }   /* a route change from inside render() would re-enter show() mid-render */
  function closePreview() { if (!RV.cur) return; RV.parked = { why: 'closed', key: RV.cur.key }; leaveService(); RV.cur = null; N.router.go('review', {}, true); }

  function renderNone() {
    var f = N.hier.taskFilter(), p = RV.parked || {}, nx = pickDefault(), acts = [], body;
    function btn(emo, label, fn, primary) {
      return h('button', { type: 'button', class: 'btn' + (primary ? ' btn--primary' : ''), on: { click: fn } }, h('span', { attrs: { 'aria-hidden': 'true' } }, emo + ' '), label);
    }
    var s = p.why === 'moved' && N.hier.services().filter(function (x) { return x.key === p.key; })[0];
    if (s) {
      var st = N.hier.taskOf(s);
      body = t('rv.none.moved', { key: p.key, st: t('task.' + st), f: t('task.' + f) });
      acts.push(btn(N.ui.taskEmoji[st], t('rv.none.see', { st: t('task.' + st) }), function () { N.hier.setTaskFilter(st); }));
      N.ui.taskActs(s).forEach(function (a) { if (a[1] === 'task.do.active') acts.push(btn(a[0], t(a[1]), a[2])); });
    } else body = p.why === 'closed' ? t('rv.none.closed') : nx ? t('rv.none.pick') : t('rv.none.empty', { f: t('task.' + f) });
    if (nx) { var ns = serviceOf(nx.run, nx.key); acts.unshift(btn(':play:', t('rv.none.next', { name: (ns && ns.name_ar) || nx.key }), function () { RV.parked = null; N.router.go('review', nx); }, true)); }
    RV.pg = null;
    N.dom.clear(RV.els.page).appendChild(h('div', { class: 'empty card', data: { none: p.why || 'empty' } },
      h('div', { class: 'empty__face' }, N.ui.faceFig('leader', 64, false)),
      h('div', { class: 'empty__body' }, h('h2', { class: 'empty__title' }, ':ring: ', t('rv.none.title')), h('p', { class: 'read' }, body),
        acts.length ? h('div', { class: 'row' }, acts) : null)));
  }

  /* newest run first; the first ticket of the current status filter (or the given key) */
  function pickDefault(key) {
    var tm = taskMap(), f = N.hier.taskFilter();
    var runs = N.store.list('run').map(function (r) { return r.data; }).filter(Boolean)
      .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1; });
    for (var i = 0; i < runs.length; i++) {
      var sv = (runs[i].services || []).filter(function (s) { return key ? s.key === key : (tm[s.key] || 'active') === f; }).sort(function (a, b) { return a.key < b.key ? -1 : 1; });
      var withWork = sv.filter(function (s) { return s.decision_counts && s.decision_counts.undecided; })[0] || sv[0];
      if (withWork) return { run: runs[i].id, key: withWork.key };
    }
    return null;
  }

  function render() {
    if (!RV.root || !RV.shown) return;
    var ae = document.activeElement, mine = !!ae && RV.root.contains(ae);
    if (mine && ae.tagName === 'TEXTAREA') return;   /* never redraw under an open note box */
    /* where the focus and the eye are, so they can be put back if (and only if) the redraw replaced what they were on */
    var keep = RV.focused(), keepKey = keep && keep.getAttribute('data-item'), fsel = mine && !keep ? RV.focusSel(ae) : null, at = RV.anchors();
    var was = RV.cur && RV.cur.run + '/' + RV.cur.key;
    if (RV.cur && !inFilter(RV.cur.key)) {   /* the previewed ticket left the list: preview nothing */
      RV.parked = { why: 'moved', key: RV.cur.key, run: RV.cur.run }; leaveService(); RV.cur = null;
      later(function () { N.router.go('review', {}, true); });
    } else if (!RV.cur && RV.parked && RV.parked.why === 'moved' && inFilter(RV.parked.key)) {   /* it is back in the list: reopen it */
      var back = serviceOf(RV.parked.run, RV.parked.key) ? { run: RV.parked.run, key: RV.parked.key } : pickDefault(RV.parked.key); RV.parked = null;   /* the run it was previewed on */
      if (back) { enterService(back.run, back.key); later(function () { N.router.go('review', back, true); }); }
    }
    if (!(N.ui.tree.busy && N.ui.tree.busy())) { var sy = RV.els.list.scrollTop; N.dom.clear(RV.els.list).appendChild(RV.aside()); RV.els.list.scrollTop = sy; }   /* the side list keeps its own scroll */
    if (!RV.cur) { renderNone(); return; }
    renderPage();
    var k = RV.cur.run + '/' + RV.cur.key;
    if (!RV.focusedOnce[k] && RV.payload(RV.cur.run, RV.cur.key)) {   /* the page just opened: start at the first undecided item */
      RV.focusedOnce[k] = true;
      var rp = RV.payload(RV.cur.run, RV.cur.key).review.progress;
      if (rp && rp.retest) { var f0 = RV.itemEls()[0]; if (f0) f0.focus({ preventScroll: true }); return; }   /* a re-test: open at the status banner, not at the first card */
      if (!RV.focusNextUndecided(null)) { var first = RV.itemEls()[0]; if (first) first.focus({ preventScroll: true }); }
      return;
    }
    var same = was === k;   /* another service's page has other cards under the same names (T1, F1): nothing of the old page is held */
    if (mine && !ae.isConnected) {
      var el = keepKey ? same && RV.itemEl(keepKey) : fsel ? RV.root.querySelector(fsel) : null;
      if (el) focusEl(el, true);
    }
    if (same) RV.hold(at);
  }

  function leaveService() {
    if (RV.cur && RV.openedAt) { N.decisions.addTime(RV.cur.run, RV.cur.key, Date.now() - RV.openedAt); }
    RV.openedAt = 0;
    if (RV.unwatch) { RV.unwatch(); RV.unwatch = null; }
    clearTimeout(RV.leaveT); RV.leaveT = 0; RV.leaving = null;
  }
  function enterService(run, key) {
    RV.cur = { run: run, key: key };
    RV.openedAt = document.visibilityState === 'visible' ? Date.now() : 0;
    if (N.live && N.live.watch) RV.unwatch = N.live.watch(fileStem(run, key));
    if (N.decisions.load) N.decisions.load(run, key);
  }

  function show(route) {
    RV.shown = true;
    var params = (route && (route.params || route)) || {};
    var want = params.run && params.key ? { run: params.run, key: params.key } : RV.parked ? null : pickDefault();
    if (want && (!params.run || !params.key)) { N.router.go('review', want, true); return; }
    if (want) {
      RV.parked = null;
      /* an explicit link to a ticket outside the status filter switches the filter to it, so the list and the preview agree */
      var st = stateOf(want.key); if (st !== N.hier.taskFilter()) N.hier.setTaskFilter(st);
    }
    if (!RV.cur || !want || RV.cur.run !== want.run || RV.cur.key !== want.key) { leaveService(); if (want) enterService(want.run, want.key); else RV.cur = null; }
    else if (!RV.openedAt) RV.openedAt = Date.now();
    render();
  }
  function hide() { RV.shown = false; if (RV.cur && RV.openedAt) { N.decisions.addTime(RV.cur.run, RV.cur.key, Date.now() - RV.openedAt); RV.openedAt = 0; } }

  function bindKeys() {
    var S = 'review', K = N.keys.bind;
    function withItem(fn) { return function () { var f = RV.focused(); if (!f) return false; return fn(f); }; }
    K('KeyJ', function () { RV.move(1); }, S, 'rv.k.next'); K('ArrowDown', function () { RV.move(1); }, S);
    K('KeyK', function () { RV.move(-1); }, S, 'rv.k.prev'); K('ArrowUp', function () { RV.move(-1); }, S);
    K('KeyN', function () { return !!RV.focusNextUndecided(RV.focused() && RV.focused().getAttribute('data-item'), true) || undefined; }, S, 'rv.k.nextUndecided');
    K('KeyA', withItem(function (f) {
      if (f.tagName === 'DETAILS' && !f.open) { f.open = true; }
      var b = barOf(f); if (!b) return false; b.approve(); return true;
    }), S, 'rv.k.approve');
    ['KeyE', 'KeyR', 'KeyQ'].forEach(function (c) {
      var kind = { KeyE: 'edit', KeyR: 'reject', KeyQ: 'question' }[c];
      K(c, withItem(function (f) { if (f.tagName === 'DETAILS') f.open = true; var b = barOf(f); if (!b) return false; b.open(kind); return true; }), S, 'rv.k.' + kind);
    });
    K('KeyU', function () { return RV.doUndo() || undefined; }, S, 'rv.k.undo');
    K('Space', withItem(function (f) {
      if (f.tagName === 'DETAILS') { f.open = !f.open; return true; }
      var ds = f.querySelectorAll('.fold'); var anyClosed = Array.prototype.some.call(ds, function (d) { return !d.open; });
      ds.forEach(function (d) { d.open = anyClosed; }); return true;
    }), S, 'rv.k.fold');
    K('KeyV', withItem(function (f) { var b = f.querySelector('.thumb__btn'); if (!b) return false; b.click(); return true; }), S, 'rv.k.lightbox');
    K('Ctrl+KeyE', function () { if (!RV.cur || !N.exportDecisions) return false; N.exportDecisions({ run: RV.cur.run, key: RV.cur.key }); }, S, 'keys.export');
  }

  function mount(el) {
    RV.root = el;
    var page = h('div', { class: 'page tab-review' });
    el.appendChild(page); el = page;
    RV.els.list = h('aside', { class: 'rv__aside' });
    RV.els.page = h('div', { class: 'rv__page' });
    RV.els.undo = h('div', { class: 'undo-host', attrs: { 'aria-live': 'polite' } });
    RV.els.say = h('p', { class: 'sr rv-say', attrs: { role: 'status', 'aria-live': 'polite' } });   /* says which card left the list */
    el.appendChild(h('div', { class: 'rv' }, RV.els.list, RV.els.page));
    el.appendChild(RV.els.undo); el.appendChild(RV.els.say);
    var q = 0;
    function soon(id) { if (!RV.shown) return; if (id && RV.cur && typeof id === 'string' && /\//.test(id) && id !== RV.cur.run + '/' + RV.cur.key) return; if (q) return; q = requestAnimationFrame(function () { q = 0; render(); }); }
    N.store.on('review', soon); N.store.on('run', function () { soon(); });
    N.decisions.on(function (run, key) { if (RV.cur && run === RV.cur.run && key === RV.cur.key) soon(); });
    N.hier.on(function () { soon(); });
    N.i18n.onChange(function () { if (RV.shown) render(); });
    document.addEventListener('visibilitychange', function () {
      if (!RV.shown || !RV.cur) return;
      if (document.visibilityState === 'hidden') { if (RV.openedAt) N.decisions.addTime(RV.cur.run, RV.cur.key, Date.now() - RV.openedAt); RV.openedAt = 0; }
      else RV.openedAt = Date.now();
    });
    bindKeys();
  }

  N.tabs.register('review', { mount: mount, show: show, hide: hide, render: render,
    _test: { current: function () { return RV.cur; }, groups: function () { return RV.cur && RV.payload(RV.cur.run, RV.cur.key) ? RV.groups(RV.payload(RV.cur.run, RV.cur.key).review) : null; } } });

  RV.offBar = offBar; RV.closePreview = closePreview; RV.render = render;
})(window.NJQA);
