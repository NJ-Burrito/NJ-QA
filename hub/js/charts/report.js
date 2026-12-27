/* N.hreport: the History "Export report". One self-contained HTML file (no script, no external file): verdict summary first,
   then the charts as inline SVG (ECharts SSR, light theme), the tables, the per-service token table by model with stage totals,
   the runs and the services. English text with Arabic service names (BRIEF 17); emoji + word for every state; print CSS so
   the browser's Print → Save as PDF gives a clean A4. Every string from data is escaped; nothing is executed. */
(function (N) {
  'use strict';
  var U = N.chartSpecs.util, tok = U.tok;

  function tEn(key, p) {
    var pr = N.i18n.pair(key), s = pr && pr.en != null ? pr.en : (pr && pr.ar != null ? pr.ar : key);
    if (p) s = s.replace(/\{(\w+)\}/g, function (m, k) { return p[k] === undefined ? m : String(p[k]); });
    return s;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ar(s) { return '<bdi dir="rtl" lang="ar">' + esc(s) + '</bdi>'; }
  function code(s) { return '<bdi dir="ltr" class="code">' + esc(s) + '</bdi>'; }
  function vword(k) { return U.VEMO[k] + ' ' + tEn('v.' + k); }
  function table(heads, rows, numCols, foot) {
    var c = function (i) { return numCols.indexOf(i) >= 0 ? ' class="num"' : ''; };
    return '<table><thead><tr>' + heads.map(function (x, i) { return '<th' + c(i) + '>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr' + (r.cls ? ' class="' + r.cls + '"' : '') + '>' + (r.cells || r).map(function (x, i) { return '<td' + c(i) + '>' + (x == null ? '–' : x) + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody>' + (foot ? '<tfoot><tr>' + foot.map(function (x, i) { return '<td' + c(i) + '>' + x + '</td>'; }).join('') + '</tr></tfoot>' : '') + '</table>';
  }
  function fmtKpi(v, unit) { if (v == null) return '–'; if (unit === 'tokens') return tok(v); if (unit === '%') return v + '%'; if (unit === 'min') return v + ' min'; return String(v); }
  function stateWord(s) { return s === 'ok' ? '✅ On target' : s === 'warn' ? '⚠️ Off target' : '⚪ Not measured'; }

  var CSS = [
    '@page{size:A4;margin:14mm}',
    ':root{color-scheme:light}',
    'body{margin:0 auto;max-width:1000px;padding:32px 24px;background:#FAF8F4;color:#1F2328;font:16px/1.6 "NJ Sans","Segoe UI",Tahoma,sans-serif}',
    'h1,h2,h3{font-family:"NJ Serif Display","NJ Serif Text",Georgia,serif;font-weight:400;line-height:1.25;margin:0}',
    'h1{font-size:2rem}h2{font-size:1.5rem;margin:40px 0 12px;padding-top:12px;border-top:1px solid #CFCBC1}h3{font-size:1.25rem;margin:24px 0 4px}',
    '.muted{color:#565D64}.how{margin:0 0 8px;color:#565D64}.code{font-variant-numeric:tabular-nums;letter-spacing:.01em}',
    '.verdict{font-size:1.25rem;margin:16px 0 8px;padding:16px;border:1px solid #CFCBC1;border-radius:12px;background:#FFFBF3}',
    '.verdict b{font-weight:700}.chips{display:flex;flex-wrap:wrap;gap:8px 16px;margin:8px 0 0;padding:0;list-style:none}',
    'table{width:100%;border-collapse:collapse;margin:8px 0 16px;background:#FFFBF3;border:1px solid #CFCBC1;border-radius:8px;font-variant-numeric:tabular-nums lining-nums}',
    'th,td{padding:8px 12px;border-bottom:1px solid #CFCBC1;text-align:start;vertical-align:top}thead th{color:#565D64;font-weight:500;background:#F1EFE9}',
    'td.num,th.num{text-align:end;white-space:nowrap}tfoot td{font-weight:700;border-top:1px solid #7C8188;border-bottom:0}',
    'tr.grp td{background:#F1EFE9;font-weight:700}tr.sub td:first-child{padding-inline-start:32px;color:#565D64}',
    '.fig{margin:8px 0 16px;padding:12px;background:#FFFBF3;border:1px solid #CFCBC1;border-radius:12px;break-inside:avoid}.fig svg{max-width:100%;height:auto;display:block}',
    '.vw{white-space:nowrap}section{break-inside:auto}table,.verdict{break-inside:avoid}footer{margin-top:40px;color:#565D64}',
    '@media print{body{background:#fff;padding:0;max-width:none}.fig,table,.verdict{background:#fff}h2{break-after:avoid}}'
  ].join('\n');

  function chart(id, m, w, hgt) {
    return N.charts.svg(N.chartSpecs[id], m, w, hgt, tEn).then(function (svg) {
      return svg ? '<h3>' + esc(tEn('h2.c.' + id)) + '</h3><p class="how">' + esc(tEn('h2.howPrefix') + ' ' + tEn('h2.how.' + id)) + '</p><div class="fig">' + svg + '</div>' : '';
    }, function () { return ''; });
  }

  function build(m, o) {
    o = o || {};
    var runs = m.runs, last = m.last, V = N.hdata.VERDICTS, models = N.hdata.MODELS;
    if (!runs.length) return Promise.reject(new Error('no runs'));
    var v = {}; V.forEach(function (k) { v[k] = 0; }); runs.forEach(function (r) { V.forEach(function (k) { v[k] += r.verdicts[k] || 0; }); });
    var notes = runs.reduce(function (a, r) { return a + r.notes; }, 0), und = runs.reduce(function (a, r) { return a + (r.undecided || 0); }, 0);
    var f = o.filter || {}, scope = [];
    scope.push(f.period === 'run' ? 'Run ' + esc(f.run) : f.period === 'last' ? 'Last run' : f.period === '30' ? 'Last 30 days' : f.period === '90' ? 'Last 90 days' : 'All runs');
    if (f.service) { var sv = m.allServices.filter(function (s) { return s.key === f.service; })[0]; scope.push('Service ' + (sv && sv.name_ar ? ar(sv.name_ar) + ' ' : '') + code(f.service)); }
    if (f.scope) { var hier = N.hier.get(); (hier && hier.projects || []).forEach(function (p) { if (p.id === f.scope) scope.push('Project ' + esc(p.name)); p.groups.forEach(function (g) { if (g.id === f.scope) scope.push('Group ' + esc(p.name) + ' › ' + esc(g.name)); }); }); }
    var span = runs[0].date === last.date ? runs[0].date : runs[0].date + ' to ' + last.date;

    var head = '<header><h1>NJ-QA report</h1><p class="muted">' + scope.join(' · ') + ' · ' + esc(span) + ' · ' + runs.length + ' run' + (runs.length === 1 ? '' : 's') +
      ' · generated ' + esc(N.fmt.dt(new Date())) + '</p></header>';
    var summary = '<section><div class="verdict"><b>' + notes + ' notes</b>, ' + (und ? '⏳ <b>' + und + '</b> decisions still waiting' : '✅ nothing waiting for a decision') +
      '; KPIs of the latest run: <b>' + last.kpiOk + ' of ' + last.kpiMeasured + '</b> on target.<ul class="chips">' +
      V.filter(function (k) { return v[k]; }).map(function (k) { return '<li>' + vword(k) + ' <b class="code">' + v[k] + '</b></li>'; }).join('') + '</ul></div>' +
      table(['KPI', 'Value', 'Target', 'State'], N.hdata.KPI_DEFS.map(function (d) {
        var k = last.kpis[d.id] || {}; return [esc(tEn('h2.kpi.' + d.id)), esc(fmtKpi(k.value, d.unit)), esc((d.cmp === '<=' ? '≤ ' : '≥ ') + fmtKpi(d.target, d.unit)), stateWord(k.state)];
      }), [1, 2]) + '</section>';

    /* 3 · tokens by model per service, with each service's stage rows and the stage totals */
    var latest = U.latestPerService(m), roleTot = {}, rows = [], gt = { opus: 0, sonnet: 0, haiku: 0 };
    latest.forEach(function (s) {
      rows.push({ cls: 'grp', cells: [ar(s.name_ar) + ' ' + code(s.key)].concat(models.map(function (mm) { gt[mm] += s.tokens[mm]; return tok(s.tokens[mm]); })).concat([tok(s.tokens.total)]) });
      N.hdata.ROLES.forEach(function (rk) { var x = s.tokens.roles[rk]; if (!x) return;
        var rt = roleTot[rk] || (roleTot[rk] = { opus: 0, sonnet: 0, haiku: 0 }); models.forEach(function (mm) { rt[mm] += x[mm]; });
        rows.push({ cls: 'sub', cells: [esc(tEn('h2.role.' + rk))].concat(models.map(function (mm) { return tok(x[mm]); })).concat([tok(x.opus + x.sonnet + x.haiku)]) }); });
    });
    var sum = function (x) { return x.opus + x.sonnet + x.haiku; };
    var tokens = '<section><h2>🪙 Tokens per service by model</h2><p class="how">Fresh tokens of the latest run of each service in the period; per-ticket stop limit ' + tok(N.hdata.tokenTarget()) + '. Cache reads are not counted.</p>' +
      table(['Service / stage', 'Opus', 'Sonnet', 'Haiku', 'Total'], rows, [1, 2, 3, 4], ['Total'].concat(models.map(function (mm) { return tok(gt[mm]); })).concat([tok(sum(gt))])) +
      '<h3>🧮 Stage totals</h3>' + table(['Stage', 'Opus', 'Sonnet', 'Haiku', 'Total'], Object.keys(roleTot).map(function (rk) { return [esc(tEn('h2.role.' + rk))].concat(models.map(function (mm) { return tok(roleTot[rk][mm]); })).concat([tok(sum(roleTot[rk]))]); }), [1, 2, 3, 4], ['Total'].concat(models.map(function (mm) { return tok(gt[mm]); })).concat([tok(sum(gt))])) + '</section>';

    var runsT = '<section><h2>🗃️ Runs</h2>' + table(['Date', 'Run', 'Services', 'Notes', 'Verdicts', 'Undecided', 'KPIs on target'], runs.slice().reverse().map(function (r) {
      return ['<span class="vw">' + esc(r.date) + '</span>', esc(r.title), r.services.map(function (s) { return ar(s.name_ar) + ' ' + code(s.key); }).join('<br>'), String(r.notes),
        V.filter(function (k) { return r.verdicts[k]; }).map(function (k) { return '<span class="vw">' + vword(k) + ' ' + r.verdicts[k] + '</span>'; }).join(' · '), String(r.undecided || 0), (r.kpiOk === r.kpiMeasured ? '✅ ' : '⚠️ ') + r.kpiOk + ' / ' + r.kpiMeasured];
    }), [3, 5, 6]) + '</section>';
    var svcT = '<section><h2>🗂️ Services</h2>' + table(['Service', 'Runs', 'Notes', 'Verdicts', 'Fresh tokens', 'Per note', 'Undecided'], m.services.map(function (s) {
      return [ar(s.name_ar) + ' ' + code(s.key), String(s.runs.length), String(s.notes), V.filter(function (k) { return s.verdicts[k]; }).map(function (k) { return '<span class="vw">' + vword(k) + ' ' + s.verdicts[k] + '</span>'; }).join(' · '),
        tok(s.tokens), s.notes ? tok(Math.round(s.tokens / s.notes)) : '–', String(s.undecided)];
    }), [1, 2, 4, 5, 6]) + '</section>';

    var W = 900, ids = [['verdicts', 340], ['tokens', Math.max(240, 120 + latest.length * 64)], ['cost', 320], ['funnel', 330], ['turnaround', Math.max(240, 130 + m.turnaround.length * 54)], ['blocked', 320], ['interventions', 320]];
    if (!m.turnaround.length) ids = ids.filter(function (x) { return x[0] !== 'turnaround'; });
    return Promise.all(ids.map(function (x) { return chart(x[0], m, W, x[1]); })).then(function (svgs) {
      var title = 'NJ-QA report · ' + span;
      return '<!doctype html>\n<html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
        '<title>' + esc(title) + '</title><style>' + CSS + '</style></head><body>' + head + summary +
        '<section><h2>📊 Charts</h2>' + svgs.join('') + '</section>' + tokens + runsT + svcT +
        '<footer>Print this page (Ctrl+P → Save as PDF) for a PDF. Charts by nj-chart (house rules over Microsoft Flint, MIT) drawn with Apache ECharts (Apache-2.0).</footer></body></html>';
    });
  }

  function download(m, o) {
    return build(m, o).then(function (html) {
      var f = (o && o.filter) || {}, name = 'NJ-QA-report-' + (f.period === 'run' ? f.run : (m.runs[0].date + (m.runs.length > 1 ? '_' + m.last.date : ''))) + '.html';
      function viaBrowser() {
        var url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
        var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        return name;
      }
      /* the bridge writes it into NJ-QA-data\exports (no Save-as dialog, no browser download prompt); the browser download is the fallback */
      if (N.bridge && N.bridge.up()) return N.bridge.call('export.write', { name: name, text: html }).then(function () { return name; }, viaBrowser);
      return viaBrowser();
    });
  }

  N.hreport = { build: build, download: download };
})(window.NJQA);
