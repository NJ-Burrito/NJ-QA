/* Settings tab: health, credentials, preferences (language, theme, notifications), paths, about.
   Order is fixed and never changes with the data (ui-spec 1). Labels use data-i18n so a language switch re-labels in place
   (scroll, open folds and half-typed credentials survive). Credentials never go into localStorage, the journal, live files or exports. */
(function (N) {
  'use strict';
  var ST = N.settingsS || (N.settingsS = {});

  var h = N.dom.h;
  var ic = N.dom.icon;

  /* ---- credential fields: same order and groups as mcp/lib/creds-schema.json (hub/test/core.mjs compares them).
     Each group holds an ordered list of accounts (schema v2, mcp/lib/creds-model.js). ---- */
  ST.GROUPS = [
    ['sanad', ['nationalId', 'password!', 'pin!', 'email', 'phone']],
    ['backoffice', ['user', 'password!']],
    ['walkin', ['applicantType', 'applicantNationalId', 'foundationDate', 'agentType', 'agentNationalId', 'residentStatus', 'birthDate', 'civilNo', 'email', 'mobile']],
    ['portal', ['establishmentNo', 'delegateNo', 'password!']],
    ['payment', ['user', 'password!']],
    ['licences', ['file']],
    ['flowable', ['url', 'user', 'password!']],
    ['site', ['url', 'user', 'password!']],   // any project's own address and login (generic presets; Nader 2026-11-18: per project)
    ['api', ['baseUrl', 'token!']],
    ['jira', ['baseUrl', 'user', 'token!']],
    ['azure', ['org', 'user', 'pat!']],
    ['email', ['address', 'password!']],
    ['mattermost', ['webhookUrl!', 'channel']]   // owner 2026-12-01: NJ-QA can message people through his incoming webhook
  ];
  var OWN = { jira: 1, azure: 1, email: 1, mattermost: 1 };   // each user enters their own
  var PLACEHOLDER = { 'licences.file': 'reference/test-data/licences.json', 'jira.baseUrl': 'https://<your-site>.atlassian.net', 'azure.org': 'https://dev.azure.com/<org>', 'mattermost.webhookUrl': 'https://<server>/hooks/<id>', 'mattermost.channel': '@user' };
  var FIELDS = [];
  ST.KEYS = {};
  ST.GROUPS.forEach(function (g) { ST.KEYS[g[0]] = []; g[1].forEach(function (k) { var secret = /!$/.test(k); k = k.replace('!', ''); ST.KEYS[g[0]].push(k); FIELDS.push({ id: g[0] + '.' + k, group: g[0], key: k, secret: secret }); }); });
  var M = N.credsModel;   // mcp/lib/creds-model.js: the same v2 rules as the MCP, the CLI, creds.py and the engine

  /* defaults/local: the files as read; def/saved: normalised; work: what the cards show (edits, order, removals) until Save.
     Values live in memory only: never localStorage, the journal, live files or exports. */
  ST.cred = { defaultsRaw: null, defaultsState: 'idle', localRaw: null, localState: 'idle', def: {}, saved: {}, mainSaved: {}, work: {}, ui: Object.create(null), groupUi: Object.create(null), seq: 0,
    project: N.ls.get('njqa:cred-project', M.MAIN), shown: null, projUi: null };

  /* The defaults file is a classic script (JSON cannot be loaded from file://): window.__NJQA_CREDS_DEFAULTS({v:2,groups:{...}}). */
  window.__NJQA_CREDS_DEFAULTS = function (o) { ST.cred.defaultsRaw = o || {}; ST.cred.defaultsState = 'ok'; };
  function loadDefaults() {
    if (ST.cred.defaultsState !== 'idle') return Promise.resolve();
    ST.cred.defaultsState = 'loading';
    return new Promise(function (res) {
      var s = document.createElement('script');
      s.src = '../defaults/credentials/defaults.js';
      s.onload = function () { if (ST.cred.defaultsState === 'loading') ST.cred.defaultsState = 'missing'; s.remove(); res(); };
      s.onerror = function () { ST.cred.defaultsState = 'missing'; s.remove(); res(); };
      document.head.appendChild(s);
    });
  }
  function loadLocal() {
    if (!N.fsa.connected()) return Promise.resolve();
    return N.fsa.readJSON('credentials/local.json').then(function (o) { ST.cred.localRaw = o || {}; ST.cred.localState = 'ok'; }, function () { ST.cred.localState = 'error'; });
  }
  function copyAcc(a) { var f = {}; for (var k in a.fields) f[k] = a.fields[k]; return { id: a.id, title: a.title, fields: f, enabled: a.enabled, source: a.source, base: a.base }; }
  function sig(list) { return JSON.stringify((list || []).map(function (a) { var v = []; for (var k in a.fields) v.push(String(a.fields[k]).trim()); return [a.id, a.title.trim(), a.enabled, v]; })); }
  function isDirty(g) { return sig(ST.cred.work[g]) !== sig(ST.cred.saved[g]); }
  /* Re-read both layers; a group with unsaved edits keeps them (half-typed values survive a reload of the files).
     only = a group id: just that group's working copy is replaced (the other groups' cards stay bound to theirs). */
  /* The credentials project on screen (DEMO = the shipped defaults; others live in local.json `projects`). A removed one falls back to DEMO. */
  function projectNow() { var list = M.projects(ST.cred.localRaw || {}); return M.pickProject(list, ST.cred.project) || list[0]; }
  function rebuild(only) {
    var prev = ST.cred.saved, pid = projectNow().id, switched = ST.cred.shown !== pid;
    var pf = M.projectFiles(ST.cred.defaultsRaw || {}, ST.cred.localRaw || {}, pid);
    ST.cred.def = M.normalize(pf.defaults, ST.KEYS, true);
    var next = M.mergeAll(ST.cred.def, M.normalize(pf.local, ST.KEYS, false), ST.KEYS);
    ST.GROUPS.forEach(function (g) {
      var id = g[0];
      if (switched || (only ? id === only : !ST.cred.work[id] || sig(ST.cred.work[id]) === sig(prev[id]))) ST.cred.work[id] = next[id].map(copyAcc);
    });
    ST.cred.saved = next; ST.cred.shown = pid;
    /* health and N.creds.effective always speak for DEMO, whatever project is on screen */
    ST.cred.mainSaved = pid === M.MAIN ? next : M.mergeAll(M.normalize(ST.cred.defaultsRaw || {}, ST.KEYS, true), M.normalize(ST.cred.localRaw || {}, ST.KEYS, false), ST.KEYS);
  }
  function savedPrimary(g) { return M.primary(ST.cred.mainSaved[g] || []); }
  function effective(id) { var i = id.indexOf('.'), p = savedPrimary(id.slice(0, i)); return p ? p.fields[id.slice(i + 1)] || '' : ''; }
  N.creds = {
    fields: FIELDS.map(function (f) { return { id: f.id, group: f.group, key: f.key, secret: f.secret }; }), effective: effective,
    /* titles and order only, never a value */
    accounts: function (g) { var w = ST.cred.work[g] || []; return w.map(function (a, i) { return { n: i + 1, id: a.id, title: a.title, placeholder: !a.title.trim(), enabled: a.enabled, source: a.source, primary: a === M.primary(w) }; }); },
    state: function () { return { defaults: ST.cred.defaultsState, local: ST.cred.localState }; }
  };

  function validate(f, v) {
    if (!v) return '';
    if (f.key === 'baseUrl' || f.key === 'url' || (f.group === 'azure' && f.key === 'org')) return /^https?:\/\/\S+$/i.test(v) ? '' : 'cred.badUrl';
    if (f.key === 'email' || (f.group === 'email' && f.key === 'address')) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'cred.badEmail';
    if (f.key === 'phone') return /^\+?\d[\d\s-]{5,}$/.test(v) ? '' : 'cred.badPhone';
    if (f.key === 'nationalId') return /^\d+$/.test(v) ? '' : 'cred.badId';
    return '';
  }

  /* ---- fold memory ---- */
  function folds() { return N.ls.get('njqa:folds', {}); }
  function setFold(id, open) { var f = folds(); f[id] = open; N.ls.set('njqa:folds', f); }

  /* ---- field and group state ---- */
  function baseOf(a, k) { return a.base ? a.base.fields[k] || '' : ''; }
  function fieldState(a, k, value) {
    var d = baseOf(a, k);
    if (value === d) return value === '' ? 'empty' : 'default';
    return value === '' ? 'empty' : 'edited';
  }
  function badge(el, st, unsaved) {
    el.className = 'chip chip--' + st;
    el.textContent = N.t('cred.' + st) + (unsaved ? ' · ' + N.t('cred.unsaved') : '');
    el.setAttribute('data-i18n', 'cred.' + st);
    el.setAttribute('data-unsaved', unsaved ? '1' : '0');
  }
  function savedValue(g, a, k) { var s = (ST.cred.saved[g] || []).filter(function (x) { return x.id === a.id; })[0]; return s ? s.fields[k] || '' : null; }
  function refreshField(u) {
    var a = u.acc, f = u.f, v = u.input.value, saved = savedValue(f.group, a, f.key), dirty = saved === null ? v !== '' : v !== saved;
    u.input.setAttribute('data-dirty', dirty ? '1' : '0');
    badge(u.badge, fieldState(a, f.key, v), dirty);
    u.reset.hidden = !a.base || v === baseOf(a, f.key);
    var err = validate(f, v.trim());
    u.err.textContent = err ? N.t(err) : ''; u.err.setAttribute('data-i18n', err || ''); u.input.setAttribute('aria-invalid', err ? 'true' : 'false');
  }
  function groupState(g) {
    var w = ST.cred.work[g] || [], states = [];
    w.forEach(function (a) { ST.KEYS[g].forEach(function (k) { states.push(fieldState(a, k, a.fields[k])); }); });
    var defIds = ((ST.cred.def[g] || {}).accounts || []).map(function (d) { return d.id; }).join(','), shape = w.map(function (a) { return a.id; }).join(',');
    var moved = shape !== defIds || w.some(function (a) { return a.title.trim() !== (a.base ? a.base.title : '') || a.enabled !== (a.base ? a.base.enabled : true); });
    if (!states.length || states.every(function (s) { return s === 'empty'; })) return moved ? 'edited' : 'empty';
    return moved || states.some(function (s) { return s === 'edited'; }) ? 'edited' : 'default';
  }
  function refreshGroup(g) {
    var gu = ST.cred.groupUi[g]; if (!gu) return;
    var dirty = isDirty(g), st = groupState(g);
    badge(gu.badge, st, dirty);
    gu.save.disabled = !dirty || !N.fsa.connected();
    gu.hint.hidden = N.fsa.connected();
    gu.el.setAttribute('data-empty', st === 'empty' ? '1' : '0');
    gu.el.setAttribute('data-dirty', dirty ? '1' : '0');
    paintRoles(g);
  }
  function refreshAllCreds() {
    for (var id in ST.cred.ui) refreshField(ST.cred.ui[id]);
    ST.GROUPS.forEach(function (g) { refreshGroup(g[0]); });
  }

  /* ---- one field of one account ---- */
  function buildField(g, a, f) {
    var id = 'cred-' + g + '-' + a.id + '-' + f.key;
    var input = h('input', { id: id, class: 'input', type: f.secret ? 'password' : 'text', autocomplete: f.secret ? 'new-password' : 'off', spellcheck: false,
      attrs: { dir: 'ltr', 'aria-describedby': id + '-e', name: id, placeholder: PLACEHOLDER[f.id] || (OWN[f.group] ? N.t('cred.empty.hint') : '') } });
    input.value = a.fields[f.key] || '';
    var bdg = h('span', { class: 'chip chip--default' });
    var err = h('p', { class: 'field__err', id: id + '-e', role: 'alert' });
    var u = { input: input, badge: bdg, err: err, acc: a, f: f };
    u.reset = h('button', { class: 'link', type: 'button', hidden: true, data: { i18n: 'cred.reset' }, text: N.t('cred.reset'),
      on: { click: function () { input.value = baseOf(a, f.key); a.fields[f.key] = input.value; refreshField(u); refreshGroup(g); input.focus(); } } });
    var ctl = h('div', { class: 'field__ctl', attrs: { dir: 'ltr' } }, input);   // values are Latin: the eye sits on the same side as the text ends
    if (f.secret) {
      var eye = h('button', { class: 'icon-btn eye', type: 'button', attrs: { 'aria-pressed': 'false', 'aria-label': N.t('cred.reveal'), title: N.t('cred.reveal') }, on: { click: function () { N.ui.reveal(input, eye, { showKey: 'cred.reveal', hideKey: 'cred.hide' }); } } }, ic('eye', 20, 'icon-btn__glyph'));
      ctl.appendChild(eye);
      ctl.addEventListener('focusout', function (e) { if (!ctl.contains(e.relatedTarget)) N.ui.mask(input); });
    }
    input.addEventListener('input', function () { a.fields[f.key] = input.value; refreshField(u); refreshGroup(g); });
    ST.cred.ui[g + '|' + a.id + '|' + f.key] = u;
    var row = h('div', { class: 'field', data: { cred: f.id } },
      h('div', { class: 'field__top' }, h('label', { for: id, htmlFor: id, data: { i18n: 'cred.' + f.group + '.' + f.key }, text: N.t('cred.' + f.group + '.' + f.key) }), bdg, u.reset),
      ctl, err);
    refreshField(u);
    return row;
  }

  /* ---- account cards: number, title, role, fields, actions. Fixed order = the user's order; the first enabled one is the primary. ---- */
  function titleText(g, a) { var w = ST.cred.work[g], i = w.indexOf(a); return a.title.trim() || M.placeholder(i, N.i18n.lang); }
  function say(g, key, params) { var gu = ST.cred.groupUi[g]; if (gu) gu.live.textContent = N.t(key, params); }
  function newId() { ST.cred.seq++; return 'u' + Date.now().toString(36) + ST.cred.seq; }
  function emptyAcc(g) { var f = {}; ST.KEYS[g].forEach(function (k) { f[k] = ''; }); return { id: newId(), title: '', fields: f, enabled: true, source: 'own', base: null }; }
  /* the primary/backup chip and the disabled chip follow the order without rebuilding the card */
  function paintRoles(g) {
    var gu = ST.cred.groupUi[g]; if (!gu) return;
    var w = ST.cred.work[g] || [], p = M.primary(w);
    w.forEach(function (a) {
      var c = gu.cards[a.id]; if (!c) return;
      var prim = a === p;
      c.role.className = 'chip ' + (prim ? 'chip--edited' : 'chip--default');
      c.role.textContent = N.t(prim ? 'acc.primary' : 'acc.backup');
      c.off.hidden = a.enabled;
      c.el.setAttribute('data-role', prim ? 'primary' : 'backup');
      c.el.setAttribute('data-enabled', a.enabled ? '1' : '0');
    });
    gu.noPrimary.hidden = !w.length || !!p;
    gu.none.hidden = !!w.length;
    renderRestore(g);
  }
  function renderRestore(g) {
    var gu = ST.cred.groupUi[g], ids = {}, defs = ((ST.cred.def[g] || {}).accounts || []);
    (ST.cred.work[g] || []).forEach(function (a) { ids[a.id] = 1; });
    N.dom.clear(gu.restore);
    defs.forEach(function (d, i) {
      if (ids[d.id]) return;
      var t = d.title || M.placeholder(i, N.i18n.lang);
      gu.restore.appendChild(h('button', { class: 'link', type: 'button', data: { restore: d.id }, text: N.t('acc.restore', { t: t }),
        on: { click: function () { var a = M.merge({ accounts: [d], removed: [] }, null, ST.KEYS[g])[0]; ST.cred.work[g].push(copyAcc(a)); renderAccounts(g, { focus: a.id, part: 'title' }); say(g, 'acc.restored', { t: t }); } } }));
    });
    gu.restore.hidden = !gu.restore.firstChild;
  }
  function move(g, a, by, part) {
    var w = ST.cred.work[g], i = w.indexOf(a), j = i + by;
    if (j < 0 || j >= w.length) return;
    w.splice(i, 1); w.splice(j, 0, a);
    renderAccounts(g, { focus: a.id, part: (j === 0 && by < 0) || (j === w.length - 1 && by > 0) ? (by < 0 ? 'down' : 'up') : part });
    say(g, 'acc.moved', { t: titleText(g, a), n: j + 1 });
  }
  function buildCard(g, a) {
    var w = ST.cred.work[g], i = w.indexOf(a), n = i + 1, title = titleText(g, a);
    var tid = 'cred-' + g + '-' + a.id + '-title';
    var titleIn = h('input', { id: tid, class: 'input', type: 'text', autocomplete: 'off', spellcheck: false, value: a.title,
      attrs: { dir: 'auto', placeholder: M.placeholder(i, N.i18n.lang), name: tid, 'data-part': 'title', 'data-placeholder': a.title.trim() ? '0' : '1' } });
    titleIn.addEventListener('input', function () { a.title = titleIn.value; titleIn.setAttribute('data-placeholder', a.title.trim() ? '0' : '1'); relabel(); refreshGroup(g); });
    var role = h('span', { class: 'chip' }), off = h('span', { class: 'chip chip--empty', hidden: true, text: N.t('acc.disabled') });
    var num = h('span', { class: 'badge num', attrs: { 'aria-label': N.t('acc.order', { n: n }), title: N.t('acc.order', { n: n }) } }, String(n));
    var head = h('div', { class: 'row' }, num, role, off);
    var titleRow = h('div', { class: 'field' }, h('div', { class: 'field__top' }, h('label', { for: tid, htmlFor: tid, text: N.t('acc.title') })), titleIn);
    var fields = h('div', { class: 'fields' }, FIELDS.filter(function (f) { return f.group === g; }).map(function (f) { return buildField(g, a, f); }));
    var lab = function (k) { return N.t(k) + ': ' + title; };
    var up = h('button', { class: 'btn btn--ghost', type: 'button', disabled: i === 0, attrs: { 'aria-label': lab('acc.up'), title: N.t('acc.up'), 'data-part': 'up' }, on: { click: function () { move(g, a, -1, 'up'); } } }, '↑');
    var down = h('button', { class: 'btn btn--ghost', type: 'button', disabled: i === w.length - 1, attrs: { 'aria-label': lab('acc.down'), title: N.t('acc.down'), 'data-part': 'down' }, on: { click: function () { move(g, a, 1, 'down'); } } }, '↓');
    var dup = h('button', { class: 'btn btn--ghost', type: 'button', attrs: { 'aria-label': lab('acc.dup'), 'data-part': 'dup' }, text: N.t('acc.dup'),
      on: { click: function () { var c = copyAcc(a); c.id = newId(); c.title = ''; c.source = 'own'; c.base = null; w.splice(w.indexOf(a) + 1, 0, c); renderAccounts(g, { focus: c.id, part: 'title' }); say(g, 'acc.added', { t: titleText(g, c) }); } } });
    var swId = 'cred-' + g + '-' + a.id + '-on';
    var sw = h('input', { type: 'checkbox', id: swId, class: 'switch__box', role: 'switch', checked: a.enabled, attrs: { 'data-part': 'enabled', 'aria-label': lab('acc.enabled') },
      on: { change: function () { a.enabled = sw.checked; refreshGroup(g); say(g, a.enabled ? 'acc.nowOn' : 'acc.nowOff', { t: titleText(g, a) }); } } });
    var swWrap = h('span', { class: 'row' }, h('label', { class: 'switch', for: swId, htmlFor: swId }, sw, h('span', { class: 'switch__track', attrs: { 'aria-hidden': 'true' } }, h('span', { class: 'switch__thumb' }))),
      h('span', { class: 'field__top' }, h('label', { for: swId, htmlFor: swId, text: N.t('acc.enabled') })));
    var actions = h('div', { class: 'row' });
    var rm = h('button', { class: 'btn btn--ghost', type: 'button', attrs: { 'aria-label': lab('acc.remove'), 'data-part': 'remove' }, text: N.t('acc.remove'), on: { click: function () { confirmRemove(); } } });
    function plain() { N.dom.clear(actions); [up, down, dup, swWrap, rm].forEach(function (x) { actions.appendChild(x); }); }
    function confirmRemove() {
      N.dom.clear(actions);
      var yes = h('button', { class: 'btn', type: 'button', attrs: { 'data-part': 'confirm' }, text: N.t('acc.confirmYes'),
        on: { click: function () {
          var k = w.indexOf(a); w.splice(k, 1);
          var next = w[Math.min(k, w.length - 1)];
          renderAccounts(g, next ? { focus: next.id, part: 'title' } : { add: true });
          say(g, a.base ? 'acc.removedDefault' : 'acc.removed', { t: title });
        } } });
      var no = h('button', { class: 'btn btn--ghost', type: 'button', attrs: { 'data-part': 'cancel' }, text: N.t('acc.cancel'), on: { click: function () { plain(); rm.focus(); } } });
      actions.appendChild(h('span', { attrs: { role: 'alert' }, text: N.t('acc.confirm', { t: title }) }));
      actions.appendChild(yes); actions.appendChild(no);
      actions.addEventListener('keydown', function esc(e) { if (e.key === 'Escape' && actions.contains(no)) { actions.removeEventListener('keydown', esc); plain(); rm.focus(); } });
      yes.focus();
    }
    plain();
    /* a rename re-labels the card and its buttons for screen readers at once */
    function relabel() {
      title = titleText(g, a);
      el.setAttribute('aria-label', N.t('acc.order', { n: n }) + ' · ' + title);
      [[up, 'acc.up'], [down, 'acc.down'], [dup, 'acc.dup'], [rm, 'acc.remove'], [sw, 'acc.enabled']].forEach(function (x) { x[0].setAttribute('aria-label', lab(x[1])); });
    }
    var el = h('section', { class: 'card paths', data: { account: a.id, n: n }, attrs: { 'aria-label': N.t('acc.order', { n: n }) + ' · ' + title, role: 'listitem' } }, head, titleRow, fields, ST.accNote ? ST.accNote(g, a) : null, actions);
    ST.cred.groupUi[g].cards[a.id] = { el: el, role: role, off: off };
    return el;
  }
  /* Rebuilds one group's cards from cred.work (focus goes where the action leaves the user). */
  function renderAccounts(g, opts) {
    var gu = ST.cred.groupUi[g]; if (!gu) return;
    N.ui.mask();
    for (var id in ST.cred.ui) if (id.indexOf(g + '|') === 0) delete ST.cred.ui[id];
    gu.cards = {};
    N.dom.clear(gu.list);
    ST.cred.work[g].forEach(function (a) { gu.list.appendChild(buildCard(g, a)); });
    refreshGroup(g);
    opts = opts || {};
    var target = opts.add ? gu.add : opts.focus && gu.cards[opts.focus] ? gu.cards[opts.focus].el.querySelector('[data-part="' + (opts.part || 'title') + '"]') : null;
    if (target && target.disabled) target = gu.cards[opts.focus].el.querySelector('[data-part="title"]');
    if (target) target.focus();
  }

  function saveGroup(g) {
    var bad = null;
    for (var id in ST.cred.ui) { var u = ST.cred.ui[id]; if (u.f.group !== g) continue; refreshField(u); if (!bad && validate(u.f, u.input.value.trim())) bad = u; }
    if (bad) { bad.input.focus(); return Promise.resolve(false); }
    if (!N.fsa.connected()) { N.toast('cred.needFolder', { kind: 'warn' }); return Promise.resolve(false); }
    return N.fsa.readJSON('credentials/local.json').then(function (o) {
      o = o && typeof o === 'object' ? o : {};
      var pid = projectNow().id;
      var loc = M.normalize(M.projectFiles({}, o, pid).local, ST.KEYS, false);   // a v1 file becomes v2 here, every group kept
      var diff = M.toLocal(ST.cred.work[g], ST.cred.def[g], ST.KEYS[g]);
      /* a project other than DEMO keeps a wired set even when its last account goes (the set is the user's) */
      if (diff) loc[g] = diff; else if (pid !== M.MAIN && loc[g]) loc[g] = { accounts: [], removed: [] }; else delete loc[g];
      var out;
      if (pid === M.MAIN) {
        var all = M.mergeAll(ST.cred.def, loc, ST.KEYS);
        /* keepRest: projects, the free sets (`sets`) and anything else the file holds come along; the hub rebuilds only groups and the v1 mirror */
        out = M.keepRest(o, { v: 2, groups: loc, values: M.mirror(all, M.mergeAll(ST.cred.def, {}, ST.KEYS), ST.KEYS) });
      } else { out = M.withProjectGroups(o, pid, loc); out.v = 2; }
      return N.fsa.writeJSON('credentials/local.json', out).then(function () { ST.cred.localRaw = out; ST.cred.localState = 'ok'; });
    }).then(function () {
      rebuild(g); renderAccounts(g); ST.renderHealth();
      N.toast(N.t('cred.saved', { g: N.t('credg.' + g) }));
      return true;
    }, function (e) { N.toast('err.save', { kind: 'error', params: { why: (e && e.message) || String(e) } }); return false; });
  }

  /* ---- the project bar: DEMO (shipped defaults) and the user's own projects; names only, never a value ---- */
  function anyDirty() { return ST.GROUPS.some(function (g) { return isDirty(g[0]); }); }
  function switchProject(id) {
    if (id === projectNow().id) return;
    if (anyDirty()) { N.toast('credp.unsaved', { kind: 'warn' }); renderProjectBar(); return; }
    ST.cred.project = id; N.ls.set('njqa:cred-project', id);
    rebuild(); renderAllAccounts(); renderProjectBar(); if (ST.setsReload) ST.setsReload();
    N.toast(N.t('credp.switched', { name: projectNow().name }));
  }
  /* add / rename / remove: read the file, change `projects`, write it back (the same arithmetic as MCP credential_projects) */
  function editProjects(fn) {
    if (!N.fsa.connected()) { N.toast('cred.needFolder', { kind: 'warn' }); return Promise.resolve(false); }
    return N.fsa.readJSON('credentials/local.json').then(function (o) {
      o = o && typeof o === 'object' ? o : {};
      var rows = (Array.isArray(o.projects) ? o.projects : []).filter(function (p) { return p && p.id && p.id !== M.MAIN; });
      var out = JSON.parse(JSON.stringify(o)); if (!out.v) out.v = 2;
      out.projects = fn(rows, M.projects(o));
      if (!out.projects.length) delete out.projects;
      /* a removed project takes its free sets with it; the others stay */
      if (out.sets && typeof out.sets === 'object') {
        Object.keys(out.sets).forEach(function (k) { if (k !== M.MAIN && !(out.projects || []).some(function (p) { return p.id === k; })) delete out.sets[k]; });
        if (!Object.keys(out.sets).length) delete out.sets;
      }
      return N.fsa.writeJSON('credentials/local.json', out).then(function () { ST.cred.localRaw = out; ST.cred.localState = 'ok'; });
    }).then(function () { rebuild(); renderAllAccounts(); renderProjectBar(); if (ST.setsReload) ST.setsReload(); return true; },
      function (e) { N.toast('err.save', { kind: 'error', params: { why: (e && e.message) || String(e) } }); return false; });
  }
  function taken(list, name, except) { return list.some(function (p) { return p.id !== except && p.name.toLowerCase() === name.toLowerCase(); }); }
  function addProject() {
    if (anyDirty()) { N.toast('credp.unsaved', { kind: 'warn' }); return; }
    N.ui.askName(N.t('credp.new'), '', function (name) {
      var id = null;
      editProjects(function (rows, list) {
        if (taken(list, name)) { N.toast(N.t('credp.taken', { name: name }), { kind: 'warn' }); return rows; }
        id = M.projectId(rows, name); ST.cred.project = id; N.ls.set('njqa:cred-project', id);
        return rows.concat([{ id: id, name: name, groups: {} }]);
      }).then(function (ok) { if (ok && id) N.toast(N.t('credp.added', { name: name })); });
    });
  }
  function renameProject() {
    var p = projectNow(); if (p.main) return;
    N.ui.askName(N.t('credp.rename'), p.name, function (name) {
      editProjects(function (rows, list) {
        if (taken(list, name, p.id)) { N.toast(N.t('credp.taken', { name: name }), { kind: 'warn' }); return rows; }
        return rows.map(function (r) { if (r.id !== p.id) return r; var c = {}; Object.keys(r).forEach(function (k) { c[k] = r[k]; }); c.name = name; return c; });
      });
    });
  }
  function removeProject() {
    var p = projectNow(); if (p.main) return;
    N.ui.confirmDelete(p.name, N.t('credp.del.body', { name: p.name }), function () {
      ST.cred.project = M.MAIN; N.ls.set('njqa:cred-project', M.MAIN);
      editProjects(function (rows) { return rows.filter(function (r) { return r.id !== p.id; }); }).then(function (ok) { if (ok) N.toast(N.t('credp.removed', { name: p.name })); });
    });
  }
  function renderProjectBar() {
    var box = ST.cred.projUi; if (!box) return;
    N.dom.clear(box);
    var list = M.projects(ST.cred.localRaw || {}), cur = projectNow();
    var sel = h('select', { class: 'input', id: 'cred-project', attrs: { 'aria-describedby': 'cred-project-h' }, on: { change: function () { switchProject(sel.value); } } },
      list.map(function (p) { return h('option', { value: p.id, selected: p.id === cur.id, attrs: { dir: 'auto' } }, (p.main ? ':star: ' : ':folder: ') + p.name); }));
    box.appendChild(h('label', { class: 'field__label', for: 'cred-project', htmlFor: 'cred-project', data: { i18n: 'credp.label' }, text: N.t('credp.label') }));
    box.appendChild(h('div', { class: 'row' }, sel,
      h('button', { class: 'btn', type: 'button', data: { act: 'cred-project-add' }, on: { click: addProject } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':plus: '), N.t('credp.add')),
      cur.main ? null : h('button', { class: 'btn', type: 'button', data: { act: 'cred-project-rename' }, on: { click: renameProject } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':edit: '), N.t('credp.rename')),
      cur.main ? null : h('button', { class: 'btn', type: 'button', data: { act: 'cred-project-remove' }, on: { click: removeProject } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':trash: '), N.t('credp.remove'))));
    box.appendChild(h('p', { class: 'muted', id: 'cred-project-h', text: N.t(cur.main ? 'credp.main' : 'credp.own', { name: cur.name }) }));
  }

  /* Mattermost › «send a test message»: one post to the saved default channel, through the bridge (mcp/lib/mattermost.mjs). Pressing it is
     the owner's go for that one post; unsaved edits must be saved first, so what is tested is what is stored. */
  function mmTestButton(g) {
    var b = h('button', { class: 'btn', type: 'button', data: { act: 'mm-test', i18n: 'cred.mm.test' }, text: N.t('cred.mm.test') });
    b.addEventListener('click', function () {
      if (isDirty(g)) { N.toast('cred.mm.saveFirst', { kind: 'warn' }); return; }
      if (!N.bridge.up()) { N.toast('cred.mm.nobridge', { kind: 'warn' }); return; }
      b.disabled = true;
      N.bridge.call('mattermost.send', { text: N.t('cred.mm.testText') }).then(function (r) { N.toast(N.t('cred.mm.sent', { c: r && r.channel || '' }), { kind: 'ok' }); },
        function (e) { N.toast(N.t('cred.mm.fail', { m: N.bridge.errText(e) }), { kind: 'warn' }); }).then(function () { b.disabled = false; });
    });
    return b;
  }

  function buildGroup(g) {
    var badgeEl = h('span', { class: 'chip chip--default' });
    var save = h('button', { class: 'btn btn--primary', type: 'button', disabled: true, data: { i18n: 'cred.save' }, text: N.t('cred.save'), on: { click: function () { saveGroup(g); } } });
    var hint = h('p', { class: 'muted', data: { i18n: 'cred.needFolder' }, text: N.t('cred.needFolder') });
    var add = h('button', { class: 'btn', type: 'button', data: { i18n: 'acc.add', part: 'add' }, text: N.t('acc.add'),
      on: { click: function () { var a = emptyAcc(g); ST.cred.work[g].push(a); renderAccounts(g, { focus: a.id, part: 'title' }); say(g, 'acc.added', { t: titleText(g, a) }); } } });
    var list = h('div', { class: 'groups', attrs: { role: 'list', 'aria-label': N.t('credg.' + g) } });
    var restore = h('div', { class: 'row', hidden: true });
    var none = h('p', { class: 'muted', hidden: true, data: { i18n: 'acc.none' }, text: N.t('acc.none') });
    var noPrimary = h('p', { class: 'field__err', hidden: true, data: { i18n: 'acc.noPrimary' }, text: N.t('acc.noPrimary') });
    var live = h('p', { class: 'sr', role: 'status', attrs: { 'aria-live': 'polite' } });
    var open = folds()['credg.' + g]; if (open === undefined) open = !!OWN[g];
    var el = h('details', { class: 'group', data: { group: g }, open: open },
      h('summary', null, h('span', { class: 'group__name', data: { i18n: 'credg.' + g }, text: N.t('credg.' + g) }), OWN[g] ? h('span', { class: 'muted', data: { i18n: 'cred.empty.hint' }, text: N.t('cred.empty.hint') }) : null, badgeEl,
        h('span', { class: 'chev' }, ic('chevron', 20))),
      h('div', { class: 'group__body' }, h('p', { class: 'muted', data: { i18n: 'acc.hint' }, text: N.t('acc.hint') }), noPrimary, none, list,
        h('div', { class: 'row' }, add, restore), h('div', { class: 'row' }, save, g === 'mattermost' ? mmTestButton(g) : null, hint), ST.groupExtras ? ST.groupExtras(g) : null, live));
    el.addEventListener('toggle', function () { setFold('credg.' + g, el.open); });
    ST.cred.groupUi[g] = { el: el, badge: badgeEl, save: save, hint: hint, add: add, list: list, restore: restore, none: none, noPrimary: noPrimary, live: live, cards: {} };
    renderAccounts(g);
    return el;
  }
  function renderAllAccounts() { ST.GROUPS.forEach(function (g) { renderAccounts(g[0]); }); }
  /* after the files load: rebuild (unsaved groups keep their edits) and redraw */
  function reloadCreds() { rebuild(); renderAllAccounts(); renderProjectBar(); ST.renderHealth(); }

  ST.projectNow = projectNow; ST.loadDefaults = loadDefaults; ST.loadLocal = loadLocal; ST.rebuild = rebuild; ST.mask = N.ui.mask; ST.refreshAllCreds = refreshAllCreds; ST.renderProjectBar = renderProjectBar; ST.buildGroup = buildGroup; ST.renderAllAccounts = renderAllAccounts; ST.reloadCreds = reloadCreds;
})(window.NJQA);
