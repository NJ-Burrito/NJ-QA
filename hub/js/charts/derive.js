/* History data model (pure functions, no DOM). Turns history.js rows, run snapshots and (optionally) review files into what the
   History tab, its charts and the exported report draw. Filters: period, Project → Group (N.hier) and service.
   N.hdata: model(filter, src) · scopeKeys · classifyBlock · KPI_DEFS · MODELS · ROLES
   src = { history: [rows], run(id) -> Run|undefined, review(runId, key) -> {review, decisions}|undefined, hier: doc|null, now: Date } */
(function (N) {
  'use strict';
  var MODELS = ['opus', 'sonnet', 'haiku'];
  var ROLES = ['leader', 'tester', 'harvester', 'scavenger', 'automator', 'monitor', 'other'];
  var VERDICTS = N.verdicts.notes, OUT = N.verdicts.outOfScope;
  /* ARCHITECTURE 3.10 targets; used when a filter forces the KPIs to be recomputed from the parts */
  var KPI_DEFS = [
    { id: 'tokens_per_service', get target() { return tokenTarget(); }, cmp: '<=', unit: 'tokens' },
    { id: 'resolved_share', target: 90, cmp: '>=', unit: '%' },
    { id: 'blocked_share', target: 5, cmp: '<=', unit: '%' },
    { id: 'funnel_kept_approved', target: 30, cmp: '>=', unit: '%' },
    { id: 'nader_minutes', target: 30, cmp: '<=', unit: 'min' },
    { id: 'repeat_lessons', target: 0, cmp: '<=', unit: 'count' }
  ];
  var CAUSES = ['data', 'system', 'tool', 'unknown'];

  /* The tokens KPI target is the configured per-ticket STOP limit (settings budget.default, bridge budget.get), not a constant:
     the built-in 4000k stop until the hub has read the setting. Every consumer reads KPI_DEFS[0].target, so a change shows everywhere. */
  var budget = { warn_k: 3000, stop_k: 4000 };
  function tokenTarget() { return budget.stop_k * 1000; }
  /* -> true when the limit changed (the caller redraws) */
  function setBudget(b) {
    var w = b && +b.warn_k, s = b && +b.stop_k;
    if (!(s > 0) || !(w > 0) || (w === budget.warn_k && s === budget.stop_k)) return false;
    budget = { warn_k: w, stop_k: s }; return true;
  }

  function num(x) { return typeof x === 'number' && isFinite(x) ? x : 0; }
  function round1(x) { return Math.round(x * 10) / 10; }
  function day(s) { return String(s || '').slice(0, 10); }
  /* a row whose date is empty ("_extra-2026-11-18" in the owner's real history) takes the date its id carries; no date at all = '' (sorts first) */
  function rowDay(r) { var d = day(r.date); if (d) return d; var m = /(\d{4}-\d\d-\d\d)/.exec(String(r.id || '')); return m ? m[1] : ''; }
  function ms(s) { var d = new Date(s); return isNaN(d) ? null : +d; }
  function addV(to, from) { VERDICTS.forEach(function (k) { to[k] = (to[k] || 0) + num(from && from[k]); }); return to; }
  function zeroV() { return addV({}, {}); }
  function addF(to, f) { ['found', 'kept', 'approved', 'rejected', 'questioned', 'undecided'].forEach(function (k) { to[k] = (to[k] || 0) + num(f && f[k]); }); return to; }

  /* the service keys a Project / Group id covers; null = no scope */
  function scopeKeys(hier, scope) {
    if (!scope || !hier || !hier.projects) return null;
    var out = [];
    hier.projects.forEach(function (p) {
      p.groups.forEach(function (g) { if (p.id === scope || g.id === scope) out = out.concat(g.services); });
    });
    return out;
  }

  /* fresh tokens of one service by model and by role (contract 3.7) */
  function svcTokens(t) {
    var by = { opus: 0, sonnet: 0, haiku: 0 }, roles = {};
    var r = (t && t.roles) || {};
    Object.keys(r).forEach(function (role) {
      var key = ROLES.indexOf(role) >= 0 ? role : 'other', row = roles[key] || (roles[key] = { opus: 0, sonnet: 0, haiku: 0 });
      MODELS.forEach(function (m) { var v = num(r[role][m] && r[role][m].fresh); by[m] += v; row[m] += v; });
    });
    var total = by.opus + by.sonnet + by.haiku;
    if (!total && t && t.total) total = num(t.total.fresh);
    return { opus: by.opus, sonnet: by.sonnet, haiku: by.haiku, total: total, roles: roles, known: !!t };
  }

  /* Why a blocked / cannot-test note is blocked. The contract field `block_cause` wins; otherwise it is inferred from the
     note's own words and marked inferred. ponytail: keyword heuristic, ceiling = notes worded unlike these; upgrade = the
     leader writes Note.block_cause (data | system | tool) in review.json (requested from workstream A). */
  var RX = {
    data: /حساب|ترخيص|بيانات|رقم القيد|account|licen[cs]e|test data|data pack|no .* in the .* data/i,
    system: /الخادم|خطأ في النظام|server|BUSINESS_VALIDATION|\b5\d\d\b|staging (is )?(down|slow)|system error/i,
    tool: /timeout|locator|playwright|script|selector|tool/i
  };
  function classifyBlock(note) {
    if (note.block_cause && CAUSES.indexOf(note.block_cause) >= 0) return { cause: note.block_cause, inferred: false };
    if (note.tampered) return { cause: 'tool', inferred: false };
    var txt = [note.current, note.headline, (note.interp || []).map(function (i) { return i.text; }).join(' ')].join(' ');
    for (var i = 0; i < 3; i++) { var c = ['data', 'system', 'tool'][i]; if (RX[c].test(txt)) return { cause: c, inferred: true }; }
    return { cause: 'unknown', inferred: true };
  }

  /* minutes from review-ready to each decision of one service. When the run was imported (review-ready stamped after the
     decisions), the clock starts at the first decision and `fromFirst` says so. */
  function turnaround(svc, rv) {
    var items = rv && rv.decisions && rv.decisions.items;
    if (!items) return null;
    var ts = Object.keys(items).map(function (k) { return ms(items[k].ts); }).filter(function (x) { return x != null; }).sort(function (a, b) { return a - b; });
    if (!ts.length) return { points: [], fromFirst: false, review_ms: num(rv.decisions.review_ms) };
    var ready = ms(svc.guards && svc.guards.preview_check && svc.guards.preview_check.at);
    var fromFirst = ready == null || ready > ts[0];
    var start = fromFirst ? ts[0] : ready;
    return { points: ts.map(function (t) { return round1((t - start) / 60000); }), fromFirst: fromFirst, review_ms: num(rv.decisions.review_ms) };
  }

  function median(a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

  function kpiState(v, d) { if (v == null) return 'na'; return (d.cmp === '<=' ? v <= d.target : v >= d.target) ? 'ok' : 'warn'; }

  /* KPIs of a set of services in one run (the same definitions the projector uses, 3.2 extras) */
  function kpisOf(services, lessons, filtered, given) {
    if (!filtered && given && Object.keys(given).length) return given;
    var v = zeroV(), f = {}, tok = 0, ntok = 0, rms = [], reps = 0;
    services.forEach(function (s) {
      addV(v, s.verdicts); addF(f, s.funnel);
      if (s.tokens.known) { tok += s.tokens.total; ntok++; }
      if (s.turn && s.turn.review_ms) rms.push(s.turn.review_ms / 60000);
    });
    var keys = {}; services.forEach(function (s) { keys[s.key] = 1; });
    (lessons || []).forEach(function (l) { if (!l.service || keys[l.service]) reps += num(l.repeats); });
    var inScope = 0; VERDICTS.forEach(function (k) { if (!OUT[k]) inScope += v[k]; });
    var vals = {
      tokens_per_service: ntok ? Math.round(tok / ntok) : null,
      resolved_share: inScope ? round1((v.fixed + v['not-fixed']) / inScope * 100) : null,
      blocked_share: inScope ? round1((v.blocked + v['cannot-test']) / inScope * 100) : null,
      funnel_kept_approved: f.kept ? round1(f.approved / f.kept * 100) : null,
      nader_minutes: rms.length ? round1(rms.reduce(function (a, b) { return a + b; }, 0) / rms.length) : null,
      repeat_lessons: lessons ? reps : null
    };
    var out = {};
    KPI_DEFS.forEach(function (d) { out[d.id] = { id: d.id, value: vals[d.id], target: d.target, cmp: d.cmp, unit: d.unit, state: kpiState(vals[d.id], d) }; });
    return out;
  }

  /* the projector's stored tokens KPI carries the target it was written with: judge it against the configured limit (a copy, never the store's object) */
  function retarget(k) {
    var x = k && k.tokens_per_service, tg = tokenTarget();
    if (!x || x.target === tg) return k;
    var o = Object.assign({}, k);
    o.tokens_per_service = Object.assign({}, x, { target: tg, state: kpiState(x.value, { cmp: '<=', target: tg }) });
    return o;
  }

  /* One run, cut to the services the filter keeps. */
  function runModel(row, src, keep) {
    var snap = src.run(row.id), filtered = !!keep;
    var base = snap && snap.services && snap.services.length ? snap.services : (row.services || []);
    var tokens = snap && snap.tokens && snap.tokens.services || {};
    var services = base.filter(function (s) { return !keep || keep[s.key]; }).map(function (s) {
      var rv = src.review ? src.review(row.id, s.key) : null;
      var blocks = null;
      if (rv && rv.review && rv.review.notes) {
        blocks = [];
        rv.review.notes.forEach(function (n) { if (n.verdict === 'blocked' || n.verdict === 'cannot-test') { var c = classifyBlock(n); blocks.push({ id: n.id, cause: c.cause, inferred: c.inferred }); } });
      }
      return {
        key: s.key, name_ar: s.name_ar || '', code: s.code || '', state: s.state || null,
        verdicts: addV({}, s.verdicts), funnel: addF({}, s.funnel), notes_total: num(s.notes_total) || null,
        undecided: s.decision_counts ? num(s.decision_counts.undecided) : null,
        tokens: svcTokens(tokens[s.key]), turn: turnaround(s, rv), blocks: blocks, detail: !!snap
      };
    });
    var v, f, und;
    if (!filtered || !snap) { v = addV({}, row.verdicts); f = addF({}, row.funnel); und = num(row.undecided); }
    if (filtered && snap) { v = zeroV(); f = {}; und = 0; services.forEach(function (s) { addV(v, s.verdicts); addF(f, s.funnel); und += num(s.undecided); }); }
    if (!f.found && !f.kept) f = addF({}, f);
    var needs = (snap && snap.needs || []).filter(function (n) { return !keep || !n.service || keep[n.service]; });
    var nk = { otp: 0, data: 0, question: 0, other: 0 };
    needs.forEach(function (n) { nk[nk.hasOwnProperty(n.kind) ? n.kind : 'other']++; });
    var tok = { opus: 0, sonnet: 0, haiku: 0, total: 0 }, roleTot = {};
    services.forEach(function (s) { MODELS.forEach(function (m) { tok[m] += s.tokens[m]; }); tok.total += s.tokens.total;
      Object.keys(s.tokens.roles).forEach(function (r) { var x = roleTot[r] || (roleTot[r] = { opus: 0, sonnet: 0, haiku: 0 }); MODELS.forEach(function (m) { x[m] += s.tokens.roles[r][m]; }); }); });
    var dir = snap && snap.tokens && snap.tokens.director;
    if (dir && !filtered) { roleTot.director = { opus: num(dir.opus && dir.opus.fresh), sonnet: num(dir.sonnet && dir.sonnet.fresh), haiku: num(dir.haiku && dir.haiku.fresh) }; }
    var notes = 0, haveNotes = false;
    services.forEach(function (s) { if (s.notes_total) { notes += s.notes_total; haveNotes = true; } });
    if (!haveNotes) VERDICTS.forEach(function (k) { notes += v[k]; });
    var causes = null;
    if (services.some(function (s) { return s.blocks; })) {
      causes = { data: 0, system: 0, tool: 0, unknown: 0, inferred: false };
      services.forEach(function (s) { (s.blocks || []).forEach(function (b) { causes[b.cause]++; if (b.inferred) causes.inferred = true; }); });
    }
    var kpis = retarget(kpisOf(services, snap ? snap.lessons : null, filtered, row.kpis));
    var ok = 0, measured = 0;
    KPI_DEFS.forEach(function (d) { var k = kpis[d.id]; if (k && k.state !== 'na') { measured++; if (k.state === 'ok') ok++; } });
    return {
      id: row.id, date: rowDay(row), title: row.title || row.id, active: !!row.active, detail: !!snap,
      services: services, verdicts: v, funnel: f, undecided: und, notes: notes,
      tokens: tok, roleTokens: roleTot, needs: nk, needsTotal: needs.length,
      perNote: tok.total && notes ? Math.round(tok.total / notes) : null,
      perDefect: tok.total && f.approved ? Math.round(tok.total / f.approved) : null,
      blockedCauses: causes, blockedTotal: v.blocked + v['cannot-test'],
      kpis: kpis, kpiOk: ok, kpiMeasured: measured
    };
  }

  var PERIOD_DAYS = { '30': 30, '90': 90 };
  function cutDay(period, now) { var cut = new Date(now || Date.now()); cut.setDate(cut.getDate() - PERIOD_DAYS[period]); return N.fmt ? N.fmt.date(cut) : cut.toISOString().slice(0, 10); }
  /* the runs of an already-built model that fall in a period (same rule as model()): the filter bar counts them without building a model per period */
  function inPeriod(runs, period, now) {
    if (period === 'last') return runs.slice(-1);
    if (!PERIOD_DAYS[period]) return runs;
    var c = cutDay(period, now);
    return runs.filter(function (r) { return r.date >= c; });
  }

  /* ---- density: past ~30 runs a category axis cannot name every run, and a bar per run is thinner than its own border ----
     bucket(runs) -> the rows a run-level chart draws: the runs themselves up to `max`, else one row per day, week or month (the finest
     that fits `max`), each row summing its runs. A row carries `bucket: true`, `n` runs, `from`/`to` dates, `label` for the axis and
     `linkRun` (the run a click opens: the newest one still waiting on a decision, else the newest). Same fields as a run, so a chart
     builder reads either. */
  var MAXB = 30;
  function weekStart(d) {   // Monday of the week of 'YYYY-MM-DD' (UTC maths: no timezone shift on a plain date)
    var t = new Date(d + 'T00:00:00Z'); if (isNaN(t)) return d;
    t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10);
  }
  var LEVELS = { day: function (r) { return r.date; }, week: function (r) { return r.date ? weekStart(r.date) : ''; }, month: function (r) { return r.date.slice(0, 7); } };
  function bucket(runs, max) {
    max = max || MAXB;
    if (runs.length <= max) return runs;
    var level = 'month', key;
    ['day', 'week'].some(function (lv) { var seen = {}, n = 0; runs.forEach(function (r) { var k = LEVELS[lv](r); if (!seen[k]) { seen[k] = 1; n++; } }); if (n <= max) { level = lv; return true; } return false; });
    key = LEVELS[level];
    var order = [], by = {};
    runs.forEach(function (r) { var k = key(r); if (!by[k]) { by[k] = []; order.push(k); } by[k].push(r); });
    return order.map(function (k) { return bucketOf(by[k], k, level); });
  }
  function bucketOf(list, k, level) {
    var b = { bucket: true, level: level, id: 'b:' + k, n: list.length, runs: list, from: list[0].date, to: list[list.length - 1].date, date: list[list.length - 1].date,
      label: level === 'month' ? (k || '–') : (k ? k.slice(5) : '–'), title: '', active: list.some(function (r) { return r.active; }), detail: list.some(function (r) { return r.detail; }),
      verdicts: zeroV(), funnel: {}, undecided: 0, notes: 0, tokens: { opus: 0, sonnet: 0, haiku: 0, total: 0 }, needs: { otp: 0, data: 0, question: 0, other: 0 }, needsTotal: 0,
      blockedCauses: null, blockedTotal: 0, kpiOk: 0, kpiMeasured: 0, services: [] }, sv = {};
    list.forEach(function (r) {
      addV(b.verdicts, r.verdicts); addF(b.funnel, r.funnel); b.undecided += num(r.undecided); b.notes += r.notes;
      MODELS.forEach(function (m) { b.tokens[m] += r.tokens[m]; }); b.tokens.total += r.tokens.total;
      Object.keys(b.needs).forEach(function (n) { b.needs[n] += r.needs[n]; }); b.needsTotal += r.needsTotal; b.blockedTotal += r.blockedTotal;
      b.kpiOk += r.kpiOk; b.kpiMeasured += r.kpiMeasured;
      if (r.blockedCauses) { b.blockedCauses = b.blockedCauses || { data: 0, system: 0, tool: 0, unknown: 0, inferred: false }; CAUSES.forEach(function (c) { b.blockedCauses[c] += r.blockedCauses[c]; }); if (r.blockedCauses.inferred) b.blockedCauses.inferred = true; }
      r.services.forEach(function (s) { var x = sv[s.key] || (sv[s.key] = { key: s.key, name_ar: s.name_ar, undecided: 0 }); x.undecided += num(s.undecided); });
    });
    b.services = Object.keys(sv).map(function (x) { return sv[x]; });
    b.perNote = b.tokens.total && b.notes ? Math.round(b.tokens.total / b.notes) : null;
    b.perDefect = b.tokens.total && b.funnel.approved ? Math.round(b.tokens.total / b.funnel.approved) : null;
    b.linkRun = list.slice().reverse().filter(function (r) { return r.services.some(function (s) { return s.undecided; }); })[0] || list[list.length - 1];
    return b;
  }
  /* the newest run that measured each KPI: the newest run overall is often a script run with no notes, and its six «not measured» tiles
     said nothing about how the work is going. -> { kpiId: {k: kpi, run} } (a KPI never measured is absent) */
  function latestKpis(runs) {
    var out = {};
    KPI_DEFS.forEach(function (d) { for (var i = runs.length - 1; i >= 0; i--) { var k = runs[i].kpis[d.id]; if (k && k.state !== 'na') { out[d.id] = { k: k, run: runs[i] }; break; } } });
    return out;
  }
  /* filter = {period: 'last'|'30'|'90'|'all', scope: projectOrGroupId|'', service: key|''} */
  function model(filter, src) {
    filter = filter || {};
    var rows = (src.history || []).slice().sort(function (a, b) { return (rowDay(a) + a.id) < (rowDay(b) + b.id) ? -1 : 1; });   // oldest first: time runs left to right
    var allRows = rows;
    if (filter.period === 'last') rows = rows.slice(-1);
    else if (PERIOD_DAYS[filter.period]) {
      var c = cutDay(filter.period, src.now);
      rows = rows.filter(function (r) { return rowDay(r) >= c; });
    }
    var keys = filter.service ? [filter.service] : scopeKeys(src.hier, filter.scope);
    var keep = null; if (keys) { keep = {}; keys.forEach(function (k) { keep[k] = 1; }); }
    if (keep) rows = rows.filter(function (r) { return (r.services || []).some(function (s) { return keep[s.key]; }); });
    var runs = rows.map(function (r) { return runModel(r, src, keep); });
    /* every service seen in the period (newest run first per service) for roll-ups and the service filter */
    var svcs = {};
    runs.slice().reverse().forEach(function (run) {
      run.services.forEach(function (s) {
        var x = svcs[s.key] || (svcs[s.key] = { key: s.key, name_ar: s.name_ar, code: s.code, runs: [], verdicts: zeroV(), tokens: 0, notes: 0, undecided: 0, last: run.id });
        x.runs.push(run.id); addV(x.verdicts, s.verdicts); x.tokens += s.tokens.total; x.notes += s.notes_total || 0; x.undecided += s.undecided || 0;
        if (!x.name_ar && s.name_ar) x.name_ar = s.name_ar;
      });
    });
    var allKeys = {}; allRows.forEach(function (r) { (Array.isArray(r.services) ? r.services : []).forEach(function (s) { if (!allKeys[s.key]) allKeys[s.key] = { key: s.key, name_ar: s.name_ar || '' }; }); });
    var turn = [];
    runs.forEach(function (run) { run.services.forEach(function (s) { if (s.turn) turn.push({ run: run.id, key: s.key, name_ar: s.name_ar, points: s.turn.points, fromFirst: s.turn.fromFirst, median: median(s.turn.points) }); }); });
    return {
      filter: filter, runs: runs, last: runs[runs.length - 1] || null, services: Object.keys(svcs).sort().map(function (k) { return svcs[k]; }),
      allServices: Object.keys(allKeys).sort().map(function (k) { return allKeys[k]; }), totalRuns: allRows.length, turnaround: turn
    };
  }

  N.hdata = { model: model, inPeriod: inPeriod, bucket: bucket, latestKpis: latestKpis, tokenTarget: tokenTarget, setBudget: setBudget, scopeKeys: scopeKeys, classifyBlock: classifyBlock, median: median,
    KPI_DEFS: KPI_DEFS, MODELS: MODELS, ROLES: ROLES, VERDICTS: VERDICTS, CAUSES: CAUSES };
})(window.NJQA);
