/* Gauge (ui-spec 8.3), stacked bar, KPI/number tile (8.6). Numbers never animate; the bar carries the change (motion #4). */
(function (N) {
  'use strict';
  var h = N.dom.h;
  N.ui = N.ui || {};

  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

  /* gauge({label, value, total, text?, tone?, valuetext?, word?}) -> element. Update in place with gauge.set(el, value, total, text). */
  function gauge(o) {
    var fill = h('span', { class: 'gauge__fill' });
    var fig = h('bdi', { dir: 'ltr', class: 'num gauge-w__fig' });
    var word = h('span', { class: 'gauge-w__word' });
    var bar = h('div', { class: 'gauge', attrs: { role: 'progressbar', 'aria-valuemin': 0 } }, fill);
    var el = h('div', { class: 'gauge-w' + (o.cls ? ' ' + o.cls : '') },
      h('div', { class: 'gauge-w__head' }, h('span', { class: 'gauge-w__label' }, o.label || ''), h('span', { class: 'gauge-w__end' }, word, fig)),
      bar);
    el._p = { fill: fill, fig: fig, bar: bar, word: word };
    set(el, o);
    return el;
  }
  function set(el, o) {
    var p = el._p, total = o.total || 0, v = total ? clamp(o.value / total) : 0;
    p.fill.style.setProperty('--v', String(v));
    if (o.tone) p.fill.style.setProperty('--gauge-c', 'var(--st-' + o.tone + ')'); else p.fill.style.removeProperty('--gauge-c');
    p.fig.textContent = o.text != null ? o.text : N.fmt.num(o.value) + ' / ' + N.fmt.num(total);
    p.word.textContent = o.word || '';
    p.bar.setAttribute('aria-valuemax', String(total));
    p.bar.setAttribute('aria-valuenow', String(o.value || 0));
    p.bar.setAttribute('aria-valuetext', o.valuetext || p.fig.textContent);
    if (o.label) p.bar.setAttribute('aria-label', o.label);
  }
  gauge.set = set;

  /* stack(segments, total, label) : one bar split into coloured segments, each also named in the legend (never colour alone).
     segments: [{key, value, tone (token var name, e.g. 'st-fixed'), label}] ; the bar is transform-only (each segment scales). */
  function stack(segments, total, o) {
    o = o || {};
    var sum = 0; segments.forEach(function (s) { sum += s.value || 0; });
    total = Math.max(total || 0, sum);
    var bar = h('div', { class: 'stack', attrs: { role: 'img', 'aria-label': (o.label || '') + ' ' + segments.map(function (s) { return s.label + ' ' + s.value; }).join(', ') } });
    var acc = 0;
    segments.forEach(function (s) {
      if (!s.value) return;
      bar.appendChild(h('span', { class: 'stack__seg', style: { '--c': 'var(--' + s.tone + ')', '--a': String(total ? acc / total : 0), '--w': String(total ? s.value / total : 0) } }));
      acc += s.value;
    });
    if (o.limit && total) bar.appendChild(h('span', { class: 'stack__limit', style: { '--a': String(clamp(o.limit / total)) }, attrs: { 'aria-hidden': 'true' } }));
    var legend = o.legend === false ? null : h('ul', { class: 'legend' }, segments.map(function (s) {
      return h('li', { class: 'legend__i' + (s.value ? '' : ' is-zero') },
        h('span', { class: 'legend__dot', style: { '--c': 'var(--' + s.tone + ')' }, attrs: { 'aria-hidden': 'true' } }),
        s.emoji ? h('span', { attrs: { 'aria-hidden': 'true' } }, s.emoji) : null,
        h('span', { class: 'legend__w' }, s.label), h('bdi', { dir: 'ltr', class: 'num legend__n' }, s.text != null ? s.text : N.fmt.num(s.value)));
    }));
    return h('div', { class: 'stack-w' }, bar, legend);
  }

  /* tile({label, value, unit?, sub?, tone?, emoji?}) : KPI / number tile; value in Figure 2rem, never animated. */
  function tile(o) {
    return h('div', { class: 'tile' + (o.tone ? ' tile--' + o.tone : '') + (o.cls ? ' ' + o.cls : '') },
      h('div', { class: 'tile__label' }, o.emoji ? h('span', { class: 'tile__emo', attrs: { 'aria-hidden': 'true' } }, o.emoji) : null, o.label),
      h('div', { class: 'tile__value' }, h('bdi', { dir: 'ltr', class: 'num' }, o.value == null ? '–' : o.value), o.unit ? h('span', { class: 'tile__unit' }, o.unit) : null),
      o.sub ? h('div', { class: 'tile__sub' }, o.sub) : null);
  }

  N.ui.gauge = gauge;
  N.ui.stack = stack;
  N.ui.tile = tile;
})(window.NJQA);
