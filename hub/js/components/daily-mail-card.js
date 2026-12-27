/* Settings › Credentials › «التقارير اليومية / Daily reports» (Nader 2026-12-09): the daily project report mail. One card per project:
   its colour band, Arabic name, theme, greeting, CC, today's draft state, «update now» and «send» (two presses). Kept in
   DATA/reports/daily/mail.json through dailymail.get / dailymail.set / dailymail.run (lib/daily-mail.mjs, the same as the MCP tool daily_mail). */
(function (N) {
  'use strict';
  var h = N.dom.h, t = N.t, ui = null;
  var list = function (s) { return String(s || '').split(/[,;،\s]+/).map(function (x) { return x.trim(); }).filter(Boolean); };
  var hhmm = function (iso) { return iso ? String(iso).slice(11, 16) : ''; };
  function say(r) { ui.say.textContent = r; }
  function fail(e) { say(N.bridge.errText(e)); }
  function state(p) {
    var d = p.today;
    if (!d) return t('dm.st.none');
    return d.sent ? t('dm.st.sent', { s: hhmm(d.sent) }) : t('dm.st.draft', { c: hhmm(d.created), u: hhmm(d.updated) });
  }
  function field(id, label, el) { el.id = id; return h('div', { class: 'field' }, h('label', { class: 'field__label', for: id, htmlFor: id, text: t(label) }), el); }
  function projectCard(p, themes) {
    var th = themes.filter(function (x) { return x.id === p.theme; })[0] || themes[0] || {};
    var key = p.name.replace(/[^A-Za-z0-9_-]/g, '_');
    var f = {
      name_ar: h('input', { class: 'input', type: 'text', value: p.name_ar || '', attrs: { dir: 'rtl' } }),
      theme: h('select', { class: 'input' }, themes.map(function (x) { return h('option', { value: x.id, selected: x.id === p.theme, text: N.i18n.lang === 'ar' ? x.ar : x.id }); })),
      greeting: h('input', { class: 'input', type: 'text', value: p.greeting || '', attrs: { dir: 'rtl', placeholder: 'م. محمد' } }),
      cc: h('input', { class: 'input', type: 'text', autocomplete: 'off', spellcheck: false, value: (p.cc || []).join(', '), attrs: { dir: 'ltr', placeholder: t('dm.ccHint') } }),
      on: h('input', { type: 'checkbox', id: 'dmail-' + p.name.replace(/[^A-Za-z0-9_-]/g, '_') + '-on', checked: p.on !== false })
    };
    var band = h('div', { class: 'dmail__band', style: { background: th.band || '#003c7a', 'border-bottom': '3px solid ' + (th.rule || '#be9a41') } },
      ':doc: ', h('span', { text: p.name_ar || p.name }), h('span', { class: 'dmail__key', text: ' · ' + p.name }));
    f.theme.addEventListener('change', function () { var x = themes.filter(function (y) { return y.id === f.theme.value; })[0]; if (x) { band.style.background = x.band; band.style.borderBottom = '3px solid ' + x.rule; } });
    f.name_ar.addEventListener('input', function () { band.children[0].textContent = f.name_ar.value || p.name; });
    var st = h('p', { class: 'muted', role: 'status', text: t('dm.to') + ' · ' + state(p) });
    var send = h('button', { type: 'button', class: 'btn', id: 'dmail-send-' + key, text: t('dm.send'), disabled: !!(p.today && p.today.sent) });
    var armed = 0;
    function run(doSend) {
      if (!N.bridge.up()) { N.toast(t('dm.bridge'), { kind: 'warn' }); return; }
      st.textContent = t('dm.busy');
      N.bridge.call('dailymail.run', { project: p.name, send: doSend, confirm: doSend })
        .then(function (r) { if (!r.ok) { st.textContent = t('dm.r.' + r.reason); return; } load(); }, function (e) { st.textContent = N.bridge.errText(e); });
    }
    send.addEventListener('click', function () {   // two presses: the mail goes to other people
      if (Date.now() - armed < 5000) { armed = 0; send.textContent = t('dm.send'); run(true); return; }
      armed = Date.now(); send.textContent = t('dm.sendAgain');
      setTimeout(function () { if (armed && Date.now() - armed >= 5000) { armed = 0; send.textContent = t('dm.send'); } }, 5100);
    });
    var refresh = h('button', { type: 'button', class: 'btn', id: 'dmail-refresh-' + key, text: t('dm.refresh'), disabled: !!(p.today && p.today.sent), on: { click: function () { run(false); } } });
    var el = h('div', { class: 'dmail__project', data: { project: p.name } }, band,
      h('div', { class: 'dmail__body' },
        h('label', { class: 'row', for: f.on.id, htmlFor: f.on.id }, f.on, ' ', h('span', { text: t('dm.on') })),
        h('div', { class: 'fields' }, field('dmail-' + key + '-name', 'dm.name', f.name_ar), field('dmail-' + key + '-theme', 'dm.theme', f.theme),
          field('dmail-' + key + '-greeting', 'dm.greeting', f.greeting), field('dmail-' + key + '-cc', 'dm.cc', f.cc)),
        st, h('div', { class: 'row' }, refresh, send)));
    el._patch = function () { return { on: f.on.checked, name_ar: f.name_ar.value.trim(), theme: f.theme.value, greeting: f.greeting.value.trim(), cc: list(f.cc.value) }; };
    return el;
  }
  function render(s) {
    ui.ccAll.value = (s.cc_all || []).join(', ');
    ui.list.textContent = '';
    if (!s.projects.length) { ui.list.appendChild(h('p', { class: 'muted', text: t('dm.none') })); return; }
    s.projects.forEach(function (p) { ui.list.appendChild(projectCard(p, s.themes || [])); });
  }
  function load() { if (N.bridge.up()) N.bridge.call('dailymail.get').then(render, function () {}); }
  function save() {
    if (!N.bridge.up()) { N.toast(t('dm.bridge'), { kind: 'warn' }); return; }
    var projects = {};
    Array.prototype.forEach.call(ui.list.querySelectorAll('.dmail__project'), function (el) { projects[el.getAttribute('data-project')] = el._patch(); });
    ui.save.disabled = true;
    N.bridge.call('dailymail.set', { cc_all: list(ui.ccAll.value), projects: projects }).then(function (s) { render(s); say(t('dm.saved')); }, fail).then(function () { ui.save.disabled = false; });
  }
  N.ui = N.ui || {};
  N.ui.dailyMailCard = function () {
    ui = { ccAll: h('input', { class: 'input', type: 'text', id: 'dmail-ccall', autocomplete: 'off', spellcheck: false, attrs: { dir: 'ltr', placeholder: t('dm.ccHint') } }), list: h('div', { class: 'dmail__list' }),
      save: h('button', { type: 'button', class: 'btn btn--primary', id: 'dmail-save', text: t('dm.save'), on: { click: save } }), say: h('p', { class: 'muted', role: 'status' }) };
    var el = h('section', { class: 'group dmailset', id: 'dmail-set', attrs: { 'aria-labelledby': 'dmail-set-h' } },
      h('h3', { id: 'dmail-set-h', class: 'group__name' }, ':mail: ', h('span', { data: { i18n: 'dm.title' }, text: t('dm.title') })),
      h('p', { class: 'muted', data: { i18n: 'dm.sub' }, text: t('dm.sub') }),
      h('div', { class: 'fields' }, h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'dmail-ccall', htmlFor: 'dmail-ccall', data: { i18n: 'dm.ccAll' }, text: t('dm.ccAll') }), ui.ccAll)),
      ui.list, h('div', { class: 'row' }, ui.save), ui.say);
    load();
    return el;
  };
  N.bridge.on('hello', function () { if (ui) load(); });
})(window.NJQA);
