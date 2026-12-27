/* Settings › Credentials › «البريد الوارد / Email inbox»: which mail program NJ-QA reads Jira's emails from, and whose emails they are.
   Kept in DATA/settings.local.json «inbox» (settings.get / settings.set, the same functions as the MCP tools). Saving looks at the inbox once. */
(function (N) {
  'use strict';
  var h = N.dom.h, t = N.t, ui = null;
  function load() { if (N.bridge.up()) N.bridge.call('settings.get').then(function (s) { var b = s.inbox || {}; ui.source.value = b.source; ui.jira_sender.value = b.jira_sender; ui.me.value = b.me; }, function () {}); }
  function save() {
    if (!N.bridge.up()) { N.toast(t('ibx.bridge'), { kind: 'warn' }); return; }
    ui.save.disabled = true; ui.say.textContent = t('ibx.checking');
    N.bridge.call('settings.set', { inbox: { source: ui.source.value, jira_sender: ui.jira_sender.value.trim(), me: ui.me.value.trim() } })
      .then(function () { return N.bridge.call('inbox.scan'); })
      .then(function (r) { ui.say.textContent = t('ibx.saved') + ' ' + (r.ok ? t(r.new ? 'ibx.got' : 'ibx.got0', { n: r.new }) : t('ibx.r.' + r.reason)); },
        function (e) { ui.say.textContent = N.bridge.errText(e) || t('ibx.r.failed'); })
      .then(function () { ui.save.disabled = false; });
  }
  function field(id, el) { el.id = 'inbox-' + id; return h('div', { class: 'field' }, h('label', { class: 'field__label', for: el.id, htmlFor: el.id, data: { i18n: 'ibx.set.' + id }, text: t('ibx.set.' + id) }), el); }
  N.ui = N.ui || {};
  N.ui.inboxCard = function () {
    ui = { source: h('select', { class: 'input' }, ['outlook_classic', 'off'].map(function (v) { return h('option', { value: v, data: { i18n: 'ibx.src.' + v }, text: t('ibx.src.' + v) }); })),
      jira_sender: h('input', { class: 'input', type: 'email', autocomplete: 'off', spellcheck: false, attrs: { dir: 'ltr', placeholder: 'jira@example.com' } }), me: h('input', { class: 'input', type: 'text', attrs: { dir: 'auto' } }),
      save: h('button', { type: 'button', class: 'btn btn--primary', id: 'inbox-save', data: { i18n: 'ibx.set.save' }, text: t('ibx.set.save'), on: { click: save } }), say: h('p', { class: 'muted', role: 'status' }) };
    var el = h('section', { class: 'group inboxset', id: 'inbox-set', attrs: { 'aria-labelledby': 'inbox-set-h' } },
      h('h3', { id: 'inbox-set-h', class: 'group__name' }, ':mail: ', h('span', { data: { i18n: 'ibx.set.title' }, text: t('ibx.set.title') })),
      h('p', { class: 'muted', data: { i18n: 'ibx.set.sub' }, text: t('ibx.set.sub') }),
      h('div', { class: 'fields' }, field('source', ui.source), field('sender', ui.jira_sender), field('me', ui.me)), h('div', { class: 'row' }, ui.save), ui.say);
    load();
    return el;
  };
  N.bridge.on('hello', function () { if (ui) load(); });
})(window.NJQA);
