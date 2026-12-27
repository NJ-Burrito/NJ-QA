/* The three links, always on screen (Nader 2026-12-01: «it is easy to miss the connection with the MCP bridge, Claude or VS Code»).
   One chip each, with a drawn state glyph and a word (never colour alone):
     bridge  : this page <-> the bridge process (N.bridge). Down -> the chip starts it through the launcher's protocol (N.bridge.retryNow).
     link    : Claude Code / VS Code know the `njqa` MCP server (~/.claude.json points at THIS install). Missing or pointing elsewhere -> the chip links it (bridge op mcp.connect).
     live    : a Claude session has the MCP server process running right now (mcp/lib/mcp-sessions.mjs). Nothing the page can start: the chip says what to do (open Claude, or reload the VS Code window).
   They sit in the footer, the one bar that is always on screen and has room: the header is one row by design (hub/test/layout-fit.mjs) and holds 64 px spare at 1366 wide, so
   three labelled chips cannot live there. js/app.js puts N.links.el in the footer after every repaint of it.
   The state comes from the bridge op link.status (on hello, on focus, every 8 s while shown); with no bridge the registration is read from the env file the projector wrote.
   N.links = { rows(), refresh(), onChange(fn) } */
(function (N) {
  'use strict';
  var h = N.dom.h;
  var data = null, loaded = false, subs = [], seq = 0, busy = '', GLYPH = { ok: 'done', wait: 'waiting', warn: 'warn', bad: 'not-fixed', none: 'minus' };

  function reg() {
    if (data && data.mcp) return data.mcp.registered;
    var e = N.store.get('env');
    return e && typeof e.mcp_registered === 'boolean' ? (e.mcp_registered ? 'ok' : 'missing') : 'unknown';
  }
  function rows() {
    var bl = N.bridge.link(), r = reg(), ss = (data && data.mcp && data.mcp.sessions) || [], live = ss.filter(function (x) { return !x.stale; });
    var out = [{ id: 'bridge', state: bl === 'up' ? 'ok' : bl === 'wait' ? 'wait' : 'bad', word: 'lk.bridge.' + bl, hint: 'lk.bridge.' + bl + '.h', fix: bl === 'down' ? 'start' : '' }];
    var rs = r === 'ok' ? 'ok' : r === 'missing' || r === 'stale' ? 'bad' : r === 'unreadable' ? 'warn' : 'none';
    /* still being read (the bridge is connecting, or its first link.status has not answered): «…» and busy, not «?» (L17, 2026-12-10).
       «?» is kept for a bridge that is down, where the answer is truly unknown. */
    var rd = bl === 'wait' || (bl === 'up' && !loaded);
    out[0].busy = bl === 'wait';
    if (rd) out.push({ id: 'link', state: 'wait', word: 'lk.link.read', hint: 'lk.link.read.h', fix: '', busy: true });   /* a cached «linked» beside «Bridge…» read as a contradiction (owner's GIF 2026-12-10): all three wait together */
    else out.push({ id: 'link', state: rs, word: 'lk.link.' + r, hint: 'lk.link.' + r + '.h', fix: (r === 'missing' || r === 'stale') && bl === 'up' ? 'register' : '' });
    var k = r !== 'ok' || !data ? 'off' : live.length ? 'ok' : ss.length ? 'stale' : 'none';
    if (rd && k === 'off') { out.push({ id: 'live', state: 'wait', word: 'lk.live.read', hint: 'lk.live.read.h', fix: '', busy: true }); return out; }
    out.push({ id: 'live', state: k === 'ok' ? 'ok' : k === 'off' ? 'none' : 'warn', word: 'lk.live.' + k, hint: 'lk.live.' + k + '.h', fix: '', who: k === 'ok' ? live.map(function (x) { return x.client + (x.client_version ? ' ' + x.client_version : ''); }).join(', ') : '' });
    return out;
  }
  function fire() { subs.slice().forEach(function (f) { try { f(); } catch (e) { /* a listener must not break the header */ } }); }

  var el = h('div', { class: 'links', role: 'group', attrs: { 'aria-label': N.t('lk.group') }, data: { i18nAria: 'lk.group' } });
  var chips = {};
  function paint() {
    rows().forEach(function (r) {
      var c = chips[r.id];
      if (!c) {
        c = chips[r.id] = h('button', { class: 'lk', type: 'button', data: { link: r.id }, on: { click: function () { press(r.id); } } });
        el.appendChild(c);
      }
      var word = N.t(r.word), tip = N.t(r.hint, { who: r.who || '' });
      c.setAttribute('data-state', r.state); c.setAttribute('data-fix', r.fix || ''); c.setAttribute('data-busy', busy === r.id ? '1' : ''); c.setAttribute('aria-busy', r.busy ? 'true' : 'false');
      N.dom.clear(c); c.appendChild(N.dom.icon(GLYPH[r.state], 16)); c.appendChild(h('span', { class: 'lk__t' }, word));
      c.title = N.dom.plain(tip); c.setAttribute('aria-label', N.dom.plain(word + '. ' + tip));
    });
    if (N.bridge.downFor() && N.bridge.link() === 'wait') { clearTimeout(paint.t); paint.t = setTimeout(paint, N.bridge.grace + 100 - N.bridge.downFor()); }   /* the grace ends: the chip turns «down» */
  }
  function set(d) { data = d; loaded = true; paint(); fire(); }
  function refresh() {
    var mine = ++seq;
    if (!N.bridge.up()) { data = null; loaded = false; paint(); fire(); return Promise.resolve(); }
    return N.bridge.call('link.status').then(function (d) { if (mine === seq) set(d); }, function () { if (mine === seq) set(null); });   /* an older bridge has no link.status: unknown */
  }
  function press(id) {
    var r = rows().filter(function (x) { return x.id === id; })[0];
    if (r.busy) return;   /* still being read: the chip already says so; a press used to stack «Bridge…: connecting» toasts */
    if (r.fix === 'start') { N.bridge.retryNow(); return; }
    if (r.fix === 'register') {
      busy = id; paint();
      N.bridge.call('mcp.connect').then(function (res) {
        N.toast(N.t(res && res.state === 'unreadable' ? 'h.mcp.unreadable' : 'h.mcp.done'), { kind: res && res.state === 'unreadable' ? 'warn' : 'ok' });
        return N.bridge.call('env.refresh', null, { quiet: true });
      }, function () { N.toast('lk.fail', { kind: 'warn' }); }).then(function () { busy = ''; return refresh(); });
      return;
    }
    refresh().then(function () { var x = rows().filter(function (q) { return q.id === id; })[0]; N.toast(N.t(x.word) + ': ' + N.t(x.hint, { who: x.who || '' }), { kind: x.state === 'ok' ? 'ok' : 'warn' }); });   /* any other press: check again and say it */
  }

  paint();
  N.bridge.onState(function () { if (!N.bridge.up()) { data = null; loaded = false; } paint(); fire(); });
  N.bridge.on('hello', function () { refresh(); });
  var tick = setInterval(function () { if (document.visibilityState !== 'hidden' && N.bridge.up()) refresh(); }, 8000); void tick;
  document.addEventListener('visibilitychange', function () { if (document.visibilityState !== 'hidden') refresh(); });
  N.i18n.onChange(paint);
  N.links = { el: el, rows: rows, refresh: refresh, onChange: function (f) { subs.push(f); } };
})(window.NJQA);
