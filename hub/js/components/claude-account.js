/* Settings › بيانات الدخول › «:agent: حساب Claude / Claude account» (mcp/lib/claude-auth.mjs, bridge ops claude.auth.*, MCP tools claude_auth_*).
   The Workbench chat runs on the owner's own Claude SUBSCRIPTION only: this card shows who is signed in (as `claude auth status` reports it),
   signs in / switches account (the browser opens for the owner to finish) and signs out (after a confirm dialog). Anything other than a claude.ai
   subscription login shows :warn: and the chat stays off. No token is ever read or shown. N.claudeAccount = { state, refresh, onChange, healthRow, reveal }.
   UX rework 2026-11-18: the sign-in reads as one guided step (press «تسجيل الدخول» → finish in the browser → the chat is ready, with the step the person is on marked);
   the sign-in method, a raw error and the install command sit under «:settings: متقدم». N.claudeAccount.signIn lets the chat start the same step from its own line.
   The Workbench status bar slot (N.wb.statusSlot, if that tab provides one) shows the same state as a small link to this card. */
(function (N) {
  'use strict';
  var h = N.dom.h, t = function (k, p) { return N.t(k, p); };
  var st = { state: 'checking' }, subs = [], ui = null, poll = null, busy = false, seq = 0, advOpen = false;
  var TOKEN = { ok: 'fixed', 'not-subscription': 'blocked', 'signed-out': 'not-fixed', waiting: 'running', missing: 'not-fixed', error: 'blocked', nobridge: 'waiting', checking: 'waiting' };
  var HEALTH = { ok: 'ok', 'not-subscription': 'warn', 'signed-out': 'warn', waiting: 'warn', missing: 'fail', error: 'warn', nobridge: 'none', checking: 'none' };

  function plan(p) { return p ? p.charAt(0).toUpperCase() + p.slice(1) : ''; }
  function set(s) {
    st = s; subs.slice().forEach(function (f) { try { f(st); } catch (e) { /* a listener must not break the card */ } });
    paint(); paintBar();
    if (st.state === 'waiting' && !poll) poll = setInterval(function () { refresh(true); }, 2500);
    if (st.state !== 'waiting' && poll) { clearInterval(poll); poll = null; }
  }
  function refresh(quiet) {
    var mine = ++seq;
    if (!N.bridge.up()) { set({ state: 'nobridge' }); return Promise.resolve(st); }
    if (!quiet && st.state !== 'ok') { st = { state: 'checking' }; paint(); }
    return N.bridge.call('claude.auth.status', {}).then(function (r) { if (mine === seq) set(r); }, function (e) { if (mine === seq) set({ state: 'error', message: N.bridge.errText(e) }); }).then(function () { return st; });
  }

  /* ---- the card ---- */
  function chip(state) {
    return h('span', { class: 'pill st-' + TOKEN[state] + ' ca-chip', role: 'status', data: { state: state, i18n: 'ca.s.' + state }, text: t('ca.s.' + state) });
  }
  function row(k, v, cls) {
    return h('div', { class: 'ca-row' }, h('dt', { data: { i18n: k }, text: t(k) }), h('dd', { class: cls || '' }, v));
  }
  function btn(key, cls, fn, id) {
    return h('button', { type: 'button', class: 'btn' + (cls ? ' ' + cls : ''), id: id, disabled: busy, data: { i18n: key }, text: t(key), on: { click: fn } });
  }
  /* the three steps of the sign-in, the one the person is on marked (aria-current); a finished step shows ✓ */
  var STEP = { 'signed-out': 1, 'not-subscription': 1, error: 1, missing: 1, waiting: 2, ok: 3 };
  function steps(s) {
    var at = STEP[s];
    return h('ol', { class: 'ca-steps', attrs: { 'aria-label': t('ca.steps') } }, [1, 2, 3].map(function (n) {
      var done = at > n || at === 3, now = at === n && !done;
      return h('li', { class: 'ca-step', data: { on: now ? 'now' : done ? 'done' : 'todo' }, attrs: now ? { 'aria-current': 'step' } : null },
        h('span', { class: 'ca-step__n num', attrs: { 'aria-hidden': 'true' } }, done ? '✓' : String(n)), h('span', { class: 'ca-step__t', data: { i18n: 'ca.step.' + n }, text: t('ca.step.' + n) }));
    }));
  }
  function signIn() {
    busy = true; paint();
    N.bridge.call('claude.auth.login', {}).then(function (r) { N.toast('ca.in.started'); set(r); }, function () { N.toast('ca.in.fail', { kind: 'warn' }); })
      .then(function () { busy = false; paint(); });
  }
  function signOut() {
    function go() {
      busy = true; paint();
      N.bridge.call('claude.auth.logout', { confirm: true }).then(function (r) { var bad = r && r.logout === 'failed'; N.toast(bad ? 'ca.out.fail' : 'ca.out.done', { kind: bad ? 'warn' : 'ok' }); set(r); }, function () { N.toast('ca.out.fail', { kind: 'warn' }); })
        .then(function () { busy = false; paint(); });
    }
    N.ui.sheet(t('ca.out.title'), function (close) {
      var no = h('button', { type: 'button', class: 'btn btn--primary', attrs: { autofocus: true }, data: { act: 'cancel' }, on: { click: close } }, t('ca.out.no'));
      var yes = h('button', { type: 'button', class: 'btn', data: { act: 'signout' }, on: { click: function () { close(); go(); } } }, t('ca.out.yes'));
      return h('div', { class: 'tsheet__form ca-dlg' }, h('p', { class: 'read' }, t('ca.out.body')), h('div', { class: 'row' }, no, yes));
    });
  }
  function paint() {
    if (!ui) return;
    var s = st.state, signed = s === 'ok' || s === 'not-subscription';
    N.dom.clear(ui.body);
    ui.head.replaceChildren(h('h3', { id: 'ca-h', data: { i18n: 'ca.title' }, text: t('ca.title') }), chip(s));
    if (STEP[s]) ui.body.appendChild(steps(s));
    ui.body.appendChild(h('p', { class: 'ca-detail' + (s === 'ok' ? '' : ' ca-detail--warn'), data: { i18n: 'ca.d.' + s }, text: t('ca.d.' + s) }));
    if (signed) ui.body.appendChild(h('dl', { class: 'ca-dl' },
      row('ca.email', st.email ? h('bdi', { dir: 'ltr' }, st.email) : '—', 'ca-email'),
      row('ca.plan', st.plan ? plan(st.plan) : '—', 'ca-plan')));
    /* what only a developer reads: how the login was made, the raw error, the install command */
    var dev = [signed ? h('dl', { class: 'ca-dl' }, row('ca.method', t('ca.m.' + (st.method === 'subscription' || st.method === 'api-key' || st.method === 'console' ? st.method : 'other')), 'ca-method')) : null,
      s === 'error' && st.message ? h('p', { class: 'ca-err' }, h('bdi', { dir: 'ltr' }, st.message)) : null,
      s === 'missing' ? h('p', { class: 'ca-err', data: { i18n: 'ca.adv.winget' }, text: t('ca.adv.winget') }) : null].filter(Boolean);
    if (dev.length) ui.body.appendChild(h('details', { class: 'ca-adv', open: advOpen, on: { toggle: function (e) { advOpen = e.currentTarget.open; } } }, h('summary', { class: 'ca-adv__sum', data: { i18n: 'ca.adv' }, text: t('ca.adv') }), dev));
    ui.body.appendChild(h('p', { class: 'muted ca-note', data: { i18n: 'ca.note' }, text: t('ca.note') }));
    var off = s === 'waiting' || s === 'missing' || s === 'nobridge';
    var acts = h('div', { class: 'row ca-acts' });
    if (signed) { acts.appendChild(btn('ca.switch', s === 'ok' ? '' : 'btn--primary', signIn, 'ca-switch')); acts.appendChild(btn('ca.signout', '', signOut, 'ca-signout')); }
    else acts.appendChild(btn('ca.signin', 'btn--primary', signIn, 'ca-signin'));
    if (off) acts.querySelectorAll('.btn').forEach(function (b) { b.disabled = true; });
    acts.appendChild(btn('ca.check', '', function () { refresh(); }, 'ca-check'));
    ui.body.appendChild(acts);
    ui.el.setAttribute('data-state', s); ui.el.setAttribute('aria-busy', s === 'checking' ? 'true' : 'false');   /* ≈550 ms: the waiting grammar of css/base.css */
  }
  function build() {
    if (ui) return ui.el;
    ui = { head: h('header', { class: 'ca-head' }), body: h('div', { class: 'ca-body' }) };
    ui.el = h('section', { class: 'ca-card', id: 'claude-account', attrs: { 'aria-labelledby': 'ca-h' } }, ui.head, ui.body);
    paint();
    refresh();
    return ui.el;
  }

  /* ---- health row (Settings → Health) and the Workbench status bar slot ---- */
  function healthRow() {
    var s = st.state, quiet = s === 'nobridge' || s === 'checking';
    return { id: 'claude', state: HEALTH[s] || 'none', title: t('ca.h.title'),
      detail: s === 'ok' ? t('ca.h.ok', { plan: st.plan ? ' · ' + plan(st.plan) : '' }) : t('ca.h.' + (quiet ? 'none' : s)),
      action: s === 'ok' || quiet ? null : { id: 'claude', label: t('ca.h.fix') } };
  }
  function reveal() {
    if (N.router && N.router.go) N.router.go('settings');
    setTimeout(function () {
      var el = document.getElementById('claude-account'); if (!el) return;
      if (N.settingsRevealEl) N.settingsRevealEl(el);   /* the credentials category must be the one showing */
      el.scrollIntoView({ block: 'start', behavior: N.motion.reduced() ? 'auto' : 'smooth' });
      var b = el.querySelector('.btn:not([disabled])'); if (b) b.focus({ preventScroll: true });
    }, 150);
  }
  function paintBar() {   /* N.wb.statusSlot: an Element, a function returning one, or an object with set(node); absent = nothing to do */
    var slot = N.wb && N.wb.statusSlot; if (!slot) return;
    var s = st.state, key = s === 'ok' ? (st.plan ? 'ca.bar.ok' : 'ca.bar.ok1') : s === 'waiting' || s === 'checking' || s === 'nobridge' ? 'ca.bar.wait' : s === 'not-subscription' || s === 'error' ? 'ca.bar.bad' : 'ca.bar.out';
    var a = h('a', { class: 'ca-bar', href: '#/settings', attrs: { 'aria-label': t('ca.bar.aria') }, data: { state: s }, on: { click: function (e) { e.preventDefault(); reveal(); } } }, t(key, { plan: plan(st.plan) }));
    if (typeof slot.set === 'function') { slot.set(a); return; }
    var host = null; try { host = typeof slot === 'function' ? slot() : slot; } catch (e) { host = null; }
    if (host && host.nodeType === 1) host.replaceChildren(a);
  }

  N.ui = N.ui || {};
  N.ui.claudeAccount = build;
  N.claudeAccount = {
    state: function () { return st; },
    refresh: function () { return refresh(); },
    onChange: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
    healthRow: healthRow, reveal: reveal, signIn: signIn
  };
  N.i18n.onChange(function () { paint(); paintBar(); });
  N.bridge.onState(function () { refresh(true); });
  window.addEventListener('focus', function () { if (ui && st.state !== 'ok') refresh(true); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && ui && st.state === 'waiting') refresh(true); });
  if (N.bridge.up()) refresh(true);
})(window.NJQA);
