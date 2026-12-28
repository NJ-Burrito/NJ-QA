/* settings.js, part 2 of 2: code moved unchanged from the same file (split 2026-11-28 to keep each file readable); the parts share their state through NJQA.settingsS (`ST` below). Load order is fixed in index.html. */
(function (N) {
  'use strict';
  var ST = N.settingsS || (N.settingsS = {});
  var h = N.dom.h;
  var ic = N.dom.icon;

  /* ---- health ---- */
  var root = null;
  var els = {};
  function env() { return N.store.get('env') || null; }
  function fontFound(family) {
    try {
      var c = document.createElement('canvas').getContext('2d'), s = 'mmmmmmmmmmlli', f = function (fb) { c.font = '64px "' + family + '", ' + fb; return c.measureText(s).width; };
      return f('monospace') === f('serif');
    } catch (e) { return false; }
  }
  var FONTS = ['NJ Sans', 'NJ Serif Text', 'NJ Serif Display'];
  var fontsMissing = null;
  function homeCmd() {
    var cmd = { type: 'stdio', command: 'node', args: [N.fmt.homePath() + '\\mcp\\server.mjs'] };
    return "claude mcp add-json njqa '" + JSON.stringify(cmd) + "' -s user";
  }
  /* Unicode isolates keep a Latin name (Flowable, Azure DevOps) from reordering the Arabic sentence around it. */
  function iso(x) { return '⁨' + x + '⁩'; }
  function emptyOwn() {
    if (ST.cred.defaultsState === 'idle' || ST.cred.defaultsState === 'loading') return null;
    return ST.GROUPS.filter(function (g) { return (ST.cred.mainSaved[g[0]] || []).every(function (a) { return ST.KEYS[g[0]].every(function (k) { return !a.fields[k]; }); }); })
      .map(function (g) { return N.t('credg.' + g[0]); });
  }
  function rows() {
    var out = [], s = N.fsa.info(), jc = N.journal.count(), e = env(), hb = N.store.get('heartbeat'), L = N.live.state, now = Date.now();
    /* data folder */
    var dstate = s.state === 'granted' ? 'ok' : s.state === 'denied' || s.state === 'unsupported' ? 'fail' : 'warn';
    out.push({ id: 'data', state: dstate, title: N.t('h.data'), detail: N.t('h.data.' + (s.state === 'granted' ? 'ok' : s.state), { name: s.name || 'NJ-QA-data' }),
      action: s.state === 'none' || s.state === 'denied' ? { id: 'connect', label: N.t('h.data.fix.connect') } : null });
    /* bridge: NJ-QA's helper process behind every folder read and write (js/core/bridge.js) */
    var bs = N.bridge.state();
    out.push({ id: 'bridge', state: bs === 'up' ? 'ok' : bs === 'down' ? 'warn' : 'none', title: N.t('h.bridge'), detail: N.t(bs === 'up' ? 'h.bridge.ok' : bs === 'down' ? 'h.bridge.warn' : 'h.bridge.none'),
      action: bs === 'down' ? { id: 'bridge', label: N.t('h.bridge.fix') } : null });
    /* journal */
    var jerr = N.journal.state.lastError;
    out.push({ id: 'journal', state: jerr ? 'fail' : jc ? 'warn' : 'ok', title: N.t('h.journal'),
      detail: jerr ? N.t('h.journal.err', { err: jerr }) : jc ? N.t('h.journal.warn', { n: jc }) : N.t('h.journal.ok'),
      action: jc && N.fsa.connected() ? { id: 'flush', label: N.t('h.journal.fix') } : null });
    /* credentials */
    var emp = emptyOwn(), extra = ST.cred.defaultsState === 'missing' ? ' ' + N.t('cred.noDefaults') + '.' : '';
    out.push({ id: 'creds', state: emp === null ? 'none' : emp.length || ST.cred.defaultsState === 'missing' ? 'warn' : 'ok', title: N.t('h.creds'),
      detail: emp === null ? '…' : emp.length ? N.t('h.creds.warn', { names: emp.map(iso).join(N.i18n.lang === 'ar' ? '، ' : ', ') }) + extra : N.t('h.creds.ok'),
      action: emp && emp.length ? { id: 'creds', label: N.t('h.creds.fix') } : null });
    /* fonts */
    var missing = fontsMissing || (fontsMissing = FONTS.filter(function (f) { return !fontFound(f); }));
    out.push({ id: 'fonts', state: missing.length ? 'warn' : 'ok', title: N.t('h.fonts'), detail: missing.length ? N.t('h.fonts.warn', { names: missing.map(iso).join(', ') }) : N.t('h.fonts.ok'), action: null });
    /* MCP */
    var mcp = e ? (e.mcp_registered !== undefined ? e.mcp_registered : e.mcp && e.mcp.registered) : undefined;
    out.push({ id: 'mcp', state: mcp === true ? 'ok' : mcp === false ? 'warn' : 'none', title: N.t('h.mcp'), detail: N.t(mcp === true ? 'h.mcp.ok' : mcp === false ? 'h.mcp.warn' : 'h.mcp.none'),
      action: mcp === true ? null : { id: 'connect-mcp', label: N.t('h.mcp.fix') } });
    /* browser: any Chromium browser works (app window + folder access) */
    var bname = browserName(e), chromium = /Chrome\//.test(navigator.userAgent);   /* any Chromium browser hosts the hub (Edge and Chrome both say Chrome/) */
    out.push({ id: 'browser', state: chromium ? 'ok' : 'warn', title: N.t('h.browser'), detail: chromium ? N.t('h.browser.ok', { name: iso(bname) }) : N.t('h.browser.warn'), action: null });
    /* first run of this folder copy for this version */
    var fr = e && e.first_run;
    out.push({ id: 'firstrun', state: fr ? 'ok' : 'none', title: N.t('h.firstrun'), detail: fr ? N.t('h.firstrun.ok', { date: N.fmt.date(fr.at), v: fr.version }) : N.t('h.firstrun.none'), action: null });
    /* Node */
    var nv = e && (e.node || (e.versions && e.versions.node)), nmaj = nv ? parseInt(String(nv).replace(/^v/, ''), 10) : null;
    out.push({ id: 'node', state: nmaj == null ? 'none' : nmaj >= 20 ? 'ok' : 'warn', title: N.t('h.node'),
      detail: nmaj == null ? N.t('h.node.none') : nmaj >= 20 ? N.t('h.node.ok', { v: String(nv).replace(/^v/, '') }) : N.t('h.node.warn', { v: String(nv).replace(/^v/, '') }),
      action: nmaj != null && nmaj < 20 ? { id: 'copy-node', label: N.t('h.node.fix') } : null });
    /* last heartbeat (when this window accepted it) */
    var active = N.live.anyActive();
    var hbAge = L.heartbeatAt ? now - +L.heartbeatAt : null;
    out.push({ id: 'live', state: !hb ? 'none' : (active && hbAge > 90000 ? 'warn' : 'ok'), title: N.t('h.live'),
      detail: !hb ? N.t('h.live.none') : N.t(active && hbAge > 90000 ? 'h.live.warn' : 'h.live.ok', { ago: N.fmt.ago(L.heartbeatAt) }), action: null });
    /* monitor */
    var alive = hb && hb.monitor && hb.monitor.alive_at, aliveAge = alive ? now - +new Date(alive) : null;
    out.push({ id: 'monitor', state: !alive ? 'none' : active && aliveAge > 90000 ? 'warn' : 'ok', title: N.t('h.monitor'),
      detail: !alive ? N.t('h.monitor.none') : N.t(active && aliveAge > 90000 ? 'h.monitor.warn' : 'h.monitor.ok', { ago: N.fmt.ago(alive) }), action: null });
    /* version */
    out.push({ id: 'version', state: L.outdated ? 'warn' : 'ok', title: N.t('h.version'), detail: N.t(L.outdated ? 'h.version.warn' : 'h.version.ok', { v: N.version, c: N.contract }), action: null });
    if (N.claudeAccount) out.push(N.claudeAccount.healthRow());   /* :agent: Claude account of the chat (js/components/claude-account.js) */
    return out;
  }

  function act(id, btn) {
    var done = function (ok) { N.dom.copied(btn, ok); if (!ok) N.toast('toast.copyfail', { kind: 'warn' }); };   /* the pressed button says «Copied» in place (L10) */
    if (id === 'connect') { N.fsa.choose().then(function (r) { if (r.ok) N.toast('connect.ok'); else if (!r.cancelled) N.toast(N.fsa.explain(r), { kind: 'warn' }); }); }
    else if (id === 'bridge') N.bridge.retryNow();
    else if (id === 'claude' && N.claudeAccount) N.claudeAccount.reveal();
    else if (id === 'flush') N.journal.flush().then(function () { renderHealth(); });
    else if (id === 'copy-mcp') N.dom.copyText(homeCmd()).then(done);
    else if (id === 'connect-mcp') N.bridge.call('mcp.connect').then(function (r) {   /* one click: ~/.claude.json gets this install's njqa entry (backed up first) */
      N.toast(N.t(r && r.state === 'unreadable' ? 'h.mcp.unreadable' : 'h.mcp.done'), { kind: r && r.state === 'unreadable' ? 'warn' : 'ok' });
      N.bridge.call('env.refresh', null, { quiet: true }).then(function () { renderHealth(); });
    }, function () { N.dom.copyText(homeCmd()).then(done); });   /* no bridge: the command to paste, as before */
    else if (id === 'copy-node') N.dom.copyText('winget install -e --id OpenJS.NodeJS.LTS').then(done);
    else if (id === 'creds') {
      var first = ST.GROUPS.map(function (g) { return ST.cred.groupUi[g[0]]; }).filter(Boolean).filter(function (g) { return g.el.getAttribute('data-empty') === '1'; })[0];
      if (first) first.el.open = true;
      var sec = els.credCard; if (N.settingsShow) N.settingsShow('credentials');
      sec.scrollIntoView({ block: 'start', behavior: N.motion.reduced() ? 'auto' : 'smooth' });
      var inp = first && first.el.querySelector('.fields input'); if (inp) inp.focus({ preventScroll: true });
    }
  }

  function renderRow(it) {
    return h('li', { class: 'hrow', data: { state: it.state, id: it.id } },
      N.verdicts.pill(it.state),
      h('div', { class: 'hrow__txt' }, h('p', { class: 'hrow__title' }, it.title), h('p', { class: 'hrow__detail' }, it.detail)),
      it.action ? h('button', { class: 'btn', type: 'button', on: { click: function () { act(it.action.id, this); } } }, it.action.label) : null);
  }
  function renderHealth() {
    if (!root) return;
    var list = rows(), n = list.filter(function (r) { return r.state === 'warn' || r.state === 'fail'; }).length;
    N.dom.list(els.health, list, 'id', renderRow);
    var v = els.verdict, st = n ? (list.some(function (r) { return r.state === 'fail'; }) ? 'fail' : 'warn') : 'ok';
    N.dom.clear(v).appendChild(N.verdicts.pill(st));
    v.appendChild(h('span', { class: 'verdict__txt' }, n ? (n === 1 ? N.t('set.verdict.warn1') : N.t('set.verdict.warn', { n: n })) : N.t('set.verdict.ok')));
    v.setAttribute('data-state', st);
    renderConnect();
  }
  function renderConnect() {
    var s = N.fsa.state(), slot = els.connectSlot, want = s === 'granted' ? 'none' : 'card' + N.bridge.state() + (N.fsa.info().error || '');
    if (slot.getAttribute('data-kind') === want) return;
    slot.setAttribute('data-kind', want); N.dom.clear(slot);
    if (want !== 'none') slot.appendChild(N.fsa.card());
  }

  /* ---- browser (NJ-QA.exe reads DATA\settings.local.json "browser" on the next launch) ---- */
  var br = { choice: null, el: null };
  function browserName(e) {
    var used = e && e.launch && e.launch.used, list = (e && e.browsers) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === used) return list[i].name;
    var u = navigator.userAgent, m = /Edg\/(\d+)/.exec(u) || /Chrome\/(\d+)/.exec(u);
    return m ? (/Edg\//.test(u) ? 'Microsoft Edge' : 'Chrome') + ' ' + m[1] : '?';
  }
  function renderBrowsers() {
    if (!br.el) return;
    var e = env() || {}, list = e.browsers || [], sel = br.choice || (e.launch && e.launch.used) || null;
    N.dom.clear(br.el);
    if (!list.length) { br.el.appendChild(h('p', { class: 'muted', text: N.t('br.none') })); return; }
    br.el.appendChild(h('div', { class: 'brlist', attrs: { role: 'radiogroup', 'aria-label': N.t('br.label') } }, list.map(function (b) {
      var on = b.id === sel;
      return h('button', { type: 'button', class: 'brow' + (on ? ' is-on' : ''), disabled: !b.chromium,
        attrs: { role: 'radio', 'aria-checked': on ? 'true' : 'false', title: b.chromium ? '' : N.t('br.notChromium') },
        on: { click: function () { pickBrowser(b); } } },
        h('span', { class: 'brow__dot', attrs: { 'aria-hidden': 'true' } }, on ? '●' : '○'),
        h('bdi', { dir: 'ltr', class: 'brow__name' }, b.name),
        b['default'] ? h('span', { class: 'chip brow__tag' }, N.t('br.default')) : null,
        b.chromium ? null : h('span', { class: 'muted brow__why' }, N.t('br.notChromium')));
    })));
  }
  function pickBrowser(b) {
    if (!b.chromium) return;
    if (!N.fsa.connected()) { N.toast('cred.needFolder', { kind: 'warn' }); return; }
    N.fsa.update('settings.local.json', function (o) { o.v = 1; o.browser = b.id; }).then(function () { br.choice = b.id; renderBrowsers(); N.toast(N.t('br.saved', { name: b.name }), { kind: 'ok' }); },
      function (err) { N.toast('err.save', { kind: 'error', params: { why: (err && err.message) || String(err) } }); });
  }
  function loadBrowserChoice() {
    if (!N.fsa.connected()) return Promise.resolve();
    return N.fsa.readJSON('settings.local.json').then(function (o) { br.choice = o && o.browser || null; renderBrowsers(); }, function () {});
  }
  /* once per fallback: the wanted browser (choice or machine default) was not Chromium or not installed */
  function fallbackToast() {
    var e = env(), f = e && e.launch && e.launch.fell_back;
    if (!f || !e.launch.used) return;
    var key = 'njqa:fellback', seen = N.ls.get(key, ''), id = f.from + '>' + e.launch.used + ':' + f.reason;
    if (seen === id) return;
    N.ls.set(key, id);
    N.toast(N.t('br.fellback', { from: f.from || '?', used: browserName(e) }), { kind: 'warn' });
  }
  N.store.on('env', function () { fallbackToast(); renderBrowsers(); });

  /* ---- preferences ---- */
  function writeSettingsFile() {
    if (!N.fsa.connected()) return Promise.resolve(false);
    var p = N.prefs.get();
    return N.fsa.update('settings.local.json', function (o) {
      if (o.updated && String(p.updated || '') < String(o.updated)) return o;   /* the file is newer (another window, set_settings): pullSettings applies it here */
      o.v = 1; o.notify = p.notify; o.tray = p.tray; o.updates = p.updates; o.lang = p.lang; o.theme = p.theme; if (p.updated) o.updated = p.updated;
    }).then(function () { return true; }, function () { return false; });
  }
  /* The newest `updated` wins, this machine's copy or the file's (an MCP set_settings writes the file): a newer file is applied through
     the normal setters (language, theme, notifications) and keeps its own stamp; a newer local copy is written to the file. */
  function pullSettings() {
    if (!N.fsa.connected()) return Promise.resolve({ ok: false });
    return N.fsa.readJSON('settings.local.json').then(function (o) {
      var p = N.prefs.get();
      if (!o || !o.updated || (p.updated && p.updated > o.updated)) { if (p.updated || !o || !o.updated) return writeSettingsFile().then(function () { return { ok: true, wrote: true }; }); return { ok: true }; }
      if (o.updated === p.updated) return { ok: true };
      if ((o.lang === 'ar' || o.lang === 'en') && o.lang !== p.lang) N.motion.setLang(o.lang);
      if (/^(light|dark|system)$/.test(o.theme) && o.theme !== p.theme) N.motion.setTheme(o.theme);
      if (typeof o.notify === 'boolean' && o.notify !== p.notify) N.prefs.set({ notify: o.notify });
      if (typeof o.tray === 'boolean' && o.tray !== p.tray) N.prefs.set({ tray: o.tray });
      if (typeof o.updates === 'boolean' && o.updates !== p.updates) N.prefs.set({ updates: o.updates });
      N.prefs.restamp(o.updated);
      return { ok: true, applied: true };
    }, function () { return { ok: false }; });
  }
  N.settingsPull = pullSettings;
  N.bridge.on('file', function (e) {
    if (e && e.rel === 'settings.local.json' && e.by !== 'hub') { pullSettings(); loadBrowserChoice(); }
    if (e && e.rel === 'credentials/local.json' && e.by !== 'hub' && root) ST.loadLocal().then(ST.reloadCreds);   /* set_credentials / credential_projects */
  });
  /* every preference change (theme, language, notifications) is copied into the data folder as it happens; until now only the
     notifications switch and a reconnect wrote it, so a theme chosen after connecting never reached settings.local.json */
  N.prefs.on(function () { writeSettingsFile(); });
  N.fsa.on(function (s) { if (s.state === 'granted') { pullSettings(); loadBrowserChoice(); if (root) ST.loadLocal().then(ST.reloadCreds); } if (root) { ST.refreshAllCreds(); renderHealth(); } });

  /* a Folder-icons button: calls the bridge op, toasts the result, never leaves the button disabled */
  function iconBtn(id, key, op, okKey, failKey) {
    return h('button', { class: 'btn', type: 'button', id: id, data: { i18n: key }, text: N.t(key),
      on: { click: function (e) { var b = e.currentTarget; b.disabled = true;
        N.bridge.call(op, {}).then(function (r) { N.toast(r && r.ok ? okKey : failKey, { kind: r && r.ok ? 'ok' : 'warn' }); },
          function () { N.toast(failKey, { kind: 'warn' }); }).then(function () { b.disabled = false; }); } } });
  }

  /* value: a string, or a function giving the current one (the data folder can be re-assigned while this page is open) */
  function pathRow(labelKey, value) {
    var get = typeof value === 'function' ? value : function () { return value; };
    var shown = h('bdi', { dir: 'ltr', class: 'path' }, get() || '—');
    if (typeof value === 'function') N.fsa.on(function () { shown.textContent = get() || '—'; });
    return h('div', { class: 'pathrow' }, h('span', { class: 'pathrow__l', data: { i18n: labelKey }, text: N.t(labelKey) }), shown,
      h('button', { class: 'icon-btn', type: 'button', attrs: { 'aria-label': N.t('act.copy'), 'data-i18n-aria': 'act.copy' }, on: { click: function () { var b = this; N.dom.copyText(get()).then(function (ok) { N.dom.copied(b, ok); if (!ok) N.toast('toast.copyfail', { kind: 'warn' }); }); } } }, ic('copy', 20, 'icon-btn__glyph')));
  }

  function card(titleKey, subKey, body, id) {
    return h('section', { class: 'card', id: id, attrs: { 'aria-labelledby': id + '-h' } }, h('header', { class: 'card__head' },
      h('h2', { id: id + '-h', data: { i18n: titleKey }, text: N.t(titleKey) }), subKey ? h('p', { class: 'muted', data: { i18n: subKey }, text: N.t(subKey) }) : null), body);
  }

  var segLang;
  var segTheme;
  var notifyBox;
  var trayBox;
  function mount(panel) {
    root = h('div', { class: 'page settings' });
    var bootData = (N.boot && N.boot.data) || '', bootLive = (N.boot && N.boot.live) || '';
    var localDir = N.fmt.winPath(bootLive).replace(/\\live$/i, ''), home = N.fmt.homePath();

    els.verdict = h('p', { class: 'verdict', role: 'status' });
    els.connectSlot = h('div', { class: 'slot' });
    els.health = h('ul', { class: 'health', attrs: { 'aria-label': N.t('set.health') } });
    var head = h('header', { class: 'page__head' }, h('h1', { data: { i18n: 'set.title' }, text: N.t('set.title') }), els.verdict);

    ST.rebuild();
    ST.cred.projUi = h('div', { class: 'credp', data: { part: 'projects' } });
    ST.renderProjectBar();
    var wiredEl = h('div', { class: 'groups', id: 'cred-wired' }, ST.GROUPS.map(function (g) { return ST.buildGroup(g[0]); }));   /* the wired sets: only the ones the project on screen has (settings-sets.js) */
    var credBody = h('div', null, N.ui && N.ui.claudeAccount ? N.ui.claudeAccount() : null, N.ui && N.ui.inboxCard ? N.ui.inboxCard() : null, N.ui && N.ui.dailyMailCard ? N.ui.dailyMailCard() : null, h('p', { class: 'muted', data: { i18n: 'cred.stored' }, text: N.t('cred.stored') }), ST.cred.projUi,
      ST.setsBar ? ST.setsBar(wiredEl) : null, wiredEl, ST.setsBody ? ST.setsBody() : null);
    els.credCard = card('cred.title', 'cred.sub', credBody, 'credentials');
    if (ST.setsMode) { ST.setsMode(); ST.applyPresence(); }

    segLang = N.dom.seg('lang.label', [{ value: 'ar', key: 'lang.ar' }, { value: 'en', key: 'lang.en' }], N.prefs.get().lang, function (v, b, commit) { N.motion.setLang(v, commit); }, true);
    segTheme = N.dom.seg('theme.label', [{ value: 'light', key: 'theme.light' }, { value: 'dark', key: 'theme.dark' }, { value: 'system', key: 'theme.system' }], N.prefs.get().theme, function (v, b, commit) { N.motion.setTheme(v, b, commit); }, true);
    notifyBox = h('input', { type: 'checkbox', id: 'notify', class: 'switch__box', role: 'switch', checked: N.prefs.get().notify,
      on: { change: function () { N.prefs.set({ notify: notifyBox.checked }); } } });
    trayBox = h('input', { type: 'checkbox', id: 'tray', class: 'switch__box', role: 'switch', attrs: { 'aria-label': N.t('pref.tray'), 'data-i18n-aria': 'pref.tray' }, checked: N.prefs.get().tray,
      on: { change: function () { N.prefs.set({ tray: trayBox.checked }); } } });
    br.el = h('div', { class: 'brpick' });
    var prefs = h('div', { class: 'prefs' },
      h('div', { class: 'pref pref--browser' }, h('div', null, h('h3', { data: { i18n: 'br.label' }, text: N.t('br.label') }), h('p', { class: 'muted', data: { i18n: 'br.desc' }, text: N.t('br.desc') })), br.el),
      h('div', { class: 'pref' }, h('div', null, h('h3', { data: { i18n: 'lang.label' }, text: N.t('lang.label') }), h('p', { class: 'muted', data: { i18n: 'pref.lang.desc' }, text: N.t('pref.lang.desc') })), segLang.el),
      h('div', { class: 'pref' }, h('div', null, h('h3', { data: { i18n: 'pref.tray' }, text: N.t('pref.tray') }), h('p', { class: 'muted', data: { i18n: 'pref.tray.desc' }, text: N.t('pref.tray.desc') })), h('label', { class: 'switch', for: 'tray', htmlFor: 'tray' }, trayBox, h('span', { class: 'switch__track', attrs: { 'aria-hidden': 'true' } }, h('span', { class: 'switch__thumb' })))),
      h('div', { class: 'pref' }, h('div', null, h('h3', { data: { i18n: 'theme.label' }, text: N.t('theme.label') }), h('p', { class: 'muted', data: { i18n: 'pref.theme.desc' }, text: N.t('pref.theme.desc') })), segTheme.el));
    /* the Windows-notification switch lives in the Notifications and sounds card (js/components/notify-center.js) */

    var paths = h('div', { class: 'paths' }, pathRow('path.data', function () { var d = N.fsa.info().data; return (d && d.path) || bootData; }), pathRow('path.local', localDir), pathRow('path.home', home),
      pathRow('path.engine', home + '\\engine'), pathRow('path.reference', home + '\\reference'),
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', id: 'change-data', data: { i18n: 'path.change' }, text: N.t('path.change'),
        on: { click: function () { N.fsa.choose().then(function (r) { if (r.ok) N.toast('connect.ok'); else if (!r.cancelled) N.toast(N.fsa.explain(r), { kind: 'warn' }); }); } } }),
        ),
      /* :folder: أيقونات المجلدات: «تطبيق الأيقونات» = bridge icons.apply (MCP folder_icons_apply), «استعادة الافتراضي» = icons.reset (MCP folder_icons_reset).
         Setup and the updater apply the custom icons every time, unless the owner restored the default here. */
      h('div', { class: 'pref pref--icons' }, h('div', null, h('h3', { data: { i18n: 'path.icons.title' }, text: N.t('path.icons.title') }), h('p', { class: 'muted', data: { i18n: 'path.icons.desc' }, text: N.t('path.icons.desc') })),
        N.ui && N.ui.folderPreview ? N.ui.folderPreview() : null,   /* what «تطبيق الأيقونات» will put on each folder, shown before it is pressed (js/components/folder-preview.js) */
        h('div', { class: 'row' }, iconBtn('apply-icons', 'path.icons', 'icons.apply', 'path.icons.ok', 'path.icons.fail'), iconBtn('reset-icons', 'path.icons.reset', 'icons.reset', 'path.icons.reset.ok', 'path.icons.reset.fail'))),
      h('p', { class: 'muted', data: { i18n: 'path.note' }, text: N.t('path.note') }));

    var about = h('div', null, N.dom.i18n('p', 'about.version', null, { v: N.version, c: N.contract }),
      N.ui && N.ui.signature ? N.ui.signature() : null,   /* Nader's signature: writes itself on hover, a flourish on click (js/components/signature.js) */
      h('p', { class: 'muted', data: { i18n: 'about.fonts' }, text: N.t('about.fonts') }));

    els.healthCard = card('set.health', 'set.health.sub', els.health, 'health');
    /* One category per card, in a fixed order; the list sits beside the content and shows one card at a time (Nader 2026-11-13).
       [card, nav label key, nav icon]; a card another component did not provide is skipped. */
    /* A card that throws while it is built never blanks the page: the category stays in the list and its pane says, in plain words, WHICH section failed. */
    function part(id, key, ico, build) {
      var el = null;
      try { el = build(); } catch (e) {
        console.error('[settings] section ' + id, e);
        el = h('section', { class: 'card set-failed', id: id, attrs: { role: 'alert' } }, h('header', { class: 'card__head' }, h('h2', { data: { i18n: key }, text: N.t(key) })),
          h('p', { class: 'set-failed__msg', text: N.t('set.part.failed', { name: N.t(key) }) }));
      }
      return [el, key, ico];
    }
    var ui = function (name) { return function () { return N.ui && N.ui[name] && N.ui[name](); }; };
    var cats = [part('health', 'set.health', ':health:', function () { return els.healthCard; }), part('credentials', 'cred.title', ':key:', function () { return els.credCard; }),
      part('prefs', 'pref.title', ':settings:', function () { return card('pref.title', null, prefs, 'prefs'); }),
      part('notifications', 'ns.title', ':notify-on:', ui('notifySettings')),
      part('budget', 'bud.title', ':tokens:', ui('budgetCard')),   /* js/components/budget-card.js */
      part('crew', 'crew.title', ':people:', ui('crewSettings')),   /* js/components/crew-section.js */
      part('demo', 'demo.title', ':film:', ui('demoCard')),   /* js/components/demo-card.js (2026-11-19) */
      part('lessons', 'les.title', ':book:', ui('lessonsCard')),   /* js/components/lessons.js (NJ-QA 2) */
      part('update', 'upd.title', ':refresh:', ui('updateCard')),   /* js/components/update-card.js */
      part('export', 'export.title', ':package:', ui('exportCard')),   /* js/components/export-card.js */
      part('paths', 'path.title', ':folder:', function () { return card('path.title', null, paths, 'paths'); }), part('about', 'about.title', ':info:', function () { return card('about.title', null, about, 'about'); })].filter(function (c) { return c[0]; });
    var tabs = [], panes = [];
    var navEl = h('div', { class: 'set-nav', role: 'tablist', attrs: { 'aria-orientation': 'vertical', 'aria-label': N.t('set.cats') }, data: { i18nAria: 'set.cats' } });
    var body = h('div', { class: 'set-body' }, els.connectSlot);   /* the connect-your-folder card stays above whichever category shows */
    cats.forEach(function (c, i) {
      var id = c[0].id;
      var tab = h('button', { class: 'set-tab', type: 'button', role: 'tab', id: 'set-tab-' + id, data: { cat: id }, attrs: { 'aria-controls': 'set-pane-' + id, 'aria-selected': 'false', tabindex: '-1' },
        on: { click: function () { selectCat(id, true); } } },
        h('span', { class: 'set-tab__ico', attrs: { 'aria-hidden': 'true' } }, c[2]), h('span', { class: 'set-tab__txt', data: { i18n: c[1] }, text: N.t(c[1]) }));
      var pane = h('div', { class: 'set-pane', role: 'tabpanel', id: 'set-pane-' + id, hidden: true, attrs: { 'aria-labelledby': 'set-tab-' + id } }, c[0]);
      tabs.push(tab); panes.push(pane); navEl.appendChild(tab); body.appendChild(pane);
    });
    var shownCat = null;
    function selectCat(id, focus) {
      var i = tabs.map(function (t) { return t.getAttribute('data-cat'); }).indexOf(id); if (i < 0) return false;
      shownCat = id;
      if (focus) { try { history.replaceState(null, '', '#/settings/' + id); } catch (e) { /* the link is a convenience */ } }   /* a person's pick keeps the link true; no hashchange fires */
      tabs.forEach(function (t, j) { var on = j === i; t.setAttribute('aria-selected', on ? 'true' : 'false'); t.tabIndex = on ? 0 : -1; if (on) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current'); panes[j].hidden = !on; });
      if (focus) tabs[i].focus();
      return true;
    }
    navEl.addEventListener('keydown', function (e) {
      var i = tabs.indexOf(document.activeElement); if (i < 0) return;
      var n = e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? i + 1 : e.key === 'ArrowUp' || e.key === 'ArrowRight' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;   /* the layout is RTL: ArrowLeft goes on */
      if (n === null) return;
      e.preventDefault(); selectCat(tabs[(n + tabs.length) % tabs.length].getAttribute('data-cat'), true);
    });
    selectCat(cats[0][0].id);
    /* the deep link #/settings/<category> (MCP hub_navigate, a bookmark) picks the category; a plain #/settings leaves the one showing */
    function fromRoute(r) { var p = ((r && r.path) || '').split('/'); if (r && r.tab === 'settings' && p[2]) selectCat(decodeURIComponent(p[2])); }
    N.router.on(fromRoute); fromRoute(N.router.current());
    /* anything that must show a card (the credentials shortcut, the Claude account bar) goes through here first */
    N.settingsShow = function (id) { return selectCat(id); };
    N.settingsRevealEl = function (el) { var p = el && el.closest && el.closest('.set-pane'); return p ? selectCat(p.id.replace(/^set-pane-/, '')) : false; };
    N.settingsCategory = function () { return shownCat; };
    root.appendChild(head); root.appendChild(h('div', { class: 'set-layout' }, navEl, body));
    panel.appendChild(root);

    N.prefs.on(function (p) { segLang.set(p.lang); segTheme.set(p.theme); notifyBox.checked = p.notify; trayBox.checked = p.tray; });
    N.i18n.onChange(function () {
      /* cards carry language-dependent text (placeholder titles, numbers, aria labels): redraw them from the working copy,
         so unsaved edits survive the switch */
      ST.renderAllAccounts(); ST.renderProjectBar(); renderHealth(); renderBrowsers();
    });
    N.store.on('heartbeat', function () { if (active) renderHealth(); });
    N.store.on('env', function () { if (active) renderHealth(); });
    N.live.onState(function () { if (active) renderHealth(); });
    if (N.claudeAccount) N.claudeAccount.onChange(function () { if (active) renderHealth(); });
    N.journal.on(function () { if (active) renderHealth(); });
    renderHealth();
    renderBrowsers();
  }

  var active = false;
  var loaded = false;
  N.tabs.register('settings', {
    mount: mount,
    show: function () {
      active = true;
      renderHealth();
      if (N.ui && N.ui.lessonsRefresh) N.ui.lessonsRefresh();
      if (!loaded) { loaded = true; ST.loadDefaults().then(ST.loadLocal).then(ST.reloadCreds); }
      else ST.loadLocal().then(ST.reloadCreds);
    },
    hide: function () { active = false; ST.mask(); }
  });

  ST.renderHealth = renderHealth;
})(window.NJQA);
