/* Dialogs and the secret-reveal behaviour that many tabs share, loaded before every component that opens one.
     N.ui.sheet(title, build(close) -> body, {part})   a modal dialog (focus trapped, Esc, backdrop click and the X close it; focus goes back to the
                                                       opener); mark the control that should have the focus when it opens with autofocus
     N.ui.askName(title, value, onSave)                one-field dialog
     N.ui.confirmDelete(name, body, onYes)             delete dialog, the safe choice has the focus
     N.ui.progress(pct, label) / N.ui.freshJob(status)  the .upd-bar of the update and export cards; a job result shows for 15 minutes
     N.ui.charOf(agent)                                the crew character id of an agent or a work entry ('silver' when unknown)
     N.ui.reveal(input, btn, o)                        show a secret in `input` for 10 s, one at a time, masked again when the window is hidden;
                                                       o = {showKey, hideKey, load(): Promise<value>, onShow(value), onMask(input)} */
(function (N) {
  'use strict';
  var h = N.dom.h, seq = 0;
  N.ui = N.ui || {};
  function t(k, p) { return N.t(k, p); }

  function sheet(title, build, o) {
    var id = 'sheet-h' + (++seq), from = document.activeElement;
    var dlg = h('dialog', { class: 'sheet tsheet', attrs: { 'aria-labelledby': id }, data: o && o.part ? { part: o.part } : null });
    function close() { if (dlg.open) dlg.close(); }
    dlg.addEventListener('close', function () { if (dlg.parentNode) dlg.parentNode.removeChild(dlg); if (from && from.isConnected && from.focus) from.focus(); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
    dlg.appendChild(h('header', { class: 'sheet__head' }, h('h2', { id: id }, title),
      h('button', { class: 'btn btn--ghost', type: 'button', attrs: { 'aria-label': t('act.close') }, on: { click: close } }, N.dom.icon('x', 24))));
    dlg.appendChild(h('div', { class: 'sheet__body' }, build(close)));
    document.body.appendChild(dlg);
    dlg.showModal();
    return dlg;
  }
  function askName(title, value, onSave) {
    var inp;
    sheet(title, function (close) {
      inp = h('input', { class: 'input', type: 'text', value: value || '', attrs: { maxlength: '120', 'aria-label': t('org.name'), dir: 'auto', autofocus: true } });
      var save = h('button', { type: 'button', class: 'btn btn--primary', data: { act: 'save' }, on: { click: go } }, t(value ? 'org.save' : 'org.create'));
      function go() { var v = inp.value.trim(); if (!v) { inp.setAttribute('aria-invalid', 'true'); inp.focus(); return; } close(); onSave(v); }
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      return h('div', { class: 'tsheet__form' }, h('label', { class: 'field__label' }, t('org.name')), inp,
        h('div', { class: 'row' }, save, h('button', { type: 'button', class: 'btn', on: { click: close } }, t('org.cancel'))));
    });
    inp.select();
  }
  function confirmDelete(name, body, onYes) {
    sheet(t('org.del.title', { name: name }), function (close) {
      var yes = h('button', { type: 'button', class: 'btn', data: { act: 'delete' }, on: { click: function () { close(); onYes(); } } }, ':trash: ', t('org.delete'));
      var no = h('button', { type: 'button', class: 'btn btn--primary', attrs: { autofocus: true }, on: { click: close } }, t('org.cancel'));
      return h('div', { class: 'tsheet__form' }, h('p', { class: 'read' }, body), h('div', { class: 'row' }, no, yes));
    });
  }

  /* ---- reveal: one secret at a time, masked after 10 s, when the window is hidden, and when asked ---- */
  var cur = null;   // {input, btn, o, timer}
  var rseq = 0, pendingInput = null;   // a reveal whose load() has not answered yet: masking or a newer reveal makes its answer stale
  function paint(btn, on, o) {
    var key = on ? o.hideKey : o.showKey;
    btn.setAttribute('aria-pressed', on ? 'true' : 'false'); btn.replaceChildren(N.dom.icon(on ? 'eye-off' : 'eye', 20, 'icon-btn__glyph'));   /* the glyph class keeps it above the hover plate (QA-12) */
    btn.setAttribute('aria-label', t(key)); btn.setAttribute('title', t(key));
  }
  function mask(input) {
    if (!input || pendingInput === input) { rseq++; pendingInput = null; }
    if (!cur || (input && cur.input !== input)) return;
    var c = cur; cur = null; clearTimeout(c.timer);
    c.input.type = 'password'; paint(c.btn, false, c.o);
    if (c.o.onMask) c.o.onMask(c.input);
  }
  function reveal(input, btn, o) {
    if ((cur && cur.input === input) || pendingInput === input) { mask(input); return; }
    mask();
    var my = ++rseq; pendingInput = input;
    function show(v) {
      if (my !== rseq) return;
      pendingInput = null;
      input.type = 'text'; if (o.onShow) o.onShow(v); paint(btn, true, o);
      cur = { input: input, btn: btn, o: o, timer: setTimeout(mask, 10000) };
    }
    if (o.load) o.load().then(show, function (e) { if (my === rseq) pendingInput = null; if (o.fail) return o.fail(e); throw e; }); else show();
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') mask(); });

  /* the progress bar of the update and export cards (.upd-bar), and the rule that a finished job shows for 15 minutes (older is history, not news) */
  function progress(pct, label) {
    return h('div', { class: 'upd-bar', role: 'progressbar', attrs: { 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(pct)), 'aria-label': label } },
      h('span', { class: 'upd-bar__fill', style: { 'inline-size': Math.max(2, Math.min(100, pct)) + '%' } }));
  }
  function freshJob(s) { return !!(s && s.state && s.state !== 'idle' && (s.running || Date.now() - new Date(s.at || 0).getTime() < 900000)); }

  /* the crew's character of an agent or a work entry: the registry's ids (brand/characters, loaded before this file); 'other' and anything unknown is the silver one */
  var CHARS = Object.keys(window.NJQA_CHARACTERS || {});
  function charOf(a) { var c = a && (a.character || a.type); if (c === 'other') c = 'silver'; return CHARS.indexOf(c) >= 0 ? c : 'silver'; }

  function bdiNum(x) { return h('bdi', { dir: 'ltr', class: 'num' }, String(x)); }   /* a number that keeps its left-to-right order inside Arabic text */

  N.ui.bdiNum = bdiNum; N.ui.charOf = charOf; N.ui.sheet = sheet; N.ui.progress = progress; N.ui.freshJob = freshJob; N.ui.askName = askName; N.ui.confirmDelete = confirmDelete;
  N.ui.reveal = reveal; N.ui.revealed = function (input) { return !!cur && cur.input === input; }; N.ui.mask = mask;
})(window.NJQA);
