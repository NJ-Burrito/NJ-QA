/* Settings › Credentials › sets of any type (Nader 2026-12-01). The editor for the user's own sets (a set of any type, entries, rows he names himself,
   notes), the notes and the remove button of the wired sets, and the read-only preview sheet across all projects.
   The hub holds no secret of a free set: it asks the bridge for the masked listing (creds.sets, creds.preview), sends every change as one operation
   (creds.op, mcp/lib/creds-sets.mjs, the same function set_credentials calls), and asks for ONE value only when the eye is pressed (creds.reveal);
   a revealed value is masked again after 10 s, when the window is hidden and when focus leaves. Files go as base64 through the same operation.
   The wired groups keep their own editor (settings-creds.js) and their own storage. */
(function (N) {
  'use strict';
  var ST = N.settingsS || (N.settingsS = {});
  var h = N.dom.h, ic = N.dom.icon, M = N.credsModel;
  var MAX_MB = 6;   /* the bridge takes 8 MB a request; a file is base64 inside it (mcp/lib/limits.mjs allows a little over 6 MB) */
  var KIND_INPUT = { email: 'email', url: 'url', phone: 'tel', number: 'text', date: 'date', text: 'text' };

  var F = ST.free = { data: null, state: 'idle', mode: N.ls.get('njqa:cred-mode', 'edit') === 'preview' ? 'preview' : 'edit', open: Object.create(null), removedOpen: false,
    pv: { data: null, sort: N.ls.get('njqa:cred-sort', 'title'), project: '', type: '', secrets: false, q: '' }, notes: [], seq: 0, loadSeq: 0 };
  var el = {};

  function lang() { return N.i18n.lang === 'ar' ? 'ar' : 'en'; }
  function pid() { return ST.projectNow ? ST.projectNow().id : M.MAIN; }
  function t(k, p) { return N.t(k, p); }
  function typeName(id) { return M.typeLabel(id, lang()); }
  function call(op, args) { return N.bridge.call(op, args || {}); }
  function fail(e) { N.toast('err.do', { kind: 'error', params: { why: N.bridge.errText(e) || String(e) } }); }
  function cnt(k, n) { return n === 1 ? t(k + '.one') : t(k, { n: n }); }   /* «1 entry», «3 entries» */
  function uid() { F.seq++; return 'cs' + F.seq; }

  /* ---------------------------------------------------------------- data */
  function load(quiet) {
    var mine = ++F.loadSeq;
    /* a bridge that drops for a moment must not wipe the list: what was shown stays until the bridge is back (every change then fails with its own message) */
    if (!N.bridge.up()) { if (!F.data) { F.state = 'nobridge'; if (!quiet) renderFree(); } syncNotes(); return Promise.resolve(); }
    return call('creds.sets', { project: pid(), removed: true }).then(function (d) {
      if (mine !== F.loadSeq) return;
      var sig = JSON.stringify(d), same = F.sig === sig && F.state === 'ok' && F.drawn === pid() + '|' + lang();
      F.data = d; F.state = 'ok'; F.sig = sig;
      if (!quiet && !same) { renderFree(); F.drawn = pid() + '|' + lang(); }   /* unchanged data redraws nothing: a revealed value, a caret and an open set stay as they are */
      syncNotes();
    }, function (e) { if (mine === F.loadSeq) { F.state = 'error'; if (!quiet) renderFree(); } fail(e); });
  }
  /* one operation; `quiet` = a field edit (nothing redraws, focus stays); otherwise the list is redrawn and `focus` is a selector to put the caret on */
  function act(args, o) {
    o = o || {};
    return call('creds.op', Object.assign({ project: pid(), lang: lang() }, args)).then(function (r) {
      if (o.toast) N.toast(o.toast, { kind: 'ok' });
      var wired = !!args.group || (args.op === 'set' && !args.set && M.typeOf(args.type) && M.typeOf(args.type).wired) || (args.op === 'restore' && args.group);
      var p = wired ? ST.loadLocal().then(ST.reloadCreds) : Promise.resolve();
      return p.then(function () { return load(!!o.quiet); }).then(function () { if (o.focus) focus(o.focus); if (F.mode === 'preview') loadPreview(); return r; });
    }, function (e) { fail(e); throw e; });
  }
  function focus(sel) { var x = sel && document.querySelector(sel); if (x && x.focus) x.focus(); }

  /* ---------------------------------------------------------------- the wired groups of a project other than DEMO: only the ones it has */
  function applyPresence() {
    var ids = ST.GROUPS.map(function (g) { return g[0]; }), here = M.presentGroups(ST.cred.localRaw || {}, pid(), ids);
    ids.forEach(function (id) { var gu = ST.cred.groupUi[id]; if (gu) gu.el.hidden = here.indexOf(id) < 0; });
    ST.cred.presentCount = here.length;
    var rm = document.querySelectorAll('#cred-wired [data-part="group-remove"]');
    Array.prototype.forEach.call(rm, function (b) { b.hidden = pid() === M.MAIN; });
    renderEmpty();
  }
  ST.applyPresence = applyPresence;

  /* notes of a wired set / account: stored beside the file's groups (sets.<project>.notes), saved on change */
  function noteBox(group, accId) {
    var ta = h('textarea', { class: 'input cs-notes', rows: 2, attrs: { dir: 'auto', 'aria-label': t('cs.notes.wired'), placeholder: t(accId ? 'cs.entry.notesPh' : 'cs.set.notesPh') }, data: { note: group + '|' + (accId || '') } });
    ta.addEventListener('change', function () { if (!N.bridge.up()) return; act({ op: 'notes', group: group, entry: accId || undefined, notes: ta.value }, { quiet: true }); });
    F.notes.push(ta); syncNotes();
    return h('div', { class: 'field' }, h('div', { class: 'field__top' }, h('label', { text: t('cs.notes.wired') })), ta);
  }
  function syncNotes() {
    F.notes = F.notes.filter(function (x) { return x.isConnected || !x.__seen; });
    F.notes.forEach(function (ta) {
      ta.__seen = true;
      if (document.activeElement === ta) return;
      var k = ta.getAttribute('data-note').split('|'), n = F.data && F.data.notes && F.data.notes[k[0]];
      ta.value = n ? (k[1] ? (n.entries && n.entries[k[1]]) || '' : n.set || '') : '';
    });
  }
  ST.accNote = function (g, a) { return noteBox(g, a.id); };
  ST.groupExtras = function (g) {
    var rm = h('button', { class: 'btn btn--ghost', type: 'button', hidden: pid() === M.MAIN, data: { part: 'group-remove', group: g }, text: t('cs.set.remove'),
      on: { click: function () { act({ op: 'remove', group: g }, { toast: t('cs.set.removed', { t: t('credg.' + g) }) }); } } });
    return h('div', { class: 'row' }, noteBox(g, null), rm);
  };

  /* ---------------------------------------------------------------- one row of an entry */
  function showValue(input, btn, ask) {
    N.ui.reveal(input, btn, { showKey: 'cs.row.reveal', hideKey: 'cs.row.hide', load: ask, fail: fail,
      onShow: function (v) { input.value = v; input.dataset.loaded = '1'; input.placeholder = ''; },
      onMask: function (i) { i.value = ''; i.dataset.loaded = ''; i.placeholder = i.dataset.held === '1' ? t('cs.row.kept') : ''; } });
  }
  function eyeBtn() { return h('button', { class: 'icon-btn eye', type: 'button', attrs: { 'aria-pressed': 'false', 'aria-label': t('cs.row.reveal'), title: t('cs.row.reveal') } }, ic('eye', 20, 'icon-btn__glyph')); }

  function bad(kind, v) {
    if (!v) return '';
    if (kind === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'cs.row.bad.email';
    if (kind === 'url') return /^https?:\/\/\S+$/i.test(v) ? '' : 'cs.row.bad.url';
    if (kind === 'phone') return /^\+?\d[\d\s-]{5,}$/.test(v) ? '' : 'cs.row.bad.phone';
    if (kind === 'number') return /^-?\d+([.,]\d+)?$/.test(v) ? '' : 'cs.row.bad.number';
    if (kind === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(v) ? '' : 'cs.row.bad.date';
    return '';
  }
  function readFile(file, done) {
    var r = new FileReader();
    r.onload = function () { var s = String(r.result), i = s.indexOf(','); done(null, s.slice(i + 1)); };
    r.onerror = function () { done(new Error('read')); };
    r.readAsDataURL(file);
  }
  function valueCtl(s, e, r) {
    var ref = { set: s.id, entry: e.id, row: r.key };
    var err = h('p', { class: 'field__err', attrs: { role: 'alert' } });
    function save(v) { return act(Object.assign({ op: 'row', value: v }, ref), { quiet: true }).then(function () { err.textContent = ''; }); }
    if (r.kind === 'secret') {
      var inp = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', spellcheck: false, attrs: { dir: 'ltr', 'aria-label': r.label || r.key, placeholder: r.has_value ? t('cs.row.kept') : '' }, data: { part: 'value', held: r.has_value ? '1' : '' } });
      var eye = eyeBtn();
      eye.addEventListener('click', function () {
        if (inp.value) { inp.type = inp.type === 'text' ? 'password' : 'text'; return; }   /* something typed or already shown: only the view changes */
        if (!r.has_value) return;
        showValue(inp, eye, function () { return call('creds.reveal', { project: pid(), set: s.id, entry: e.id, row: r.key }).then(function (x) { return x.value; }); });
      });
      inp.addEventListener('change', function () {
        if (!inp.dataset.loaded && inp.value === '' && r.has_value) return;   /* an untouched held value stays */
        save(inp.value).then(function () { r.has_value = !!inp.value; inp.dataset.held = r.has_value ? '1' : ''; inp.dataset.loaded = ''; if (!r.has_value) inp.placeholder = ''; });
      });
      var ctl = h('div', { class: 'field__ctl', attrs: { dir: 'ltr' } }, inp, eye);
      ctl.addEventListener('focusout', function (ev) { if (ctl.contains(ev.relatedTarget)) return; if (N.ui.revealed(inp)) N.ui.mask(inp); else if (inp.type === 'text') inp.type = 'password'; });
      return h('div', { class: 'cs-val' }, ctl, err);
    }
    if (r.kind === 'multiline') {
      var ta = h('textarea', { class: 'input', rows: 3, attrs: { dir: 'auto', 'aria-label': r.label || r.key }, data: { part: 'value' } }); ta.value = r.value || '';
      ta.addEventListener('change', function () { save(ta.value); });
      return h('div', { class: 'cs-val' }, ta, err);
    }
    if (r.kind === 'image' || r.kind === 'file') {
      var pick = h('input', { type: 'file', hidden: true, attrs: { accept: r.kind === 'image' ? 'image/png,image/jpeg,image/gif,image/webp' : '', tabindex: '-1' }, data: { part: 'file' } });
      var btn = h('button', { class: 'btn', type: 'button', data: { part: 'upload' }, text: t(r.file ? 'cs.row.replace' : 'cs.row.upload'), on: { click: function () { pick.click(); } } });
      pick.addEventListener('change', function () {
        var f = pick.files && pick.files[0]; if (!f) return;
        err.textContent = '';
        if (f.size > MAX_MB * 1024 * 1024) { err.textContent = t('cs.row.tooBig', { n: MAX_MB }); pick.value = ''; return; }
        if (r.kind === 'image' && !/^image\/(png|jpeg|gif|webp)$/.test(f.type)) { err.textContent = t('cs.row.imgOnly'); pick.value = ''; return; }
        readFile(f, function (x, b64) {
          if (x) { err.textContent = String(x.message); return; }
          act(Object.assign({ op: 'row', file: { name: f.name, mime: f.type, data_b64: b64 } }, ref), { focus: '[data-set="' + s.id + '"] [data-entry="' + e.id + '"] [data-row="' + r.key + '"] [data-part="upload"]' });
        });
      });
      var info = h('span', { class: 'muted cs-fileinfo', text: r.file ? r.file.name + ' · ' + Math.max(1, Math.round(r.file.size / 1024)) + ' KB' : t('cs.row.noFile') });
      var kids = [];
      if (r.kind === 'image' && r.file) {
        var img = h('img', { class: 'cs-thumb', attrs: { alt: r.label || r.key, hidden: '' }, data: { part: 'thumb' } });
        call('creds.file.get', { project: pid(), set: s.id, entry: e.id, row: r.key }).then(function (x) { img.src = x.data_url; img.removeAttribute('hidden'); }, function () { /* no thumbnail */ });
        kids.push(img);
      }
      kids.push(info, r.kind === 'file' && r.file ? h('span', { class: 'chip chip--default', text: t('cs.row.protected') }) : null, btn, pick, err);
      return h('div', { class: 'cs-val cs-val--file' }, kids);
    }
    var inp2 = h('input', { class: 'input', type: KIND_INPUT[r.kind] || 'text', spellcheck: false, attrs: { dir: r.kind === 'text' ? 'auto' : 'ltr', 'aria-label': r.label || r.key }, data: { part: 'value' } }); inp2.value = r.value || '';
    inp2.addEventListener('change', function () {
      var m = bad(r.kind, inp2.value.trim()); inp2.setAttribute('aria-invalid', m ? 'true' : 'false'); err.textContent = m ? t(m) : '';
      if (m) return; save(inp2.value);
    });
    return h('div', { class: 'cs-val' }, inp2, err);
  }
  function buildRow(s, e, r) {
    var label = h('input', { class: 'input', type: 'text', spellcheck: false, value: r.label, attrs: { dir: 'auto', 'aria-label': t('cs.row.label'), placeholder: t('cs.row.labelPh') }, data: { part: 'label' } });
    label.addEventListener('change', function () { act({ op: 'row', set: s.id, entry: e.id, row: r.key, label: label.value }, { quiet: true }); });
    var kind = h('select', { class: 'input', attrs: { 'aria-label': t('cs.row.kind') }, data: { part: 'kind' } }, M.KINDS.map(function (k) { return h('option', { value: k, selected: k === r.kind }, t('cs.kind.' + k)); }));
    kind.addEventListener('change', function () { act({ op: 'row', set: s.id, entry: e.id, row: r.key, kind: kind.value }, { focus: '[data-set="' + s.id + '"] [data-entry="' + e.id + '"] [data-row="' + r.key + '"] [data-part="kind"]' }); });
    var rm = h('button', { class: 'btn btn--ghost', type: 'button', data: { part: 'row-remove' }, attrs: { 'aria-label': t('cs.row.remove') + ': ' + (r.label || r.key) }, text: t('cs.row.remove'),
      on: { click: function () { act({ op: 'remove', set: s.id, entry: e.id, row: r.key }, { toast: t('cs.row.removed', { t: r.label || r.key }), focus: '[data-set="' + s.id + '"] [data-entry="' + e.id + '"] [data-part="add-row"]' }); } } });
    return h('div', { class: 'cs-row', data: { row: r.key, kind: r.kind } }, h('div', { class: 'field' }, h('div', { class: 'field__top' }, h('label', { text: t('cs.row.label') })), label),
      h('div', { class: 'field cs-kind' }, h('div', { class: 'field__top' }, h('label', { text: t('cs.row.kind') })), kind),
      h('div', { class: 'field cs-value' }, h('div', { class: 'field__top' }, h('label', { text: t('cs.row.value') })), valueCtl(s, e, r)), rm);
  }

  /* ---------------------------------------------------------------- an entry and a set */
  function sel(s, e) { return '[data-set="' + s.id + '"]' + (e ? ' [data-entry="' + e.id + '"]' : ''); }
  function addRowForm(s, e) {
    var wrap = h('div', { class: 'cs-addrow row' });
    var btn = h('button', { class: 'btn', type: 'button', data: { part: 'add-row' }, text: t('cs.row.add') });
    function form() {
      N.dom.clear(wrap);
      var lab = h('input', { class: 'input', type: 'text', attrs: { dir: 'auto', 'aria-label': t('cs.row.label'), placeholder: t('cs.row.labelPh') }, data: { part: 'new-label' } });
      var kind = h('select', { class: 'input', attrs: { 'aria-label': t('cs.row.kind') }, data: { part: 'new-kind' } }, M.KINDS.map(function (k) { return h('option', { value: k }, t('cs.kind.' + k)); }));
      var ok = h('button', { class: 'btn btn--primary', type: 'button', data: { part: 'new-ok' }, text: t('cs.row.add') });
      function go() { var v = lab.value.trim(); if (!v) { lab.setAttribute('aria-invalid', 'true'); lab.focus(); return; } act({ op: 'row', set: s.id, entry: e.id, label: v, kind: kind.value }, { focus: sel(s, e) + ' [data-row]:last-of-type [data-part="value"]' }); }
      ok.addEventListener('click', go);
      lab.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); go(); } if (ev.key === 'Escape') { wrap.replaceChildren(btn); btn.focus(); } });
      wrap.append(lab, kind, ok, h('button', { class: 'btn btn--ghost', type: 'button', text: t('cs.add.cancel'), on: { click: function () { wrap.replaceChildren(btn); btn.focus(); } } }));
      lab.focus();
    }
    btn.addEventListener('click', form);
    wrap.appendChild(btn);
    return wrap;
  }
  function buildEntry(s, e, live, i) {
    var title = h('input', { class: 'input', type: 'text', spellcheck: false, value: e.placeholder ? '' : e.title, attrs: { dir: 'auto', placeholder: M.entryPlaceholder(i, lang()), 'aria-label': t('cs.entry.title') }, data: { part: 'title' } });
    title.addEventListener('change', function () { act({ op: 'entry', set: s.id, entry: e.id, title: title.value }, { quiet: true }); });
    var swId = uid(), sw = h('input', { type: 'checkbox', id: swId, class: 'switch__box', role: 'switch', checked: e.enabled, data: { part: 'enabled' }, attrs: { 'aria-label': t('cs.entry.enabled') } });
    sw.addEventListener('change', function () { act({ op: 'entry', set: s.id, entry: e.id, enabled: sw.checked }); });
    var notes = h('textarea', { class: 'input cs-notes', rows: 2, attrs: { dir: 'auto', 'aria-label': t('cs.entry.notes'), placeholder: t('cs.entry.notesPh') }, data: { part: 'entry-notes' } }); notes.value = e.notes || '';
    notes.addEventListener('change', function () { act({ op: 'notes', set: s.id, entry: e.id, notes: notes.value }, { quiet: true }); });
    var rm = h('button', { class: 'btn btn--ghost', type: 'button', data: { part: 'entry-remove' }, text: t('cs.entry.remove'), attrs: { 'aria-label': t('cs.entry.remove') + ': ' + e.title },
      on: { click: function () { act({ op: 'remove', set: s.id, entry: e.id }, { toast: t('cs.entry.removed', { t: e.title }), focus: sel(s) + ' [data-part="add-entry"]' }); } } });
    var rows = h('div', { class: 'cs-rows' }, (e.rows || []).filter(function (r) { return !r.removed; }).map(function (r) { return buildRow(s, e, r); }));
    return h('section', { class: 'card paths cs-entry', role: 'listitem', data: { entry: e.id, role: e.role }, attrs: { 'aria-label': t('cs.entry.n', { n: e.n }) + ' · ' + e.title } },
      h('div', { class: 'row' }, h('span', { class: 'badge num', text: String(e.n) }), h('span', { class: 'chip ' + (e.role === 'primary' ? 'chip--edited' : 'chip--default'), text: t(e.role === 'primary' ? 'cs.entry.primary' : 'cs.entry.backup') }),
        h('span', { class: 'cs-grow' }), h('label', { class: 'switch', for: swId, htmlFor: swId }, sw, h('span', { class: 'switch__track', attrs: { 'aria-hidden': 'true' } }, h('span', { class: 'switch__thumb' }))),
        h('label', { for: swId, htmlFor: swId, text: t('cs.entry.enabled') })),
      h('div', { class: 'field' }, h('div', { class: 'field__top' }, h('label', { text: t('cs.entry.title') })), title),
      rows, addRowForm(s, e),
      h('div', { class: 'field' }, h('div', { class: 'field__top' }, h('label', { text: t('cs.entry.notes') })), notes),
      h('div', { class: 'row' }, rm));
  }
  function buildSet(s) {
    var type = M.typeOf(s.type), liveEntries = s.entries.filter(function (e) { return !e.removed; });
    var open = F.open[s.id];
    var title = h('input', { class: 'input', type: 'text', spellcheck: false, value: s.title, attrs: { dir: 'auto', 'aria-label': t('cs.set.title') }, data: { part: 'set-title' } });
    title.addEventListener('change', function () { var v = title.value.trim(); if (!v) { title.value = s.title; return; } act({ op: 'set', set: s.id, title: v }, { quiet: true }); });
    var swId = uid(), crew = s.access === 'crew';
    var sw = h('input', { type: 'checkbox', id: swId, class: 'switch__box', role: 'switch', checked: crew, data: { part: 'access' }, attrs: { 'aria-label': t('cs.set.access') } });
    sw.addEventListener('change', function () { act({ op: 'set', set: s.id, owner_only: !sw.checked }, { focus: sel(s) + ' [data-part="access"]' }); });
    var notes = h('textarea', { class: 'input cs-notes', rows: 3, attrs: { dir: 'auto', 'aria-label': t('cs.set.notes'), placeholder: t('cs.set.notesPh') }, data: { part: 'set-notes' } }); notes.value = s.notes || '';
    notes.addEventListener('change', function () { act({ op: 'notes', set: s.id, notes: notes.value }, { quiet: true }); });
    var del = h('span', { class: 'row' });
    var rm = h('button', { class: 'btn btn--ghost', type: 'button', data: { part: 'set-remove' }, text: t('cs.set.remove'), on: { click: function () { act({ op: 'remove', set: s.id }, { toast: t('cs.set.removed', { t: s.title }) }); } } });
    del.appendChild(rm);
    var entries = h('div', { class: 'groups', attrs: { role: 'list', 'aria-label': s.title } }, liveEntries.map(function (e, i) { return buildEntry(s, e, liveEntries, i); }));
    var addEntry = h('button', { class: 'btn', type: 'button', data: { part: 'add-entry' }, text: t('cs.entry.add'),
      on: { click: function () { act({ op: 'entry', set: s.id }, { focus: sel(s) + ' .cs-entry:last-of-type [data-part="title"]' }); } } });
    var removed = removedList(s);
    var d = h('details', { class: 'group cs-set', open: !!open, data: { set: s.id, type: s.type, access: s.access } },
      h('summary', null, h('span', { class: 'cs-ico', attrs: { 'aria-hidden': 'true' } }, ic(type ? type.icon : 'note', 24)), h('span', { class: 'group__name', text: s.title }),
        h('span', { class: 'muted', text: typeName(s.type) }), h('span', { class: 'chip ' + (crew ? 'chip--edited' : 'chip--default'), text: t(crew ? 'cs.set.crew' : 'cs.set.owner') }),
        h('span', { class: 'chip chip--default', text: cnt('cs.set.count', liveEntries.length) }), h('span', { class: 'chev' }, ic('chevron', 20))),
      h('div', { class: 'group__body' },
        h('div', { class: 'cs-head' }, h('div', { class: 'field' }, h('div', { class: 'field__top' }, h('label', { text: t('cs.set.title') })), title),
          h('div', { class: 'field' }, h('div', { class: 'field__top' }, h('label', { text: t('cs.set.type') })), h('p', { class: 'cs-type', text: typeName(s.type) })),
          h('div', { class: 'field' }, h('div', { class: 'row' }, h('label', { class: 'switch', for: swId, htmlFor: swId }, sw, h('span', { class: 'switch__track', attrs: { 'aria-hidden': 'true' } }, h('span', { class: 'switch__thumb' }))),
            h('label', { for: swId, htmlFor: swId, text: t('cs.set.access') })), h('p', { class: 'muted', text: t('cs.set.access.hint') }))),
        h('div', { class: 'field' }, h('div', { class: 'field__top' }, h('label', { text: t('cs.set.notes') })), notes),
        entries, h('div', { class: 'row' }, addEntry, del), removed));
    d.addEventListener('toggle', function () { F.open[s.id] = d.open; });
    return d;
  }
  /* the soft-deleted entries and rows of a set, each with a restore button */
  function removedList(s) {
    var items = [];
    s.entries.forEach(function (e) {
      if (e.removed) items.push({ label: e.title, args: { op: 'restore', set: s.id, entry: e.id } });
      else (e.rows || []).forEach(function (r) { if (r.removed) items.push({ label: (e.title || '') + ' › ' + (r.label || r.key), args: { op: 'restore', set: s.id, entry: e.id, row: r.key } }); });
    });
    if (!items.length) return null;
    return h('div', { class: 'cs-removed row', data: { part: 'removed' } }, h('span', { class: 'muted', text: t('cs.removed') }), items.map(function (it) {
      return h('button', { class: 'link', type: 'button', data: { restore: 1 }, text: t('cs.restore', { t: it.label }), on: { click: function () { act(it.args, { toast: t('cs.restored', { t: it.label }) }); } } });
    }));
  }
  function removedSets() {
    var gone = (F.data && F.data.sets || []).filter(function (s) { return s.removed; });
    if (!gone.length) return null;
    return h('div', { class: 'cs-removed row', data: { part: 'removed-sets' } }, h('span', { class: 'muted', text: t('cs.removed') }), gone.map(function (s) {
      return h('button', { class: 'link', type: 'button', data: { restore: 1 }, text: t('cs.restore', { t: s.title }), on: { click: function () { F.open[s.id] = true; act({ op: 'restore', set: s.id }, { toast: t('cs.restored', { t: s.title }) }); } } });
    }));
  }
  function renderFree() {
    if (!el.free) return;
    N.dom.clear(el.free);
    if (F.state === 'nobridge') { el.free.appendChild(h('p', { class: 'muted', data: { part: 'nobridge' }, text: t('cs.nobridge') })); }
    else if (F.data) {
      var sets = F.data.sets.filter(function (s) { return !s.removed; });
      sets.forEach(function (s) { el.free.appendChild(buildSet(s)); });
      var rs = removedSets(); if (rs) el.free.appendChild(rs);
    }
    renderEmpty();
  }
  function renderEmpty() {
    if (!el.empty) return;
    var none = F.state === 'ok' && F.data && !F.data.sets.some(function (s) { return !s.removed; }) && !ST.cred.presentCount;
    el.empty.hidden = !none;
  }

  /* ---------------------------------------------------------------- «add set» */
  function addSetSheet() {
    N.ui.sheet(t('cs.add.title'), function (close) {
      var here = M.presentGroups(ST.cred.localRaw || {}, pid(), M.wiredIds());
      var types = M.TYPES;   // QA order: grouped by category, test data first (owner 2026-12-01)
      var selT = h('select', { class: 'input', id: 'cs-add-type', attrs: { 'aria-label': t('cs.add.type'), autofocus: true }, data: { part: 'add-type' } },
        M.CATS.map(function (c) {
          return h('optgroup', { attrs: { label: lang() === 'ar' ? c.label_ar : c.label_en }, data: { cat: c.id } }, types.filter(function (x) { return x.cat === c.id; }).map(function (x) {
            return h('option', { value: x.id, disabled: x.wired && here.indexOf(x.id) >= 0 }, typeName(x.id));
          }));
        }));
      selT.value = (types.filter(function (x) { return !(x.wired && here.indexOf(x.id) >= 0); })[0] || types[0]).id;
      var name = h('input', { class: 'input', id: 'cs-add-name', type: 'text', maxlength: '120', attrs: { dir: 'auto', placeholder: t('cs.add.namePh'), 'aria-label': t('cs.add.name') }, data: { part: 'add-name' } });
      var nameField = h('div', { class: 'field' }, h('label', { for: 'cs-add-name', htmlFor: 'cs-add-name', text: t('cs.add.name') }), name);
      function sync() { var x = M.typeOf(selT.value); nameField.hidden = !!(x && x.wired); }
      selT.addEventListener('change', sync); sync();
      var ok = h('button', { class: 'btn btn--primary', type: 'button', data: { part: 'add-ok' }, text: t('cs.add.create') });
      function go() {
        var type = selT.value, x = M.typeOf(type);
        if (!N.bridge.up()) { N.toast('cs.nobridge', { kind: 'warn' }); return; }
        ok.disabled = true;
        act({ op: 'set', type: type, title: x && x.wired ? undefined : name.value.trim() }, { focus: null }).then(function (r) {
          close(); if (r && r.set) { F.open[r.set] = true; if (!(x && x.wired)) { renderFree(); focus('[data-set="' + r.set + '"] [data-part="set-title"]'); } }
        }, function () { ok.disabled = false; });
      }
      ok.addEventListener('click', go);
      name.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); go(); } });
      return h('div', { class: 'tsheet__form' }, h('div', { class: 'field' }, h('label', { for: 'cs-add-type', htmlFor: 'cs-add-type', text: t('cs.add.type') }), selT), nameField,
        h('div', { class: 'row' }, ok, h('button', { class: 'btn', type: 'button', text: t('cs.add.cancel'), on: { click: close } })));
    }, { part: 'add-sheet' });
  }

  /* ---------------------------------------------------------------- the preview sheet */
  function loadPreview() {
    if (!N.bridge.up()) { F.pv.data = null; renderPreview(); return Promise.resolve(); }
    return call('creds.preview').then(function (d) { F.pv.data = d; if (F.pv.fill) F.pv.fill(); renderPreview(); }, fail);
  }
  function stamp(iso) { if (!iso) return ''; try { return new Date(iso).toLocaleDateString(lang() === 'ar' ? 'ar' : 'en-GB', { year: 'numeric', month: 'short', day: 'numeric' }); } catch (e) { return iso.slice(0, 10); } }
  function pvRow(p, s, e, r) {
    var lab = lang() === 'ar' && r.label_ar ? r.label_ar : r.label || r.key;
    var val = h('div', { class: 'cs-pv-val' });
    if (r.kind === 'secret') {
      var inp = h('input', { class: 'input', type: 'password', readonly: true, value: '••••', attrs: { dir: 'ltr', 'aria-label': lab }, data: { part: 'pv-secret' } });
      var eye = eyeBtn();
      eye.addEventListener('click', function () {
        N.ui.reveal(inp, eye, { showKey: 'cs.row.reveal', hideKey: 'cs.row.hide', fail: fail,
          load: function () { return call('creds.reveal', s.wired ? { project: p.project, group: s.id, account: e.id, key: r.key } : { project: p.project, set: s.id, entry: e.id, row: r.key }).then(function (x) { return x.value; }); },
          onShow: function (v) { inp.value = v; }, onMask: function (i) { i.value = '••••'; } });
      });
      val.appendChild(h('div', { class: 'field__ctl', attrs: { dir: 'ltr' } }, inp, eye));
    } else if (r.kind === 'image' && r.file) {
      var img = h('img', { class: 'cs-thumb', attrs: { alt: t('cs.pv.img', { t: lab }), hidden: '' }, data: { part: 'pv-thumb' } });
      call('creds.file.get', { project: p.project, set: s.id, entry: e.id, row: r.key }).then(function (x) { img.src = x.data_url; img.removeAttribute('hidden'); }, function () { /* none */ });
      val.append(img, h('span', { class: 'muted', text: r.file.name }));
    } else if (r.kind === 'file') {
      val.append(h('span', { class: 'muted', text: r.file ? r.file.name : t('cs.row.noFile') }), r.file ? h('span', { class: 'chip chip--default', text: t('cs.row.protected') }) : null);
    } else if (r.kind === 'multiline') val.appendChild(h('pre', { class: 'cs-pre', text: r.value || '' }));
    else val.appendChild(h('code', { class: 'cs-code', attrs: { dir: r.kind === 'text' ? 'auto' : 'ltr' }, text: r.value || '' }));
    return h('div', { class: 'cs-pv-row', data: { row: r.key, kind: r.kind } }, h('span', { class: 'cs-pv-label', text: lab }), val);
  }
  function pvSet(p, s) {
    var type = M.typeOf(s.type), ents = s.entries || [];
    var body = h('div', { class: 'group__body' });
    if (s.notes) body.appendChild(h('pre', { class: 'cs-pre cs-pv-notes', text: s.notes }));
    if (s.restricted) body.appendChild(h('p', { class: 'muted', text: t('cs.set.owner') }));
    ents.forEach(function (e) {
      body.appendChild(h('section', { class: 'card paths cs-pv-entry', data: { entry: e.id } },
        h('div', { class: 'row' }, h('span', { class: 'badge num', text: String(e.n) }), h('strong', { text: (lang() === 'ar' ? e.title_ar : e.title) || e.title }),
          h('span', { class: 'chip ' + (e.role === 'primary' ? 'chip--edited' : 'chip--default'), text: t(e.role === 'primary' ? 'cs.entry.primary' : 'cs.entry.backup') })),
        e.notes ? h('pre', { class: 'cs-pre', text: e.notes }) : null,
        e.rows.length ? h('div', { class: 'cs-pv-rows' }, e.rows.map(function (r) { return pvRow(p, s, e, r); })) : h('p', { class: 'muted', text: t('cs.pv.noRows') })));
    });
    var title = lang() === 'ar' && s.title_ar ? s.title_ar : s.title;
    return h('details', { class: 'group cs-pv-set', data: { set: s.id, type: s.type, project: p.project } },
      h('summary', null, h('span', { class: 'cs-ico', attrs: { 'aria-hidden': 'true' } }, ic(type ? type.icon : 'note', 24)), h('span', { class: 'group__name', text: title }),
        h('span', { class: 'chip chip--default', text: cnt('cs.set.count', ents.length) }), h('span', { class: 'chev' }, ic('chevron', 20))), body);
  }
  function renderPreview() {
    var box = el.pvList; if (!box) return;
    N.ui.mask(); N.dom.clear(box);
    var d = F.pv.data;
    if (!d) { box.appendChild(h('p', { class: 'muted', text: t(N.bridge.up() ? 'cs.pv.empty' : 'cs.nobridge') })); return; }
    var items = [];
    d.projects.forEach(function (p) { p.sets.forEach(function (s) { items.push({ project: p.project, projectName: p.name, set: s }); }); });
    var rows = M.previewRows(items, F.pv.sort, { project: F.pv.project, type: F.pv.type, secrets: F.pv.secrets, q: F.pv.q });
    if (!rows.length) { box.appendChild(h('p', { class: 'muted', data: { part: 'pv-empty' }, text: t('cs.pv.empty') })); return; }
    /* categories: project, then type; the sort decides the order inside them */
    var groups = [], seen = {};
    rows.forEach(function (r) { var k = r.project + '|' + r.set.type; if (!seen[k]) { seen[k] = { project: r.project, projectName: r.projectName, type: r.set.type, rows: [] }; groups.push(seen[k]); } seen[k].rows.push(r); });
    groups.sort(function (a, b) { var x = a.projectName.toLowerCase(), y = b.projectName.toLowerCase(); return (x < y ? -1 : x > y ? 1 : 0); });
    var lastP = null;
    groups.forEach(function (g) {
      if (g.project !== lastP) { lastP = g.project; box.appendChild(h('h3', { class: 'cs-pv-project', data: { project: g.project }, text: g.projectName })); }
      var sets = h('div', { class: 'cs-pv-sets' });
      g.rows.forEach(function (r) {
        var card = pvSet({ project: r.project }, r.set);
        if (!r.set.wired) card.querySelector('summary').insertBefore(h('span', { class: 'muted cs-pv-changed', text: r.changed ? t('cs.pv.changed', { d: stamp(r.changed) }) : t('cs.pv.never') }), card.querySelector('.chev'));   /* a wired set has no stamp */
        sets.appendChild(card);
      });
      box.appendChild(h('section', { class: 'cs-pv-cat', data: { project: g.project, type: g.type } },
        h('h4', { class: 'cs-pv-type' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ic((M.typeOf(g.type) || { icon: 'note' }).icon, 20)), ' ', typeName(g.type), ' ', h('span', { class: 'muted', text: cnt('cs.pv.count', g.rows.length) })), sets));
    });
  }
  function buildPreview() {
    var d = F.pv, types = [];
    var sortSeg = N.dom.seg('cs.pv.sort', [{ value: 'title', key: 'cs.pv.sort.title' }, { value: 'type', key: 'cs.pv.sort.type' }, { value: 'updated', key: 'cs.pv.sort.updated' }, { value: 'project', key: 'cs.pv.sort.project' }], d.sort, function (v) { d.sort = v; N.ls.set('njqa:cred-sort', v); renderPreview(); });
    var proj = h('select', { class: 'input', id: 'cs-pv-project', attrs: { 'aria-label': t('cs.pv.project') }, data: { part: 'pv-project' } });
    var type = h('select', { class: 'input', id: 'cs-pv-type', attrs: { 'aria-label': t('cs.pv.type') }, data: { part: 'pv-type' } });
    var swId = 'cs-pv-secrets', sec = h('input', { type: 'checkbox', id: swId, class: 'switch__box', role: 'switch', data: { part: 'pv-secrets' }, attrs: { 'aria-label': t('cs.pv.secrets') } });
    var q = h('input', { class: 'input', id: 'cs-pv-q', type: 'search', spellcheck: false, attrs: { dir: 'auto', placeholder: t('cs.pv.searchPh'), 'aria-label': t('cs.pv.search') }, data: { part: 'pv-q' } });
    function fill() {
      var pd = F.pv.data, ps = pd ? pd.projects : [], ty = {};
      N.dom.clear(proj); proj.appendChild(h('option', { value: '' }, t('cs.pv.all'))); ps.forEach(function (p) { proj.appendChild(h('option', { value: p.project }, p.name)); });
      ps.forEach(function (p) { p.sets.forEach(function (s) { ty[s.type] = 1; }); });
      N.dom.clear(type); type.appendChild(h('option', { value: '' }, t('cs.pv.all')));
      M.CATS.forEach(function (c) {   // one group per category present: «all of it», then its types in QA order
        var ks = Object.keys(ty).filter(function (k) { return M.catOf(k) === c.id; }).sort(function (a, b) { return M.typeRank(a) - M.typeRank(b); });
        if (!ks.length) return;
        var name = lang() === 'ar' ? c.label_ar : c.label_en;
        type.appendChild(h('optgroup', { attrs: { label: name } }, [h('option', { value: 'cat:' + c.id }, t('cs.pv.allOf', { c: name }))].concat(ks.map(function (k) { return h('option', { value: k }, typeName(k)); }))));
      });
      proj.value = F.pv.project; type.value = F.pv.type;
    }
    F.pv.fill = fill;
    proj.addEventListener('change', function () { F.pv.project = proj.value; renderPreview(); });
    type.addEventListener('change', function () { F.pv.type = type.value; renderPreview(); });
    sec.addEventListener('change', function () { F.pv.secrets = sec.checked; renderPreview(); });
    var qt; q.addEventListener('input', function () { clearTimeout(qt); qt = setTimeout(function () { F.pv.q = q.value; renderPreview(); }, 120); });
    el.pvList = h('div', { class: 'cs-pv-list', attrs: { 'aria-live': 'polite' } });
    return h('section', { class: 'cs-pv', id: 'cred-preview', attrs: { 'aria-labelledby': 'cs-pv-h' }, hidden: F.mode !== 'preview' },
      h('h3', { id: 'cs-pv-h', text: t('cs.pv.title') }), h('p', { class: 'muted', text: t('cs.pv.sub') }),
      h('div', { class: 'cs-pv-bar' }, h('div', { class: 'field cs-pv-sort' }, h('div', { class: 'field__top' }, h('label', { text: t('cs.pv.sort') })), sortSeg.el),
        h('div', { class: 'field' }, h('label', { for: 'cs-pv-project', htmlFor: 'cs-pv-project', text: t('cs.pv.project') }), proj),
        h('div', { class: 'field' }, h('label', { for: 'cs-pv-type', htmlFor: 'cs-pv-type', text: t('cs.pv.type') }), type),
        h('div', { class: 'field' }, h('div', { class: 'row' }, h('label', { class: 'switch', for: swId, htmlFor: swId }, sec, h('span', { class: 'switch__track', attrs: { 'aria-hidden': 'true' } }, h('span', { class: 'switch__thumb' }))), h('label', { for: swId, htmlFor: swId, text: t('cs.pv.secrets') }))),
        h('div', { class: 'field cs-pv-q' }, h('label', { for: 'cs-pv-q', htmlFor: 'cs-pv-q', text: t('cs.pv.search') }), q)),
      el.pvList);
  }
  /* ---------------------------------------------------------------- the shell of it: mode bar, add button, containers */
  function setMode(m) {
    F.mode = m === 'preview' ? 'preview' : 'edit'; N.ls.set('njqa:cred-mode', F.mode);
    var pv = F.mode === 'preview';
    if (el.wired) el.wired.hidden = pv;
    if (el.free) el.free.hidden = pv;
    if (el.empty) el.empty.hidden = pv || el.empty.hidden;
    if (el.addbar) el.addbar.hidden = pv;
    if (el.preview) el.preview.hidden = !pv;
    if (el.mode) el.mode.set(F.mode);
    if (pv) loadPreview(); else { N.ui.mask(); renderEmpty(); }
  }
  ST.setsBar = function (wiredEl) {
    el.wired = wiredEl;
    el.mode = N.dom.seg('cs.mode.label', [{ value: 'edit', key: 'cs.mode.edit' }, { value: 'preview', key: 'cs.mode.preview' }], F.mode, setMode);
    el.add = h('button', { class: 'btn btn--primary', type: 'button', data: { act: 'cred-add-set' }, text: t('cs.addSet'), on: { click: addSetSheet } });
    el.addbar = h('div', { class: 'row cs-addbar' }, el.add);
    return h('div', { class: 'cs-bar' }, el.mode.el, el.addbar);
  };
  ST.setsBody = function () {
    el.free = h('div', { class: 'groups cs-free', id: 'cred-free' });
    el.empty = h('div', { class: 'cs-empty card', hidden: true, data: { part: 'empty' } }, h('p', { text: t('cs.empty') }), h('p', { class: 'muted', text: t('cs.empty.hint') }));
    el.preview = buildPreview();
    return [el.empty, el.free, el.preview];
  };
  ST.setsReload = function () { applyPresence(); return load().then(function () { if (F.mode === 'preview') return loadPreview(); }); };
  ST.setsMode = function () { setMode(F.mode); };

  /* the project on screen changed, or the files were re-read: re-filter the wired groups and re-read the sets */
  var baseReload = ST.reloadCreds;
  ST.reloadCreds = function () { baseReload(); ST.setsReload(); };
  N.i18n.onChange(function () { if (el.free) { renderFree(); F.drawn = pid() + '|' + lang(); if (F.pv.fill) F.pv.fill(); renderPreview(); } });
  N.bridge.onState(function () { if (el.free && N.bridge.up()) { applyPresence(); load(); if (F.mode === 'preview') loadPreview(); } });
  /* print is not offered: the sheet is for reading on the screen */
  var css = document.createElement('style'); css.textContent = '@media print { #cred-preview, #cred-free { display: none !important; } }'; document.head.appendChild(css);
})(window.NJQA);
