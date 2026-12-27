/* N.charts: the hub's chart adapter (nj-chart house rules over Flint-designed specs, drawn by a local ECharts build).
   - load():      loads hub/vendor/echarts.njqa.min.js once, on first use (classic <script>, allowed by the shipped CSP: script-src file:).
   - theme(mode): colours and fonts read from brand/tokens.css (+ history2.css categorical slots) for 'light' | 'dark' | current.
   - mount(el, build, data, opts): draws when the host scrolls into view (IntersectionObserver), re-draws only when the data
     hash or the theme/language changes, follows its box (ResizeObserver, one rAF), and routes clicks on marks that carry a `link`.
   - svg(build, data, w, h): an inline SVG string (ECharts SSR mode, light theme, no animation) for the exported report.
   - spark(points, opts): a tiny inline SVG trend for KPI tiles (no library).
   The builders live in specs.js (N.chartSpecs). Text never goes through innerHTML: tooltips are DOM nodes built with N.dom.h. */
(function (N) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var me = document.currentScript && document.currentScript.src;
  var BASE = me ? me.replace(/js\/charts\/charts\.js(\?.*)?$/, '') : '';   // …/hub/
  var loading = null, live = [];

  function load() {
    if (window.echarts) return Promise.resolve(window.echarts);
    if (loading) return loading;
    loading = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = BASE + 'vendor/echarts.njqa.min.js';
      s.onload = function () { window.echarts ? res(window.echarts) : rej(new Error('echarts did not register')); };
      s.onerror = function () { loading = null; rej(new Error('vendor/echarts.njqa.min.js missing')); };
      document.head.appendChild(s);
    });
    return loading;
  }


  /* Light values for the printed/exported report (always light, like paper). The status and category hexes follow brand/tokens.css light and
     history2.css; the neutrals are the report's own. The report is a frozen document, so it carries values, not variables. */
  var LIGHT = {
    text: '#1F2328', muted: '#565D64', border: '#CFCBC1', strong: '#7C8188', surface: '#FFFBF3', ground: '#FAF8F4', accent: '#7A4A0A',
    st: { 'fixed': '#0F7035', 'not-fixed': '#B8332A', 'too-new': '#3A49AE', 'not-delivered': '#8E2C73', 'blocked': '#6A4F06', 'waiting': '#5E656D', 'running': '#057D8B' },
    cat: ['#057D8B', '#7A4A0A', '#B8332A', '#5E656D']
  };
  var FONT = '"NJ Sans", "Segoe UI", Tahoma, system-ui, sans-serif';

  /* Current colours from the CSS custom properties. A chart host sits inside the page, so its computed style is the theme. */
  function theme(mode, el) {
    if (mode === 'light') return Object.assign({ font: FONT, mode: 'light', onCat: '#FFFFFF' }, LIGHT);
    var cs = getComputedStyle(el || document.documentElement), v = function (n, d) { var x = cs.getPropertyValue(n).trim(); return x || d; };
    return {
      mode: N.effTheme ? N.effTheme() : 'light', font: v('--font-ui', FONT), onCat: (N.effTheme && N.effTheme() === 'dark') ? '#15181B' : '#FFFFFF',
      text: v('--text', LIGHT.text), muted: v('--muted', LIGHT.muted), border: v('--border', LIGHT.border), strong: v('--border-strong', LIGHT.strong),
      surface: v('--raised', LIGHT.surface), ground: v('--surface', LIGHT.ground), accent: v('--accent', LIGHT.accent),
      st: { 'fixed': v('--st-fixed'), 'not-fixed': v('--st-not-fixed'), 'too-new': v('--st-too-new'), 'not-delivered': v('--st-not-delivered'),
            'blocked': v('--st-blocked'), 'waiting': v('--st-waiting'), 'running': v('--st-running') },
      cat: [v('--h2-cat-1', LIGHT.cat[0]), v('--h2-cat-2', LIGHT.cat[1]), v('--h2-cat-3', LIGHT.cat[2]), v('--h2-cat-4', LIGHT.cat[3])]
    };
  }

  /* House defaults every option gets (nj-chart: text >= 16 px, recessive axes, calm motion). */
  function house(opt, T, still) {
    var anim = !still && !N.motion.reduced();
    opt.animation = anim; opt.animationDuration = 400; opt.animationEasing = 'cubicOut'; opt.animationDurationUpdate = 300;
    opt.textStyle = { fontFamily: T.font, fontSize: 16, color: T.text };
    opt.aria = { enabled: true, decal: { show: false } };
    if (opt.tooltip) {
      opt.tooltip.backgroundColor = T.surface; opt.tooltip.borderColor = T.strong; opt.tooltip.borderWidth = 1; opt.tooltip.padding = [8, 12];
      opt.tooltip.textStyle = { fontFamily: T.font, fontSize: 16, color: T.text }; opt.tooltip.className = 'h2-tip'; opt.tooltip.confine = true;
      opt.tooltip.transitionDuration = anim ? 0.2 : 0; opt.tooltip.extraCssText = 'border-radius:8px;box-shadow:none;';
    }
    if (opt.legend) {
      opt.legend.textStyle = { fontFamily: T.font, fontSize: 16, color: T.text }; opt.legend.itemWidth = 14; opt.legend.itemHeight = 14; opt.legend.itemGap = 20;
      opt.legend.inactiveColor = T.border; opt.legend.icon = 'roundRect';
    }
    [].concat(opt.xAxis || [], opt.yAxis || []).forEach(function (a) {
      a.axisLabel = Object.assign({ color: T.muted, fontSize: 16, fontFamily: T.font, hideOverlap: true }, a.axisLabel || {});
      a.axisLine = Object.assign({ lineStyle: { color: T.strong } }, a.axisLine || {});
      a.axisTick = Object.assign({ show: false }, a.axisTick || {});
      a.splitLine = Object.assign({ lineStyle: { color: T.border, type: [4, 4] } }, a.splitLine || {});
      if (a.name) a.nameTextStyle = Object.assign({ color: T.muted, fontSize: 16, fontFamily: T.font }, a.nameTextStyle || {});
    });
    return opt;
  }

  function hash(x) { try { return JSON.stringify(x); } catch (e) { return String(Math.random()); } }

  /* ---- mounted charts ---- */
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (ents) {
    ents.forEach(function (e) { if (e.isIntersecting) { var c = e.target.__njc; if (c) { io.unobserve(e.target); c.visible = true; draw(c); } } });
  }, { rootMargin: '200px 0px' }) : null;
  var ro = 'ResizeObserver' in window ? new ResizeObserver(function (ents) {
    ents.forEach(function (e) { var c = e.target.__njc; if (!c || !c.inst || c.rq) return; c.rq = requestAnimationFrame(function () {
      c.rq = 0; if (!c.inst || document.hidden) return;
      var w = c.el.clientWidth;
      if (Math.abs(w - (c.w || w)) > 80) { c.key = null; draw(c); } else c.inst.resize();   // a big width change re-lays the legend rows
    }); });
  }) : null;

  function draw(c) {
    if (!c.visible || document.hidden) return;
    var key = (c.sig != null ? c.sig : hash(c.data)) + '|' + (N.effTheme ? N.effTheme() : '') + '|' + (N.i18n ? N.i18n.lang : '');
    if (c.key === key && c.inst) return;   // nothing changed: no re-render
    load().then(function (ec) {
      if (c.dead) return;
      var T = theme(null, c.el), opt = c.build(c.data, T, N.t, { width: c.el.clientWidth || 600 });
      if (!opt) return;
      house(opt, T, c.key != null);   // first draw may ease in; later redraws are instant changes, never replays
      if (!c.inst) {
        c.inst = ec.init(c.el, null, { renderer: 'svg' });
        c.inst.on('click', function (p) {
          var link = p && p.data && p.data.link;
          if (link) { if (c.onLink) c.onLink(link, p); else location.hash = link; }
        });
        if (ro) ro.observe(c.el);
      }
      c.inst.setOption(opt, { notMerge: true, lazyUpdate: true }); c.inst.resize(); c.w = c.el.clientWidth;
      c.key = key;
    }, function (e) { c.el.textContent = (N.t ? N.t('h2.chartLib') : 'Chart library missing') + ' · ' + e.message; });
  }

  /* mount(el, build, data, {onLink, sig}) -> handle {update(data, sig), dispose()}. `sig` is a cheap string that changes when the data does:
     without it every draw JSON-stringifies the whole model to learn that (the History model is megabytes on a crowded folder). */
  function mount(el, build, data, o) {
    var c = { el: el, build: build, data: data, sig: o && o.sig != null ? o.sig : null, onLink: o && o.onLink, visible: !io, inst: null, key: null };
    el.__njc = c; live.push(c);
    if (io) io.observe(el); else draw(c);
    return {
      update: function (d, sig) { c.data = d; if (sig != null) c.sig = sig; draw(c); },
      redraw: function () { c.key = null; draw(c); },
      dispose: function () {
        c.dead = true; if (io) io.unobserve(el); if (ro) ro.unobserve(el);
        if (c.inst) { c.inst.dispose(); c.inst = null; }
        var i = live.indexOf(c); if (i >= 0) live.splice(i, 1); el.__njc = null;
      }
    };
  }
  /* theme or language changed: redraw what is mounted and visible (others draw on scroll) */
  function refresh() { live.slice().forEach(function (c) { c.key = null; if (c.visible) draw(c); }); }
  if (N.prefs) N.prefs.on(function (p, patch) { if (patch && ('theme' in patch)) setTimeout(refresh, 320); });
  if (window.matchMedia) { var mq = matchMedia('(prefers-color-scheme: dark)'); if (mq.addEventListener) mq.addEventListener('change', function () { setTimeout(refresh, 320); }); }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) live.forEach(function (c) { if (c.visible && c.key == null) draw(c); }); });

  /* Inline SVG string for the report: light theme, no animation, no interaction. */
  function svg(build, data, w, h, tr) {
    return load().then(function (ec) {
      var T = theme('light'), opt = build(data, T, tr || N.t, { print: true, width: w });
      if (!opt) return '';
      house(opt, T, true);
      if (opt.tooltip) delete opt.tooltip;
      var inst = ec.init(null, null, { renderer: 'svg', ssr: true, width: w, height: h });
      inst.setOption(opt);
      var s = inst.renderToSVGString(); inst.dispose();
      return s;
    });
  }

  /* spark([{value, ok, label}], {target, cmp, label}) : 120×40 LTR trend, last point marked, target dashed. */
  function el(tag, a, txt) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; return e; }
  /* more than SPARK_MAX points are thinned to that many (the last value of each slice), and only the last point is marked: a dot per run
     on a crowded history is a smear, the line already carries the trend */
  var SPARK_MAX = 28;
  function thin(pts) {
    if (pts.length <= SPARK_MAX) return pts;
    var out = [], step = pts.length / SPARK_MAX;
    for (var i = 0; i < SPARK_MAX; i++) {
      var hi = Math.round((i + 1) * step) - 1, lo = Math.round(i * step), pick = null;
      for (var j = hi; j >= lo; j--) if (pts[j].value != null) { pick = pts[j]; break; }
      out.push(pick || pts[hi]);
    }
    return out;
  }
  function spark(pts, o) {
    o = o || {};
    var dense = pts.length > 14; pts = thin(pts);
    var W = 132, H = 44, P = 6, vals = pts.map(function (p) { return p.value; }).filter(function (v) { return v != null; });
    var lo = Math.min.apply(null, vals.concat(o.target != null ? [o.target] : [])), hi = Math.max.apply(null, vals.concat(o.target != null ? [o.target] : []));
    if (!isFinite(lo)) { lo = 0; hi = 1; }
    if (hi === lo) { hi = lo + 1; lo = Math.max(0, lo - 1); }
    var s = el('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, class: 'spark', role: 'img', 'aria-label': o.label || '', direction: 'ltr' });
    var x = function (i) { return pts.length < 2 ? W / 2 : P + i * (W - 2 * P) / (pts.length - 1); };
    var y = function (v) { return H - P - (v - lo) / (hi - lo) * (H - 2 * P); };
    if (o.target != null) s.appendChild(el('line', { x1: 0, x2: W, y1: y(o.target), y2: y(o.target), class: 'spark__target' }));
    var d = '', pen = false;
    pts.forEach(function (p, i) { if (p.value == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.value).toFixed(1); pen = true; });
    if (d) s.appendChild(el('path', { d: d, class: 'spark__line' }));
    var lastIdx = -1; pts.forEach(function (p, i) { if (p.value != null) lastIdx = i; });   // the mark goes on the newest measured point, not on a trailing gap
    pts.forEach(function (p, i) {
      if (p.value == null || (dense && i !== lastIdx)) return;
      var last = i === lastIdx;
      s.appendChild(el('circle', { cx: x(i), cy: y(p.value), r: last ? 4.5 : 2.5, class: 'spark__pt' + (last ? ' is-last ' + (p.ok ? 'is-ok' : 'is-warn') : '') }));
    });
    return s;
  }

  N.charts = { load: load, theme: theme, mount: mount, refresh: refresh, svg: svg, spark: spark };
})(window.NJQA);
