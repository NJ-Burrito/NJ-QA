/* Settings › «الميزانية / Budget»: the per-ticket token limit, in millions. One number: the run warns at 75% of it and stops at it
   (docs/BUDGET-CONTRACT.md). Read with bridge budget.get, saved with budget.set_limit (the same function as the MCP tool set_budget).
   Classes are the shared ones (card, pref, field, input, btn): no new styling. */
(function (N) {
  'use strict';
  var h = N.dom.h, t = function (k, p) { return N.t(k, p); };
  var DEFAULT_M = 4;
  var ui = null, view = null;

  function fig(k) {   /* thousands -> «4.0M» / «4 مليون», like the guard texts */
    var T = N.notifyTypes || window.NJQA_NOTIFY_TYPES;
    if (N.i18n.lang === 'ar' && T && T.tokensAr) return T.tokensAr(k);
    return k >= 1000 ? (Math.round(k / 100) / 10).toFixed(1) + 'M' : k + 'k';
  }
  function eff() { return (view && view.default) || { warn_k: 3000, stop_k: 4000, source: 'built-in' }; }
  function valid(m) { return isFinite(m) && m >= 0.5 && m <= 20 && Math.round(m * 2) === m * 2; }

  function paint() {
    if (!ui) return;
    var e = eff();
    if (document.activeElement !== ui.input) ui.input.value = String(e.stop_k / 1000);
    ui.now.textContent = t('bud.now', { warn: fig(e.warn_k), stop: fig(e.stop_k) }) + ' ' + t('bud.src.' + (e.source === 'settings' ? 'settings' : 'built-in'));
  }
  function load() { if (N.bridge.up()) N.bridge.call('budget.get').then(function (v) { view = v; paint(); }, function () {}); }
  function save(m) {
    if (!valid(m)) { ui.input.setAttribute('aria-invalid', 'true'); ui.err.textContent = t('bud.bad'); ui.input.focus(); return; }
    ui.input.removeAttribute('aria-invalid'); ui.err.textContent = '';
    if (!N.bridge.up()) { N.toast(t('bud.nobridge'), { kind: 'warn' }); return; }
    N.bridge.call('budget.set_limit', { limit_m: m, by: 'hub' }).then(function (v) { view = v; paint(); N.toast(t('bud.saved', { stop: fig(v.default.stop_k) }), { kind: 'ok' }); },
      function (e) { N.toast(t('bud.fail') + ': ' + N.bridge.errText(e), { kind: 'error' }); });
  }

  N.ui = N.ui || {};
  N.ui.budgetCard = function () {
    var input = h('input', { class: 'input num', type: 'number', id: 'budget-limit', attrs: { min: '0.5', max: '20', step: '0.5', inputmode: 'decimal', dir: 'ltr', 'aria-describedby': 'budget-hint budget-err' }, value: String(DEFAULT_M) });
    var err = h('p', { class: 'field__err', id: 'budget-err', role: 'alert' });
    var now = h('p', { class: 'muted', id: 'budget-now', role: 'status' });
    var saveBtn = h('button', { class: 'btn btn--primary', type: 'button', id: 'budget-save', data: { i18n: 'bud.save' }, text: t('bud.save'), on: { click: function () { save(Number(input.value)); } } });
    var resetBtn = h('button', { class: 'btn', type: 'button', id: 'budget-reset', data: { i18n: 'bud.reset' }, text: t('bud.reset'), on: { click: function () { input.value = String(DEFAULT_M); save(DEFAULT_M); } } });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') save(Number(input.value)); });
    input.addEventListener('input', function () { input.removeAttribute('aria-invalid'); err.textContent = ''; });
    ui = { input: input, err: err, now: now };
    var card = h('section', { class: 'card', id: 'budget', attrs: { 'aria-labelledby': 'budget-h' } },
      h('header', { class: 'card__head' }, h('h2', { id: 'budget-h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':tokens: '), h('span', { data: { i18n: 'bud.title' }, text: t('bud.title') })),
        h('p', { class: 'muted', data: { i18n: 'bud.sub' }, text: t('bud.sub') })),
      h('div', { class: 'pref' }, h('div', null, h('h3', { data: { i18n: 'bud.label' }, text: t('bud.label') }), h('p', { class: 'muted', data: { i18n: 'bud.desc' }, text: t('bud.desc') })),
        h('div', { class: 'field' }, h('label', { class: 'sr', for: 'budget-limit', htmlFor: 'budget-limit', data: { i18n: 'bud.label' }, text: t('bud.label') }), input,
          h('p', { class: 'muted', id: 'budget-hint', data: { i18n: 'bud.hint' }, text: t('bud.hint') }), err,
          h('div', { class: 'row' }, saveBtn, resetBtn))),
      now);
    paint(); load();
    return card;
  };
  N.bridge.on('file', function (e) { if (ui && e && e.rel === 'settings.local.json' && e.by !== 'hub') load(); });
  N.bridge.on('hello', function () { if (ui) load(); });
  N.i18n.onChange(function () { if (ui) { ui.err.textContent = ''; paint(); } });
})(window.NJQA);
