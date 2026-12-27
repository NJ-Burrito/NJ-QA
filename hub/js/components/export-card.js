/* Settings › «تصدير هذه النسخة / Export this version». One button: the in-app folder picker (purpose `export`, never a native dialog) asks where to
   save, every time, starting in the folder chosen last time; the card then says exactly what file it will write and waits for «صدّر الآن»; the
   bridge runs the export as a job (export.start; the same job as the MCP tool export_version and the CLI) and its progress and result come back as
   bridge events from LOCAL/export-status.json — the file export_status reads. The result line: the file path, its size and file count, which
   credential groups travel, the self-check, and «فتح المجلد». The file is the tool's own files only: no history, projects, profile, settings or
   own credentials (tools/export-version.mjs). Layout and classes are the update card's (.upd-*). */
(function (N) {
  'use strict';
  var h = N.dom.h, t = function (k, p) { return N.t(k, p); };
  var ui = null, plan = null, status = null, busy = false;
  var STEPS = ['checking', 'staging', 'guards', 'manifest', 'compressing', 'verifying'];

  var fresh = N.ui.freshJob;
  var pick = N.i18n.pick;
  function errText(e) { return N.bridge.errText(e) || String(e); }
  function mb(n) { return (n / 1048576).toFixed(1) + ' MB'; }

  function choose() {
    if (!N.bridge.up()) { N.toast(t('bridge.down.short'), { kind: 'warn' }); return; }
    N.ui.picker.open('export').catch(function () {});   /* the plan appears when the picker closes (handler below, also for a folder an MCP tool chose) */
  }
  function start() {
    if (!plan || plan.error) return;
    busy = true; status = { state: 'starting', pct: 1 }; paint();
    N.bridge.call('export.start', { dest: plan.dir, confirm: true }).then(function () { busy = false; }, function (e) {
      busy = false; status = { state: 'failed', ok: false, message: errText(e) }; paint();
    });
  }
  function reveal() { N.bridge.call('export.reveal').catch(function (e) { N.toast(errText(e), { kind: 'warn' }); }); }
  var bar = N.ui.progress;

  function paint() {
    if (!ui) return;
    var b = function (key, fn, primary, id) { return h('button', { class: 'btn' + (primary ? ' btn--primary' : ''), type: 'button', id: id || null, disabled: busy, text: t(key), on: { click: fn } }); };
    var running = status && !/^(done|failed|idle)$/.test(status.state || 'idle');
    N.dom.clear(ui.result);
    if (running) {
      var idx = Math.max(0, STEPS.indexOf(status.state));
      ui.result.appendChild(h('div', { class: 'upd-progress exp-progress', role: 'status', attrs: { 'aria-live': 'polite' }, data: { state: status.state } },
        h('p', null, h('strong', { text: t('export.running', { v: status.version || N.version }) })),
        bar(status.pct || 0, t('export.running', { v: status.version || N.version })),
        h('p', { class: 'muted' }, t('export.step.n', { i: idx + 1, n: STEPS.length }) + ' · ' + t('export.step.' + status.state))));
    } else if (status && status.state === 'done' && status.result) {
      var r = status.result, sc = r.self_check || {}, groups = r.credentials || [];
      var kept = groups.filter(function (g) { return g.included; }).map(function (g) { return g.group; }), blank = groups.filter(function (g) { return !g.included; }).map(function (g) { return g.group; });
      ui.result.appendChild(h('div', { class: 'upd-ready upd-done exp-done', role: 'status', data: { state: 'done' } },
        h('p', null, h('strong', { text: ':done: ' + t('export.done') })),
        h('p', null, h('bdi', { dir: 'ltr', class: 'path exp-path', text: r.path })),
        h('p', { class: 'muted num' }, t('export.counts', { size: mb(r.size), files: r.files }) + (r.renamed_to_keep_existing ? ' · ' + t('export.renamed') : '')),
        h('p', { class: 'muted' }, t('export.creds') + ' ', h('bdi', { dir: 'ltr', class: 'path', text: kept.join(', ') }), ' · ' + t('export.creds.blank') + ' ', h('bdi', { dir: 'ltr', class: 'path', text: blank.join(', ') })),
        sc.archive_ok ? h('p', { class: 'muted', text: ':search: ' + t('export.check.ok', { files: sc.files }) }) : null,
        h('div', { class: 'row' }, h('button', { class: 'btn exp-open', type: 'button', text: t('export.open'), on: { click: reveal } }))));
    } else if (status && status.state === 'failed') {
      ui.result.appendChild(h('div', { class: 'upd-ready upd-failed', role: 'alert', data: { state: 'failed' } }, h('p', null, h('strong', { text: ':not-fixed: ' + (pick(status.message) || t('export.failed')) }))));
    }
    paintShare();
    N.dom.clear(ui.plan);
    if (plan && !running && !(status && status.state === 'done')) {
      if (plan.error) ui.plan.appendChild(h('div', { class: 'upd-ready upd-bad', role: 'alert' }, h('p', null, h('strong', { text: ':warn: ' + plan.error }))));
      else ui.plan.appendChild(h('div', { class: 'upd-ready upd-plan exp-plan', role: 'status' },
        h('p', null, h('strong', { text: t('export.ready') })),
        h('p', { class: 'muted' }, t('export.willsave') + ' ', h('bdi', { dir: 'ltr', class: 'path exp-file', text: plan.file || plan.dir })),
        plan.renamed_to_keep_existing ? h('p', { class: 'muted', text: t('export.renamed') }) : null,
        h('div', { class: 'row' }, b('export.go', start, true, 'export-go'), b('export.choose.other', choose))));
    }
  }

  /* The share box: this version's release notes from i18n/share-notes.js in the layout's language, read-only, with a Copy button. No AI, no network. */
  function paintShare() {
    N.dom.clear(ui.share);
    var all = N.shareNotes || [], e = all.filter(function (x) { return x.v === N.version; })[0] || all[0];
    if (!e) return;
    var ar = N.i18n.lang === 'ar', text = ar ? e.ar : e.en;
    var ta = h('textarea', { class: 'exp-share__text', readonly: true, dir: ar ? 'rtl' : 'ltr', rows: String(Math.min(22, text.split('\n').length + 1)), attrs: { 'aria-label': t('export.share.title', { v: e.v }), lang: ar ? 'ar' : 'en' } });
    ta.value = text;
    var copy = h('button', { class: 'btn btn--primary exp-share__copy', type: 'button', text: t('export.share.copy'), on: { click: function () {
      var b = this; N.dom.copyText(text).then(function (ok) { N.dom.copied(b, ok); if (!ok) { N.toast(t('export.share.copyfail'), { kind: 'warn' }); ta.select(); } });
    } } });
    ui.share.appendChild(h('div', { class: 'upd-ready exp-share', data: { v: e.v } },
      h('p', null, h('strong', { text: t('export.share.title', { v: e.v }) })), ta, h('div', { class: 'row' }, copy)));
  }

  N.ui = N.ui || {};
  N.ui.exportCard = function () {
    var result = h('div', { class: 'upd-result' }), planBox = h('div', { class: 'upd-planbox' }), share = h('div', { class: 'exp-sharebox' });
    var go = h('button', { class: 'btn btn--primary', type: 'button', id: 'export-choose', data: { i18n: 'export.choose' }, text: t('export.choose'), on: { click: choose } });
    var card = h('section', { class: 'card upd exp', id: 'export', attrs: { 'aria-labelledby': 'export-h' } },
      h('header', { class: 'card__head' }, h('h2', { id: 'export-h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':package: '), h('span', { data: { i18n: 'export.title' }, text: t('export.title') })),
        h('p', { class: 'muted', data: { i18n: 'export.sub' }, text: t('export.sub') })),
      h('p', { class: 'muted', data: { i18n: 'export.safe' }, text: t('export.safe') }),
      h('div', { class: 'row' }, go),   /* what the package holds, then the action that ends the group (L41, as Update NJ-QA, 2026-12-10) */
      planBox, result, share);
    ui = { card: card, result: result, plan: planBox, share: share };
    paint();
    if (N.bridge.up()) N.bridge.call('export.status').then(function (s) { if (fresh(s)) { status = s; paint(); } }, function () {});
    return card;
  };

  N.bridge.on('export', function (s) { status = s; if (s.state === 'done' || s.state === 'failed') busy = false; if (s.state === 'done') plan = null; paint(); });
  N.bridge.on('hello', function (d) { if (d && fresh(d.export)) status = d.export; if (ui) paint(); });
  N.ui.picker.on(function (last) {   /* what the picker chose, whoever chose it (a person or an MCP tool) */
    if (last.outcome !== 'chosen' || last.purpose !== 'export' || !ui) return;
    status = null; plan = Object.assign({ error: null, dir: last.path }, last.result || {}); paint();
  });
  N.i18n.onChange(function () { paint(); });
})(window.NJQA);
