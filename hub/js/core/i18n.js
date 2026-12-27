/* Strings. N.i18n.add({ar:{key:'..'}, en:{key:'..'}}); N.t(key, {n:3}) replaces {n}.
   Static markup uses data-i18n (text), data-i18n-aria (aria-label), data-i18n-title (title), data-i18n-ph (placeholder);
   N.i18n.apply(root) re-labels in place, so a language switch never rebuilds a tab (scroll, folds and inputs stay). */
(function (N) {
  'use strict';
  var dict = { ar: Object.create(null), en: Object.create(null) };
  var subs = [];

  function t(key, params) {
    var lang = N.i18n.lang;
    var s = dict[lang][key];
    if (s === undefined) s = dict.en[key];
    if (s === undefined) s = key;
    if (params) s = s.replace(/\{(\w+)\}/g, function (m, k) { return params[k] === undefined ? m : String(params[k]); });
    return s;
  }

  var ATTRS = [['data-i18n-aria', 'aria-label'], ['data-i18n-title', 'title'], ['data-i18n-ph', 'placeholder']];

  N.i18n = {
    lang: N.prefs.get().lang,
    add: function (d) {
      ['ar', 'en'].forEach(function (l) { var src = d[l]; if (src) for (var k in src) dict[l][k] = src[k]; });
    },
    has: function (key) { return dict[N.i18n.lang][key] !== undefined || dict.en[key] !== undefined; },
    /* The reader's-language text of a value that holds both: {ar, en}, [ar, en] or a plain string. */
    pick: function (m) { return Array.isArray(m) ? (N.i18n.lang === 'ar' ? m[0] : m[1]) : (m && (m[N.i18n.lang] || m.en)) || (typeof m === 'string' ? m : ''); },
    /* Both languages of a key, for places that show a bilingual pair. */
    pair: function (key) { return { ar: dict.ar[key], en: dict.en[key] }; },
    apply: function (root) {
      root = root || document;
      var els = root.querySelectorAll('[data-i18n]');
      for (var i = 0; i < els.length; i++) {
        var txt = t(els[i].getAttribute('data-i18n'), parseP(els[i]));
        if (els[i].__t !== txt || els[i].__t === undefined) N.dom.setText(els[i], txt);   /* setText turns :glyph: shortcodes into icons (dom.js) */
      }
      ATTRS.forEach(function (pair) {
        var as = root.querySelectorAll('[' + pair[0] + ']');
        for (var j = 0; j < as.length; j++) as[j].setAttribute(pair[1], t(as[j].getAttribute(pair[0]), parseP(as[j])));
      });
    },
    set: function (lang) {
      if (lang !== 'ar' && lang !== 'en') return;
      var h = document.documentElement;
      N.i18n.lang = lang;
      h.lang = lang; h.dir = 'rtl';   /* fixed RTL layout: only lang changes */ h.setAttribute('data-lang', lang);
      N.prefs.set({ lang: lang });
      N.i18n.apply(document);
      for (var i = 0; i < subs.length; i++) { try { subs[i](lang); } catch (e) { console.error('[i18n] listener', e); } }
    },
    onChange: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
    isRtl: function () { return N.i18n.lang === 'ar'; }
  };
  function parseP(el) { var p = el.getAttribute('data-i18n-p'); if (!p) return null; try { return JSON.parse(p); } catch (e) { return null; } }
  N.t = t;
})(window.NJQA);
