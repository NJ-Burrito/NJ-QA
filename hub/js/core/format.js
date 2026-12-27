/* Formatting. Western digits in both languages (numbers align with Latin codes); dates 2026-11-09; times 24 h. */
(function (N) {
  'use strict';
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  /* ISO without zone ("2026-11-09T10:29:43") is parsed as local time by the platform, which is what the contract means. */
  function d(x) { if (x instanceof Date) return x; if (x == null || x === '') return null; var v = new Date(x); return isNaN(v) ? null : v; }
  var nf = {};
  N.fmt = {
    date: function (x) { x = d(x); return x ? x.getFullYear() + '-' + p2(x.getMonth() + 1) + '-' + p2(x.getDate()) : ''; },
    hm: function (x) { x = d(x); return x ? p2(x.getHours()) + ':' + p2(x.getMinutes()) : ''; },
    time: function (x) { x = d(x); return x ? p2(x.getHours()) + ':' + p2(x.getMinutes()) + ':' + p2(x.getSeconds()) : ''; },
    dt: function (x) { x = d(x); return x ? N.fmt.date(x) + ' ' + N.fmt.hm(x) : ''; },
    /* Local ISO with ms, the stamp decisions carry; string order = time order. */
    stamp: function (x) {
      x = d(x) || new Date();
      var ms = x.getMilliseconds();
      return N.fmt.date(x) + 'T' + N.fmt.time(x) + '.' + (ms < 10 ? '00' : ms < 100 ? '0' : '') + ms;
    },
    num: function (n, digits) {
      if (n == null || isNaN(n)) return '';
      var k = 'd' + (digits || 0);
      return (nf[k] = nf[k] || new Intl.NumberFormat('en-US', { minimumFractionDigits: digits || 0, maximumFractionDigits: digits || 0 })).format(n);
    },
    pct: function (n) { return N.fmt.num(Math.round(n)) + '%'; },
    dur: function (sec) { sec = Math.max(0, Math.round(sec)); return p2(Math.floor(sec / 3600)) + ':' + p2(Math.floor(sec / 60) % 60) + ':' + p2(sec % 60); },
    bytes: function (n) { return n < 1024 ? n + ' B' : n < 1048576 ? N.fmt.num(n / 1024, 1) + ' KB' : N.fmt.num(n / 1048576, 1) + ' MB'; },
    /* "4 min ago" / "قبل 4 د". */
    ago: function (x, now) {
      x = d(x); if (!x) return '';
      var s = Math.max(0, Math.round(((now ? +now : Date.now()) - +x) / 1000));
      if (s < 5) return N.t('fmt.now');
      if (s < 60) return N.t('fmt.ago.s', { n: s });
      if (s < 3600) return N.t('fmt.ago.m', { n: Math.floor(s / 60) });
      if (s < 86400) return N.t('fmt.ago.h', { n: Math.floor(s / 3600) });
      return N.t('fmt.ago.d', { n: Math.floor(s / 86400) });
    },
    /* a file: URL to a Windows path: drive letter, backslashes, no trailing slash */
    winPath: function (url) {
      if (!url) return '';
      var s = String(url).replace(/^file:\/\/\//i, '').replace(/^file:\/\//i, '\\\\');
      try { s = decodeURIComponent(s); } catch (e) { /* keep */ }
      s = s.replace(/\//g, '\\').replace(/[\\]+$/, '');
      return s;
    },
    basename: function (p) { var m = String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/); return m[m.length - 1] || ''; },
    /* Parent folder of HOME/hub/index.html, derived from the page's own URL. */
    homePath: function () {
      var u = String(location.href).split('#')[0].split('?')[0];
      return N.fmt.winPath(u.replace(/\/hub\/index\.html$/i, ''));
    }
  };
  /* Direction of agent text by its majority script, not its first letter: an English sentence quoting «Arabic» stays LTR (QA-07). */
  N.fmt.dir = function (s) {
    s = String(s || ''); var ar = (s.match(/[؀-ۿ]/g) || []).length, la = (s.match(/[A-Za-z]/g) || []).length;
    return ar === 0 && la === 0 ? 'auto' : ar >= la ? 'rtl' : 'ltr';
  };
  /* A projector line: {text, msg?: {k, p}}. The message key words it in the reader's language; the English text is the fallback. */
  N.fmt.msg = function (x) {
    if (!x) return '';
    var m = x.msg, key = m && ('m.' + m.k), p = m && m.p;
    // «كتابة ما يراه نادر»: in Arabic the token counts (thousands) read «ألف» / «مليون», never k/M (notify-types.js tokensAr)
    var T = N.notifyTypes || window.NJQA_NOTIFY_TYPES;
    if (p && N.i18n.lang === 'ar' && T && T.tokensAr) { p = Object.assign({}, p); ['k', 'budget', 'stop'].forEach(function (k) { if (p[k] !== undefined) p[k] = T.tokensAr(p[k]); }); }
    return key && N.i18n.has(key) ? N.t(key, p) : (x.text || '');
  };
})(window.NJQA);
