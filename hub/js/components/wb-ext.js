/* Workbench Extensions (W-P3), Connections (W-P4) and About (W7). Everything comes from the bridge (mcp/lib/wb-ext.mjs): skills, plugins and agents from the
   user's ~/.claude, MCP servers with their live status read from the Claude Agent SDK (connected / failed / needs-auth / pending / disabled).
   A removal asks first; a skill folder goes to the Recycle Bin; a change to ~/.claude.json is backed up first (done on the node side).
     N.wbExt.create(extHost, connHost, aboutHost) -> { load(view), redraw() }
   UX rework 2026-11-18: plain words for a person who is not technical; see drawExt and drawConn. */
(function (N) {
  'use strict';
  var h = N.dom.h, t = function (k, p) { return N.t(k, p); };
  var STATUS_OK = { connected: 1, failed: 1, 'needs-auth': 1, pending: 1, disabled: 1, unknown: 1, unread: 1, 'not-added': 1, 'built-in': 1 };
  function statusPill(s) { s = STATUS_OK[s] ? s : 'unknown'; return h('span', { class: 'wb-status wb-status--' + s, data: { status: s } }, t('wb.status.' + s)); }
  function confirmSheet(title, body, onYes) {
    N.ui.sheet(title, function (close) {
      var yes = h('button', { type: 'button', class: 'btn wb-confirm__yes', data: { act: 'confirm' }, on: { click: function () { yes.disabled = true; Promise.resolve(onYes()).then(close, function () { yes.disabled = false; }); } } }, t('wb.ext.yes'));
      var no = h('button', { type: 'button', class: 'btn btn--primary', attrs: { autofocus: true }, data: { act: 'cancel' }, on: { click: close } }, t('wb.ext.no'));
      return h('div', { class: 'tsheet__form wb-confirm' }, h('p', { class: 'read', dir: 'auto' }, body), h('div', { class: 'row' }, no, yes));
    });
  }
  function pick() { return N.ui.picker.open('folder').then(function (l) { return l && l.outcome === 'chosen' ? l.path : null; }, function () { return null; }); }

  /* the add-an-MCP-server form (also used by the Outlook card, with a name filled in) */
  function mcpSheet(preset, done) {
    preset = preset || {};
    N.ui.sheet(t('wb.ext.add.mcp'), function (close) {
      function field(lbl, ctl) { return h('label', { class: 'wb-form__f' }, h('span', { class: 'field__label' }, lbl), ctl); }
      var name = h('input', { class: 'wb-input wb-mcp__name', type: 'text', value: preset.name || '', attrs: { maxlength: '60', dir: 'ltr', autocomplete: 'off', spellcheck: 'false', autofocus: true } });
      var type = h('select', { class: 'wb-input wb-mcp__type' }, h('option', { value: 'stdio' }, t('wb.mcp.stdio')), h('option', { value: 'http' }, t('wb.mcp.http')));
      var cmd = h('input', { class: 'wb-input wb-mcp__cmd', type: 'text', attrs: { dir: 'ltr', autocomplete: 'off', spellcheck: 'false' } });
      var args = h('textarea', { class: 'wb-input wb-mcp__args', attrs: { rows: '3', dir: 'ltr', spellcheck: 'false' } });
      var env = h('textarea', { class: 'wb-input wb-mcp__env', attrs: { rows: '2', dir: 'ltr', spellcheck: 'false', autocomplete: 'off' } });
      var url = h('input', { class: 'wb-input wb-mcp__url', type: 'text', attrs: { dir: 'ltr', autocomplete: 'off', spellcheck: 'false', placeholder: 'https://' } });
      var hdr = h('input', { class: 'wb-input wb-mcp__hdr', type: 'password', attrs: { dir: 'ltr', autocomplete: 'off', spellcheck: 'false' } });
      var com = h('input', { type: 'checkbox', class: 'wb-mcp__com', checked: true });
      var stdioBox = h('div', { class: 'wb-form__grp' }, field(t('wb.mcp.command'), cmd), field(t('wb.mcp.args'), args), field(t('wb.mcp.env'), env), h('p', { class: 'muted wb-form__note', text: t('wb.mcp.nonpx') }));
      var httpBox = h('div', { class: 'wb-form__grp', hidden: true }, field(t('wb.mcp.url'), url), field(t('wb.mcp.header'), hdr));
      type.addEventListener('change', function () { stdioBox.hidden = type.value !== 'stdio'; httpBox.hidden = type.value !== 'http'; });
      var go = h('button', { type: 'button', class: 'btn btn--primary wb-mcp__go', on: { click: function () {
        var a = { name: name.value.trim(), type: type.value, community: com.checked };
        if (a.type === 'stdio') {
          a.command = cmd.value.trim(); a.args = args.value.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean);
          var e = {}; env.value.split(/\r?\n/).forEach(function (l) { var i = l.indexOf('='); if (i > 0) e[l.slice(0, i).trim()] = l.slice(i + 1); }); a.env = e;
        } else { a.url = url.value.trim(); if (hdr.value) a.headers = { Authorization: /^bearer /i.test(hdr.value) ? hdr.value : 'Bearer ' + hdr.value }; }
        go.disabled = true;
        N.wb.call('wb.ext.mcp.add', a).then(function () { close(); if (done) done(); }, function () { go.disabled = false; });
      } } }, t('wb.mcp.add'));
      return h('div', { class: 'tsheet__form wb-form' }, field(t('wb.mcp.name'), name), field(t('wb.mcp.type'), type), stdioBox, httpBox,
        h('label', { class: 'wb-form__chk' }, com, h('span', { text: t('wb.mcp.community') })), h('div', { class: 'row' }, go));
    });
  }

  function create(extHost, connHost, aboutHost) {
    var ext = null, conn = null, about = null;

    /* ============================================================ add-ons */
    /* Plain words (2026-11-18): the page lists what is on the machine by what it does («خدمات متصلة», «مهارات», «حزم», «مساعدون»), one line on each kind,
       empty kinds are left out. Adding, removing and the developer's details (the command line, a link) sit under «:settings: متقدم» (N.wb.adv, kept per browser).
       There is no on/off here because the bridge has none for these (only add / remove); the real switch is on the «الخدمات المتصلة» page. */
    function removeBtn(label, onClick, disabledWhy) {
      return h('button', { type: 'button', class: 'btn wb-ext__rm', disabled: !!disabledWhy, attrs: { title: disabledWhy || label, 'aria-label': t('wb.ext.remove') + ': ' + label }, on: { click: onClick } }, t('wb.ext.remove'));
    }
    function reload() { return load('ext', false); }
    function addBtn(cls, key, op) { return h('button', { type: 'button', class: 'btn ' + cls, on: { click: function () { pick().then(function (p) { if (p) N.wb.call(op, { path: p }).then(reload).catch(function () {}); }); } } }, t(key)); }
    function drawExt() {
      N.dom.clear(extHost);
      extHost.setAttribute('data-adv', N.wb.adv() ? '1' : '0');
      var refresh = h('button', { type: 'button', class: 'btn wb-ext__refresh', on: { click: function () { load('ext', true); } } }, t('wb.ext.refresh'));
      extHost.appendChild(h('header', { class: 'wb-view__head' }, h('div', null, h('h2', { class: 'wb-view__title', text: t('wbx.title') }), h('p', { class: 'wb-view__sub', text: t('wbx.sub') })), refresh));
      if (!ext) return;
      if (ext.status_error) extHost.appendChild(h('p', { class: 'wb-note wb-note--warn', text: ':warn: ' + t('wb.ext.statuserr', { msg: ext.status_error }) }));
      function group(key, rows) {
        if (rows.length) extHost.appendChild(h('section', { class: 'wb-card wb-sec', data: { kind: key } }, h('h3', { class: 'wb-sec__title', text: t('wbx.' + key) + ' · ' + rows.length }), h('p', { class: 'wb-sec__what', text: t('wbx.' + key + '.what') }), h('ul', { class: 'wb-list' }, rows)));
      }
      function main(name, nameDir) { return h('div', { class: 'wb-list__main' }, h('strong', { class: 'wb-list__name', dir: nameDir || 'auto', text: name }), [].slice.call(arguments, 2)); }
      if (!(ext.skills.length + ext.plugins.length + ext.agents.length + ext.mcp.length)) extHost.appendChild(h('p', { class: 'wb-note', text: t('wbx.none') }));
      group('mcp', ext.mcp.map(function (m) {
        var where = m.url || [m.command].concat(m.args || []).join(' ');
        return h('li', { class: 'wb-list__i wb-mcp', data: { id: m.name, status: m.status } }, main(m.name, 'ltr', statusPill(m.status), m.community ? h('span', { class: 'wb-badge wb-badge--warn', text: t('wb.ext.community') }) : null,
          where ? h('code', { class: 'wb-list__desc wb-ext__dev', dir: 'ltr', text: where }) : null, m.error ? h('span', { class: 'wb-note wb-note--warn', text: m.error }) : null),
          m.external ? null : removeBtn(m.name, function () { confirmSheet(m.name, t('wb.ext.confirm.mcp', { name: m.name }), function () { return N.wb.call('wb.ext.mcp.remove', { name: m.name }).then(reload); }); }));
      }));
      group('skills', ext.skills.map(function (k) {
        return h('li', { class: 'wb-list__i', data: { id: k.id } }, main(k.name || k.id, 'auto', h('span', { class: 'wb-list__desc', dir: 'auto', text: k.description || '' }), k.link ? h('span', { class: 'wb-badge wb-ext__dev', text: t('wb.ext.link') }) : null),
          removeBtn(k.id, function () { confirmSheet(k.id, t('wb.ext.confirm.skill', { name: k.id }), function () { return N.wb.call('wb.ext.skill.remove', { name: k.id }).then(reload); }); }, k.link ? t('wb.ext.link') : ''));
      }));
      group('plugins', ext.plugins.map(function (p) {
        return h('li', { class: 'wb-list__i', data: { id: p.id } }, main(p.id, 'auto', p.version ? h('span', { class: 'num wb-ext__dev', text: p.version }) : null, p.source === 'local' ? h('span', { class: 'wb-badge', text: t('wb.ext.local') }) : null),
          p.source === 'local' ? removeBtn(p.id, function () { confirmSheet(p.id, t('wb.ext.confirm.plugin', { name: p.id }), function () { return N.wb.call('wb.ext.plugin.remove', { path: p.path }).then(reload); }); }) : null);
      }));
      group('agents', ext.agents.map(function (a) { return h('li', { class: 'wb-list__i', data: { id: a.id } }, main(a.name || a.id, 'auto', h('span', { class: 'wb-list__desc', dir: 'auto', text: a.description || '' }))); }));
      var adv = h('details', { class: 'wb-adv wb-ext__adv', open: N.wb.adv(), on: { toggle: function () { N.wb.adv(adv.open); extHost.setAttribute('data-adv', adv.open ? '1' : '0'); } } },
        h('summary', { class: 'wb-advsum' }, t('wbx.adv')), h('p', { class: 'wb-adv__note', text: t('wbx.adv.note') }),
        h('div', { class: 'wb-adv__acts' }, h('button', { type: 'button', class: 'btn wb-ext__add-mcp', on: { click: function () { mcpSheet(null, reload); } } }, t('wb.ext.add.mcp')),
          addBtn('wb-ext__add-skill', 'wb.ext.add.skill', 'wb.ext.skill.add'), addBtn('wb-ext__add-plugin', 'wb.ext.add.plugin', 'wb.ext.plugin.add')));
      extHost.appendChild(adv);
    }

    /* ============================================================ connections: one card per service, with a real on/off switch (on = wb.conn.add, off = wb.conn.remove after a confirm) */
    function sw(id, on, label, cls, onChange) {
      var box = h('input', { type: 'checkbox', id: id, class: 'switch__box', role: 'switch', checked: !!on, attrs: { 'aria-label': label }, on: { change: function () { onChange(box); } } });
      return h('label', { class: 'switch wb-conn__sw ' + cls, htmlFor: id }, box, h('span', { class: 'switch__track', attrs: { 'aria-hidden': 'true' } }, h('span', { class: 'switch__thumb' })));
    }
    function drawConn() {
      N.dom.clear(connHost);
      var refresh = h('button', { type: 'button', class: 'btn wb-conn__refresh', on: { click: function () { load('conn', true); } } }, t('wb.ext.refresh'));
      connHost.appendChild(h('header', { class: 'wb-view__head' }, h('div', null, h('h2', { class: 'wb-view__title', text: t('wbx.conn.title') }), h('p', { class: 'wb-view__sub', text: t('wbx.conn.sub') })), refresh));
      if (!conn) return;
      if (conn.status_error) connHost.appendChild(h('p', { class: 'wb-note wb-note--warn', text: ':warn: ' + t('wb.ext.statuserr', { msg: conn.status_error }) }));
      var grid = h('div', { class: 'wb-conn-grid' });
      conn.connections.forEach(function (c) {
        var lang = N.i18n.lang, name = lang === 'ar' ? c.ar : c.en, desc = lang === 'ar' ? c.desc_ar : c.desc_en;
        var why = h('p', { class: 'wb-conn__why wb-note', hidden: true, text: t('wb.conn.signin.why', { server: c.server || name }) });
        var acts = h('div', { class: 'wb-conn__acts' }), more = h('details', { class: 'wb-adv wb-conn__more' }, h('summary', { class: 'wb-advsum' }, t('wbx.conn.more')));
        var token = null, toggle = null, off = c.state === 'not-added';
        if (off && c.addable && c.token_hint) { token = h('input', { class: 'wb-input wb-conn__token', type: 'password', attrs: { 'aria-label': t('wb.conn.token'), placeholder: t('wb.conn.token'), autocomplete: 'off', dir: 'ltr' } }); more.appendChild(token); }
        if (c.addable && c.state !== 'built-in') toggle = sw('wb-conn-sw-' + c.id, !off, t('wbx.conn.switch', { name: name }), off ? 'wb-conn__add' : 'wb-conn__rm', function (box) {
          if (off) { box.disabled = true; N.wb.call('wb.conn.add', { id: c.id, token: token && token.value ? token.value : undefined }).then(function () { return load('conn', true); }).catch(function () { box.disabled = false; box.checked = false; }); return; }
          box.checked = true;   /* the switch snaps back until the person confirms */
          confirmSheet(name, t('wb.ext.confirm.mcp', { name: c.server }), function () { return N.wb.call('wb.conn.remove', { id: c.id }).then(function () { return load('conn', true); }); });
        });
        if (c.state === 'needs-auth') acts.appendChild(h('button', { type: 'button', class: 'btn btn--primary wb-conn__signin', attrs: { 'aria-expanded': 'false' }, on: { click: function (e) { why.hidden = !why.hidden; e.currentTarget.setAttribute('aria-expanded', why.hidden ? 'false' : 'true'); } } }, t('wb.conn.signin')));
        if (off && !c.addable && c.id === 'outlook') more.appendChild(h('button', { type: 'button', class: 'btn wb-conn__other', on: { click: function () { mcpSheet({ name: 'outlook' }, function () { load('conn', true); }); } } }, t('wb.conn.addother')));
        more.appendChild(h('p', { class: 'wb-conn__meta', dir: 'auto', text: (c.publisher ? t('wb.conn.publisher') + ': ' + c.publisher + ' · ' : '') + t('wb.conn.licence') + ': ' + c.licence }));
        grid.appendChild(h('article', { class: 'wb-card wb-conn', data: { id: c.id, state: c.state, kind: c.kind } },
          h('header', { class: 'wb-conn__head' }, h('span', { class: 'wb-conn__ic', attrs: { 'aria-hidden': 'true' }, text: c.icon }), h('h3', { class: 'wb-conn__name', dir: 'auto', text: name }), toggle),
          h('p', { class: 'wb-conn__desc', dir: 'auto', text: desc }),
          h('p', { class: 'wb-conn__state' }, statusPill(c.state), c.state === 'built-in' ? h('span', { text: ' · ' + t('wb.conn.folders', { n: c.count }) }) : null,
            h('span', { class: 'wb-badge' + (c.kind === 'community' ? ' wb-badge--warn' : ''), text: c.kind === 'community' ? t('wb.conn.communityk') : c.kind === 'official' ? t('wb.conn.official') : t('wb.conn.builtin') })),
          c.error ? h('p', { class: 'wb-note wb-note--warn', text: t('wb.conn.failed', { msg: c.error }) }) : null,
          acts.firstChild ? acts : null, why, more));
      });
      connHost.appendChild(grid);
    }

    /* ============================================================ about */
    function drawAbout() {
      N.dom.clear(aboutHost);
      aboutHost.appendChild(h('header', { class: 'wb-view__head' }, h('div', null, h('h2', { class: 'wb-view__title', text: t('wb.about.title') + ' · ' + t('wb.sub') }), h('p', { class: 'muted', text: t('wb.about.sub') }))));
      if (!about) return;
      about.parts.forEach(function (p) {
        aboutHost.appendChild(h('article', { class: 'wb-card wb-about', data: { id: p.id } },
          h('h3', { class: 'wb-about__name', dir: 'auto', text: p.name }),
          h('dl', { class: 'wb-about__dl' }, h('dt', { text: t('wb.about.owner') }), h('dd', { dir: 'auto', text: p.owner }), p.version ? h('dt', { text: t('wb.about.version') }) : null, p.version ? h('dd', { class: 'num', dir: 'ltr', text: p.version }) : null, h('dt', { text: t('wb.about.licence') }), h('dd', { dir: 'auto', text: p.licence_name })),
          h('details', { class: 'wb-about__lic' }, h('summary', { text: t('wb.about.text') }), h('pre', { class: 'wb-about__txt', dir: 'ltr', text: p.licence }))));
      });
    }

    function load(view, refresh) {
      if (view === 'ext') return N.bridge.call('wb.ext.list', { refresh: !!refresh }).then(function (r) { ext = r; drawExt(); }, function (e) { N.wb.fail(e); });
      if (view === 'conn') return N.bridge.call('wb.conn.list', { refresh: !!refresh }).then(function (r) { conn = r; drawConn(); }, function (e) { N.wb.fail(e); });
      if (view === 'about') return N.bridge.call('wb.about').then(function (r) { about = r; drawAbout(); }, function (e) { N.wb.fail(e); });
      return Promise.resolve();
    }
    drawExt(); drawConn(); drawAbout();
    return { load: load, redraw: function () { drawExt(); drawConn(); drawAbout(); } };
  }

  N.wbExt = { create: create };
})(window.NJQA);
