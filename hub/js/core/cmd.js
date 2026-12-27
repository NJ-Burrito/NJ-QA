/* Page commands: what an MCP tool can ask THIS window to do (tools hub_state, hub_navigate, hub_command in mcp/lib/tools.mjs).
   The tool goes to the bridge, the bridge sends a "cmd" event, this file runs the command and answers (ui.result). A command does what a
   person would do: it navigates, or it presses the very control the person presses, so the action follows the same code path in the hub
   whoever started it. N.cmd.list() is what hub_command lists; the parity test (hub/test/parity.mjs) checks it against mcp/lib/actions.mjs.
     N.cmd.register(id, description, fn(args) -> value | Promise)     N.cmd.run(id, args)     N.cmd.list() */
(function (N) {
  'use strict';
  var cmds = Object.create(null);
  function fail(code, msg) { return Object.assign(new Error(msg), { code: code }); }
  function q(sel, root) { return (root || document).querySelector(sel); }
  function click(el, what) {
    if (!el) throw fail('not_found', 'no such control on screen: ' + what);
    if (el.disabled) throw fail('disabled', 'the control is disabled: ' + what);
    el.click(); return true;
  }
  function tick() { return new Promise(function (r) { setTimeout(r, 60); }); }
  function route() { var c = N.router.current(); return { tab: c.tab, path: c.path, params: c.params, hash: location.hash }; }

  N.cmd = {
    register: function (id, desc, fn) { cmds[id] = { id: id, desc: desc, fn: fn }; },
    run: function (id, args) {
      var c = cmds[id];
      if (!c) return Promise.reject(fail('unknown_command', 'unknown hub command: ' + id));
      try { return Promise.resolve(c.fn(args || {})); } catch (e) { return Promise.reject(e); }
    },
    list: function () { return Object.keys(cmds).sort().map(function (k) { return { id: k, description: cmds[k].desc }; }); }
  };
  var reg = N.cmd.register;

  /* ---- what the window shows ---- */
  reg('state', 'What the hub shows now: route, language, theme, bridge, data folder, banners, filters, open dialogs.', function () {
    var p = N.prefs.get(), pk = N.ui && N.ui.picker && N.ui.picker.state();
    var filters = N.ui.filterState ? N.ui.filterState() : {};   /* {row: {cluster: 'all' | 'none' | [values]}} */
    var h2 = N.h2tab && N.h2tab.getFilter ? N.h2tab.getFilter() : {};   /* {period, scopes, services}: null = all, [] = none */
    var counts = N.notify && N.notify.counts ? N.notify.counts() : null;
    return {
      route: route(), profile: { name_ar: N.profile.name('ar'), name_en: N.profile.name('en'), has_photo: !!(N.profile.get() && N.profile.get().photo) }, lang: p.lang, theme: p.theme, effective_theme: N.effTheme(), notify: p.notify, version: N.version,
      bridge: N.bridge.state(), data: { state: N.fsa.state(), mode: N.fsa.mode(), name: N.fsa.name() },
      picker: pk && pk.open ? { open: true, purpose: pk.picker.purpose, path: pk.picker.path, selected: pk.picker.selected } : { open: false },
      banners: [].map.call(document.querySelectorAll('#banners .banner'), function (b) { return b.textContent.trim().slice(0, 140); }),
      unread: counts && typeof counts.unread === 'number' ? counts.unread : null,
      drawer_open: !!q('#ncenter:not([hidden])'), shortcuts_open: !!q('#shortcuts[open]'),
      filters: filters, history_filter: h2, organize: !!q('.tree.is-organizing'), update_ready: !!N.live.state.reload,
      viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
      dialogs: [].map.call(document.querySelectorAll('dialog[open]'), function (d) { var r = d.getBoundingClientRect(); return { id: d.id || d.className, top: Math.round(r.top), height: Math.round(r.height) }; })
    };
  });

  /* ---- navigation: tabs 1-5, the avatar, Go to, the Live → Review link, deep links ---- */
  reg('navigate', 'Go to a route: live, review, history, settings, profile, or a deep link like #/review/<run>/<KEY>/note/<id>.', function (a) {
    var r = String(a.route || a.hash || '').trim();
    if (!/^#?\/?[a-z]+(\/[A-Za-z0-9%._:~\-]+)*$/.test(r)) throw fail('bad_route', 'not a hub route: ' + r);
    r = r.replace(/^#?\/?/, '#/');
    var tab = r.slice(2).split('/')[0];
    if (N.router.order.indexOf(tab) < 0) throw fail('bad_route', 'no such tab: ' + tab);
    if (location.hash === r) return route();
    location.hash = r;
    return tick().then(route);
  });

  /* ---- filters (Review chips, Live dropdowns): every cluster is all / some / none ---- */
  reg('filter.set', 'Filters (Review rows notes|findings|tickets, Live row live): {row, cluster, value, on?} switches one value on or off; {row, cluster, mode:"all"|"none"} chooses all or none of a cluster.', function (a) {
    var r = N.ui.filterApply && N.ui.filterApply(String(a.row), { cluster: a.cluster, value: a.value, on: a.on, mode: a.mode });
    if (!r) throw fail('not_found', 'no filter ' + a.row + ' ' + (a.cluster || '') + ':' + (a.value || a.mode) + ' on screen (open the tab or a service in Review first)');
    return tick().then(function () { return r; });
  });
  reg('filter.clear', 'Filters: set every cluster of a row back to All. {row}', function (a) {
    var st = N.ui.filterState && N.ui.filterState()[String(a.row)];
    if (!st) throw fail('not_found', 'no filter row ' + a.row + ' on screen');
    var r = N.ui.filterApply(String(a.row), { mode: 'reset' });
    return tick().then(function () { return r; });
  });

  /* ---- History filters ---- */
  reg('history.filter', 'History: set the period (last|30|90|all), the projects or groups (scopes) and the services: lists, null = all, [] = none; a single scope or service is accepted too. {period?, scopes?, services?, scope?, service?}', function (a) {
    if (!N.h2tab || !N.h2tab.setFilter || !q('.tab-h2 .h2-all')) throw fail('not_found', 'open the History tab first');
    var p = {};
    if (a.period !== undefined) { if (['last', '30', '90', 'all'].indexOf(String(a.period)) < 0) throw fail('bad_input', 'period is last|30|90|all'); p.period = String(a.period); }
    function list(v, one) { return v === null ? null : Array.isArray(v) ? v.map(String) : one !== undefined ? [String(one)] : undefined; }
    var sc = list(a.scopes, a.scope), sv = list(a.services, a.service);
    if (sc !== undefined) p.scopes = sc;
    if (sv !== undefined) p.services = sv;
    N.h2tab.setFilter(p);
    return tick().then(function () { return { ok: true, filter: N.h2tab.getFilter() }; });
  });
  reg('history.reset', 'History: «Clear filters».', function () { N.h2tab.openAll(); return click(q('.h2-filters .btn--ghost'), 'clear filters'); });
  reg('report.export', 'History: «Export report» (the filtered period; or one run with {run}). The file goes to NJ-QA-data/exports.', function (a) {
    if (a.run && N.h2tab) N.h2tab.openAll();
    var b = a.run ? q('.h2-run[data-run="' + a.run + '"] .h2-run__foot .btn') : q('.h2-export');
    return click(b, 'export report');
  });

  /* ---- Organize, group-by ---- */
  reg('organize.toggle', 'Review: enter or leave Organize mode. {on?}', function (a) {
    var b = q('[data-act="organize"]'); if (!b) throw fail('not_found', 'open the Review tab first');
    var on = b.getAttribute('aria-pressed') === 'true';
    if (a.on === undefined || !!a.on !== on) b.click();
    return tick().then(function () { return { organize: !!q('.tree.is-organizing') }; });
  });
  reg('group.toggle', 'Group by project and group (Live, Review or History). {on}', function (a) {
    var box = q('.panel.is-active .switch__box, .tab-panel.is-active .switch__box, .switch__box[id^="grp"]') || q('.switch__box');
    if (!box) throw fail('not_found', 'no group-by switch on this tab');
    if (!!a.on !== box.checked) box.click();
    return tick().then(function () { return { on: box.checked }; });
  });

  /* ---- notifications ---- */
  reg('notifications.drawer', 'Open or close the notification centre. {open, type? (only that type), types? ("all" or a list, [] = none), unread?}', function (a) {
    var open = !!q('#ncenter:not([hidden])');
    if (a.open !== undefined && !!a.open !== open) click(q('#nbell'), 'bell');
    return tick().then(function () {
      /* {type}: only that type · {types:'all'|[...]}: exactly those ([] = none). Chips toggle now, so the API sets the selection. */
      var C = N.ui && N.ui.notifyCenter;
      if (a.types === 'all') click(q('[data-act="types-all"]'), 'all types');
      else if (Array.isArray(a.types) && C && C.select) C.select(a.types.map(String));
      else if (a.type && C && C.select) C.select([String(a.type)]);
      return { open: !!q('#ncenter:not([hidden])') };
    });
  });
  reg('notifications.go', 'Press «اذهب / Go to» on a notification. {id}', function (a) {
    var b = q('.nitem[data-nid="' + String(a.id) + '"] [data-act="go"]');
    if (!b && N.notify && N.notify.get(a.id) && N.goto) { N.goto(N.notify.get(a.id)); return { ok: true, via: 'api' }; }
    return click(b, 'Go to ' + a.id);
  });
  reg('notifications.markAll', 'Press «Mark all read».', function () { return click(q('[data-act="mark-all"]'), 'mark all'); });

  /* ---- small things ---- */
  reg('shortcuts.sheet', 'Show or hide the shortcut sheet. {open}', function (a) {
    var d = q('#shortcuts'); var open = !!(d && d.open);
    if (a.open && !open) N.keys.sheet(); else if (!a.open && open) d.close();
    return { open: !!(q('#shortcuts') && q('#shortcuts').open) };
  });
  reg('sound.preview', 'Play a sound in the hub (the :play: Listen buttons). {type} or {crew, mood?}', function (a) {
    var ok = a.crew ? N.sound.previewCrew(a.crew, a.mood && String(a.mood)) : N.sound.preview(String(a.type || ''));
    return { played: !!ok };
  });
  reg('demo.play', 'Open a demo in Settings › Demo, as its button does. {id: film | live}.', function (a) {
    var id = (a && a.id) || 'film', open = id === 'film' ? N.demo.open : id === 'live' && N.demo.live && N.demo.live.open;
    if (!open) throw fail('bad_args', 'no demo named ' + id); open(); return { playing: id };
  });
  reg('demo.about', 'Put an agent or a category in focus in Settings › Demo. {id: an agent such as tester, or lead | test | facts | build | watch}.', function (a) {
    if (!N.ui.demoAbout(String((a && a.id) || ''))) throw fail('bad_args', 'no agent or category named ' + (a && a.id)); return { shown: a.id };
  });
  reg('signature.play', 'Play the signature flourish in Settings › About, as a click on it does (the About card must be on screen).', function () {
    var b = q('button.sig'); if (!b) throw fail('not_shown', 'the signature is not on screen: open Settings › About first'); b.click(); return { played: true };
  });
  reg('journal.flush', 'Save the decisions waiting in the window\'s journal into the data folder.', function () { return N.journal.flush().then(function () { return { waiting: N.journal.count() }; }); });
  reg('lightbox.close', 'Close the evidence viewer.', function () { var d = q('dialog.lb[open], .lb[open]'); if (d) d.close(); return { closed: !!d }; });
  reg('key.press', 'Press a hub key as a person would (J K N A E R Q U Space V arrows, Shift+N, ?). {code, ctrl?, alt?, shift?}', function (a) {
    if (!a.code) throw fail('bad_args', 'code is needed, like KeyJ');
    var ev = new KeyboardEvent('keydown', { code: String(a.code), key: a.key || '', ctrlKey: !!a.ctrl, altKey: !!a.alt, shiftKey: !!a.shift, bubbles: true, cancelable: true });
    document.dispatchEvent(ev);
    return tick().then(function () { return { handled: ev.defaultPrevented }; });
  });
  reg('fold.toggle', 'Open or close a detail block on the current tab. {text? (part of its heading), index?, open?}', function (a) {
    var list = [].slice.call(document.querySelectorAll('#panels .is-active details'));
    var d = a.text ? list.filter(function (x) { var s = x.querySelector('summary'); return s && s.textContent.indexOf(String(a.text)) >= 0; })[0] : list[a.index || 0];
    if (!d) throw fail('not_found', 'no such block on this tab');
    d.open = a.open === undefined ? !d.open : !!a.open;
    return { open: d.open };
  });
  reg('prefs.pull', 'Re-read settings.local.json and apply language, theme and notifications from it (after set_settings).', function () { return N.settingsPull ? N.settingsPull() : { ok: false }; });
  reg('data.refresh', 'Re-read the data folder state from the bridge (after data_folder).', function () { return N.fsa.refresh().then(function () { return N.fsa.info(); }); });
  reg('reload', 'Reload the window (the «Update ready» button).', function () { setTimeout(function () { location.reload(); }, 80); return { ok: true }; });

  /* ---- the bridge brings commands in and the answers go back ---- */
  N.bridge.on('cmd', function (m) {
    N.cmd.run(m.cmd, m.args).then(function (r) { return N.bridge.call('ui.result', { id: m.id, ok: true, result: r === undefined ? {} : r }); },
      function (e) { return N.bridge.call('ui.result', { id: m.id, ok: false, code: e && e.code, error: String(e && e.message || e) }); }).catch(function () {});
  });
})(window.NJQA);
