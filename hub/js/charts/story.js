/* N.story(rows): the facts History's charts show (js/components/glance.js), from the history rows of the period (mcp/lib/story.mjs wrote row.story). Pure, no DOM. */
(function (N) {
  'use strict';
  N.story = function (rows) {
    var f = { checks: 0, ok: 0, bad: 0, stuck: 0, cause: {}, toolDay: null, series: [] }, days = {};
    rows.slice().sort(function (a, b) { return a.date + a.id < b.date + b.id ? -1 : 1; }).forEach(function (r) {
      var s = r.story; if (!s || !r.date || !s.svc.length) return;
      var names = {}, y = days[r.date] = days[r.date] || { d: r.date, n: 0, ok: 0, bad: 0, stuck: 0, cause: {}, svc: [] };
      (r.services || []).forEach(function (x) { names[x.key] = x.name_ar; });
      s.svc.forEach(function (v) {
        y.n += v[1] + v[2] + v[3]; y.ok += v[1]; y.bad += v[2]; y.stuck += v[3];
        y.svc.push({ key: v[0], run: r.id, name: names[v[0]] || v[0], n: v[1] + v[2] + v[3], ok: v[1], bad: v[2], stuck: v[3] });
      });
      Object.keys(s.cause).forEach(function (k) { y.cause[k] = (y.cause[k] || 0) + s.cause[k]; f.cause[k] = (f.cause[k] || 0) + s.cause[k]; });
    });
    f.series = Object.keys(days).sort().map(function (k) { return days[k]; });
    f.series.forEach(function (d) {
      f.checks += d.n; f.ok += d.ok; f.bad += d.bad; f.stuck += d.stuck;
      if (d.cause.tool >= 10 && (!f.toolDay || d.cause.tool > f.toolDay.n)) f.toolDay = { date: d.d, n: d.cause.tool };
    });
    return f;
  };
})(window.NJQA);
