/* Settings › «تحديث الأداة / Update NJ-QA» (docs/UPDATING.md). No dialog and no hand-off to another program: the card uses the in-app
   folder picker to choose the package (a .zip, a .7z or a folder), asks the bridge to inspect it (update.inspect: what version, what
   would change), and, only when the person presses «ثبّت الآن», starts the update (update.apply with confirm). Progress and the result
   come back as bridge events from LOCAL/update-status.json — the same file the MCP tool update_status reads — so a person and a script
   see one update. Older package: a separate, plainly worded button (allow_downgrade). The optional «updates folder» is a folder the
   person assigned in the picker; the bridge looks there for NJ-QA-x.y.z.zip|.7z newer than this build (when Settings opens and when the
   window comes back, at most every 10 minutes; never on a timer). */
(function (N) {
  'use strict';
  var h = N.dom.h, t = function (k, p) { return N.t(k, p); };
  var ui = null, plan = null, status = null, watch = { folder: null, found: null, checked: 0 }, busy = false;
  var STEPS = ['verifying', 'backing-up', 'swapping', 'setup', 'checking', 'done'];

  var fresh = N.ui.freshJob;
  var pick = N.i18n.pick;
  function errText(e) { return N.bridge.errText(e) || String(e); }

  /* ---------- choose + inspect ---------- */
  function inspect(path) {
    busy = true; paint();
    return N.bridge.call('update.inspect', { path: path }).then(function (p) { plan = p; plan.error = null; }, function (e) { plan = { error: errText(e), source: path }; })
      .then(function () { busy = false; paint(); });
  }
  function choose() {
    if (!N.bridge.up()) { N.toast(t('bridge.down.short'), { kind: 'warn' }); return; }
    N.ui.picker.open('update-package').catch(function () {});   /* the plan appears when the picker closes (handler below, also for a package an MCP tool chose) */
  }
  function apply(allowDowngrade) {
    if (!plan || plan.error) return;
    busy = true; status = { state: 'starting', pct: 1 }; paint();
    N.bridge.call('update.apply', { path: plan.source, confirm: true, allow_downgrade: !!allowDowngrade }).then(function () { busy = false; }, function (e) {
      busy = false; status = { state: 'failed', ok: false, message: errText(e) }; paint();
    });
  }

  /* ---------- the updates folder ---------- */
  function scan() {
    if (!N.bridge.up()) return Promise.resolve();
    watch.checked = Date.now();
    return N.bridge.call('update.scan').then(function (r) {
      var was = watch.found && watch.found.version;
      watch.folder = r.folder; watch.found = r.found; paint();
      if (r.found && r.found.version !== was && N.ls.get('njqa:update-seen', '') !== r.found.version) { N.ls.set('njqa:update-seen', r.found.version); N.toast(t('upd.new', { v: r.found.version }), { kind: 'ok' }); }
    }, function () {});
  }
  function pickWatch() { N.ui.picker.open('updates-folder').catch(function () {}); }
  function stopWatch() { N.bridge.call('folder.unassign', { id: 'updates' }).then(function () { watch.folder = null; watch.found = null; paint(); }); }
  function maybeScan() { if (Date.now() - watch.checked > 600000) scan(); }

  /* ---------- painting ---------- */
  function stepText(s) { return t('upd.step.' + s); }
  var bar = N.ui.progress;
  function paint() {
    if (!ui) return;
    var b = function (key, fn, primary, extra) { return h('button', { class: 'btn' + (primary ? ' btn--primary' : ''), type: 'button', disabled: busy || !!extra, text: t(key), on: { click: fn } }); };
    // 1. progress / result of a running or finished update
    N.dom.clear(ui.result);
    var running = status && !/^(done|failed|idle)$/.test(status.state || 'idle');
    if (running) {
      var idx = Math.max(0, STEPS.indexOf(status.state));
      ui.result.appendChild(h('div', { class: 'upd-progress', role: 'status', attrs: { 'aria-live': 'polite' }, data: { state: status.state } },
        h('p', null, h('strong', { text: t('upd.running', { v: status.to || (plan && plan.to) || '' }) })),
        bar(status.pct || 0, t('upd.running', { v: status.to || '' })),
        h('p', { class: 'muted' }, t('upd.step.n', { i: idx + 1, n: STEPS.length - 1 }) + ' · ' + stepText(status.state))));
    } else if (status && status.state === 'done') {
      ui.result.appendChild(h('div', { class: 'upd-ready upd-done', role: 'status', data: { state: 'done' } },
        h('p', null, h('strong', { text: ':done: ' + (pick(status.message) || t('upd.done', { v: status.to || '' })) })),
        h('p', { class: 'muted', text: t('upd.reloadHint') })));
    } else if (status && status.state === 'failed') {
      ui.result.appendChild(h('div', { class: 'upd-ready upd-failed', role: 'alert', data: { state: 'failed' } },
        h('p', null, h('strong', { text: ':not-fixed: ' + (pick(status.message) || t('upd.failed')) })),
        status.log ? h('p', { class: 'muted' }, t('upd.log') + ' ', h('bdi', { dir: 'ltr', class: 'path', text: status.log })) : null));
    }
    N.dom.clear(ui.plan);
    if (plan && !running) {
      if (plan.error) ui.plan.appendChild(h('div', { class: 'upd-ready upd-bad', role: 'alert' }, h('p', null, h('strong', { text: ':warn: ' + plan.error }))));
      else {
        var older = plan.cmp === 'older', same = plan.cmp === 'same', nothing = plan.nothing_to_do;
        ui.plan.appendChild(h('div', { class: 'upd-ready upd-plan', role: 'status', data: { cmp: plan.cmp } },
          h('p', null, h('strong', { text: older ? t('upd.older', { to: plan.to, from: plan.from }) : nothing ? t('upd.nothing', { v: plan.to }) : same ? t('upd.repair', { v: plan.to }) : t('upd.ready', { v: plan.to }) })),
          h('p', { class: 'muted num' }, t('upd.counts', { c: plan.changed, a: plan.added, r: plan.removed }), ' · ', h('bdi', { dir: 'ltr', class: 'path', text: plan.source })),
          h('div', { class: 'row' },
            nothing ? null : older ? b('upd.install.older', function () { apply(true); }, false) : b('upd.install', function () { apply(false); }, true),
            b('upd.choose.other', choose))));
      }
    }
    N.dom.clear(ui.watch);
    var w = function (key, fn, primary) { return b(key, fn, primary); };
    if (!watch.folder) { ui.watch.appendChild(h('div', { class: 'row' }, w('upd.watch.pick', pickWatch))); return; }
    ui.watch.appendChild(h('p', { class: 'muted' }, t('upd.watch.on') + ' ', h('bdi', { dir: 'ltr', class: 'path', text: watch.folder })));
    if (watch.found) ui.watch.appendChild(h('div', { class: 'upd-ready', role: 'status' }, h('p', null, h('strong', { text: ':sparkle: ' + t('upd.new', { v: watch.found.version }) })),
      h('div', { class: 'row' }, w('upd.install.found', function () { inspect(watch.found.path); }, true))));
    else ui.watch.appendChild(h('p', { class: 'muted', text: t('upd.watch.none') }));
    ui.watch.appendChild(h('div', { class: 'row' }, w('upd.watch.change', pickWatch), w('upd.watch.stop', stopWatch)));
  }

  N.ui = N.ui || {};
  N.ui.updateCard = function () {
    var result = h('div', { class: 'upd-result' }), planBox = h('div', { class: 'upd-planbox' }), wbox = h('div', { class: 'upd-watch' });
    var card = h('section', { class: 'card upd', id: 'update', attrs: { 'aria-labelledby': 'update-h' } },
      h('header', { class: 'card__head' }, h('h2', { id: 'update-h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':refresh: '), h('span', { data: { i18n: 'upd.title' }, text: t('upd.title') })),
        h('p', { class: 'muted', data: { i18n: 'upd.sub' }, text: t('upd.sub') })),
      h('p', null, h('span', { data: { i18n: 'upd.current' }, text: t('upd.current') }), ' ', h('bdi', { dir: 'ltr', class: 'num', text: N.version })),
      h('p', { class: 'muted', data: { i18n: 'upd.safe' }, text: t('upd.safe') }),
      h('div', { class: 'row' }, h('button', { class: 'btn btn--primary', type: 'button', id: 'upd-choose', data: { i18n: 'upd.choose' }, text: t('upd.choose'), on: { click: choose } })),
      planBox, result,
      h('h3', { data: { i18n: 'upd.watch.title' }, text: t('upd.watch.title') }), h('p', { class: 'muted', data: { i18n: 'upd.watch.desc' }, text: t('upd.watch.desc') }), wbox);
    ui = { card: card, result: result, plan: planBox, watch: wbox };
    paint();
    if (N.bridge.up()) { N.bridge.call('update.status').then(function (s) { if (fresh(s)) { status = s; paint(); } }, function () {}); scan(); }
    return card;
  };

  /* the bridge: progress events, and coming up (scan then) */
  N.bridge.on('update', function (s) { status = s; if (s.state === 'done' || s.state === 'failed') busy = false; if (s.state === 'done') plan = null; paint(); });   /* the finished update's plan is spent */
  N.bridge.on('hello', function (d) { if (d && fresh(d.update)) status = d.update; if (ui) { paint(); scan(); } });
  N.ui.picker.on(function (last) {   /* what the picker chose, whoever chose it (a person or an MCP tool) */
    if (last.outcome !== 'chosen' || !ui) return;
    if (last.purpose === 'update-package') inspect(last.path);
    else if (last.purpose === 'updates-folder') { watch.checked = 0; scan(); }
  });
  N.i18n.onChange(function () { paint(); });
  window.addEventListener('focus', function () { if (ui) maybeScan(); });
  document.addEventListener('visibilitychange', function () { if (ui && document.visibilityState === 'visible') maybeScan(); });
})(window.NJQA);
