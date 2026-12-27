/* Workbench chat (W-P1, reworked W-C 2026-11-12): Claude's streamed answer, a :done: Allow / :not-fixed: Deny card for every tool request (file edits as a diff with Accept / Reject), Stop,
   new chat, past chats (search, rename, delete). The composer works like the Claude panel of VS Code: Enter sends, Shift+Enter is a new line, the box grows, Esc stops,
   ↑ recalls the last message, a draft is kept per chat, @ attaches a file of the open folders, / opens the commands and skills, the model and permission pickers sit under the box.
   UX rework 2026-11-18 (for a person who is not technical): the state is one plain sentence above the box («Claude يعمل الآن / ينتظر موافقتك / انتهى»),
   an approval card says in plain words what Claude wants and what changes with one «موافق» / «لا» and the raw request under «التفاصيل», and the
   developer controls (folder, when to ask, machine access, model, context meter, shortcuts) sit in the «:settings: متقدم» fold under the box (kept open per browser).
   The session lives in the bridge (mcp/lib/wb-chat.mjs, one per tab id); this file only draws its log and sends the clicks.
     N.wb                    shared state of the Workbench: tab id, the added folders, call(op,args) (bridge call + error toast), on/emit
     N.wbChat.create(host)   builds the chat pane into host; returns {load(), redraw()} */
(function (N) {
  'use strict';
  var WC = N.wbChatS || (N.wbChatS = {});

  var h = N.dom.h;
  var t = function (k, p) { return N.t(k, p); };

  var subs = {};
  N.wb = {
    tab: 'main', folders: [],
    on: function (k, fn) { (subs[k] = subs[k] || []).push(fn); },
    emit: function (k, v) { (subs[k] || []).slice().forEach(function (fn) { try { fn(v); } catch (e) { console.error('[wb] ' + k, e); } }); },
    fail: function (e) { N.toast('wb.err', { kind: 'error', params: { msg: N.bridge.errText(e) } }); },
    call: function (op, args) { return N.bridge.call(op, args).catch(function (e) { N.wb.fail(e); throw e; }); },
    /* the «:settings: متقدم» folds of the Workbench (chat options, add / remove an add-on): one answer per browser, so a developer opens them once */
    adv: function (v) { if (v === undefined) return store('njqa:wb-adv') === '1'; store('njqa:wb-adv', v ? '1' : null); },
    loadFolders: function () { return N.bridge.call('wb.folders.get').then(function (r) { N.wb.folders = r.folders || []; N.wb.emit('folders', N.wb.folders); return N.wb.folders; }); }
  };
  N.bridge.on('wb', function (ev) { if (ev && ev.op === 'changed' && ev.what === 'folders') N.wb.loadFolders().catch(function () {}); N.wb.emit('event', ev); });

  /* The SDK's PermissionMode values (checked against the Agent SDK docs 2026-11-19): Shift+Tab cycles the first four; bypassPermissions is chosen on purpose from the list */
  WC.MODES = ['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions'];
  WC.CYCLE = WC.MODES.slice(0, 4);
  WC.MODE_ICON = { default: '\u270b', acceptEdits: '\u270f\ufe0f', plan: '\ud83d\uddfa\ufe0f', auto: '\ud83e\udd16', bypassPermissions: '\u26a0\ufe0f' };
  WC.FALLBACK_MODELS = ['', 'haiku', 'sonnet', 'opus'];
  /* Every Claude model still served, by family, newest first (Nader 2026-11-18: «by version, latest on top, under the 4 models»).
     Source: the Claude API model table (active + deprecated-but-served, 2026-12-22); retired models are left out. The bridge
     accepts any claude-… id. A model the SDK reports that is not listed here shows under «أخرى». */
  WC.CATALOG = [
    { family: 'fable', models: [['claude-fable-5-2', 'Fable 5.2'], ['claude-fable-5-1', 'Fable 5.1'], ['claude-fable-5', 'Fable 5']] },
    { family: 'opus', models: [['claude-opus-5-6', 'Opus 5.6'], ['claude-opus-5-5', 'Opus 5.5'], ['claude-opus-5', 'Opus 5'], ['claude-opus-4-8', 'Opus 4.8'], ['claude-opus-4-7', 'Opus 4.7'], ['claude-opus-4-6', 'Opus 4.6'], ['claude-opus-4-5', 'Opus 4.5']] },
    { family: 'sonnet', models: [['claude-sonnet-5-6', 'Sonnet 5.6'], ['claude-sonnet-5-5', 'Sonnet 5.5'], ['claude-sonnet-5', 'Sonnet 5'], ['claude-sonnet-4-6', 'Sonnet 4.6'], ['claude-sonnet-4-5', 'Sonnet 4.5']] },
    { family: 'haiku', models: [['claude-haiku-5-5', 'Haiku 5.5'], ['claude-haiku-4-5', 'Haiku 4.5']] },
  ];
  WC.BUILTIN = ['new', 'clear', 'resume', 'model', 'mode', 'help'];
  var IMG_OK = /^image\/(png|jpeg|gif|webp)$/;
  WC.MAX_IMG = 4 * 1024 * 1024;
  var MAX_IMGS = 3;

  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null || v === '') localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private window or blocked storage: no draft */ } return null; }
  function copyText(text, done) {
    N.dom.copyText(text).then(done);
  }
  function fmtK(n) { return n >= 1000 ? (Math.round(n / 100) / 10) + 'k' : String(n); }

  /* ---------------- a line diff for the file-edit cards: [{k:' '|'-'|'+', s}] (common start and end trimmed, then a longest-common-subsequence on the middle) */
  function lineDiff(a, b) {
    var x = a ? a.split('\n') : [], y = b ? b.split('\n') : [], out = [], s = 0, i, j;
    while (s < x.length && s < y.length && x[s] === y[s]) s++;
    var e = 0; while (e < x.length - s && e < y.length - s && x[x.length - 1 - e] === y[y.length - 1 - e]) e++;
    var mx = x.slice(s, x.length - e), my = y.slice(s, y.length - e), n = mx.length, m = my.length;
    for (i = 0; i < s; i++) out.push({ k: ' ', s: x[i] });
    if (n * m > 160000) { mx.forEach(function (l) { out.push({ k: '-', s: l }); }); my.forEach(function (l) { out.push({ k: '+', s: l }); }); }
    else {
      var L = []; for (i = 0; i <= n; i++) L.push(new Uint16Array(m + 1));
      for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) L[i][j] = mx[i] === my[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      i = 0; j = 0;
      while (i < n && j < m) { if (mx[i] === my[j]) { out.push({ k: ' ', s: mx[i] }); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push({ k: '-', s: mx[i++] }); else out.push({ k: '+', s: my[j++] }); }
      while (i < n) out.push({ k: '-', s: mx[i++] }); while (j < m) out.push({ k: '+', s: my[j++] });
    }
    for (i = x.length - e; i < x.length; i++) out.push({ k: ' ', s: x[i] });
    return out;
  }
  /* long runs of unchanged lines fold to 3 lines of context on each side */
  function fold(rows) {
    var out = [], i = 0, j;
    while (i < rows.length) {
      if (rows[i].k !== ' ') { out.push(rows[i++]); continue; }
      j = i; while (j < rows.length && rows[j].k === ' ') j++;
      if (j - i > 7) { out = out.concat(rows.slice(i, i + 3)); out.push({ k: '~', n: j - i - 6 }); out = out.concat(rows.slice(j - 3, j)); } else out = out.concat(rows.slice(i, j));
      i = j;
    }
    return out;
  }
  /* a path inside an added folder shows as «folder/rel» (the full path stays in the tooltip) */
  function shortPath(p) {
    var a = String(p).toLowerCase(), f = N.wb.folders.filter(function (x) { var b = x.path.toLowerCase(); return a.indexOf(b) === 0 && (a.length === b.length || /[\\/]/.test(a.charAt(b.length))); })[0];
    return f ? f.name + String(p).slice(f.path.length).replace(/\\/g, '/') : p;
  }
  function diffBox(edit) {
    var box = h('div', { class: 'wb-diff', attrs: { dir: 'ltr', role: 'group', 'aria-label': t('wbc.diff.aria', { file: edit.file }) } },
      h('div', { class: 'wb-diff__file', attrs: { title: edit.file } }, shortPath(edit.file), edit.hunks[0] && edit.hunks[0].created ? h('span', { class: 'wb-diff__tag' }, ' · ' + t('wbc.diff.new')) : edit.kind === 'write' ? h('span', { class: 'wb-diff__tag' }, ' · ' + t('wbc.diff.write')) : null));
    edit.hunks.forEach(function (hk, n) {
      var rows = fold(lineDiff(hk.o, hk.n)), body = h('div', { class: 'wb-diff__hunk' });
      if (!rows.length) body.appendChild(h('div', { class: 'wb-diff__l wb-diff__l--ctx' }, h('span', { class: 'wb-diff__tx' }, t('wbc.diff.none'))));
      rows.forEach(function (r) {
        if (r.k === '~') { body.appendChild(h('div', { class: 'wb-diff__l wb-diff__l--fold' }, h('span', { class: 'wb-diff__sg' }, '⋯'), h('span', { class: 'wb-diff__tx' }, t('wbc.diff.more', { n: r.n })))); return; }
        body.appendChild(h('div', { class: 'wb-diff__l wb-diff__l--' + (r.k === '+' ? 'add' : r.k === '-' ? 'del' : 'ctx') }, h('span', { class: 'wb-diff__sg', attrs: { 'aria-hidden': 'true' } }, r.k === '+' ? '+' : r.k === '-' ? '−' : ' '), h('span', { class: 'wb-diff__tx' }, r.s === '' ? ' ' : r.s)));
      });
      if (n) box.appendChild(h('div', { class: 'wb-diff__sep' }));
      box.appendChild(body);
    });
    return box;
  }
  /* plain words for a tool: what kind of thing it does, the add-on it belongs to, and its input when the bridge sent whole JSON */
  function kindOf(tool) {
    if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool)) return 'edit';
    if (/^(Bash|PowerShell|BashOutput|KillShell|KillBash)$/.test(tool)) return 'cmd';
    if (/^(Read|NotebookRead)$/.test(tool)) return 'read';
    if (/^(Glob|Grep|LS)$/.test(tool)) return 'search';
    if (tool === 'WebFetch') return 'web';
    if (tool === 'WebSearch') return 'websearch';
    if (/^mcp__/.test(tool)) return 'addon';
    if (/^(Task|Agent)$/.test(tool)) return 'helper';
    return 'other';
  }
  function addonName(tool) { var m = /^mcp__(.+?)__/.exec(tool); return m ? m[1] : tool; }
  function inputOf(raw) {   /* the bridge clips a long input, so the JSON may be cut: then only the file path is recovered */
    try { var o = JSON.parse(raw); return o && typeof o === 'object' ? o : {}; } catch (e) { /* clipped */ }
    var m = /"(?:file_path|path|notebook_path)"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(raw || ''), out = {};
    if (m) { try { out.file_path = JSON.parse(m[1]); } catch (e2) { /* no path */ } }
    return out;
  }
  function baseName(p) { return String(p || '').split(/[\\/]/).pop(); }
  function didLabel(name) { var k = kindOf(name); return k === 'other' ? name : t('wbc.did.' + (k === 'websearch' ? 'web' : k), { name: addonName(name) }); }
  /* the question and the «what changes» line of an approval card */
  function askText(it, edit) {
    var k = kindOf(it.tool), inp = inputOf(it.input), file = baseName((edit && edit.file) || inp.file_path || inp.path || inp.notebook_path), q, fx, why = '';
    if (k === 'edit') {
      var created = !!(edit && edit.hunks[0] && edit.hunks[0].created), add = 0, del = 0;
      if (edit) edit.hunks.forEach(function (hk) { lineDiff(hk.o, hk.n).forEach(function (r) { if (r.k === '+') add++; else if (r.k === '-') del++; }); });
      q = t(created ? 'wbc.ask.create' : 'wbc.ask.edit', { file: file });
      fx = !edit ? t('wbc.fx.other') : created ? t('wbc.fx.create') : t('wbc.fx.edit', { add: add, del: del });
    }
    else if (k === 'cmd') { q = t('wbc.ask.cmd'); fx = t('wbc.fx.cmd'); why = typeof inp.description === 'string' ? inp.description : ''; }
    else if (k === 'read') { q = file ? t('wbc.ask.read', { file: file }) : t('wbc.ask.search'); fx = t('wbc.fx.read'); }
    else if (k === 'search') { q = t('wbc.ask.search'); fx = t('wbc.fx.read'); }
    else if (k === 'web' || k === 'websearch') { q = t('wbc.ask.' + k); fx = t('wbc.fx.web'); }
    else if (k === 'addon') { q = t('wbc.ask.addon', { name: addonName(it.tool) }); fx = t('wbc.fx.addon'); }
    else if (k === 'helper') { q = t('wbc.ask.helper'); fx = t('wbc.fx.other'); }
    else { q = t('wbc.ask.other', { tool: it.tool }); fx = t('wbc.fx.other'); }
    return { kind: k, q: q, fx: fx, why: why };
  }
  function detailsOf(e) { return (e.matches && e.matches('details') ? [e] : []).concat([].slice.call(e.querySelectorAll('details'))); }

  /* the image rule of the composer: png, jpeg, gif or webp, at most 4 MB each and 3 per message */
  WC.imgBad = function (f, have) { return !IMG_OK.test(f.type) || f.size > WC.MAX_IMG || have >= MAX_IMGS; };
  WC.store = store; WC.fmtK = fmtK; WC.detailsOf = detailsOf; WC.copyText = copyText; WC.diffBox = diffBox; WC.didLabel = didLabel; WC.askText = askText;
})(window.NJQA);
