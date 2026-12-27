/* Work card (P2, E4): one compact card per work on «الآن». The same ten blocks in the same order on EVERY card (OCD), the state first (ADHD):
     1 state (emoji + word)   2 project › work name (opens the focus view)   3 preset emoji, type, platform chips   4 current stage
     5 crew faces with state   6 needs-you / :key: OTP   7 :wall: walls   8 items done / total   9 token bar   10 actions
   Sort: needs-you first, then running, waiting, walls, failed, paused, done, archived; stable by project, then name.
   N.ui.workItems(runs) -> [{id, run, s, vm}]   N.ui.workCard(vm) -> article.work   N.ui.workSort(items)   N.ui.workNew()   N.ui.workDo(vm, action)
   A card never holds service-card markup: the focus view (tabs/live.js) draws the full service card for the one work. */
(function (N) {
  'use strict';
  var h = N.dom.h;
  N.ui = N.ui || {};

  var LIVE_ST = { working: 1, sleeping: 1, walled: 1, reported: 1 };
  var ROLE_ORDER = { leader: 0, tester: 1, fast: 1, scavenger: 2, harvester: 3, automator: 3.5, judge: 3.6, scribe: 3.7, data: 3.8, regression: 3.85, security: 3.9, maintainer: 3.95, other: 4, monitor: 5, director: 6 };   /* 3.5: Sani sits after the harvester; 4 stays the place of every unlisted type */
  /* state -> [emoji, colour token, sort rank]; needs and OTP are the same rank (an OTP is a need) */
  var STATE = { needs: [':waiting:', 'blocked', 0], otp: [':key:', 'blocked', 0], running: [':dot:', 'running', 1], waiting: [':waiting:', 'waiting', 2], wall: [':wall:', 'wall', 3],
    failed: [':not-fixed:', 'not-fixed', 4], paused: [':pause:', 'waiting', 5], done: [':done:', 'fixed', 6], archived: [':archive:', 'waiting', 7] };
  var STATES = ['needs', 'otp', 'running', 'waiting', 'wall', 'failed', 'paused', 'done', 'archived'];
  var TYPE_EMO = { web: ':language:', saas: ':language:', mobile: ':mobile:', desktop: ':desktop:', cli: ':terminal:', skill: ':puzzle:', library: ':book:', document: ':doc:', media: ':film:', idea: ':bulb:', other: ':flask:' };
  var TYPES = ['web', 'saas', 'mobile', 'desktop', 'cli', 'skill', 'library', 'document', 'media', 'idea', 'other'];
  var PLAT_EMO = { web: ':language:', windows: ':desktop:', macos: ':desktop:', linux: ':desktop:', android: ':agent:', ios: ':mobile:' };
  var PLATS = ['web', 'windows', 'macos', 'linux', 'android', 'ios'];
  var AG_EMO = { working: ':play:', sleeping: ':theme-dark:', walled: ':wall:', reported: ':note:', done: ':flag:', timeout: ':clock:', blocked: ':blocked:' };
  var AG_ORDER = ['working', 'sleeping', 'walled', 'reported', 'done', 'timeout', 'blocked'];
  var MAX_FACES = 4;   /* each face keeps its name beside it (crew.css rule), so four fit a card */

  function t(k, p) { return N.t(k, p); }
  var charOf = N.ui.charOf;
  function fmtTok(n) { return n >= 1e6 ? N.fmt.num(n / 1e6, 2) + 'M' : N.fmt.num(Math.round(n / 1000)) + 'k'; }
  function legacyWork() { return { project: 'DEMO', type: 'web', platforms: ['web'], preset: 'demo-portal', lifecycle: 'active', legacy: true }; }
  function presetsOf() { var env = N.store.get('env'); return (env && env.presets) || []; }
  /* the preset a type falls to: the one that lists it (never the DEMO one), else the exploratory «generic» */
  function presetFor(type) {
    var all = presetsOf();
    return all.filter(function (p) { return p.id !== 'demo-portal' && (p.types || [p.type]).indexOf(type) >= 0; })[0] || all.filter(function (p) { return p.id === 'generic'; })[0] || null;
  }

  /* ------------------------------------------------------------ the view model (everything a card shows, nothing else: its hash decides a redraw) */
  function stateOf(vm) {
    if (vm.lc === 'archived') return 'archived';
    if (vm.otp) return 'otp';
    if (vm.needN) return 'needs';
    if (vm.wallN) return 'wall';
    if (vm.stage === 'paused' || vm.halted) return 'paused';
    if (vm.stage === 'complete' || vm.stage === 'partial') return 'done';
    if (!vm.liveN && vm.deadN) return 'failed';
    if (vm.stage === 'intake' && !vm.liveN) return 'waiting';
    if (vm.stage === 'reviewing' && !vm.liveN) return 'needs';  // 2026-12-10: a published review with nobody working waits for Nader; it is not «يعمل»
    return 'running';
  }

  function itemOf(r, s, asking) {
    var w = s.work || legacyWork(), name = w.legacy ? (s.name_ar || s.key) : (w.name || s.name_ar || s.key);
    var agents = (r.agents || []).filter(function (a) { return a.service === s.key; }).sort(function (a, b) {
      return ((ROLE_ORDER[a.type] == null ? 4 : ROLE_ORDER[a.type]) - (ROLE_ORDER[b.type] == null ? 4 : ROLE_ORDER[b.type])) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    });
    var leased = agents.filter(function (a) { return a.lease && LIVE_ST[a.status] && a.type !== 'monitor'; });
    var needs = (r.needs || []).filter(function (n) { return n.service === s.key && N.needs.live(n); });
    var otp = needs.filter(function (n) { return n.kind === 'otp'; })[0];
    var walls = (r.walls || []).filter(function (x) { return x.service === s.key && x.state === 'open'; });
    var tk = r.tokens && r.tokens.services ? r.tokens.services[s.key] : null;
    var fresh = tk && tk.total ? tk.total.fresh : (s.tokens_total ? s.tokens_total * 1000 : 0);
    var vc = s.verdicts || {}, done = 0;
    N.verdicts.order.forEach(function (k) { done += vc[k] || 0; });
    var c = s.control, halted = !!((c && c.action !== 'resume') || s.state === 'paused');
    var counts = {};
    agents.forEach(function (a) { counts[a.status] = (counts[a.status] || 0) + 1; });
    var pe = presetsOf().filter(function (p) { return p.id === w.preset; })[0];
    var vm = {
      k: r.id + '/' + s.key, run: r.id, key: s.key, name: name, project: w.project || '', type: w.type, platforms: w.platforms || [],
      pe: pe ? pe.emoji : ':flask:', pl: pe && pe.label ? N.i18n.pick(pe.label) : '', lc: w.lifecycle || 'active', legacy: !!w.legacy, stage: s.state,
      faces: agents.slice(0, MAX_FACES).map(function (a) { return { c: charOf(a), n: a.name, st: N.ui.faceState ? N.ui.faceState(a, asking) : 'idle' }; }),
      more: Math.max(0, agents.length - MAX_FACES), counts: counts, nAg: agents.length, liveN: leased.length,
      deadN: agents.filter(function (a) { return a.status === 'timeout' || a.status === 'blocked'; }).length,
      needN: needs.length, otp: otp ? (N.ui.needsAsker ? N.ui.needsAsker(otp) || '?' : '?') : '', wallN: walls.length,
      done: done, total: s.notes_total || done, fresh: fresh, budget: ((tk && tk.budget_k) || (r.tokens && r.tokens.budget_k) || 3000) * 1000,
      fast: s.fast ? (s.fast.leaderless === true ? 'lead' : 'fast') : '', leased: leased.length > 0, halted: halted, canResume: halted && !(c && c.action === 'resume'), up: N.bridge.state(), lang: N.i18n.lang
    };
    vm.state = stateOf(vm);
    return { id: vm.k, run: r, s: s, vm: vm };
  }

  /* every open work of every run, plus the archived ones (the «:archive: مؤرشف» chip shows them; the filter bar hides them otherwise).
     A work of a 1.0 run belongs to «الآن» only while its run is active; a work somebody started with :plus: stays until it is finished. */
  function workItems(runs) {
    var out = [];
    (runs || []).forEach(function (r) {
      if (!r) return;
      var asking = {};
      (r.needs || []).forEach(function (n) { if (N.needs.live(n)) { var w = N.ui.needsAsker ? N.ui.needsAsker(n) : null; if (w) asking[w] = true; } });
      (r.services || []).forEach(function (s) {
        var w = s.work || legacyWork(), lc = w.lifecycle || 'active';
        if (lc === 'finished') return;
        if (lc === 'archived' || r.active || !w.legacy) out.push(itemOf(r, s, asking));
      });
    });
    return out;
  }
  function sortItems(items) {
    return items.slice().sort(function (a, b) {
      var d = STATE[a.vm.state][2] - STATE[b.vm.state][2]; if (d) return d;
      var p = a.vm.project.localeCompare(b.vm.project); if (p) return p;
      var n = a.vm.name.localeCompare(b.vm.name); if (n) return n;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  }

  /* ------------------------------------------------------------ words */
  function stWord(st) { return t('work.st.' + st); }
  function typeWord(x) { return N.i18n.has('work.type.' + x) ? t('work.type.' + x) : x; }
  function platWord(x) { return N.i18n.has('work.plat.' + x) ? t('work.plat.' + x) : x; }
  function statePill(st) {
    var s = STATE[st];
    return h('span', { class: 'pill st-' + s[1], data: { st: st } },
      h('span', { class: 'pill__ico', attrs: { 'aria-hidden': 'true' } }, s[0]), h('span', { class: 'pill__word', text: stWord(st) }));
  }

  /* ------------------------------------------------------------ the dialogs: confirm, type-the-key delete, the new-work form */
  function failToast(e) { N.toast('control.failed', { kind: 'error', params: { msg: N.bridge.errText(e) } }); }
  function refresh() { if (N.live && N.live.tick) N.live.tick(); }

  function confirmSheet(title, body, yesKey, onYes, o) {
    o = o || {};
    N.ui.sheet(title, function (close) {
      var yes = h('button', { type: 'button', class: 'btn' + (o.danger ? '' : ' btn--accent'), data: { act: 'confirm' }, on: { click: function () {
        yes.disabled = true; Promise.resolve(onYes()).then(function () { close(); }, function (e) { yes.disabled = false; failToast(e); }); } } }, t(yesKey));
      var no = h('button', { type: 'button', class: 'btn btn--primary', attrs: { autofocus: true }, data: { act: 'cancel' }, on: { click: close } }, t('work.confirm.no'));
      return h('div', { class: 'tsheet__form work-confirm' }, h('p', { class: 'read', dir: 'auto' }, body), h('div', { class: 'row' }, no, yes));
    });
  }

  /* «:shield: عند الطلب» (2026-11-13): agents that never run in a normal crew run (security, regression). One switch per role, default OFF, kept in
     <work>/ondemand.json by the bridge (service.ondemand; MCP twin set_on_demand). Roles, labels and reasons come from the registry the bridge reads. */
  function onDemandSheet(vm) {
    N.ui.sheet(t('work.od.title', { name: vm.name }), function (close) {
      var ar = N.i18n.lang === 'ar';
      var list = h('div', { class: 'work-od__list' }, h('p', { class: 'muted', text: t('work.od.loading') }));
      function draw(r) {
        list.replaceChildren.apply(list, (r.roles || []).map(function (o) {
          var sw = h('button', { type: 'button', class: 'btn work-od__sw' + (o.on ? ' btn--accent' : ''), data: { act: 'ondemand', role: o.role, on: o.on ? '1' : '0' }, attrs: { 'aria-pressed': o.on ? 'true' : 'false' }, on: { click: function () {
            sw.disabled = true;
            call('service.ondemand', { run: vm.run, key: vm.key, role: o.role, on: !o.on }).then(function (x) { draw(x); say(o.on ? 'work.od.done.off' : 'work.od.done.on', vm); refresh(); }, function (e) { sw.disabled = false; failToast(e); });
          } } }, t(o.on ? 'work.od.on' : 'work.od.off'));
          return h('div', { class: 'work-od__row', data: { role: o.role } },
            h('div', { class: 'work-od__head' }, h('span', { attrs: { 'aria-hidden': 'true' }, text: (o.emoji || '') + ' ' }), h('strong', { dir: 'auto', text: (ar ? o.label_ar : o.label_en) || o.role }), ' ', h('span', { class: 'muted', dir: 'auto', text: '(' + (ar ? o.name_ar : o.name) + ')' })),
            h('p', { class: 'read', dir: 'auto', text: (ar ? o.why_ar : o.why_en) || '' }), sw);
        }));
        if (!(r.roles || []).length) list.replaceChildren(h('p', { class: 'muted', text: t('work.od.none') }));
      }
      call('service.ondemand', { run: vm.run, key: vm.key }).then(draw, function (e) { failToast(e); close(); });
      var done = h('button', { type: 'button', class: 'btn btn--primary', data: { act: 'cancel' }, on: { click: close } }, t('work.od.close'));
      return h('div', { class: 'tsheet__form work-od' }, h('p', { class: 'read', dir: 'auto', text: t('work.od.body') }), list, h('div', { class: 'row' }, done));
    });
  }

  /* delete: Nader types the work key; only an exact match enables the button; the folder goes to the Recycle Bin (bridge -> workAction) */
  function deleteSheet(vm) {
    N.ui.sheet(t('work.del.title', { name: vm.name }), function (close) {
      var inp = h('input', { class: 'input work-confirm__key', type: 'text', attrs: { dir: 'ltr', 'aria-label': t('work.del.field'), autocomplete: 'off', spellcheck: 'false', autofocus: true } });
      var yes = h('button', { type: 'button', class: 'btn', disabled: true, data: { act: 'delete' }, on: { click: function () {
        if (inp.value !== vm.key) return;
        yes.disabled = true;
        N.bridge.call('work.action', { run: vm.run, key: vm.key, action: 'delete', confirm: true, confirm_key: inp.value }).then(function (r) {
          applyLocal(vm, r); close(); N.toast('work.done.delete', { params: { name: vm.name } }); refresh();
        }, function (e) { yes.disabled = false; failToast(e); });
      } } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':trash: '), t('work.del.yes'));
      inp.addEventListener('input', function () { yes.disabled = inp.value !== vm.key; });
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); if (!yes.disabled) yes.click(); } });
      var no = h('button', { type: 'button', class: 'btn btn--primary', data: { act: 'cancel' }, on: { click: close } }, t('work.confirm.no'));
      return h('div', { class: 'tsheet__form work-confirm' }, h('p', { class: 'read', dir: 'auto' }, t('work.del.body')),
        h('label', { class: 'field__label' }, t('work.del.type', { key: vm.key })), inp, h('div', { class: 'row' }, no, yes));
    });
  }

  function say(k, vm) { N.toast(k, { params: { name: vm.name } }); }
  /* a lost bridge (a stale port after sleep or a hand-over) gets one reconnect and one more try, so «تأكيد» never just sits there (2026-11-30) */
  function call(op, args) {
    return N.bridge.call(op, args).catch(function (e) {
      if (!e || e.code !== 'bridge_down' || !N.bridge.retryNow) throw e;
      N.bridge.retryNow();
      return N.bridge.start(8000).then(function () { return N.bridge.call(op, args); });
    });
  }
  /* the bridge's answer is the truth: show it now instead of waiting for the next live poll (up to 30 s when idle, 2026-11-30 «it keeps on there»).
     The run file the bridge writes next has a higher (whole) rev and replaces this copy. */
  function applyLocal(vm, r) {
    var cur = N.store.get('run', vm.run); if (!cur || !r) return;
    var d = JSON.parse(JSON.stringify(cur));
    d.services = (d.services || []).filter(function (s) { return !(s.key === vm.key && r.recycled); });
    d.services.forEach(function (s) { if (s.key === vm.key && r.lifecycle) s.work = Object.assign({}, s.work, { lifecycle: r.lifecycle }); });
    N.store.put('run', vm.run, d, { rev: N.store.rev('run', vm.run) + 0.5 });
  }
  /* the five card actions; stop / continue are the 1.0 control mechanism (service_control), the rest work_action */
  function workDo(vm, action) {
    if (action === 'stop' || action === 'resume') {
      return confirmSheet(t(action === 'stop' ? 'work.act.stop' : 'work.act.resume') + ' · ' + vm.name, t('control.confirm.' + action, { key: vm.key }), 'work.confirm.yes', function () {
        return call('service.control', { run: vm.run, key: vm.key, action: action, confirm: true }).then(function (r) { N.toast(r && r.noop ? 'control.noop' : 'work.done.' + action); refresh(); });
      }, { danger: action === 'stop' });
    }
    if (action === 'delete') return deleteSheet(vm);
    if (action === 'ondemand') return onDemandSheet(vm);
    if (action === 'finish') {
      return confirmSheet(t('work.act.finish') + ' · ' + vm.name, t('work.confirm.finish', { name: vm.name }), 'work.confirm.yes', function () {
        return call('work.action', { run: vm.run, key: vm.key, action: 'finish' }).then(function (r) { applyLocal(vm, r); say('work.done.finish', vm); refresh(); });
      });
    }
    return call('work.action', { run: vm.run, key: vm.key, action: action }).then(function (r) { applyLocal(vm, r); say('work.done.' + action, vm); refresh(); }, failToast);   /* archive, restore */
  }

  /* «:plus: بدء عمل آخر» (Nader 2026-11-19: «I don't know where to fill the location, the task name, the project; the fields don't change with the type»).
     The type comes first and drives the rest: per type, what the location is (`loc`: url | path | free), whether it is required, which platforms
     apply (and which are ticked), and the example under each field. The preset follows the type and sits under «more options». */
  var FORM = {
    web: { loc: 'url', need: 1, plats: ['web'], on: ['web'] }, saas: { loc: 'url', need: 1, plats: ['web'], on: ['web'] },
    mobile: { loc: 'free', need: 1, plats: ['android', 'ios'], on: ['android'] },
    desktop: { loc: 'path', need: 1, plats: ['windows', 'macos', 'linux'], on: ['windows'] }, cli: { loc: 'path', need: 1, plats: ['windows', 'macos', 'linux'], on: ['windows'] },
    skill: { loc: 'path', need: 1, plats: [], on: [] }, library: { loc: 'path', need: 1, plats: [], on: [] },
    document: { loc: 'path', need: 1, plats: [], on: [] }, media: { loc: 'free', need: 1, plats: [], on: [] },
    idea: { loc: 'free', need: 0, plats: [], on: [] }, other: { loc: 'free', need: 0, plats: PLATS, on: [] }
  };
  function newWork() {
    var projects = {};
    N.store.list('run').forEach(function (r) { ((r.data && r.data.services) || []).forEach(function (s) { var p = s.work && s.work.project; if (p) projects[p] = 1; }); });
    N.ui.sheet(t('work.new.title'), function (close) {
      var cur = 'web';
      function hint(txt) { return h('span', { class: 'work-form__hint muted', dir: 'auto', text: txt }); }
      /* 1 · the type: one button per type, the chosen one pressed */
      var types = h('div', { class: 'work-form__types', attrs: { role: 'radiogroup', 'aria-label': t('work.new.type') } }, TYPES.map(function (x) {
        return h('button', { type: 'button', class: 'work-form__type', data: { type: x }, attrs: { role: 'radio', 'aria-checked': x === cur ? 'true' : 'false' }, on: { click: function () { setType(x); } } },
          h('span', { class: 'work-form__type-e', attrs: { 'aria-hidden': 'true' }, text: TYPE_EMO[x] || '' }), h('span', { text: typeWord(x) }));
      }));
      var typeHint = hint('');
      /* 2 · the project, 3 · the work name, 4 · the location */
      var proj = h('input', { class: 'input', type: 'text', attrs: { list: 'work-projects', maxlength: '60', 'aria-label': t('work.new.project'), dir: 'auto', autocomplete: 'off' } });
      var dl = h('datalist', { id: 'work-projects' }, Object.keys(projects).sort().map(function (p) { return h('option', { value: p }); }));
      var name = h('input', { class: 'input', type: 'text', attrs: { maxlength: '120', 'aria-label': t('work.new.name'), dir: 'auto', autocomplete: 'off', 'aria-required': 'true' } });
      var nameHint = hint('');
      var loc = h('input', { class: 'input', type: 'text', attrs: { maxlength: '500', dir: 'ltr', autocomplete: 'off', spellcheck: 'false' } });
      var locLbl = h('span', { class: 'field__label' }), locHint = hint('');
      var browse = h('button', { type: 'button', class: 'btn work-form__browse', data: { act: 'work-browse' }, on: { click: function () {
        N.ui.picker.open('folder', loc.value.trim() ? { path: loc.value.trim() } : {}).then(function (l) { if (l && l.outcome === 'chosen' && l.path) { loc.value = l.path; loc.removeAttribute('aria-invalid'); sum(); } }, function () {});
      } } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':folder: '), t('work.new.browse'));
      /* 5 · platforms: only the ones the type can have */
      var plats = h('div', { class: 'work-form__plats', attrs: { role: 'group', 'aria-label': t('work.new.platforms') } }, PLATS.map(function (x) {
        return h('label', { class: 'work-form__plat', data: { plat: x } }, h('input', { type: 'checkbox', value: x }), h('span', null, h('span', { attrs: { 'aria-hidden': 'true' } }, PLAT_EMO[x] + ' '), platWord(x)));
      }));
      var platsF = h('div', { class: 'work-form__f' }, h('span', { class: 'field__label' }, t('work.new.platforms')), plats);
      /* more options: the preset (follows the type until changed by hand) */
      var preset = h('select', { class: 'input', attrs: { 'aria-label': t('work.new.preset') } }, presetsOf().map(function (p) {
        return h('option', { value: p.id }, p.emoji + ' ' + ((p.label && N.i18n.pick(p.label)) || p.id)); }));
      var touched = false;
      preset.addEventListener('change', function () { touched = true; sum(); });
      var more = h('details', { class: 'work-form__more' }, h('summary', { text: t('work.new.more') }), h('label', { class: 'work-form__f' }, h('span', { class: 'field__label' }, t('work.new.preset')), preset, hint(t('work.new.preset.hint'))));
      var summary = h('p', { class: 'work-form__sum', dir: 'auto', attrs: { 'aria-live': 'polite' } });

      function setType(x) {
        cur = x; var f = FORM[x];
        [].forEach.call(types.children, function (b) { b.setAttribute('aria-checked', b.dataset.type === x ? 'true' : 'false'); b.tabIndex = b.dataset.type === x ? 0 : -1; });
        typeHint.textContent = t('work.new.t.' + x);
        name.placeholder = t('work.new.name.ex.' + x); nameHint.textContent = t('work.new.name.hint');
        locLbl.textContent = t('work.new.loc.' + x) + (f.need ? '' : ' ' + t('work.new.optional'));
        loc.placeholder = t('work.new.loc.ex.' + x); locHint.textContent = t('work.new.loc.hint.' + x);
        loc.setAttribute('aria-label', locLbl.textContent); loc.setAttribute('aria-required', f.need ? 'true' : 'false'); loc.removeAttribute('aria-invalid');
        browse.hidden = f.loc !== 'path';
        [].forEach.call(plats.children, function (l) { var p = l.dataset.plat, ok = f.plats.indexOf(p) >= 0; l.hidden = !ok; l.querySelector('input').checked = ok && f.on.indexOf(p) >= 0; });
        platsF.hidden = !f.plats.length;
        var p = presetFor(x); if (p && !touched) preset.value = p.id;
        sum();
      }
      function sum() {
        var p = presetsOf().filter(function (q) { return q.id === preset.value; })[0];
        summary.textContent = t('work.new.sum', { project: proj.value.trim() || name.value.trim() || '…', name: name.value.trim() || '…', type: (TYPE_EMO[cur] || '') + ' ' + typeWord(cur),
          preset: p ? p.emoji + ' ' + ((p.label && N.i18n.pick(p.label)) || p.id) : '' });
      }
      [proj, name].forEach(function (i) { i.addEventListener('input', function () { i.removeAttribute('aria-invalid'); sum(); }); });
      loc.addEventListener('input', function () { loc.removeAttribute('aria-invalid'); });
      types.addEventListener('keydown', function (e) {   /* arrows move through the types, as a radio group does */
        var i = TYPES.indexOf(cur), d = { ArrowRight: -1, ArrowLeft: 1, ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (d === undefined) return; if (N.i18n.lang !== 'ar' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) d = -d;
        e.preventDefault(); setType(TYPES[(i + d + TYPES.length) % TYPES.length]); types.querySelector('[aria-checked="true"]').focus();
      });

      var go = h('button', { type: 'button', class: 'btn btn--primary', data: { act: 'work-create' }, on: { click: submit } }, t('work.new.create'));
      function bad(el, k) { el.setAttribute('aria-invalid', 'true'); el.focus(); N.toast(k, { kind: 'warn' }); }
      function submit() {
        var nm = name.value.trim(), where = loc.value.trim(), f = FORM[cur];
        if (!nm) return bad(name, 'work.new.needName');
        if (f.need && !where) return bad(loc, 'work.new.needLoc');
        if (where && f.loc === 'url' && !/^https?:\/\/\S+$/i.test(where)) return bad(loc, 'work.new.badUrl');
        go.disabled = true;
        var chosen = [].slice.call(plats.querySelectorAll('label:not([hidden]) input:checked')).map(function (i) { return i.value; });
        call('work.new', { project: proj.value.trim(), name: nm, type: cur, platforms: chosen, preset: preset.value, target: where }).then(function () {
          close(); N.toast('work.new.done', { params: { name: nm } }); refresh();
        }, function (e) { go.disabled = false; failToast(e); });
      }
      [name, loc, proj].forEach(function (i) { i.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !(i === proj && e.isComposing)) { e.preventDefault(); submit(); } }); });
      setType(cur);
      setTimeout(function () { types.querySelector('[aria-checked="true"]').focus(); }, 0);
      function step(n, lbl, ctl, extra) { return h('div', { class: 'work-form__f' }, h('span', { class: 'field__label' }, h('span', { class: 'work-form__n num', attrs: { 'aria-hidden': 'true' }, text: n }), lbl), ctl, extra || null); }
      return h('div', { class: 'tsheet__form work-form' },
        step('1', t('work.new.type'), types, typeHint),
        step('2', t('work.new.project'), proj, hint(t('work.new.project.hint'))), dl,
        step('3', t('work.new.name'), name, nameHint),
        h('div', { class: 'work-form__f' }, h('span', { class: 'field__label' }, h('span', { class: 'work-form__n num', attrs: { 'aria-hidden': 'true' }, text: '4' }), locLbl), h('div', { class: 'work-form__loc' }, loc, browse), locHint),
        platsF, more, summary,
        h('div', { class: 'row' }, go, h('button', { type: 'button', class: 'btn', on: { click: close } }, t('work.new.cancel'))));
    });
  }

  /* ------------------------------------------------------------ the card */
  function actions(vm) {
    var up = vm.up === 'up', defs;
    if (vm.lc === 'archived') defs = ['restore', 'delete'];
    else defs = [vm.canResume ? 'resume' : 'stop', 'finish', 'archive', 'delete', 'ondemand'];
    var EMO = { stop: ':pause:', resume: ':play:', finish: ':done:', archive: ':archive:', restore: ':undo:', delete: ':trash:', ondemand: ':shield:' };
    var lease = '';   /* the lease is the one reason a button is off that nothing else on screen says: it prints under the buttons, not in a tooltip alone
                         (L51, 2026-12-10). Bridge down has its banner and footer chip; «nothing to stop» reads from the card's own state. */
    var box = h('div', { class: 'work__act', data: { blk: '10' } }, defs.map(function (a) {
      var why = '';
      if (!up) why = t('control.nobridge');
      else if (a === 'stop' && (vm.state === 'done' || vm.state === 'waiting')) why = t('work.why.stop');
      else if (vm.leased && (a === 'finish' || a === 'archive' || a === 'delete')) why = t('work.why.leased', { key: vm.key });
      if (up && vm.leased && (a === 'finish' || a === 'archive' || a === 'delete')) lease = why;
      return h('button', { type: 'button', class: 'btn work__btn' + (a === 'delete' ? ' work__btn--danger' : ''), data: { action: a, run: vm.run, key: vm.key }, disabled: !!why, title: why || null,
        attrs: why ? { 'aria-disabled': 'true' } : null, on: { click: function () { workDo(vm, a); } } },
        h('span', { attrs: { 'aria-hidden': 'true' } }, EMO[a]), h('span', { text: t('work.act.' + a) }));
    }));
    if (lease) box.appendChild(h('p', { class: 'muted work__why', text: lease }));
    return box;
  }

  function crewRow(vm) {
    if (!vm.nAg) return h('div', { class: 'work__r work__crew', data: { blk: '5' } }, h('span', { class: 'muted', text: t('work.crew.none') }));
    var line = AG_ORDER.filter(function (k) { return vm.counts[k]; }).map(function (k) { return AG_EMO[k] + ' ' + t('agent.st.' + k) + ' ' + vm.counts[k]; }).join(' · ');
    return h('div', { class: 'work__r work__crew', data: { blk: '5' } },
      h('span', { class: 'work__faces', attrs: { role: 'group', 'aria-label': t('work.crew.label') } }, vm.faces.map(function (f) {
        return h('span', { class: 'work__face', data: { st: f.st, who: f.n }, title: f.n }, N.ui.faceFig(f.c, 32, f.st, { key: 'work:' + vm.k + ':' + f.n }));
      }), vm.more ? h('bdi', { dir: 'ltr', class: 'num muted work__more' }, '+' + vm.more) : null),
      h('span', { class: 'work__crew-l', dir: 'auto', text: line }));
  }

  function workCard(vm) {
    var st = STATE[vm.state], href = N.router.href('live', { run: vm.run, key: vm.key });
    var plats = vm.platforms.map(function (x) { return h('span', { class: 'chip work__chip', data: { plat: x } }, h('span', { attrs: { 'aria-hidden': 'true' } }, (PLAT_EMO[x] || '') + ' '), platWord(x)); });
    var stage = N.verdicts.get(vm.stage);
    var needsLine = vm.otp ? h('span', { class: 'work__need work__need--otp' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':key: '), t('work.needs.otp', { who: vm.otp }))
      : vm.needN ? h('span', { class: 'work__need' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':waiting: '), t('work.needs.n', { n: vm.needN }))
      : h('span', { class: 'muted', text: t('work.needs.none') });
    var card = h('article', { class: 'work card', data: { work: vm.k, state: vm.state, run: vm.run, wkey: vm.key }, attrs: { 'aria-label': vm.name, 'data-icon-host': '' } },
      h('div', { class: 'work__r work__state', data: { blk: '1' } }, statePill(vm.state)),
      h('h3', { class: 'work__r work__name', data: { blk: '2' } }, h('a', { class: 'work__open', href: href },
        vm.project ? h('span', { class: 'work__proj', dir: 'auto' }, vm.project + ' ›') : null, h('span', { class: 'work__title', lang: vm.legacy ? 'ar' : null, dir: 'auto', text: vm.name }))),
      h('div', { class: 'work__r work__kind', data: { blk: '3' } }, h('span', { class: 'work__type', title: vm.pl }, h('span', { attrs: { 'aria-hidden': 'true' } }, vm.pe + ' '), typeWord(vm.type)), plats),
      h('div', { class: 'work__r work__stage', data: { blk: '4' } }, h('span', { class: 'muted', text: t('work.stage') + ':' }), ' ', h('span', { attrs: { 'aria-hidden': 'true' } }, stage.emoji + ' '), N.verdicts.word(vm.stage),
        vm.fast ? h('span', { class: 'chip work__chip work__fast', data: { fast: vm.fast }, title: t('mode.fast.badge') }, ':bolt: ' + t('mode.fast') + (vm.fast === 'lead' ? ' · ' + t('mode.fast.lead') : '')) : null),
      crewRow(vm),
      h('div', { class: 'work__r work__needs', data: { blk: '6' } }, needsLine),
      h('div', { class: 'work__r work__walls' + (vm.wallN ? ' is-on' : ''), data: { blk: '7' } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':wall: '), vm.wallN ? t('work.walls.n', { n: vm.wallN }) : t('work.walls.none')),
      h('div', { class: 'work__r work__items', data: { blk: '8' } }, N.ui.gauge({ label: t('work.items'), value: vm.done, total: vm.total, text: vm.done + ' / ' + vm.total, valuetext: t('work.items.sr', { done: vm.done, total: vm.total }) })),
      h('div', { class: 'work__r work__tok', data: { blk: '9' } }, N.ui.gauge({ label: t('live.tok.title'), value: vm.fresh, total: vm.budget, text: fmtTok(vm.fresh) + ' / ' + fmtTok(vm.budget),
        tone: vm.fresh >= vm.budget ? 'not-fixed' : vm.fresh >= vm.budget * 0.8 ? 'blocked' : null })),
      actions(vm));
    /* the whole card opens the focus view; the link and the buttons keep their own meaning */
    card.addEventListener('click', function (e) { if (e.defaultPrevented || e.target.closest('a, button, input, select')) return; N.router.go('live', { run: vm.run, key: vm.key }); });
    card.style.setProperty('--st-c', 'var(--st-' + st[1] + ')');
    return card;
  }

  N.ui.workItems = workItems;
  N.ui.workSort = sortItems;
  N.ui.workCard = workCard;
  N.ui.workNew = newWork;
  N.ui.workDo = workDo;
  N.ui.workStates = { order: STATES, emoji: function (s) { return STATE[s][0]; }, word: stWord, rank: function (s) { return STATE[s][2]; } };
  N.ui.workTypes = { order: TYPES, emoji: TYPE_EMO, word: typeWord };
  N.ui.workPlats = { order: PLATS, emoji: PLAT_EMO, word: platWord };
})(window.NJQA);
