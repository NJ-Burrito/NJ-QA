/* wb-chat.js, part 2 of 2: code moved unchanged from the same file (split 2026-11-28 to keep each file readable); the parts share their state through NJQA.wbChatS (`WC` below). Load order is fixed in index.html. */
(function (N) {
  'use strict';
  var WC = N.wbChatS || (N.wbChatS = {});
  var h = N.dom.h;
  var t = function (k, p) { return N.t(k, p); };
  var store = WC.store, fmtK = WC.fmtK, detailsOf = WC.detailsOf;

  function create(host) {
    var S = { seq: 0, state: 'idle', log: [], mode: 'default', model: '', effort: '', agent: '', cwd: '', sessionId: null, pending: 0, machine: 'ask', usage: null, attach: [], images: [], caps: null, sess: [] };
    var els = [], draftKey = '', composing = false, recalled = null, recallAt = -1, mentionTok = 0, mentionTimer = 0, helpEl = null;
    var stateEl = h('span', { class: 'wb-chat__state', attrs: { role: 'status' } });
    /* the «now» line above the box: three dots while Claude works, the plain sentence, and a jump to the card that waits */
    var jumpBtn = h('button', { type: 'button', class: 'btn wb-chat__jump', hidden: true, data: { i18n: 'wbc.now.jump' }, text: t('wbc.now.jump'), on: { click: function () {
      var c = logEl.querySelector('.wb-ask[data-status="waiting"]'); if (!c) return;
      c.scrollIntoView({ block: 'start' }); c.focus({ preventScroll: true });   /* the card, not «موافق»: a stray Enter must not approve */
    } } });
    var usingEl = h('span', { class: 'wb-chat__using muted' });   /* «يعمل: Sonnet · جهد متوسط · طارق»: what the next request runs on */
    var nowEl = h('div', { class: 'wb-chat__now' }, h('span', { class: 'wb-chat__dots', attrs: { 'aria-hidden': 'true' } }, h('i'), h('i'), h('i')), stateEl, jumpBtn, usingEl);
    var gate = h('div', { class: 'wb-chat__gate', hidden: true });
    var logEl = h('div', { class: 'wb-chat__log', attrs: { role: 'log', 'aria-live': 'polite' } });
    var input = h('textarea', { class: 'wb-input wb-chat__input', attrs: { rows: '1', 'aria-label': t('wb.chat.input'), 'data-i18n-aria': 'wb.chat.input', placeholder: t('wbc.ph'), 'data-i18n-ph': 'wbc.ph', dir: 'auto', role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-haspopup': 'listbox' } });
    var sendBtn = h('button', { type: 'submit', class: 'btn btn--primary wb-chat__send', data: { i18n: 'wb.chat.send' }, text: t('wb.chat.send') });
    var stopBtn = h('button', { type: 'button', class: 'btn wb-chat__stop', hidden: true, data: { i18n: 'wb.chat.stop' }, text: t('wb.chat.stop'), on: { click: function () { stop(); } } });
    var newBtn = h('button', { type: 'button', class: 'btn wb-chat__new', data: { i18n: 'wb.chat.new' }, text: t('wb.chat.new'), on: { click: function () { newChat(); } } });
    N.wb.newChat = function () { if (!newBtn.disabled) newBtn.click(); };   /* the «new chat» command of the Workbench palette */
    function stop() { N.wb.call('wb.chat.stop', { tab: N.wb.tab }).catch(function () {}); }
    function newChat() { return N.wb.call('wb.chat.new', { tab: N.wb.tab }).then(load).catch(function () {}); }

    function sel(cls, labelKey, onChange, hideLabel) {
      var s = h('select', { class: 'wb-input ' + cls, attrs: { 'aria-label': t(labelKey), 'data-i18n-aria': labelKey, title: t(labelKey) }, on: { change: onChange } });
      return { el: h('label', { class: 'wb-chat__opt' + (hideLabel ? ' wb-chat__opt--half' : '') }, h('span', { class: 'wb-chat__optl' + (hideLabel ? ' sr' : ''), data: { i18n: labelKey }, text: t(labelKey) }), s), sel: s };
    }
    var modeS = sel('wb-chat__mode', 'wbc.adv.mode', function () { setModeValue(modeS.sel.value); });
    var modelS = sel('wb-chat__model', 'wbc.adv.model', function () { setModelValue(modelS.sel.value); }, true);   /* in the row of three pickers: the name is the select's own label and tooltip */
    var cwdS = sel('wb-chat__cwd', 'wbc.adv.folder', function () { S.cwd = cwdS.sel.value; });
    var machS = sel('wb-chat__machine', 'wb.machine.label', function () { setMachine(machS.sel.value); });
    machS.sel.setAttribute('aria-label', t('wb.machine.aria')); machS.sel.setAttribute('data-i18n-aria', 'wb.machine.aria');
    var machWarn = h('p', { class: 'wb-chat__fullwarn', hidden: true, data: { i18n: 'wb.machine.warn' }, text: t('wb.machine.warn') });
    function setModeValue(v) { S.mode = v; modeS.sel.value = v; syncModes(); /* also while a reply runs: the bridge keeps it for the next turn (the running one already started with its own) */ N.bridge.call('wb.chat.mode', { tab: N.wb.tab, permissionMode: v }, { quiet: true }); }
    function setModelValue(v) { S.model = v; fillModels(); if (S.state === 'idle') N.bridge.call('wb.chat.mode', { tab: N.wb.tab, model: v }, { quiet: true }); }
    /* Model, effort and agent (Nader 2026-11-18): three visible pickers above the box, each option with one plain line; kept per chat tab by the bridge */
    function setEffort(v) { S.effort = v; fillModels(); N.bridge.call('wb.chat.mode', { tab: N.wb.tab, effort: S.effort }, { quiet: true }); }
    var effortS = sel('wb-chat__effort', 'wbc.pick.effort', function () { setEffort(effortS.sel.value); }, true);
    var agentS = sel('wb-chat__agent', 'wbc.pick.agent', function () { S.agent = agentS.sel.value; fillModels(); if (S.state === 'idle') N.bridge.call('wb.chat.mode', { tab: N.wb.tab, agent: S.agent }, { quiet: true }); }, true);
    var pickRow = h('div', { class: 'wb-chat__pick', attrs: { role: 'group', 'aria-label': t('wbc.pick'), 'data-i18n-aria': 'wbc.pick' } }, modelS.el, effortS.el, agentS.el);
    function setMachine(level) {
      if (level === S.machine) return;
      function revert() { machS.sel.value = S.machine; }
      if (level !== 'full') { N.wb.call('wb.machine.set', { level: level }).then(function (r) { S.machine = r.level; fillMachine(); }, revert); return; }
      N.ui.sheet(t('wb.machine.confirm.title'), function (close) {
        var yes = h('button', { type: 'button', class: 'btn wb-machine__yes', data: { act: 'confirm' }, on: { click: function () { yes.disabled = true; N.wb.call('wb.machine.set', { level: 'full', confirm: true }).then(function (r) { S.machine = r.level; fillMachine(); close(); }, function () { yes.disabled = false; }); } } }, t('wb.machine.confirm.yes'));
        var no = h('button', { type: 'button', class: 'btn btn--primary wb-machine__no', attrs: { autofocus: true }, data: { act: 'cancel' }, on: { click: function () { revert(); close(); } } }, t('wb.machine.confirm.no'));
        return h('div', { class: 'tsheet__form wb-confirm' }, h('p', { class: 'read wb-machine__body', dir: 'auto' }, t('wb.machine.confirm.body')), h('div', { class: 'row' }, no, yes));
      });
      revert();   /* the select snaps back until the owner confirms */
    }
    function fillMachine() {
      N.dom.clear(machS.sel);
      ['ask', 'folders', 'full'].forEach(function (m) { machS.sel.appendChild(h('option', { value: m }, t('wb.machine.' + m))); });
      machS.sel.value = S.machine; machWarn.hidden = S.machine !== 'full';
    }

    /* ---------------- past chats: search, resume, rename, delete */
    var sessList = h('div', { class: 'wb-sessions__list' });
    var sessSearch = h('input', { type: 'search', class: 'wb-input wb-sessions__search', attrs: { 'aria-label': t('wbc.sess.search'), 'data-i18n-aria': 'wbc.sess.search', placeholder: t('wbc.sess.search'), 'data-i18n-ph': 'wbc.sess.search' }, on: { input: function () { drawSessions(); } } });
    var sessions = h('details', { class: 'wb-sessions', on: { toggle: function () { if (sessions.open) loadSessions(); } } },
      h('summary', { class: 'wb-sessions__sum', data: { i18n: 'wb.chat.sessions' }, text: t('wb.chat.sessions') }), sessSearch, sessList);
    function openSessions() { if (sessions.open) loadSessions(); else sessions.open = true; setTimeout(function () { sessSearch.focus(); }, 0); }
    function loadSessions() {
      N.bridge.call('wb.chat.sessions', { cwd: S.cwd || undefined }).then(function (r) { S.sess = r.sessions || []; drawSessions(); },
        function (e) { N.dom.clear(sessList); sessList.appendChild(h('p', { class: 'muted', text: N.bridge.errText(e) })); });
    }
    function drawSessions() {
      var q = sessSearch.value.trim().toLowerCase();
      var list = S.sess.filter(function (s) { return !q || String(s.title).toLowerCase().indexOf(q) >= 0; });
      N.dom.clear(sessList);
      if (!list.length) { sessList.appendChild(h('p', { class: 'muted wb-sessions__none', text: t(S.sess.length ? 'wbc.sess.nomatch' : 'wb.chat.nosessions') })); return; }
      list.forEach(function (s) {
        var row = h('div', { class: 'wb-sessions__row', data: { id: s.id } });
        row.appendChild(h('button', { type: 'button', class: 'wb-sessions__item', data: { id: s.id }, on: { click: function () {
          if (S.state === 'running') return;
          N.wb.call('wb.chat.resume', { tab: N.wb.tab, session: s.id, cwd: S.cwd || undefined }).then(function (st) { sessions.open = false; apply(st); }).catch(function () {});
        } } }, h('span', { class: 'wb-sessions__t', dir: 'auto' }, s.title), h('span', { class: 'wb-sessions__at num' }, s.at ? N.fmt.date ? N.fmt.date(s.at) : new Date(s.at).toLocaleString() : '')));
        row.appendChild(h('button', { type: 'button', class: 'wb-sessions__ren', attrs: { 'aria-label': t('wbc.sess.rename') + ': ' + s.title, title: t('wbc.sess.rename') }, on: { click: function () { renameRow(row, s); } } }, ':edit:'));
        row.appendChild(h('button', { type: 'button', class: 'wb-sessions__del', attrs: { 'aria-label': t('wbc.sess.del') + ': ' + s.title, title: t('wbc.sess.del') }, on: { click: function () { confirmDelete(s); } } }, ':trash:'));
        sessList.appendChild(row);
      });
    }
    function renameRow(row, s) {
      N.dom.clear(row);
      var inp = h('input', { type: 'text', class: 'wb-input wb-sessions__rename', value: s.title, attrs: { 'aria-label': t('wbc.sess.rename.title'), maxlength: '120', dir: 'auto' } });
      function save() {
        var title = inp.value.trim(); if (!title || title === s.title) { drawSessions(); return; }
        N.wb.call('wb.chat.session.rename', { session: s.id, title: title, cwd: S.cwd || undefined }).then(loadSessions, drawSessions);
      }
      inp.addEventListener('keydown', function (e) { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); save(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); drawSessions(); } });
      row.appendChild(inp);
      row.appendChild(h('button', { type: 'button', class: 'btn btn--primary wb-sessions__save', on: { click: save } }, t('wbc.sess.save')));
      row.appendChild(h('button', { type: 'button', class: 'btn wb-sessions__cancel', on: { click: drawSessions } }, t('wbc.sess.cancel')));
      inp.focus(); inp.select();
    }
    function confirmDelete(s) {
      N.ui.sheet(t('wbc.sess.del'), function (close) {
        var yes = h('button', { type: 'button', class: 'btn wb-sessions__delyes', on: { click: function () {
          yes.disabled = true;
          N.wb.call('wb.chat.session.delete', { session: s.id }).then(function (r) {
            close(); if (S.sessionId === s.id) newChat();
            loadSessions(); N.toast(r.recycled ? 'wbc.sess.recycled' : 'wbc.sess.hidden');
          }, function () { yes.disabled = false; });
        } } }, t('wbc.sess.del.yes'));
        var no = h('button', { type: 'button', class: 'btn btn--primary wb-sessions__delno', attrs: { autofocus: true }, on: { click: close } }, t('wbc.sess.cancel'));
        return h('div', { class: 'tsheet__form wb-confirm' }, h('p', { class: 'read', dir: 'auto' }, t('wbc.sess.del.confirm', { title: s.title })), h('div', { class: 'row' }, no, yes));
      });
    }

    /* ---------------- the composer */
    var chips = h('div', { class: 'wb-chat__chips', hidden: true, attrs: { role: 'list' } });
    var popEl = h('ul', { class: 'wb-pop', hidden: true, attrs: { role: 'listbox' } });
    var pop = { items: [], idx: 0, pick: null, kind: '' };
    var imgIn = h('input', { type: 'file', class: 'wb-chat__imgin', hidden: true, accept: 'image/png,image/jpeg,image/gif,image/webp', multiple: true, attrs: { tabindex: '-1', 'aria-hidden': 'true' }, on: { change: function () { addImages([].slice.call(imgIn.files)); imgIn.value = ''; } } });
    var attachMenu = h('div', { class: 'wb-attach__menu', hidden: true, attrs: { role: 'menu' } });
    var attachBtn = h('button', { type: 'button', class: 'btn wb-attach', attrs: { 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': t('wbc.attach'), 'data-i18n-aria': 'wbc.attach', title: t('wbc.attach'), 'data-i18n-title': 'wbc.attach' }, on: { click: function () { toggleAttach(); } } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':clip: '), h('span', { data: { i18n: 'wbc.attach.word' }, text: t('wbc.attach.word') }));
    var ctxEl = h('span', { class: 'wb-chat__ctx', hidden: true, attrs: { role: 'img' } }, h('span', { class: 'wb-chat__ctxbar' }), h('span', { class: 'wb-chat__ctxt num' }));
    var hint = h('span', { class: 'wb-chat__hint', data: { i18n: 'wbc.hint' }, text: t('wbc.hint') });
    /* developer controls: one fold under the box, its open state kept per browser */
    var adv = h('details', { class: 'wb-chat__adv', open: N.wb.adv(), on: { toggle: function () { N.wb.adv(adv.open); } } },
      h('summary', { class: 'wb-chat__advsum', data: { i18n: 'wbc.adv' }, text: t('wbc.adv') }),
      h('div', { class: 'wb-chat__advbody' }, h('p', { class: 'wb-chat__advnote', data: { i18n: 'wbc.adv.note' }, text: t('wbc.adv.note') }), cwdS.el, modeS.el, machS.el,
        h('div', { class: 'wb-chat__meta' }, ctxEl, hint, h('span', { class: 'wb-chat__hint2', data: { i18n: 'wbc.hint2' }, text: t('wbc.hint2') }))));
    /* the mode button under the box (like the Claude panel of VS Code): the current mode, and a modes list with the effort slider */
    var modeIcon = h('span', { class: 'wb-mode__i', attrs: { 'aria-hidden': 'true' } }), modeName = h('span', { class: 'wb-mode__n' });
    var modeLive = h('span', { class: 'sr', attrs: { role: 'status' } });
    var modeBtn = h('button', { type: 'button', class: 'btn wb-mode', attrs: { 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, on: { click: function () { toggleModes(); } } }, modeIcon, modeName);
    var modeMenu = h('div', { class: 'wb-modes', hidden: true, attrs: { role: 'menu' } });
    var effRange = h('input', { type: 'range', class: 'wb-modes__range', attrs: { min: '0', max: '4', step: '1' }, on: { input: function () { setEffort(effortList()[Number(effRange.value)] || ''); } } });
    var effVal = h('span', { class: 'wb-modes__ev' });
    var queueEl = h('div', { class: 'wb-queue', hidden: true });
    var form = h('form', { class: 'wb-chat__composer', on: { submit: function (e) { e.preventDefault(); send(); } } },
      chips, pickRow, h('div', { class: 'wb-chat__box' }, popEl, input), queueEl,
      h('div', { class: 'wb-chat__foot' }, h('div', { class: 'wb-attach__wrap' }, attachBtn, attachMenu), h('div', { class: 'wb-attach__wrap wb-mode__wrap' }, modeBtn, modeMenu, modeLive), h('div', { class: 'wb-chat__row' }, sendBtn, stopBtn)),
      adv, imgIn);
    var root = h('section', { class: 'wb-chat', attrs: { 'aria-label': t('wb.chat.aria'), 'data-i18n-aria': 'wb.chat.aria' } },
      h('header', { class: 'wb-chat__head' }, h('h3', { class: 'wb-chat__title', text: t('wb.chat.title') }), h('div', { class: 'wb-chat__tools' }, newBtn, sessions)),
      machWarn, logEl, gate, nowEl, form);
    host.appendChild(root);

    /* the Claude sign-in, as one step where the person is: a line and one button above the box (the card itself lives in Settings) */
    function drawGate() {
      var ca = N.claudeAccount, s = ca ? ca.state().state : 'ok';
      var key = s === 'signed-out' ? 'out' : s === 'not-subscription' ? 'sub' : s === 'waiting' ? 'wait' : s === 'missing' ? 'missing' : '';
      N.dom.clear(gate); gate.hidden = !key; if (!key) return;
      gate.setAttribute('data-state', s);
      gate.appendChild(h('span', { class: 'wb-gate__t', attrs: { role: 'status' } }, t('wbc.gate.' + key)));
      if (key === 'out' && ca.signIn) gate.appendChild(h('button', { type: 'button', class: 'btn btn--primary wb-gate__go', on: { click: function () { ca.signIn(); } } }, t('wbc.gate.btn')));
      else if (key !== 'wait') gate.appendChild(h('button', { type: 'button', class: 'btn wb-gate__open', on: { click: function () { ca.reveal(); } } }, t('wbc.gate.open')));
    }
    if (N.claudeAccount) { N.claudeAccount.onChange(drawGate); drawGate(); }

    /* auto-grow: one row up to 40 % of the chat panel, then the box scrolls */
    function grow() {
      input.style.blockSize = 'auto';
      var max = Math.round((root.clientHeight || 600) * 0.4), need = input.scrollHeight + 2, hgt = Math.min(need, max);
      input.style.blockSize = hgt + 'px'; input.style.overflowY = need > max ? 'auto' : 'hidden';
    }
    function setText(v) { input.value = v; grow(); }

    /* drafts: one per chat (tab + session), kept in localStorage when it is there */
    function keyNow() { return 'njqa:wb-draft:' + N.wb.tab + ':' + (S.sessionId || 'new'); }
    function swapDraft() { var k = keyNow(); if (k === draftKey) return; draftKey = k; setText(store(k) || ''); }
    function migrateDraft() { var k = keyNow(); if (k === draftKey) return; var cur = input.value; store(draftKey, null); draftKey = k; store(k, cur); }

    /* the pop-up list under the box (the @ picker, the / menu, the model and mode lists): arrows + Enter / Tab, Esc closes */
    function popClose() { popEl.hidden = true; pop.items = []; pop.pick = null; pop.kind = ''; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); N.dom.clear(popEl); }
    function popMark() {
      [].forEach.call(popEl.children, function (li, i) { li.setAttribute('aria-selected', i === pop.idx ? 'true' : 'false'); if (i === pop.idx) { input.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); } });
    }
    function popOpen(kind, label, items, pick, empty) {
      pop.kind = kind; pop.items = items; pop.pick = pick; pop.idx = 0;
      N.dom.clear(popEl); popEl.setAttribute('aria-label', label);
      if (!items.length) { popEl.appendChild(h('li', { class: 'wb-pop__none', attrs: { role: 'presentation' } }, empty || t('wbc.pop.none'))); }
      items.forEach(function (it, i) {
        popEl.appendChild(h('li', { class: 'wb-pop__item', id: 'wbc-opt-' + i, attrs: { role: 'option', 'aria-selected': 'false' }, data: { value: it.value == null ? it.label : it.value }, on: { mousedown: function (e) { e.preventDefault(); pop.idx = i; popPick(); } } },
          h('span', { class: 'wb-pop__l', dir: 'auto' }, it.label), it.tag ? h('span', { class: 'wb-pop__tag' }, it.tag) : null, it.desc ? h('span', { class: 'wb-pop__d' }, it.desc) : null));
      });
      popEl.hidden = false; input.setAttribute('aria-expanded', 'true'); popMark();
    }
    function popPick() { var it = pop.items[pop.idx], fn = pop.pick; if (!it || !fn) return; fn(it); }
    function popMove(d) { if (!pop.items.length) return; pop.idx = (pop.idx + d + pop.items.length) % pop.items.length; popMark(); }

    function refreshPop() {
      var v = input.value, c = input.selectionStart == null ? v.length : input.selectionStart, before = v.slice(0, c), m;
      if ((m = /^\/(model|mode)\s+(\S*)$/.exec(before))) return subMenu(m[1], m[2]);
      if ((m = /^\/(\S*)$/.exec(before))) return slashMenu(m[1]);
      if ((m = /(^|\s)@([^\s@]*)$/.exec(before))) return mentionMenu(m[2], c - m[2].length - 1, c);
      popClose();
    }
    function slashMenu(q) {
      var all = WC.BUILTIN.map(function (n) { return { label: '/' + n, name: n, desc: t('wbc.cmd.' + n), tag: t('wbc.tag.builtin') }; });
      ((S.caps && S.caps.commands) || []).forEach(function (c) { if (WC.BUILTIN.indexOf(c.name) < 0) all.push({ label: '/' + c.name, name: c.name, desc: c.desc || c.hint || '', tag: t('wbc.tag.skill') }); });
      q = q.toLowerCase();
      var list = all.filter(function (x) { return !q || x.name.toLowerCase().indexOf(q) >= 0; }).sort(function (a, b) { return (b.name.toLowerCase().indexOf(q) === 0) - (a.name.toLowerCase().indexOf(q) === 0); }).slice(0, 40);
      popOpen('slash', t('wbc.pop.cmds'), list, function (it) {
        if (WC.BUILTIN.indexOf(it.name) < 0) { setText('/' + it.name + ' '); popClose(); input.focus(); return; }
        if (it.name === 'model' || it.name === 'mode') { setText('/' + it.name + ' '); input.focus(); refreshPop(); return; }
        setText(''); popClose(); runBuiltin(it.name);
      });
    }
    function subMenu(kind, q) {
      q = q.toLowerCase();
      var items = kind === 'model'
        ? modelList().filter(function (m) { return !q || (m.value + ' ' + m.label).toLowerCase().indexOf(q) >= 0; }).map(function (m) { return { label: m.value === '' ? t('wb.model.default') : m.label, value: m.value, desc: m.desc || '', tag: m.value === S.model ? '✓' : '' }; })
        : WC.MODES.filter(function (m) { return !q || (m + ' ' + t('wb.mode.' + m)).toLowerCase().indexOf(q) >= 0; }).map(function (m) { return { label: t('wb.mode.' + m), value: m, tag: m === S.mode ? '✓' : '' }; });
      popOpen(kind, t(kind === 'model' ? 'wb.chat.model' : 'wb.chat.mode'), items, function (it) { setText(''); popClose(); if (kind === 'model') setModelValue(it.value); else setModeValue(it.value); input.focus(); });
    }
    function mentionMenu(q, start, caret) {
      var tok = ++mentionTok; clearTimeout(mentionTimer);
      if (!N.wb.folders.length) { popOpen('mention', t('wbc.pop.files'), [], null, t('wbc.pop.nofolders')); return; }
      mentionTimer = setTimeout(function () {
        N.bridge.call('wb.fs.search', { q: q, limit: 12 }).then(function (r) {
          if (tok !== mentionTok) return;
          var items = (r.items || []).map(function (f) { return { label: f.name, desc: (N.wb.folders.length > 1 ? f.folderName + ' · ' : '') + f.rel, value: f.folder + '/' + f.rel, file: f }; });
          popOpen('mention', t('wbc.pop.files'), items, function (it) {
            addAttach(it.file);
            var v = input.value, ins = '@' + it.file.rel + ' ';
            setText(v.slice(0, start) + ins + v.slice(caret)); var pos = start + ins.length; input.setSelectionRange(pos, pos);
            popClose(); input.focus(); saveDraft();
          });
        }, function () { if (tok === mentionTok) popClose(); });
      }, 60);
    }

    /* what is attached to the next message: files of the open folders (read by the bridge) and images (when the engine takes them) */
    function addAttach(f) { if (S.attach.some(function (a) { return a.folder === f.folder && a.rel === f.rel; })) return; if (S.attach.length >= 5) return; S.attach.push({ folder: f.folder, rel: f.rel, name: f.name }); drawChips(); }
    function addImages(files) {
      files.forEach(function (f) {
        if (WC.imgBad(f, S.images.length)) { N.toast('wbc.img.bad', { kind: 'warn' }); return; }
        var fr = new FileReader();
        fr.onload = function () { var s = String(fr.result), i = s.indexOf(','); S.images.push({ name: f.name || 'image', type: f.type, data: s.slice(i + 1) }); drawChips(); };
        fr.readAsDataURL(f);
      });
    }
    function drawChips() {
      N.dom.clear(chips);
      S.attach.forEach(function (a, i) { chips.appendChild(chip(':doc:', a.name, a.rel, function () { S.attach.splice(i, 1); drawChips(); })); });
      S.images.forEach(function (a, i) { chips.appendChild(chip(':evidence:', a.name, a.name, function () { S.images.splice(i, 1); drawChips(); })); });
      chips.hidden = !(S.attach.length + S.images.length);
    }
    function chip(icon, name, title, rm) {
      return h('span', { class: 'wb-chip', attrs: { role: 'listitem', title: title } }, h('span', { class: 'wb-chip__n', dir: 'auto' }, icon + ' ' + name),
        h('button', { type: 'button', class: 'wb-chip__x', attrs: { 'aria-label': t('wbc.chip.remove', { name: name }) }, on: { click: function () { rm(); input.focus(); } } }, '✕'));
    }
    function toggleAttach(force) {
      var open = force === undefined ? attachMenu.hidden : force;
      if (open) {
        if (!modeMenu.hidden) toggleModes(false);
        N.dom.clear(attachMenu);
        attachMenu.appendChild(h('button', { type: 'button', class: 'wb-attach__file', attrs: { role: 'menuitem' }, on: { click: function () { toggleAttach(false); input.focus(); var c = input.selectionStart == null ? input.value.length : input.selectionStart, v = input.value; setText(v.slice(0, c) + (c && !/\s$/.test(v.slice(0, c)) ? ' @' : '@') + v.slice(c)); input.setSelectionRange(input.value.length, input.value.length); refreshPop(); } } }, t('wbc.attach.file')));
        var img = h('button', { type: 'button', class: 'wb-attach__img', attrs: { role: 'menuitem' }, on: { click: function () { toggleAttach(false); imgIn.click(); } } }, t('wbc.attach.image'));
        if (!(S.caps && S.caps.images)) { img.disabled = true; attachMenu.appendChild(img); attachMenu.appendChild(h('p', { class: 'wb-attach__note' }, t('wbc.attach.noimg'))); } else attachMenu.appendChild(img);
      }
      attachMenu.hidden = !open; attachBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) { var f = attachMenu.querySelector('button:not([disabled])'); if (f) f.focus(); }
    }

/* ---------------- modes: the button, the list, Shift+Tab */
    function syncModes() {
      var m = WC.MODES.indexOf(S.mode) >= 0 ? S.mode : 'default';
      modeIcon.textContent = WC.MODE_ICON[m]; modeName.textContent = t('wbc.md.' + m);
      modeBtn.setAttribute('data-mode', m); modeBtn.setAttribute('aria-label', t('wbc.modes.aria', { mode: t('wbc.md.' + m) })); modeBtn.title = t('wbc.modes') + ' \u00b7 ' + t('wbc.modes.cycle');
      var list = effortList(), i = list.indexOf(S.effort);
      effRange.value = String(i < 0 ? Math.floor(list.length / 2) : i); effRange.setAttribute('aria-valuetext', t('wbc.effort.' + (S.effort || 'default')));
      effRange.setAttribute('aria-label', t('wbc.effort.slider')); effVal.textContent = t('wbc.effort.' + (S.effort || 'default'));
    }
    function drawModes() {
      N.dom.clear(modeMenu);
      modeMenu.appendChild(h('p', { class: 'wb-modes__h' }, h('span', null, t('wbc.modes')), h('span', { class: 'wb-modes__k', attrs: { dir: 'auto' } }, t('wbc.modes.cycle'))));
      WC.MODES.forEach(function (m) {
        var on = m === S.mode;
        modeMenu.appendChild(h('button', { type: 'button', class: 'wb-modes__item', attrs: { role: 'menuitemradio', 'aria-checked': on ? 'true' : 'false' }, data: { mode: m }, on: { click: function () { setModeValue(m); toggleModes(false); modeBtn.focus(); } } },
          h('span', { class: 'wb-modes__ic', attrs: { 'aria-hidden': 'true' } }, WC.MODE_ICON[m]),
          h('span', { class: 'wb-modes__tx' }, h('span', { class: 'wb-modes__nm' }, t('wbc.md.' + m)), h('span', { class: 'wb-modes__ds' }, t('wbc.md.d.' + m))),
          h('span', { class: 'wb-modes__ck', attrs: { 'aria-hidden': 'true' } }, on ? '\u2713' : '')));
      });
      var list = effortList();
      modeMenu.appendChild(h('div', { class: 'wb-modes__eff' }, h('label', { class: 'wb-modes__el' }, h('span', null, t('wbc.effort.slider')), effVal), effRange,
        h('span', { class: 'wb-modes__ends' }, h('span', null, t('wbc.effort.' + list[0])), h('span', null, t('wbc.effort.' + list[list.length - 1]))),
        h('button', { type: 'button', class: 'wb-modes__rst', on: { click: function () { setEffort(''); } } }, t('wbc.effort.reset'))));
      if (S.mode === 'bypassPermissions') modeMenu.appendChild(h('p', { class: 'wb-modes__warn' }, t('wbc.modes.warn')));
      if (S.state === 'running') modeMenu.appendChild(h('p', { class: 'wb-modes__note' }, t('wbc.modes.next')));
      syncModes();
    }
    function toggleModes(force) {
      var open = force === undefined ? modeMenu.hidden : force;
      if (open) {
        drawModes(); toggleAttach(false);
        /* the list opens upward inside the chat pane: it takes the room above the button and scrolls when the pane is short */
        modeMenu.hidden = false; var room = modeBtn.getBoundingClientRect().top - root.getBoundingClientRect().top - 8;
        modeMenu.style.maxBlockSize = Math.max(176, Math.min(room, 560)) + 'px';
      }
      modeMenu.hidden = !open; modeBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) { var f = modeMenu.querySelector('[aria-checked="true"]'); if (f) f.focus(); }
    }
    function cycleMode() {
      var i = WC.CYCLE.indexOf(S.mode), next = WC.CYCLE[(i + 1) % WC.CYCLE.length];   /* from bypassPermissions (not in the cycle) the next press goes back to Manual */
      setModeValue(next); modeLive.textContent = t('wbc.md.' + next);
    }
    document.addEventListener('click', function (e) { if (!modeMenu.hidden && !e.target.closest('.wb-mode__wrap')) toggleModes(false); });

    /* ---------------- the queue: while a reply runs the box stays usable; Enter adds the message here and each one is sent in order when the reply ends.
       The engine runs one SDK query per turn with a string prompt, so a queued message waits for the turn to end (mid-turn injection would need the
       streaming-input mode for every turn). One list per chat tab, kept in localStorage like the drafts (the text and the file names; images stay in memory). */
    var qmap = {}, qEdit = -1, sending = false;
    function qNow() {
      var k = N.wb.tab;
      if (!qmap[k]) { var raw = store('njqa:wb-queue:' + k), a = []; try { a = raw ? JSON.parse(raw) : []; } catch (e) { a = []; } qmap[k] = Array.isArray(a) ? a.filter(function (x) { return x && typeof x.text === 'string'; }) : []; }
      return qmap[k];
    }
    function qSave() { var q = qNow(); store('njqa:wb-queue:' + N.wb.tab, q.length ? JSON.stringify(q.map(function (x) { return { text: x.text, files: x.files }; })) : null); }
    function enqueue(text, files, images) { qNow().push({ text: text, files: files && files.length ? files : undefined, images: images && images.length ? images : undefined }); qSave(); drawQueue(); }
    function pausedQ() { var last = S.log[S.log.length - 1]; return !!(last && last.t === 'info' && (last.kind === 'error' || last.kind === 'stopped')); }
    function drawQueue() {
      var q = qNow(); N.dom.clear(queueEl); queueEl.hidden = !q.length; if (!q.length) { qEdit = -1; return; }
      queueEl.appendChild(h('p', { class: 'wb-queue__t' }, t('wbc.q.title', { n: q.length }), S.state === 'idle' && pausedQ() ? h('span', { class: 'wb-queue__p' }, ' \u00b7 ' + t('wbc.q.paused')) : null));
      var list = h('div', { class: 'wb-queue__l', attrs: { role: 'list' } });
      q.forEach(function (it, i) {
        var row = h('div', { class: 'wb-qchip', attrs: { role: 'listitem' }, data: { i: i } });
        if (i === qEdit) {
          var inp = h('input', { type: 'text', class: 'wb-input wb-qchip__in', value: it.text, attrs: { 'aria-label': t('wbc.q.edit'), dir: 'auto' } });
          var done = false;
          var save = function (keep) { if (done) return; done = true; var v = inp.value.trim(); if (keep && v) it.text = v; qEdit = -1; qSave(); drawQueue(); };
          inp.addEventListener('keydown', function (e) { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter') { e.preventDefault(); save(true); input.focus(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); save(false); input.focus(); } });
          inp.addEventListener('blur', function () { save(true); });
          row.appendChild(inp); row.appendChild(h('button', { type: 'button', class: 'wb-qchip__b wb-qchip__save', attrs: { 'aria-label': t('wbc.q.save') }, on: { mousedown: function (e) { e.preventDefault(); }, click: function () { save(true); input.focus(); } } }, '\u2713'));
          setTimeout(function () { inp.focus(); inp.select(); }, 0);
        } else {
          row.appendChild(h('span', { class: 'wb-qchip__n', dir: 'auto', attrs: { title: it.text } }, (i + 1) + '. ' + it.text + ((it.files && it.files.length) || (it.images && it.images.length) ? ' \ud83d\udcce' : '')));
          row.appendChild(h('button', { type: 'button', class: 'wb-qchip__b wb-qchip__edit', attrs: { 'aria-label': t('wbc.q.edit') + ': ' + it.text, title: t('wbc.q.edit') }, on: { click: function () { qEdit = i; drawQueue(); } } }, '\u270f\ufe0f'));
          row.appendChild(h('button', { type: 'button', class: 'wb-qchip__b wb-qchip__rm', attrs: { 'aria-label': t('wbc.q.rm') + ': ' + it.text, title: t('wbc.q.rm') }, on: { click: function () { q.splice(i, 1); qSave(); drawQueue(); input.focus(); } } }, '\u00d7'));
        }
        list.appendChild(row);
      });
      queueEl.appendChild(list);
    }
    /* the turn ended: send the next queued message (not after a Stop or an error: the person decides; their next message restarts it) */
    function drain() {
      var q = qNow(); if (!q.length || S.state !== 'idle' || sending || pausedQ()) return;
      var it = q.shift(); qSave(); qEdit = -1; drawQueue();
      dispatch(it.text, it.files || null, it.images, function () {}, function () { q.unshift(it); qSave(); drawQueue(); });   /* a send that failed (the toast says why) keeps its place */
    }

    function runBuiltin(name) {
      if (name === 'new' || name === 'clear') return newChat();
      if (name === 'resume') return openSessions();
      if (name === 'help') return showHelp();
    }
    function showHelp() {
      hideHelp();
      var lines = ['enter', 'shift', 'esc', 'up', 'at', 'slash'].map(function (k) { return h('li', null, t('wbc.help.' + k)); });
      helpEl = h('div', { class: 'wb-msg wb-msg--help' }, h('span', { class: 'wb-msg__who' }, t('wbc.help.title')), h('ul', { class: 'wb-help__list' }, lines));
      if (!S.log.length) N.dom.clear(logEl);
      logEl.appendChild(helpEl); logEl.scrollTop = logEl.scrollHeight;
    }
    function hideHelp() { if (helpEl && helpEl.parentNode) helpEl.parentNode.removeChild(helpEl); helpEl = null; }

    function userPrompts() { return S.log.filter(function (x) { return x.t === 'user'; }).map(function (x) { return x.text; }); }
    function saveDraft() { store(draftKey || keyNow(), input.value); }
    input.addEventListener('input', function () { grow(); saveDraft(); recalled = null; refreshPop(); });
    input.addEventListener('click', refreshPop);
    input.addEventListener('keyup', function (e) { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') refreshPop(); });
    input.addEventListener('blur', function () { setTimeout(function () { if (document.activeElement !== input) popClose(); }, 120); });
    input.addEventListener('compositionstart', function () { composing = true; });
    input.addEventListener('compositionend', function () { setTimeout(function () { composing = false; }, 0); });
    input.addEventListener('keydown', function (e) {
      var ime = e.isComposing || composing || e.keyCode === 229;
      if (ime) return;   /* a key that belongs to an input method never sends and never moves a list */
      if (e.key === 'Tab' && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && popEl.hidden) { e.preventDefault(); cycleMode(); return; }   /* Shift+Tab cycles the modes, as in the Claude panel */
      if (!popEl.hidden && pop.items.length) {
        if (e.key === 'ArrowDown') { e.preventDefault(); popMove(1); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); popMove(-1); return; }
        if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') { e.preventDefault(); popPick(); return; }
      }
      if (e.key === 'Escape') { if (!popEl.hidden) { e.preventDefault(); e.stopPropagation(); popClose(); } return; }
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); send(); return; }   /* Shift+Enter keeps its default: a new line */
      if (e.key === 'ArrowUp' && !e.shiftKey && (input.value === '' || (recalled !== null && input.value === recalled))) {
        var all = userPrompts(); if (!all.length) return;
        recallAt = input.value === '' ? all.length - 1 : Math.max(0, recallAt - 1); recalled = all[recallAt]; e.preventDefault(); setText(recalled); input.setSelectionRange(recalled.length, recalled.length); return;
      }
      if (e.key === 'ArrowDown' && recalled !== null && input.value === recalled) {
        var al = userPrompts(); e.preventDefault(); recallAt++; if (recallAt >= al.length) { recalled = null; setText(''); } else { recalled = al[recallAt]; setText(recalled); }
      }
    });
    input.addEventListener('paste', function (e) {
      var files = [].slice.call((e.clipboardData && e.clipboardData.files) || []).filter(function (f) { return /^image\//.test(f.type); });
      if (!files.length) return;
      e.preventDefault();
      if (S.caps && S.caps.images) addImages(files); else N.toast('wbc.attach.noimg', { kind: 'warn' });
    });
    /* Esc: close the attach menu, then the list, else stop a running reply */
    root.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (!modeMenu.hidden) { toggleModes(false); modeBtn.focus(); e.stopPropagation(); return; }
      if (!attachMenu.hidden) { toggleAttach(false); attachBtn.focus(); e.stopPropagation(); return; }
      if (!popEl.hidden) { popClose(); return; }
      if (S.state === 'running') { e.preventDefault(); stop(); }
    });
    document.addEventListener('click', function (e) { if (!attachMenu.hidden && !e.target.closest('.wb-attach__wrap')) toggleAttach(false); });

    function fillOptions() {
      fillMachine();
      N.dom.clear(modeS.sel); WC.MODES.forEach(function (m) { modeS.sel.appendChild(h('option', { value: m }, t('wb.mode.' + m))); }); modeS.sel.value = S.mode;
      fillModels();
      N.dom.clear(cwdS.sel);
      /* the folder by its plain name; its full path only in the tooltip (no raw path in front of a tester) */
      cwdS.sel.appendChild(h('option', { value: '', title: N.wb.folders.length ? N.wb.folders[0].path : '' }, N.wb.folders.length ? N.wb.folders[0].name : t('wb.chat.nofolder')));
      N.wb.folders.slice(1).forEach(function (f) { cwdS.sel.appendChild(h('option', { value: f.path, title: f.path }, f.name)); });
      var paths = N.wb.folders.map(function (f) { return f.path; });
      if (S.cwd && paths.indexOf(S.cwd) > 0) cwdS.sel.value = S.cwd; else { cwdS.sel.value = ''; S.cwd = ''; }
    }
    function modelList() { return S.caps && S.caps.models && S.caps.models.length ? S.caps.models : WC.FALLBACK_MODELS.map(function (m) { return { value: m, label: m }; }); }
    function fillModels() {
      N.dom.clear(modelS.sel);
      var list = modelList(); if (S.model && !list.some(function (m) { return m.value === S.model; })) list = list.concat([{ value: S.model, label: S.model }]);
      /* grouped: «الافتراضي» first, then one group per family (Fable, Opus, Sonnet, Haiku), its versions newest first; the newest is marked */
      modelS.sel.appendChild(h('option', { value: '' }, t('wb.model.default') + modelHint({ value: '' })));
      WC.CATALOG.forEach(function (g) {
        var og = h('optgroup', { label: g.family.charAt(0).toUpperCase() + g.family.slice(1) + modelHint({ value: g.family, label: g.family }) });
        var fam = g.family.charAt(0).toUpperCase() + g.family.slice(1);
        og.appendChild(h('option', { value: g.family }, fam + ' · ' + t('wbc.model.follow')));   /* the family name: always its newest version */
        g.models.forEach(function (m, i) { og.appendChild(h('option', { value: m[0] }, m[1] + (i === 0 ? ' · ' + t('wbc.model.latest') : ''))); });
        modelS.sel.appendChild(og);
      });
      var known = {}; WC.CATALOG.forEach(function (g) { g.models.forEach(function (m) { known[m[0]] = 1; }); });
      var other = list.filter(function (m) { return m.value && !known[m.value] && !/^(opus|sonnet|haiku|fable)$/i.test(m.value); });
      if (other.length) { var og2 = h('optgroup', { label: t('wbc.model.other') }); other.forEach(function (m) { og2.appendChild(h('option', { value: m.value, title: m.desc || '' }, modelName(m))); }); modelS.sel.appendChild(og2); }
      modelS.sel.value = S.model;
      N.dom.clear(effortS.sel);
      [''].concat(effortList()).forEach(function (e) { effortS.sel.appendChild(h('option', { value: e }, t('wbc.effort.' + (e || 'default')) + ' · ' + t('wbc.effort.h.' + (e || 'default')))); });
      effortS.sel.value = S.effort;
      N.dom.clear(agentS.sel);
      agentS.sel.appendChild(h('option', { value: '' }, t('wbc.agent.claude')));
      agentList().forEach(function (a) { agentS.sel.appendChild(h('option', { value: a.value, title: a.desc || '' }, agentName(a.value) + (a.model ? ' · ' + a.model : ''))); });
      agentS.sel.value = S.agent;
      var dir = agentName('claude').split(' \u00b7 ')[0];   /* Nader writes to the Director; a crew agent picked in «To» is reached through him */
      usingEl.textContent = t('wbc.using', { model: modelName(list.filter(function (m) { return m.value === S.model; })[0] || { value: S.model, label: S.model }), effort: t('wbc.effort.' + (S.effort || 'default')), agent: S.agent ? dir + ' \u2192 ' + agentName(S.agent).split(' \u00b7 ')[0] : dir });
      syncModes();
    }
    function effortList() { return S.caps && S.caps.efforts && S.caps.efforts.length ? S.caps.efforts : ['low', 'medium', 'high', 'xhigh', 'max']; }   /* the SDK's effort levels, as the bridge reports them */
    function agentList() { return (S.caps && S.caps.agents) || []; }
    function agentName(v) { var k = 'wbc.agent.' + v, s = t(k); return s === k ? v : s; }   /* a crew file with no line of its own shows its file name */
    function modelName(m) { return m.value === '' ? t('wb.model.default') : m.label; }
    function modelHint(m) {   /* one plain line per model family; an unknown model shows its name alone (the SDK's own description is the tooltip) */
      var s = (m.value + ' ' + (m.label || '')).toLowerCase(), k = m.value === '' ? 'default' : /haiku/.test(s) ? 'haiku' : /sonnet/.test(s) ? 'sonnet' : /opus/.test(s) ? 'opus' : /fable/.test(s) ? 'fable' : '';
      return k ? ' · ' + t('wbc.model.h.' + k) : '';
    }

    /* ---------------- one log item -> one element */
    function acts(it, kind) {
      var copy = h('button', { type: 'button', class: 'wb-msg__copy', attrs: { 'aria-label': t('wbc.copy') }, on: { click: function () { var b = this; WC.copyText((S.log[it.i] || it).text || '', function (ok) { b.textContent = t(ok ? 'wbc.copied' : 'wb.md.fail'); setTimeout(function () { b.textContent = t('wbc.copy.short'); }, 1600); }); } } }, t('wbc.copy.short'));
      var bar = h('div', { class: 'wb-msg__acts' }, copy);
      if (kind === 'user') bar.appendChild(h('button', { type: 'button', class: 'wb-msg__retry', hidden: true, attrs: { 'aria-label': t('wbc.retry.aria') }, on: { click: function () { retry(); } } }, t('wbc.retry')));
      return bar;
    }
    function item(it) {
      var cls = 'wb-msg wb-msg--' + it.t;
      if (it.t === 'user') return h('div', { class: cls, data: { i: it.i } }, h('span', { class: 'wb-msg__who sr', text: t('wb.you') }), h('p', { class: 'wb-msg__text', dir: 'auto', text: it.text }),
        (it.files && it.files.length) || (it.images && it.images.length) ? h('p', { class: 'wb-msg__files' }, (it.files || []).map(function (f) { return h('span', { class: 'wb-chip wb-chip--static', dir: 'auto' }, ':doc: ' + f); }), (it.images || []).map(function (f) { return h('span', { class: 'wb-chip wb-chip--static', dir: 'auto' }, ':evidence: ' + f); })) : null, acts(it, 'user'));
      if (it.t === 'text') { var md = h('div', { class: 'wb-msg__text md' }); N.md.into(md, it.text); return h('div', { class: cls, data: { i: it.i } }, h('span', { class: 'wb-msg__who', text: t('wb.claude') }), md, it.open ? null : acts(it, 'text')); }
      if (it.t === 'thinking') return h('details', { class: cls }, h('summary', { class: 'wb-think__sum' }, t('wbc.think')), h('p', { class: 'wb-msg__text wb-think__text', dir: 'auto', text: it.text }));
      if (it.t === 'auto') return h('p', { class: 'wb-msg wb-msg--auto', data: { level: it.level } }, t('wb.tool.auto', { level: t('wb.machine.' + it.level), tool: it.tool }), h('code', { class: 'wb-tool__in', dir: 'ltr', text: ' ' + it.input }));
      if (it.t === 'tool') return h('details', { class: cls, data: { status: it.status } },
        h('summary', { class: 'wb-tool__sum' }, h('span', { class: 'wb-tool__name', text: ':settings: ' + WC.didLabel(it.name) }), it.brief ? h('code', { class: 'wb-tool__brief', dir: 'ltr', text: it.brief }) : null,
          h('span', { class: 'wb-tool__st' }, t('wb.tool.' + (it.status === 'error' ? 'error' : it.status === 'done' ? 'done' : 'running')))),
        h('div', { class: 'wb-tool__body' }, h('p', { class: 'wb-tool__lbl' }, t('wbc.ask.tool', { tool: it.name })), h('p', { class: 'wb-tool__lbl' }, t('wbc.tool.input')), h('pre', { class: 'wb-tool__in', dir: 'ltr', text: it.input }),
          it.result ? h('p', { class: 'wb-tool__lbl' }, t('wbc.tool.result')) : null, it.result ? h('pre', { class: 'wb-tool__out', dir: 'ltr', text: it.result }) : null));
      if (it.t === 'approval') {
        /* in plain words: what Claude wants, what changes, one «موافق» / «لا»; the tool's name and its raw request sit under «التفاصيل».
           A file edit shows the change itself while it waits; once answered the card folds to one line and the change moves into the details. */
        var waiting = it.status === 'waiting', edit = it.edit && it.edit.hunks && it.edit.hunks.length ? it.edit : null, say = WC.askText(it, edit);
        var acts2 = waiting
          ? h('div', { class: 'wb-ask__foot' }, h('p', { class: 'wb-ask__safe' }, t('wbc.ask.safe')), h('div', { class: 'wb-ask__acts' },
            h('button', { type: 'button', class: 'btn btn--primary wb-ask__allow', data: { id: it.id }, on: { click: function (e) { answer(it, true, e.currentTarget); } } }, t('wbc.ask.yes')),
            h('button', { type: 'button', class: 'btn wb-ask__deny', data: { id: it.id }, on: { click: function (e) { answer(it, false, e.currentTarget); } } }, t('wbc.ask.no'))))
          : h('p', { class: 'wb-ask__done' }, t(it.status === 'allowed' ? 'wbc.ask.allowed' : 'wbc.ask.denied'));
        return h('div', { class: cls + ' wb-ask', tabIndex: -1, attrs: { role: 'group', 'aria-label': say.q }, data: { status: it.status, kind: say.kind } }, h('p', { class: 'wb-ask__q' }, say.q),
          waiting ? h('p', { class: 'wb-ask__fx' }, say.fx) : null, waiting && say.why ? h('p', { class: 'wb-ask__fx wb-ask__why' }, t('wbc.fx.why', { text: say.why })) : null,   /* no dir=auto: a sentence that opens with «Claude» must still follow the page */
          it.community ? h('p', { class: 'wb-ask__warn' }, t('wb.tool.community')) : null, it.danger ? h('p', { class: 'wb-ask__danger' }, t('wb.tool.danger', { why: it.danger })) : null,
          waiting && edit ? WC.diffBox(edit) : null,
          h('details', { class: 'wb-ask__rawd' }, h('summary', { class: 'wb-ask__rawsum' }, t('wbc.ask.more')), !waiting && edit ? WC.diffBox(edit) : null,
            h('p', { class: 'wb-tool__lbl' }, t('wbc.ask.tool', { tool: it.tool })), h('p', { class: 'wb-tool__lbl' }, t('wbc.ask.raw')), h('pre', { class: 'wb-ask__in', dir: 'ltr', text: it.input })), acts2);
      }
      if (it.t === 'info' && it.kind === 'error') return errCard(it);
      if (it.t === 'info') return h('p', { class: cls, data: { kind: it.kind } }, it.kind === 'stopped' ? t('wb.info.stopped') : it.text);
      if (it.t === 'result') return h('p', { class: cls, data: { ok: it.ok ? '1' : '0' } }, t(it.ok ? 'wb.result.ok' : 'wb.result.fail'), it.ms != null ? h('span', { class: 'num' }, ' · ' + Math.round(it.ms / 100) / 10 + ' s') : null, it.text ? ' · ' + it.text : '');
      return h('div', { class: cls });
    }
    function answer(it, allow, btn) {
      btn.parentNode.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
      N.wb.call('wb.chat.approve', { tab: N.wb.tab, id: it.id, allow: allow }).then(function () { input.focus(); }, function () { btn.parentNode.querySelectorAll('button').forEach(function (b) { b.disabled = false; }); });
    }
    /* A failed request (Nader 2026-11-18): one plain sentence the person can act on, ↻ retry on the card, and the raw line of the engine folded
       under «التفاصيل». The kind comes from the error code, else from the words of the raw line. */
    function errKind(it) {
      var s = String(it.text || ''), c = it.code;
      return c === 'NO_SDK' || /not installed|npm ci/i.test(s) ? 'setup' : c === 'API_KEY' || /api key/i.test(s) ? 'key'
        : /log ?in|logged|sign ?in|unauthori|401|credential|oauth/i.test(s) ? 'signin' : /limit|429|overloaded|529|quota/i.test(s) ? 'limit'
        : /network|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|fetch failed|socket|offline/i.test(s) ? 'net' : 'other';
    }
    function errCard(it) {
      var k = errKind(it), ca = N.claudeAccount;
      return h('div', { class: 'wb-msg wb-msg--info wb-err', data: { kind: 'error', err: k }, attrs: { role: 'alert' } },
        h('p', { class: 'wb-err__t' }, t('wbc.err.' + k)),
        h('div', { class: 'wb-ask__acts' },
          h('button', { type: 'button', class: 'btn btn--primary wb-msg__retry', hidden: true, attrs: { 'aria-label': t('wbc.retry.aria') }, on: { click: function () { retry(); } } }, t('wbc.retry')),
          (k === 'key' || k === 'signin') && ca && ca.reveal ? h('button', { type: 'button', class: 'btn wb-gate__open', on: { click: function () { ca.reveal(); } } }, t('wbc.gate.open')) : null),
        h('details', { class: 'wb-ask__rawd' }, h('summary', { class: 'wb-ask__rawsum' }, t('wbc.ask.more')), h('pre', { class: 'wb-ask__in', dir: 'ltr', text: it.text })));
    }
    function sameErr(a, b) { return a && b && a.t === 'info' && b.t === 'info' && a.kind === 'error' && b.kind === 'error' && a.code === b.code && a.text === b.text; }
    function stick(fn) { var near = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 90; fn(); if (near) logEl.scrollTop = logEl.scrollHeight; }
    function draw(i) {
      var it = S.log[i]; if (!it) return;
      var el = item(it), prev = els[i];
      if (prev && prev.parentNode) {   /* a card that is replaced keeps the folds the person opened */
        var po = detailsOf(prev), no = detailsOf(el); po.forEach(function (d, j) { if (d.open && no[j]) no[j].open = true; });
        logEl.replaceChild(el, prev);
      } else logEl.appendChild(el);
      els[i] = el;
      /* the same failure again (a retry, a second message): one card, the newest; the older copies of it leave the log */
      if (it.t === 'info' && it.kind === 'error') for (var j = 0; j < i; j++) if (els[j] && sameErr(S.log[j], it)) els[j].hidden = true;
    }
    function drawAll() {
      N.dom.clear(logEl); els = []; helpEl = null;
      if (!S.log.length) logEl.appendChild(h('div', { class: 'wb-chat__empty' }, h('p', { class: 'wb-empty__t' }, t('wbc.empty.title')), h('p', { class: 'wb-empty__b' }, t('wbc.empty.body')),
        h('p', { class: 'wb-empty__l' }, t('wbc.empty.try')), h('div', { class: 'wb-empty__tries' }, ['1', '2', '3'].map(function (n) {
          var s = t('wbc.try.' + n);   /* an example fills the box and waits there: nothing is sent until the person presses Send */
          return h('button', { type: 'button', class: 'wb-try', on: { click: function () { setText(s); saveDraft(); input.focus(); } } }, s);
        }))));
      S.log.forEach(function (it, i) { draw(i); });
      logEl.scrollTop = logEl.scrollHeight;
    }
    function drawCtx() {
      var u = S.usage;
      if (!u || !u.used) { ctxEl.hidden = true; return; }
      var pct = u.window ? Math.min(100, Math.round(u.used / u.window * 100)) : null;
      var txt = pct == null ? t('wbc.ctx.used', { used: fmtK(u.used) }) : t('wbc.ctx.val', { used: fmtK(u.used), max: fmtK(u.window), pct: pct });
      ctxEl.hidden = false; ctxEl.setAttribute('aria-label', t('wbc.ctx') + ': ' + txt); ctxEl.title = t('wbc.ctx') + ': ' + txt;
      ctxEl.setAttribute('data-level', pct == null ? 'none' : pct >= 90 ? 'high' : pct >= 70 ? 'mid' : 'low');
      ctxEl.firstChild.style.setProperty('--p', (pct == null ? 0 : pct) + '%'); ctxEl.lastChild.textContent = t('wbc.ctx') + ' ' + txt;
    }
    function badge() {
      var waiting = S.log.some(function (x) { return x.t === 'approval' && x.status === 'waiting'; });
      var last = S.log[S.log.length - 1];
      var k = S.state === 'running' ? (waiting ? 'waiting' : 'running') : last && last.t === 'info' && last.kind === 'error' ? 'failed' : last && last.t === 'info' && last.kind === 'stopped' ? 'stopped' : 'ready';
      stateEl.setAttribute('data-state', k); stateEl.textContent = t('wbc.now.' + (k === 'ready' && S.log.length ? 'done' : k));
      nowEl.setAttribute('data-state', k); jumpBtn.hidden = k !== 'waiting';
      sendBtn.hidden = S.state === 'running'; stopBtn.hidden = S.state !== 'running'; input.disabled = false;
      newBtn.disabled = false;
      var ph = t(S.state === 'running' ? 'wbc.q.ph' : 'wbc.ph'); input.setAttribute('placeholder', ph); input.setAttribute('data-i18n-ph', S.state === 'running' ? 'wbc.q.ph' : 'wbc.ph');   /* busy: the box takes the next message into the queue */
      if (qEdit < 0) drawQueue();   /* never redraw a chip the person is typing in */
      modeS.sel.disabled = modelS.sel.disabled = effortS.sel.disabled = agentS.sel.disabled = cwdS.sel.disabled = S.state === 'running';
      machS.sel.disabled = false;   /* the level may change while a turn runs: it applies to the next tool request */
      /* ↻ Retry only on the last message of the person, and only when nothing runs */
      var lastUser = -1; S.log.forEach(function (x, i) { if (x.t === 'user') lastUser = i; });
      var lastEl = els[S.log.length - 1], failed = !!(lastEl && lastEl.classList.contains('wb-err'));   /* a failure card carries the retry itself: one retry button, not two */
      [].forEach.call(logEl.querySelectorAll('.wb-msg__retry'), function (b) { var box = b.closest('.wb-msg'); b.hidden = S.state === 'running' || !box || (box.classList.contains('wb-err') ? box !== lastEl : failed || String(box.getAttribute('data-i')) !== String(lastUser)); });
      drawCtx();
    }
    function apply(st) {
      S.seq = st.seq; S.state = st.state; S.log = st.log || []; S.mode = st.mode || 'default'; S.model = st.model || ''; S.effort = st.effort || ''; S.agent = st.agent || ''; S.sessionId = st.sessionId || null; S.machine = st.machine || 'ask'; S.usage = st.usage || null;
      if (st.cwd) { var known = N.wb.folders.some(function (f) { return f.path === st.cwd; }); S.cwd = known && N.wb.folders[0] && st.cwd !== N.wb.folders[0].path ? st.cwd : ''; }
      fillOptions(); drawAll(); swapDraft(); badge(); drain();
    }
    function load() {
      loadCaps();
      return N.bridge.call('wb.chat.state', { tab: N.wb.tab }).then(apply).catch(function (e) { console.error('[wb] chat load', e); });
    }
    function loadCaps() { N.bridge.call('wb.chat.caps', {}).then(function (r) { S.caps = r; fillModels(); }, function () { /* the fixed list stays */ }); }
    function send(again) {
      var text = (again || input.value).trim(); if (!text) return;
      var m;
      if (!again && (m = /^\/(new|clear|resume|help)$/.exec(text))) { if (m[1] === 'new' || m[1] === 'clear') { qmap[N.wb.tab] = []; qSave(); drawQueue(); } setText(''); popClose(); saveDraft(); runBuiltin(m[1]); return; }
      if (!again && (m = /^\/(model|mode)\s+(\S+)$/.exec(text))) {
        var want = m[2].toLowerCase();
        var hit = m[1] === 'model' ? modelList().filter(function (x) { return x.value.toLowerCase() === want || (x.label || '').toLowerCase() === want; })[0] : WC.MODES.filter(function (x) { return x.toLowerCase() === want; }).map(function (x) { return { value: x }; })[0];
        if (hit) { setText(''); popClose(); saveDraft(); if (m[1] === 'model') setModelValue(hit.value); else setModeValue(hit.value); return; }
      }
      if (S.state === 'running') {   /* busy: the message waits in the queue under the box */
        if (again) return;
        popClose(); enqueue(text, S.attach.map(function (a) { return { folder: a.folder, rel: a.rel }; }), S.images.slice());
        setText(''); S.attach = []; S.images = []; drawChips(); store(draftKey || keyNow(), null); recalled = null; return;
      }
      dispatch(text, !again && S.attach.length ? S.attach.map(function (a) { return { folder: a.folder, rel: a.rel }; }) : null, !again && S.images.length ? S.images : null, again ? function () {} : function () { setText(''); S.attach = []; S.images = []; drawChips(); store(draftKey || keyNow(), null); recalled = null; });
    }
    function dispatch(text, files, images, ok, failed) {
      hideHelp(); popClose();
      sendBtn.disabled = true; sending = true;
      var args = { tab: N.wb.tab, prompt: text, cwd: S.cwd || undefined, model: S.model, effort: S.effort, agent: S.agent, permissionMode: S.mode };
      if (files && files.length) args.files = files;
      if (images && images.length) args.images = images.map(function (a) { return { name: a.name, type: a.type, data: a.data }; });
      /* the turn may end before this answer arrives (a fast reply): the next queued message is then sent from here */
      return N.wb.call('wb.chat.send', args).then(function () { ok(); return true; }, function () { if (failed) failed(); return false; }).then(function (good) { sendBtn.disabled = false; sending = false; if (good) drain(); });
    }
    function retry() { var all = userPrompts(); if (all.length) send(all[all.length - 1]); }

    /* ---------------- live events of this chat tab (seq makes a replayed or older event harmless) */
    /* streamed text is re-rendered as Markdown at most once per frame */
    var dirty = {}, raf = 0;
    function mdLater(p, d) { dirty[d.i] = [p, d]; if (!raf) raf = requestAnimationFrame(function () { raf = 0; var o = dirty; dirty = {}; Object.keys(o).forEach(function (k) { stick(function () { N.md.into(o[k][0], o[k][1].text); }); }); }); }
    N.wb.on('event', function (ev) {
      if (ev && ev.op === 'changed' && ev.what === 'caps') { loadCaps(); return; }   /* the bridge served the last answer and has a new one */
      if (ev && ev.op === 'machine') { S.machine = ev.level; machS.sel.value = S.machine; machWarn.hidden = S.machine !== 'full'; return; }
      if (!ev || ev.tab !== N.wb.tab || ev.seq <= S.seq) return;
      S.seq = ev.seq;
      if (ev.op === 'add') {
        if (!S.log.length) N.dom.clear(logEl); stick(function () { S.log[ev.item.i] = ev.item; draw(ev.item.i); });
        if (ev.item.t === 'approval' && els[ev.item.i]) { var top = els[ev.item.i].getBoundingClientRect().top - logEl.getBoundingClientRect().top; if (top < 0) logEl.scrollTop += top - 8; }   /* a tall card shows its question first */
      }
      else if (ev.op === 'upd') { var it = S.log[ev.i]; if (it) { Object.assign(it, ev.patch); stick(function () { draw(ev.i); }); } }
      else if (ev.op === 'delta') { var d = S.log[ev.i]; if (d && els[ev.i]) { d.text += ev.text; var p = els[ev.i].querySelector('.wb-msg__text'); if (p) { if (d.t === 'thinking') stick(function () { p.textContent = d.text; }); else mdLater(p, d); } } }
      else if (ev.op === 'meta') {
        if (ev.meta.machine) { S.machine = ev.meta.machine; machS.sel.value = S.machine; machWarn.hidden = S.machine !== 'full'; }
        S.state = ev.meta.state; S.mode = ev.meta.mode; S.model = ev.meta.model; S.effort = ev.meta.effort || ''; S.agent = ev.meta.agent || ''; S.sessionId = ev.meta.sessionId; S.usage = ev.meta.usage || null;
        modeS.sel.value = S.mode; fillModels(); migrateDraft(); badge(); drain();
      }
      else if (ev.op === 'reset' || ev.op === 'reset-log') load();
      else if (ev.op === 'file') N.wb.emit('claude-edited', ev.path);
      if (ev.op === 'add' || ev.op === 'upd') badge();
    });
    N.wb.on('folders', function () { fillOptions(); });
    N.wb.on('tab', function () { load(); });   /* the chat tab changed (N.wb.tab): this tab's own log, drafts and queue */
    grow();
    return { load: load, redraw: function () { fillOptions(); drawAll(); badge(); drawChips(); drawSessions(); drawGate(); drawModes(); modeMenu.hidden = true; modeBtn.setAttribute('aria-expanded', 'false'); grow(); }, el: root };
  }

  N.wbChat = { create: create };
})(window.NJQA);
