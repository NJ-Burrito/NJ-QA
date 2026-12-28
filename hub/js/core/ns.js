/* NJ-QA hub namespace. Loaded first, in <head>, so theme and direction are set before the first paint.
   Every hub file is a classic script: (function (N) { ... })(window.NJQA); */
(function (w) {
  'use strict';
  var N = (w.NJQA = w.NJQA || {});
  N.version = '2.0.60';   /* stamped from VERSION by tools/stamp-hub.mjs */
  N.contract = 1;
  N.t0 = w.performance && performance.now ? performance.now() : 0;

  /* localStorage on file:// can throw (private window, blocked data): every call is wrapped. */
  N.ls = {
    get: function (k, d) {
      try { var s = w.localStorage.getItem(k); return s == null ? d : JSON.parse(s); } catch (e) { return d; }
    },
    set: function (k, v) { try { w.localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del: function (k) { try { w.localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };

  var DEFAULTS = { lang: 'ar', theme: 'system', notify: true, tray: true, updates: true };
  function stamp() { var d = new Date(), p = function (n, w) { n = String(n); while (n.length < (w || 2)) n = '0' + n; return n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) + '.' + p(d.getMilliseconds(), 3); }
  var listeners = [];
  N.prefs = {
    get: function () {
      var s = N.ls.get('njqa:prefs', {});
      return { lang: s.lang === 'en' ? 'en' : s.lang === 'ar' ? 'ar' : DEFAULTS.lang,
               theme: /^(light|dark)$/.test(s.theme) ? s.theme : 'system',
               notify: s.notify === false ? false : true,
               tray: s.tray === false ? false : true,   /* minimize to the tray (NJ-QA.exe reads DATA/settings.local.json "tray") */
               updates: s.updates === false ? false : true,   /* look for a newer version on GitHub when the hub opens */
               updated: typeof s.updated === 'string' ? s.updated : '' };
    },
    /* `updated` is stamped on every change (local ISO, like decisions): the copy in DATA/settings.local.json and this machine's copy
       agree on the newest one (settings.js). Pass opts.updated to apply a change that came from the file without re-stamping it. */
    set: function (patch, opts) {
      var p = N.prefs.get();
      for (var k in patch) p[k] = patch[k];
      p.updated = opts && opts.updated ? opts.updated : stamp();
      N.ls.set('njqa:prefs', p);
      for (var i = 0; i < listeners.length; i++) { try { listeners[i](p, patch); } catch (e) { /* ignore */ } }
      return p;
    },
    /* set only the stamp (after applying a file's values through the normal setters) */
    restamp: function (updated) { var p = N.prefs.get(); p.updated = updated; N.ls.set('njqa:prefs', p); },
    on: function (fn) { listeners.push(fn); return function () { var i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; }
  };

  /* Effective theme ('light' | 'dark'): the explicit choice, else the OS. */
  N.effTheme = function () {
    var t = N.prefs.get().theme;
    if (t !== 'system') return t;
    return w.matchMedia && w.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  };

  /* Early apply: lang, dir, theme. tokens.css reads html[data-theme]; "system" leaves it unset. */
  N.applyEarly = function () {
    var p = N.prefs.get(), h = document.documentElement;
    h.lang = p.lang; h.dir = 'rtl';   /* layout is RTL in both languages; only text direction follows lang (base.css) */ h.setAttribute('data-lang', p.lang);
    if (p.theme === 'system') h.removeAttribute('data-theme'); else h.setAttribute('data-theme', p.theme);
    h.setAttribute('data-eff', N.effTheme());
  };
  N.applyEarly();

  N.tabs = N.tabs || {};

  /* Script loading (v1.0.2, first paint <= 300 ms): index.html keeps the hub scripts in <template id="njqa-scripts">, inert. After
     the parser is done the first frame is painted (CSS, shell, inline logo), then they are appended in order (async=false keeps
     the order) and 'njqa:scripts' fires on document once the last one ran. A hidden window loads them at once (no frame comes). */
  var loading = false;
  N.loadScripts = function () {
    if (loading) return; loading = true;
    var tpl = document.getElementById('njqa-scripts');
    var srcs = tpl ? [].map.call(tpl.content.querySelectorAll('script[src]'), function (s) { return s.getAttribute('src'); }) : [];
    var left = srcs.length;
    function addScripts() {
      srcs.forEach(function (src) {
        var s = document.createElement('script');
        s.src = src; s.async = false;
        s.onload = s.onerror = function () { if (--left === 0) document.dispatchEvent(new Event('njqa:scripts')); };
        document.body.appendChild(s);
      });
    }
    /* The tab stylesheets (the <link>s inside the template, ~190 KB) are not needed for the first frame: they sit in the template next to the scripts and go in here, in
       their old order (before the anchor sheet), so the first paint waits for the shell's CSS only. The scripts follow once they are in, so no tab
       is ever built unstyled; a sheet that never answers cannot hold the hub back more than 1.5 s. */
    var sheets = tpl ? [].slice.call(tpl.content.querySelectorAll('link[rel="stylesheet"]')) : [], anchor = document.getElementById('njqa-css-anchor');
    if (!sheets.length || !anchor) return addScripts();
    var pend = sheets.length, started = false;
    function go() { if (started) return; started = true; addScripts(); }
    sheets.forEach(function (l) {
      var k = document.createElement('link'); k.rel = 'stylesheet'; k.href = l.getAttribute('href');
      k.onload = k.onerror = function () { if (--pend === 0) go(); };
      anchor.parentNode.insertBefore(k, anchor);
    });
    setTimeout(go, 1500);
  };
  document.addEventListener('DOMContentLoaded', function () {
    if (document.visibilityState === 'hidden' || !w.requestAnimationFrame) return N.loadScripts();
    /* the logo's intro starts invisible and shows its ring ~30 ms in: keep the main thread free for those frames, then load */
    w.requestAnimationFrame(function () { setTimeout(N.loadScripts, 70); });
    setTimeout(N.loadScripts, 250);   /* a frame that never comes (occluded window) must not stop the hub */
  });
  N.uid = function () { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); };
})(window);
