/* N.chartSpecs: the History charts. Each was designed and checked as a Flint spec through nj-chart (validate_chart, backend
   ECharts; the specs are in docs/HISTORY-DESIGN.md §4) and compiled to ECharts; these builders reproduce the compiled structure
   (series per category, stack "total", axis tooltip) with the live data, the brand tokens and the house rules added.
   build(m, T, t, ctx) -> ECharts option. m = N.hdata.model(...); T = N.charts.theme(); t = translator; ctx.print = report.
   Time and flows run LEFT TO RIGHT in both languages (owner rule); the host element is dir="ltr".
   Density (2026-12-01; the owner's real history is 42 runs and 89 services, a heavy one 165 runs and 40 services): the run-level charts
   draw N.hdata.bucket(runs) (the runs up to 30, else one bar per day / week / month), the service-level charts draw the biggest rows and
   one «others» row, a bar label shows only where its bar is wide enough to hold it, and no mark is thinner than its own border. The full
   per-run and per-service numbers stay in the tables under each chart. No emoji: a word, a colour, a texture on the look-alikes. */
(function (N) {
  'use strict';
  var VORDER = N.verdicts.notes;
  /* emoji kept ONLY for the exported report (report.js: a frozen light document); the hub itself draws swatches and icons */
  var VEMO = {}; VORDER.forEach(function (k) { VEMO[k] = N.verdicts.get(k).emoji; });
  var MEMO = { opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku' };
  var CAUSE_EMO = { data: ':archive:', system: ':desktop:', tool: ':folder:', unknown: ':question:' };
  var NEED_EMO = { otp: ':lock:', data: ':archive:', question: ':question:', other: ':needs-you:' };

  function tok(v) { if (v == null) return '–'; return v >= 1e6 ? (Math.round(v / 1e4) / 100).toFixed(2) + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'k' : String(v); }
  function decal(T) { return { symbol: 'rect', symbolSize: 1, dashArrayX: [1, 0], dashArrayY: [3, 5], rotation: Math.PI / 4, color: T.surface === '#FFFBF3' ? 'rgba(255,251,243,.55)' : 'rgba(21,24,27,.45)' }; }
  function vColor(k, T) { return k === 'dropped' || k === 'no-system-change' ? T.st.waiting : k === 'cannot-test' ? T.st.blocked : T.st[k]; }
  function vDecal(k) { return k === 'no-system-change' || k === 'cannot-test'; }

  /* the rows a run-level chart draws: the runs, or their day / week / month buckets when there are many (derive.js). Cached per model. */
  var memo = typeof WeakMap === 'function' ? new WeakMap() : null;
  function rowsOf(m) {
    var c = memo && memo.get(m); if (c) return c;
    c = N.hdata.bucket(m.runs); if (memo) memo.set(m, c); return c;
  }
  /* run axis labels: MM-DD, numbered when two runs share a day; oldest on the left. A bucket brings its own label. */
  function runLabels(runs) {
    if (runs.length && runs[0].bucket) return runs.map(function (r) { return r.label; });
    var seen = {};
    return runs.map(function (r) { var d = r.date.slice(5) || '–'; seen[d] = (seen[d] || 0) + 1; return seen[d] > 1 ? d + ' #' + seen[d] : d; });
  }
  /* where a run-level mark leads: the Review of its first service still waiting on a decision, else its first service (a bucket: its newest such run) */
  function runLink(r) {
    if (r.bucket) return runLink(r.linkRun);
    var s = r.services.filter(function (x) { return x.undecided; })[0] || r.services[0];
    return s ? N.router.href('review', { run: r.id, key: s.key }) : '#/history';
  }
  function svcLink(run, key) { return N.router.href('review', { run: run, key: key }); }
  /* the tooltip's title: a run's date and name, or a bucket's span and how many runs it holds */
  function titleOf(r, t) {
    if (!r.bucket) return r.date + ' · ' + r.title;
    if (r.n === 1) return r.runs[0].date + ' · ' + r.runs[0].title;
    return (r.from === r.to ? r.from : r.from + ' → ' + r.to) + ' · ' + t('h2.nRuns', { n: r.n });
  }

  /* tooltip as DOM (never HTML strings): title, then rows of swatch · label · value, then an optional hint */
  function tip(title, rows, hint) {
    var h = N.dom.h, lang = N.i18n.lang;
    return h('div', { class: 'h2-tip__in', dir: lang === 'ar' ? 'rtl' : 'ltr', lang: lang },
      h('div', { class: 'h2-tip__t', dir: 'auto' }, title),
      h('table', { class: 'h2-tip__rows' }, h('tbody', null, rows.map(function (r) {
        return h('tr', null, h('td', null, r.c ? h('span', { class: 'h2-sw', style: { '--c': r.c } }) : null), h('td', { dir: 'auto' }, r.l), h('td', { class: 'num' }, h('bdi', { dir: 'ltr' }, r.v)));
      }))),
      hint ? h('div', { class: 'h2-tip__h' }, hint) : null);
  }
  function axisTip(t) { return { trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { opacity: 0.08 } } }; }
  /* the legend wraps on narrow cards: estimate its rows from the names and the host width so the plot starts below it */
  var W = 600;
  /* px one category gets on the x axis: a bar under ~22 px keeps no border, under ~30 px no count */
  function slotOf(n) { return Math.max(1, (W - 70) / Math.max(1, n)); }
  function legendTop(names) {
    var line = 0, rows = 1;
    names.forEach(function (n) { var w = 34 + String(n).length * (/[؀-ۿ]/.test(n) ? 7.5 : 9); if (line && line + w > W - 16) { rows++; line = 0; } line += w + 20; });
    return 24 + rows * 32;
  }
  function grid(o, names) { return Object.assign({ left: 8, right: 16, top: names ? legendTop(names) : 56, bottom: 8, containLabel: true }, o || {}); }
  function legend(names) { return { type: 'plain', top: 0, left: 0, data: names }; }
  function stackBar(T, last, slot) {
    slot = slot || 60;
    return { stack: 'total', barMaxWidth: 56, barCategoryGap: slot < 24 ? '15%' : '40%', emphasis: { focus: 'series' },
      itemStyle: { borderColor: T.surface, borderWidth: slot > 22 ? 1 : 0, borderRadius: last && slot > 10 ? [4, 4, 0, 0] : 0 } };
  }
  /* a stacked segment's count: only when the bar is wide enough to hold it (a label wider than its bar overlaps its neighbours') */
  /* …and only when its segment is tall enough: `top` is the tallest stack, a segment under a tenth of it is shorter than the 16 px text */
  function segLabel(slot, color, min, top) { return { show: slot >= 30, color: color, fontSize: 16, formatter: function (p) { return p.value >= (min || 1) && (!top || p.value / top >= 0.1) ? String(p.value) : ''; } }; }

  function topOf(rows, f) { return Math.max(1, Math.max.apply(null, rows.map(f))); }

  var S = {};
  function sized(fn) { return function (m, T, t, ctx) { W = (ctx && ctx.width) || 600; return fn(m, T, t, ctx); }; }

  /* 0 · Run timeline: one bar per run (or per day / week when crowded), oldest left, equal slots.
     The bar has one slot per KPI: green = on target, amber = off target, hollow = not measured; «3/5» above it = 3 of the 5 measured
     (a bucket: the average over its runs). */
  S.timeline = function (m, T, t) {
    var runs = rowsOf(m); if (!runs.length) return null;
    var nK = N.hdata.KPI_DEFS.length, narrow = W < 520, labs = runLabels(runs), dense = runs.length > 12, slot = slotOf(runs.length), per = function (r) { return r.bucket ? r.n : 1; };
    var names = [t('h2.kpi.ok'), t('h2.kpi.warn'), t('h2.kpi.na')];
    var part = [function (r) { return r.kpiOk / per(r); }, function (r) { return (r.kpiMeasured - r.kpiOk) / per(r); }, function (r) { return nK - r.kpiMeasured / per(r); }];
    var fill = [T.st.fixed, T.st.blocked, 'transparent'];
    var avg = function (v, n) { return n > 1 ? String(Math.round(v / n * 10) / 10) : String(v); };
    var labW = 14 + 11 * Math.max.apply(null, runs.map(function (r) { return (avg(r.kpiOk, per(r)) + '/' + avg(r.kpiMeasured, per(r))).length; }));   // the «ok/measured» label above a bar must fit its slot
    return {
      tooltip: Object.assign(axisTip(t), { formatter: function (ps) {
        var r = runs[ps[0].dataIndex];
        return tip(titleOf(r, t), [
          { l: t('h2.tl.kpis'), v: avg(r.kpiOk, per(r)) + ' / ' + avg(r.kpiMeasured, per(r)) },
          { l: t('h2.tl.services'), v: String(r.services.length) },
          { l: t('h2.tl.notes'), v: String(r.notes) }
        ], t('h2.clickRun'));
      } }),
      legend: { type: 'plain', top: 0, left: 0, data: [{ name: names[0], icon: 'roundRect' }, { name: names[1], icon: 'roundRect' }, { name: names[2], icon: 'roundRect' }] },
      grid: grid({ top: legendTop(names) + 4, bottom: 4, left: 16, right: 16 }, null),
      xAxis: { type: 'category', data: runs.map(function (r, i) { return i; }),
        axisLabel: Object.assign({ rotate: narrow && !dense ? 45 : 0, rich: { d: { fontSize: 16, color: T.text, fontFamily: T.font, lineHeight: 22 }, s: { fontSize: 16, color: T.muted, fontFamily: T.font, lineHeight: 22 } },
          formatter: function (i) { var r = runs[+i]; return (r.active ? ':play: ' : '') + (dense ? '{d|' + labs[+i] + '}' : narrow ? '{d|' + labs[+i] + '}  {s|' + avg(r.kpiOk, per(r)) + '/' + avg(r.kpiMeasured, per(r)) + '}' : '{d|' + labs[+i] + '}\n{s|' + t('h2.tl.svcN', { n: r.services.length }) + '}'); } },
          dense ? { hideOverlap: true } : { interval: 0, hideOverlap: false }) },
      yAxis: { type: 'value', show: false, min: 0, max: nK * 1.3 },
      series: names.map(function (nm, k) {
        return { type: 'bar', name: nm, stack: 'k', barMaxWidth: 64, barCategoryGap: slot < 24 ? '15%' : '32%', emphasis: { focus: 'series' },
          itemStyle: { color: fill[k], borderColor: k === 2 ? T.strong : T.surface, borderWidth: slot > 22 ? (k === 2 ? 1.5 : 1) : 0, borderType: k === 2 ? 'dashed' : 'solid', borderRadius: k === 2 && slot > 10 ? [4, 4, 0, 0] : 0 },
          label: k === 2 && !narrow && slot >= labW ? { show: true, position: 'top', distance: 6, fontSize: 18, fontWeight: 700, color: T.text, formatter: function (p) { var r = runs[p.dataIndex]; return avg(r.kpiOk, per(r)) + '/' + avg(r.kpiMeasured, per(r)); } } : { show: false },
          data: runs.map(function (r) { return { value: part[k](r), link: runLink(r) }; }) };
      })
    };
  };

  /* 1 · Verdicts over runs, stacked; status colours + texture on the two look-alike pairs. */
  S.verdicts = function (m, T, t) {
    var runs = rowsOf(m); if (!runs.length) return null;
    var keys = VORDER.filter(function (k) { return runs.some(function (r) { return r.verdicts[k]; }); }), slot = slotOf(runs.length);
    var names = keys.map(function (k) { return t('v.' + k); });
    return {
      tooltip: Object.assign(axisTip(t), { formatter: function (ps) {
        var r = runs[ps[0].dataIndex];
        return tip(titleOf(r, t), keys.filter(function (k) { return r.verdicts[k]; }).map(function (k) { return { c: vColor(k, T), l: t('v.' + k), v: String(r.verdicts[k]) }; })
          .concat([{ l: t('h2.total'), v: String(keys.reduce(function (a, k) { return a + r.verdicts[k]; }, 0)) }]), t('h2.clickRun'));
      } }),
      legend: legend(names), grid: grid(null, names),
      xAxis: { type: 'category', data: runLabels(runs) },
      yAxis: { type: 'value', minInterval: 1, splitNumber: 4 },
      series: keys.map(function (k, i) {
        var sb = stackBar(T, i === keys.length - 1, slot);
        return Object.assign({ type: 'bar', name: names[i], data: runs.map(function (r) { return { value: r.verdicts[k] || 0, link: runLink(r) }; }), label: segLabel(slot, T.surface, 2, topOf(runs, function (r) { return keys.reduce(function (a, k) { return a + (r.verdicts[k] || 0); }, 0); })) },
          sb, { itemStyle: Object.assign(sb.itemStyle, { color: vColor(k, T), decal: vDecal(k) ? decal(T) : null }) });
      })
    };
  };

  /* 2 · Fresh tokens per service by model, the latest run of each service in the period, against the configured per-ticket stop limit.
     The 12 biggest spenders and one «N other services» row; every service is in the table. */
  S.tokens = function (m, T, t) {
    var rows = tokenRows(m, t); if (!rows.length) return null;
    var models = N.hdata.MODELS, limit = N.hdata.tokenTarget(), narrow = W < 520;
    return {
      tooltip: Object.assign(axisTip(t), { formatter: function (ps) {
        var r = rows[ps[0].dataIndex];
        return tip(r.name_ar + (r.others ? '' : ' · ' + r.key), models.map(function (mm, i) { return { c: T.cat[i], l: MEMO[mm], v: tok(r.tokens[mm]) }; })
          .concat([{ l: t('h2.total'), v: tok(r.tokens.total) }, { l: t('h2.tok.perNote'), v: tok(r.notes_total ? Math.round(r.tokens.total / r.notes_total) : null) }]), r.others ? t('h2.others.hint') : t('h2.clickSvc'));
      } }),
      legend: legend(models.map(function (mm) { return MEMO[mm]; })), grid: grid({ right: narrow ? 64 : 40 }, ['Opus', 'Sonnet', 'Haiku']),
      yAxis: { type: 'category', inverse: true, data: rows.map(function (r) { return r.key; }),
        axisLabel: { interval: 0, hideOverlap: false, formatter: function (v, i) { var r = rows[i]; return r.others ? '{n|' + clip(r.name_ar, 30) + '}' : narrow ? '{k|' + r.key + '}' : '{n|' + clip(r.name_ar, 26) + '}\n{k|' + r.key + '}'; },
          rich: { n: { fontSize: 16, color: T.text, fontFamily: T.font, lineHeight: 22, align: 'right' }, k: { fontSize: 16, color: T.muted, fontFamily: T.font, lineHeight: 22, align: 'right' } } } },
      xAxis: { type: 'value', splitNumber: 4, max: function (v) { var mx = Math.max(v.max, limit * 1.06), u = mx > 3e6 ? 1e6 : 5e5; return Math.ceil(mx / u) * u; }, axisLabel: { formatter: tok } },
      series: models.map(function (mm, i) {
        var s = Object.assign({ type: 'bar', name: MEMO[mm], data: rows.map(function (r) { return { value: r.tokens[mm], link: r.others ? null : svcLink(r.run, r.key) }; }) },
          stackBar(T, false), { barMaxWidth: 36 });
        s.itemStyle = { color: T.cat[i], borderColor: T.surface, borderWidth: 1, borderRadius: i === models.length - 1 ? [0, 4, 4, 0] : 0 };
        s.label = narrow ? { show: i === models.length - 1, position: 'right', color: T.text, backgroundColor: T.surface, padding: [0, 3], fontSize: 16, formatter: function (p) { return tok(rows[p.dataIndex].tokens.total); } }
          : { show: true, color: T.onCat, fontSize: 16, formatter: function (p) { var tot = rows[p.dataIndex].tokens.total; return tot && p.value / tot >= 0.15 && p.value >= limit * 0.1 ? tok(p.value) : ''; } };
        if (i === 0) s.markLine = { symbol: 'none', silent: true, lineStyle: { color: T.text, type: [6, 4], width: 1.5 },
          label: { formatter: t('h2.tok.budget', { m: tok(limit) }), color: T.text, fontSize: 16, position: 'start', distance: 6 }, data: [{ xAxis: limit }] };
        return s;
      })
    };
  };
  function clip(s, n) { s = String(s || ''); if (s.length <= n) return s; var c = s.slice(0, n), sp = c.lastIndexOf(' '); return (sp > n * 0.6 ? c.slice(0, sp) : c) + ' …'; }
  function latestPerService(m) {
    var by = {};
    m.runs.forEach(function (r) { r.services.forEach(function (s) { by[s.key] = Object.assign({ run: r.id }, s); }); });
    return Object.keys(by).sort().map(function (k) { return by[k]; });
  }
  /* the biggest rows: 89 services drew a 5 800 px chart, and its labels were unreadable long before that. Tokens are not summed into an
     «others» row: a total of 30 services on the same axis as one service would stretch the axis and flatten every bar. */
  var TOPN = 12;
  function topRows(all, n, fold) { return all.length > n + 1 ? all.slice(0, n).concat(fold ? [fold(all.slice(n))] : []) : all; }
  function tokenRows(m, t, full) {   // full: every service (the table), not the biggest 12 (the chart)
    var all = latestPerService(m).sort(function (a, b) { return b.tokens.total - a.tokens.total || (a.key < b.key ? -1 : 1); });
    return full ? all : topRows(all, TOPN);
  }

  /* 3 · Cost trends: fresh tokens per note and per approved defect, per run or bucket (same unit, one axis). */
  S.cost = function (m, T, t) {
    var runs = rowsOf(m); if (!runs.length) return null;
    var defs = [['perNote', 'h2.cost.perNote', 0], ['perDefect', 'h2.cost.perDefect', 1]], dense = runs.length > 14;
    return {
      tooltip: { trigger: 'axis', formatter: function (ps) {
        var r = runs[ps[0].dataIndex];
        return tip(titleOf(r, t), defs.map(function (d) { return { c: T.cat[d[2]], l: t(d[1]), v: tok(r[d[0]]) }; })
          .concat([{ l: t('h2.cost.fresh'), v: tok(r.tokens.total) }, { l: t('h2.cost.notes'), v: String(r.notes) }, { l: t('h2.cost.approved'), v: String(r.funnel.approved || 0) }]), t('h2.clickRun'));
      } },
      legend: legend(defs.map(function (d) { return t(d[1]); })), grid: grid({ right: 72 }, defs.map(function (d) { return t(d[1]); })),
      xAxis: { type: 'category', data: runLabels(runs), boundaryGap: runs.length < 2 },
      yAxis: { type: 'value', splitNumber: 4, min: 0, axisLabel: { formatter: tok } },
      series: defs.map(function (d) {
        return { type: 'line', name: t(d[1]), connectNulls: false, symbol: 'circle', symbolSize: dense ? 6 : 10, showSymbol: true,
          lineStyle: { width: 2, color: T.cat[d[2]] }, itemStyle: { color: T.cat[d[2]], borderColor: T.surface, borderWidth: dense ? 1 : 2 },
          endLabel: { show: runs.length > 1, color: T.text, fontSize: 16, formatter: function (p) { return tok(p.value); } },
          label: { show: runs.length === 1, position: 'right', color: T.text, fontSize: 16, formatter: function (p) { return tok(p.value); } },
          data: runs.map(function (r) { return { value: r[d[0]], link: runLink(r) }; }) };
      })
    };
  };

  /* 4 · Findings funnel, one horizontal bar per stage, top to bottom: found → kept → approved, then what became of the kept ones
     (rejected / question / undecided). Every bar says its count and its share of the stage it came from. Period total. */
  S.funnel = function (m, T, t) {
    var f = { found: 0, kept: 0, approved: 0, rejected: 0, questioned: 0, undecided: 0 };
    m.runs.forEach(function (r) { Object.keys(f).forEach(function (k) { f[k] += r.funnel[k] || 0; }); });
    var narrow = W < 520;
    /* [value, name key, -, share of, colour] */
    var st = [['found', 'h2.fn.found', '', null, T.cat[0]], ['kept', 'h2.fn.kept', '', 'found', T.cat[0]], ['approved', 'h2.fn.approved', '', 'kept', T.st.fixed],
      ['rejected', 'h2.fn.rejected', '', 'kept', T.st['not-fixed']], ['questioned', 'h2.fn.question', '', 'kept', T.st['too-new']], ['undecided', 'h2.fn.undecided', '', 'kept', T.st.waiting]];
    var pct = function (a, b) { return b ? Math.round(a / b * 100) + '%' : '–'; };
    var from = m.runs.slice().reverse().filter(function (r) { return r.funnel.found || r.funnel.kept; })[0] || m.last;   // a click opens the newest run that has findings
    return {
      tooltip: { trigger: 'item', formatter: function (p) {
        var s = st[p.dataIndex];
        return tip(t(s[1]), [{ l: t('h2.fn.count'), v: String(p.value) }].concat(s[3] ? [{ l: t('h2.fn.of.' + s[3]), v: pct(p.value, f[s[3]]) }] : []), t('h2.clickRun'));
      } },
      grid: grid({ top: 8, bottom: 4, right: 12 }),
      yAxis: { type: 'category', inverse: true, data: st.map(function (s) { return t(s[1]); }), axisLabel: { color: T.text, margin: 12 }, splitLine: { show: false } },
      xAxis: { type: 'value', min: 0, max: Math.max(f.found, 1) * (narrow ? 1.5 : 1.35), show: false, splitLine: { show: false } },
      series: [{ type: 'bar', barMaxWidth: 30, barCategoryGap: '34%',
        label: { show: true, position: 'right', distance: 8, rich: { n: { fontSize: 20, fontWeight: 700, color: T.text, fontFamily: T.font }, p: { fontSize: 16, color: T.muted, fontFamily: T.font } },
          formatter: function (p) { var s = st[p.dataIndex]; return '{n|' + p.value + '}' + (s[3] ? '  {p|' + pct(p.value, f[s[3]]) + (narrow ? '' : ' ' + t('h2.fn.of.' + s[3])) + '}' : ''); } },
        data: st.map(function (s) { return { value: f[s[0]], link: from ? runLink(from) : null, itemStyle: { color: s[4], borderRadius: [0, 4, 4, 0], decal: s[0] === 'undecided' ? decal(T) : null } }; }) }]
    };
  };

  /* 5 · Decision turnaround: a strip per service (row), minutes after review-ready on x. Decisions that land within one bin share
     a bubble that says how many; ┃ = the row's median, drawn behind the bubbles so it is never hidden. Right column: median · count.
     One row per SERVICE (its decisions in every loaded run of the period together): the 14 with most decisions, then «N other services». */
  var TOPT = 14;
  function med(a) { var x = N.hdata.median(a); return x == null ? x : Math.round(x * 10) / 10; }   // the middle of two minutes values is not 1197.0500000000002
  function turnRows(m, t, full) {
    var by = {};
    m.turnaround.forEach(function (r) {
      var x = by[r.key] || (by[r.key] = { key: r.key, name_ar: r.name_ar, run: r.run, points: [], fromFirst: false, runs: 0 });
      x.points = x.points.concat(r.points); x.run = r.run; x.runs++; if (r.fromFirst) x.fromFirst = true;   // oldest run first: the last one wins the link
    });
    var all = Object.keys(by).map(function (k) { return by[k]; }).filter(function (r) { return r.points.length; })
      .sort(function (a, b) { return b.points.length - a.points.length || (a.key < b.key ? -1 : 1); });
    all.forEach(function (r) { r.median = med(r.points); });
    if (full) return all;
    return topRows(all, TOPT, function (rest) {
      var pts = []; rest.forEach(function (r) { pts = pts.concat(r.points); });
      return { key: '__others', others: true, name_ar: t('h2.others', { n: rest.length }), points: pts, median: med(pts), fromFirst: false, runs: 0 };
    });
  }
  S.turnaround = function (m, T, t) {
    var rows = turnRows(m, t); if (!rows.length) return null;
    var narrow = W < 520, wide = W >= 700;
    var cats = rows.map(function (r) { return r.key; });
    var xmax = 0; rows.forEach(function (r) { r.points.forEach(function (x) { if (x > xmax) xmax = x; }); });
    var step = [5, 10, 15, 20, 30, 60, 120, 180, 240, 360, 480, 720, 1440].filter(function (c) { return c >= xmax / 6; })[0] || 2880;   // about six ticks whatever the range (a day of minutes drew 60)
    xmax = Math.max(step, Math.ceil(xmax / step) * step);
    var plotW = Math.max(120, W - (narrow ? 150 : wide ? 330 : 200));
    var bin = Math.max(1, Math.ceil(40 * xmax / plotW));   /* bubbles sit at their bin's centre, ≥ 40 px apart: neighbours never touch (the tooltip gives the true range) */
    var bub = [];
    rows.forEach(function (r, i) {
      var g = {};
      r.points.forEach(function (x) { var b = Math.floor(x / bin); (g[b] = g[b] || []).push(x); });
      Object.keys(g).forEach(function (b) {
        var a = g[b], c = a.length, lo = Math.min.apply(null, a), hi = Math.max.apply(null, a);
        bub.push({ value: [Math.min(xmax, (+b + 0.5) * bin), cats[i]], row: i, c: c, lo: lo, hi: hi, link: r.others ? null : svcLink(r.run, r.key),
          symbolSize: c > 1 ? 26 + 2 * Math.min(c - 2, 6) : 13, label: { show: c > 1, formatter: String(c), color: T.onCat, fontSize: 16, fontWeight: 700 } });
      });
    });
    var nm = [t('h2.ta.decision'), t('h2.ta.median')];
    return {
      tooltip: { trigger: 'item', formatter: function (p) {
        var r = rows[p.data.row], d = p.data;
        var rng = d.lo === d.hi ? d.lo + ' ' + t('h2.unit.min') : d.lo + '–' + d.hi + ' ' + t('h2.unit.min');
        return tip(r.name_ar + (r.others ? '' : ' · ' + r.key) + (r.runs > 1 ? ' · ' + t('h2.nRuns', { n: r.runs }) : ''), p.seriesIndex === 1
          ? [{ l: t('h2.ta.median'), v: r.median + ' ' + t('h2.unit.min') }, { l: t('h2.ta.count'), v: String(r.points.length) }]
          : [{ l: t('h2.ta.decisionAt'), v: rng }, { l: t('h2.ta.count'), v: String(d.c) }], r.fromFirst ? t('h2.ta.fromFirst') : r.others ? t('h2.others.hint') : t('h2.clickSvc'));
      } },
      legend: { type: 'plain', top: 0, left: 0, data: [{ name: nm[0], icon: 'circle' }, { name: nm[1], icon: 'rect' }] },
      grid: grid({ right: wide ? 32 : 40, bottom: 40 }, nm),   // room for the bubble that sits on the last bin: it must not run into the right-hand column
      xAxis: { type: 'value', min: 0, max: xmax, interval: step, name: t('h2.ta.axis'), nameLocation: 'middle', nameGap: 36 },
      yAxis: [
        { type: 'category', inverse: true, data: cats, axisLabel: { interval: 0, hideOverlap: false, margin: 26, formatter: function (v, i) { var r = rows[i]; return r.others ? '{k|' + clip(r.name_ar, 26) + '}' : narrow ? '{k|' + r.key + '}' : '{k|' + r.key + '}\n{d|' + clip(r.name_ar, 22) + '}'; },
          rich: { k: { fontSize: 16, color: T.text, fontFamily: T.font, lineHeight: 22, align: 'right' }, d: { fontSize: 16, color: T.muted, fontFamily: T.font, lineHeight: 22, align: 'right' } } } },
        { type: 'category', inverse: true, data: cats, position: 'right', show: wide, axisLine: { show: false }, splitLine: { show: false },
          axisLabel: { interval: 0, hideOverlap: false, margin: 20, formatter: function (v, i) { var r = rows[i]; return '{m|' + t('h2.ta.sum', { m: r.median, n: r.points.length }) + '}'; }, rich: { m: { fontSize: 16, color: T.muted, fontFamily: T.font, align: 'left' } } } }
      ],
      series: [
        { type: 'scatter', name: nm[0], z: 3, itemStyle: { color: T.cat[0], opacity: 0.92, borderColor: T.surface, borderWidth: 1.5 }, data: bub },
        { type: 'scatter', name: nm[1], z: 2, symbol: 'rect', symbolSize: [4, 40], itemStyle: { color: T.text, opacity: 0.9 },
          data: rows.map(function (r, i) { return { value: [r.median, cats[i]], row: i, link: r.others ? null : svcLink(r.run, r.key) }; }) }
      ]
    };
  };

  /* 6 · Blocked notes by cause, per run or bucket (data / system / tool / unknown). */
  S.blocked = function (m, T, t) {
    var runs = rowsOf(m); if (!runs.length) return null;
    var causes = N.hdata.CAUSES, slot = slotOf(runs.length);
    var val = function (r, c) { return r.blockedCauses ? r.blockedCauses[c] : (c === 'unknown' ? r.blockedTotal : 0); };
    var names = causes.map(function (c) { return t('h2.cause.' + c); });
    return {
      tooltip: Object.assign(axisTip(t), { formatter: function (ps) {
        var r = runs[ps[0].dataIndex];
        return tip(titleOf(r, t), causes.filter(function (c) { return val(r, c); }).map(function (c, i) { return { c: T.cat[causes.indexOf(c)], l: names[causes.indexOf(c)], v: String(val(r, c)) }; })
          .concat([{ l: t('h2.total'), v: String(r.blockedTotal) }]), r.blockedCauses ? (r.blockedCauses.inferred ? t('h2.cause.inferred') : t('h2.clickRun')) : t('h2.cause.notLoaded'));
      } }),
      legend: legend(names), grid: grid(null, names),
      xAxis: { type: 'category', data: runLabels(runs) },
      yAxis: { type: 'value', minInterval: 1, splitNumber: 4 },
      series: causes.map(function (c, i) {
        var s = Object.assign({ type: 'bar', name: names[i], data: runs.map(function (r) { return { value: val(r, c), link: runLink(r) }; }), label: segLabel(slot, T.onCat, 1, topOf(runs, function (r) { return r.blockedTotal; })) }, stackBar(T, i === causes.length - 1, slot));
        s.itemStyle = Object.assign({}, s.itemStyle, { color: T.cat[i], decal: c === 'unknown' ? decal(T) : null });
        return s;
      })
    };
  };

  /* 7 · Nader's interventions per run or bucket, by kind, against the target of 5 or fewer (per run: a bucket's bars are per-run averages). */
  S.interventions = function (m, T, t) {
    var runs = rowsOf(m); if (!runs.length) return null;
    var kinds = ['otp', 'data', 'question', 'other'], slot = slotOf(runs.length), per = function (r) { return r.bucket ? r.n : 1; };
    var names = kinds.map(function (k) { return t('h2.need.' + k); });
    var v = function (r, k) { return Math.round(r.needs[k] / per(r) * 10) / 10; };
    var tot = function (r) { return Math.round(r.needsTotal / per(r) * 10) / 10; };
    var top = Math.max(6, Math.ceil(Math.max.apply(null, runs.map(tot))) + 1);
    return {
      tooltip: Object.assign(axisTip(t), { formatter: function (ps) {
        var r = runs[ps[0].dataIndex];
        return tip(titleOf(r, t), kinds.filter(function (k) { return r.needs[k]; }).map(function (k) { return { c: T.cat[kinds.indexOf(k)], l: names[kinds.indexOf(k)], v: String(v(r, k)) }; })
          .concat([{ l: t('h2.total') + (r.bucket && r.n > 1 ? ' · ' + t('h2.perRun') : ''), v: String(tot(r)) + (tot(r) <= 5 ? '  ' + t('h2.kpi.ok') : '  ' + t('h2.kpi.warn')) }]), t('h2.clickRun'));
      } }),
      legend: legend(names), grid: grid({ right: 24 }, names),
      xAxis: { type: 'category', data: runLabels(runs) },
      yAxis: { type: 'value', minInterval: 1, max: top, splitNumber: 3 },
      series: kinds.map(function (k, i) {
        var s = Object.assign({ type: 'bar', name: names[i], data: runs.map(function (r) { return { value: v(r, k), link: runLink(r) }; }), label: segLabel(slot, T.onCat, 1, top) }, stackBar(T, i === kinds.length - 1, slot));
        s.itemStyle = Object.assign({}, s.itemStyle, { color: T.cat[i], decal: k === 'other' ? decal(T) : null });
        if (i === 0) s.markLine = { symbol: 'none', silent: true, lineStyle: { color: T.text, type: [6, 4], width: 1.5 },
          label: { formatter: t('h2.need.target'), color: T.text, fontSize: 16, position: 'insideEndTop' }, data: [{ yAxis: 5 }] };
        return s;
      })
    };
  };

  Object.keys(S).forEach(function (k) { S[k] = sized(S[k]); });
  N.chartSpecs = S;
  N.chartSpecs.util = { tok: tok, VEMO: VEMO, MEMO: MEMO, CAUSE_EMO: CAUSE_EMO, NEED_EMO: NEED_EMO, runLink: runLink, svcLink: svcLink, latestPerService: latestPerService,
    rowsOf: rowsOf, tokenRows: tokenRows, turnRows: turnRows, vColor: vColor, vDecal: vDecal, TOPN: TOPN, TOPT: TOPT };
})(window.NJQA);
