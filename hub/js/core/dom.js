/* DOM helpers. All agent text goes in as text nodes (textContent), never as markup; the shipped CSP has no inline script either. */
(function (N) {
  'use strict';
  var SVGNS = 'http://www.w3.org/2000/svg';

  /* h('div', {class:'x', on:{click:fn}, data:{a:1}, text:'..', attrs:{role:'tab'}}, child, 'text', ...) */
  function h(tag, props) {
    var el = document.createElement(tag);
    if (props) {
      for (var k in props) {
        var v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') setText(el, v);
        else if (k === 'on') { for (var ev in v) el.addEventListener(ev, v[ev]); }
        else if (k === 'data') { for (var dk in v) el.setAttribute('data-' + dk.replace(/[A-Z]/g, function (m) { return '-' + m.toLowerCase(); }), v[dk]); }
        else if (k === 'attrs') { for (var ak in v) if (v[ak] != null && v[ak] !== false) el.setAttribute(ak, v[ak] === true ? '' : plain(v[ak])); }
        else if (k === 'style') { for (var sk in v) el.style.setProperty(sk, v[sk]); }
        else if (k in el && k !== 'list') { try { el[k] = k === 'title' || k === 'placeholder' || k === 'alt' ? plain(v) : v; } catch (e) { el.setAttribute(k, v); } }
        else el.setAttribute(k, v);
      }
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { for (var i = 0; i < c.length; i++) append(el, c[i]); return; }
    if (typeof c === 'object') { el.appendChild(c); return; }
    c = String(c);
    if (el.nodeName === 'OPTION') { el.appendChild(document.createTextNode(plain(c))); return; }   /* an <option> holds text only */
    el.appendChild(frag(c) || document.createTextNode(c));
  }

  /* ---- Glyph shortcodes (2026-12-01): the hub has no emoji. A string says :done: or :warn: and the drawn icon of that name
     (brand/icons) takes its place: h() and N.dom.setText turn it into an inline icon at once, and a MutationObserver (below) turns
     any text a component sets by hand. Only names that exist in NJQA.icons count, so "10:30" or "Note:" are never touched.
     Attributes (title, aria-label, placeholder) and anything that leaves the page (clipboard, OS notification) take N.dom.plain(). */
  var SC = /:([a-z][a-z0-9-]{1,19}):/g;
  function known(m, n) { return N.icons && N.icons[n] ? '' : m; }
  /* an emoji that arrives as data (a preset or role from the MCP server, a Jira note) is turned into the same shortcode through N.glyphMap
     (js/core/glyph-map.js); a symbol the table does not know is left alone */
  var FC = String.fromCharCode, BS = FC(92), VS = FC(0xfe0f), KC = FC(0x20e3);   /* built from char codes: no escape sequences, no emoji in this file */
  var PICT = new RegExp('[' + FC(0x203c) + '-' + FC(0x21ff) + FC(0x2300) + '-' + FC(0x2bff) + FC(0x3030, 0x303d, 0x3297, 0x3299) + KC + VS + FC(0xd83c) + '-' + FC(0xd83e) + ']'),
    EMO = new RegExp('(?:' + BS + 'p{Extended_Pictographic}|' + KC + ')' + VS + '?|' + VS, 'gu');
  function emo(s) {
    if (!N.glyphMap || !PICT.test(s)) return s;
    return s.replace(EMO, function (m) { var cp = m.codePointAt(0), n = N.glyphMap[cp]; return n ? ':' + n + ':' : cp === 0xfe0f ? '' : m; });
  }
  function frag(s) {
    s = emo(s);
    if (s.indexOf(':') < 0) return null;
    SC.lastIndex = 0;
    var out = null, last = 0, m;
    while ((m = SC.exec(s))) {
      if (!N.icons || !N.icons[m[1]]) { SC.lastIndex = m.index + 1; continue; }
      out = out || document.createDocumentFragment();
      if (m.index > last) out.appendChild(document.createTextNode(s.slice(last, m.index)));
      out.appendChild(icon(m[1], 16, 'gi'));
      last = SC.lastIndex;
    }
    if (!out) return null;
    if (last < s.length) out.appendChild(document.createTextNode(s.slice(last)));
    return out;
  }
  /* the text without its glyph shortcodes (and the space they leave): for attributes, the clipboard, notifications */
  function plain(v) {
    if (typeof v !== 'string') return v;
    v = emo(v);
    if (v.indexOf(':') < 0) return v;
    return v.replace(SC, known).replace(/^\s+|\s+$/g, '').replace(/ {2,}/g, ' ');
  }
  function setText(el, v) {
    v = v == null ? '' : String(v);
    var f = frag(v);
    if (!f) { el.__t = undefined; if (el.textContent !== v) el.textContent = v; return; }
    el.textContent = ''; el.appendChild(f); el.__t = v;
  }
  if (typeof MutationObserver === 'function') {
    var SKIP = 'pre,code,textarea,script,style,input';
    var fixNode = function (n) {
      if (!n.nodeValue || !n.parentNode || (n.parentNode.closest && n.parentNode.closest(SKIP))) return;
      if (n.nodeValue.indexOf(':') < 0 && !PICT.test(n.nodeValue)) return;
      if (n.parentNode.nodeName === 'OPTION') { var pv = plain(n.nodeValue); if (pv !== n.nodeValue) n.nodeValue = pv; return; }
      var f = frag(n.nodeValue); if (f) n.parentNode.replaceChild(f, n);
    };
    var sweep = function (root) {
      if (root.nodeType === 3) { fixNode(root); return; }
      if (root.nodeType !== 1 || /^(SCRIPT|STYLE|SVG|PRE|CODE|TEXTAREA)$/i.test(root.nodeName)) return;
      var w = document.createTreeWalker(root, 4), n, hit = [];
      while ((n = w.nextNode())) if (n.nodeValue.indexOf(':') >= 0 || PICT.test(n.nodeValue)) hit.push(n);
      for (var i = 0; i < hit.length; i++) fixNode(hit[i]);
    };
    var mo = new MutationObserver(function (recs) {
      for (var i = 0; i < recs.length; i++) {
        var r = recs[i];
        if (r.type === 'attributes') { var av = r.target.getAttribute(r.attributeName); if (av) { var pv = plain(av); if (pv !== av) r.target.setAttribute(r.attributeName, pv); } }
        else if (r.type === 'characterData') fixNode(r.target);
        else for (var j = 0; j < r.addedNodes.length; j++) sweep(r.addedNodes[j]);
      }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['title', 'aria-label', 'placeholder', 'alt'] });
  }
  /* Element whose text follows the language: i('tab.live'). */
  function i18n(tag, key, props, params) {
    var p = props || {};
    p.data = p.data || {};
    p.data.i18n = key;
    if (params) p.data.i18nP = JSON.stringify(params);
    p.text = N.t(key, params);
    return h(tag, p);
  }

  /* The shapes of the five icons brand/icons does not hold (everything else comes from the brand set). */
  var ICONS = {
    eye: [['path', { d: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z' }], ['circle', { cx: 12, cy: 12, r: 2.8 }]],
    'eye-off': [['path', { d: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z' }], ['circle', { cx: 12, cy: 12, r: 2.8 }], ['path', { d: 'M4 4l16 16' }]],
    x: [['path', { d: 'M6 6l12 12M18 6L6 18' }]],
    chevron: [['path', { d: 'M9 6l6 6-6 6' }]],
    keyboard: [['rect', { x: 3, y: 6, width: 18, height: 12, rx: 2 }], ['path', { d: 'M7 10h.01M11 10h.01M15 10h.01M7 14h10' }]]
  };
  /* The brand icon set (brand/icons/icons.js, window.NJQA.icons) wins when it has the name; its motion classes (nq-*) come along.
     Names the brand set spells differently are mapped; the five it lacks fall back to the shapes above. */
  var BRAND = { reload: 'refresh', download: 'export', 'wb-gear': 'settings' };
  var tpl = Object.create(null);   /* one parsed copy per icon name: every later icon() is a cloneNode, not an XML parse */
  function brandIcon(name, size, cls) {
    var set = N.icons, key = BRAND[name] || name, src = set && set[key];
    if (!src) return null;
    var s = tpl[key];
    if (!s) {
      /* trusted brand constant generated by brand/tools/build_icons.py, never agent text; parsed as XML (no HTML parsing) */
      var doc = new DOMParser().parseFromString(src.replace('<svg ', '<svg xmlns="' + SVGNS + '" '), 'image/svg+xml');
      s = doc.documentElement; if (!s || s.nodeName !== 'svg') return null;
      tpl[key] = s = document.importNode(s, true);
    }
    s = s.cloneNode(true);
    s.setAttribute('width', size || 24); s.setAttribute('height', size || 24);
    s.setAttribute('class', s.getAttribute('class') + ' ico' + (size === 16 ? ' nq-i--16' : size === 20 ? ' nq-i--20' : size >= 48 ? ' nq-i--48' : size >= 32 ? ' nq-i--32' : '') + (cls ? ' ' + cls : ''));
    return s;
  }
  function icon(name, size, cls) {
    var b = brandIcon(name, size, cls); if (b) return b;
    var s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size || 24); s.setAttribute('height', size || 24);
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.75');
    s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    s.setAttribute('class', 'ico' + (cls ? ' ' + cls : ''));
    (ICONS[name] || []).forEach(function (n) {
      var e = document.createElementNS(SVGNS, n[0]);
      for (var k in n[1]) e.setAttribute(k, n[1][k]);
      s.appendChild(e);
    });
    return s;
  }

  /* Keyed list. render(item, existingEl|null) returns the element; it is called only when the item's content hash changed
     (or the element is new), so a rev bump re-renders just the cards that differ. Order follows `items`; nodes that are already
     in the right place are not touched. */
  function hashOf(item) { try { return JSON.stringify(item); } catch (e) { return String(Math.random()); } }
  function list(container, items, key, render) {
    var keyFn = typeof key === 'function' ? key : function (it) { return it[key]; };
    var existing = container.__keyed || (container.__keyed = Object.create(null));
    var seen = Object.create(null), prev = null, order = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i], k = String(keyFn(it)), hs = hashOf(it), rec = existing[k], el;
      seen[k] = true;
      if (!rec) {
        el = render(it, null); if (!el) continue;
        el.setAttribute('data-key', k); rec = existing[k] = { el: el, hash: hs, isNew: true };
      } else if (rec.hash !== hs) {
        var el2 = render(it, rec.el);
        if (el2 && el2 !== rec.el) { el2.setAttribute('data-key', k); container.replaceChild(el2, rec.el); rec.el = el2; }
        rec.hash = hs; rec.isNew = false;
      } else rec.isNew = false;
      el = rec.el;
      var want = prev ? prev.nextSibling : container.firstChild;
      if (el !== want) container.insertBefore(el, want);
      prev = el; order.push(rec);
    }
    for (var k2 in existing) if (!seen[k2]) { var r = existing[k2]; if (r.el.parentNode === container) container.removeChild(r.el); delete existing[k2]; }
    return order.map(function (r) { return r.el; });
  }

  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

  /* A code stays Latin and left to right inside Arabic text; a service name stays Arabic inside English text. */
  function code(text) { return h('bdi', { dir: 'ltr', class: 'code' }, text); }

  function copyText(text) {
    function fallback() {
      var ta = h('textarea', { style: { position: 'fixed', 'inset-block-start': '0', opacity: '0' } }); ta.value = text;
      document.body.appendChild(ta); ta.select(); var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta); return ok;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(); });
    }
    return Promise.resolve(fallback());
  }

  /* Segmented control (language, theme). role=radiogroup, roving tabindex, arrows follow the reading direction.
     options: [{value, key}] with key an i18n key; returns {el, set(value)}. */
  /* late: the pick changes the whole page (theme, language), so onPick(value, button, commit) calls commit() from inside the page transition
     (N.motion.swap); the thumb then glides on the page that is shown. Set before the transition it would glide while rendering is paused,
     and the first 100 ms of the 240 would be spent unseen. */
  function seg(labelKey, options, current, onPick, late) {
    var btns = [];
    var el = h('div', { class: 'seg', role: 'radiogroup', data: { i18nAria: labelKey }, attrs: { 'aria-label': N.t(labelKey) } });
    function set(v) {
      btns.forEach(function (b) { var on = b.getAttribute('data-value') === v; b.setAttribute('aria-checked', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; });
    }
    options.forEach(function (o) {
      var b = h('button', { class: 'seg__o', type: 'button', role: 'radio', data: { value: o.value, i18n: o.key }, text: N.t(o.key),
        on: { click: function () { if (late) onPick(o.value, b, function () { set(o.value); }); else { set(o.value); onPick(o.value, b); } } } });
      btns.push(b); el.appendChild(b);
    });
    el.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (!d) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { if (document.documentElement.dir === 'rtl') d = -d; }
      var i = btns.indexOf(document.activeElement); if (i < 0) return;
      var n = btns[(i + d + btns.length) % btns.length]; n.focus(); n.click(); e.preventDefault();
    });
    set(current);
    if (N.fx) N.fx.seg(el);   /* sliding thumb (brand/interactions.js) */
    return { el: el, set: set };
  }

  /* a copy confirms in place (L10, 2026-12-10): the button reads «:done: Copied» for 1.1 s at its own width, then its own label returns
     (re-read from its i18n key, in case the language changed meanwhile). A failure still says so in a toast; success needs no toast. */
  function copied(btn, ok) {
    if (!btn || !ok || btn.getAttribute('data-copied')) return;
    var kids = [].slice.call(btn.childNodes), icon = btn.classList.contains('icon-btn');
    btn.style.minInlineSize = Math.ceil(btn.getBoundingClientRect().width) + 'px'; btn.setAttribute('data-copied', '1');
    clear(btn); btn.appendChild(h('span', { attrs: { 'aria-hidden': icon ? null : 'true' }, class: icon ? 'icon-btn__glyph' : null }, ':done:'));
    if (!icon) btn.appendChild(h('span', { text: ' ' + N.t('common.copied') }));
    setTimeout(function () {
      clear(btn); kids.forEach(function (k) { if (k.nodeType === 1 && k.getAttribute('data-i18n')) k.textContent = N.t(k.getAttribute('data-i18n')); btn.appendChild(k); });
      btn.style.minInlineSize = ''; btn.removeAttribute('data-copied');
    }, 1100);
  }
  N.dom = { h: h, setText: setText, plain: plain, i18n: i18n, icon: icon, list: list, clear: clear, code: code, copyText: copyText, copied: copied, seg: seg, ICONS: ICONS };
})(window.NJQA);
