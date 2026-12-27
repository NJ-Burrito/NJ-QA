/* Notification center (docs/NOTIFICATIONS.md): the bell next to the avatar with the unread count, a drawer from the inline end
   (RTL and LTR aware) listing notifications newest first grouped by day, scope Unread / All, a calm type filter (chips only for types
   with notifications, the empty ones folded into one «＋ N» menu, All / None), mark read, mark all read, and «اذهب / Go to» on every item. Also the Settings card
   «الإشعارات والأصوات / Notifications and sounds» (N.ui.notifySettings, placed by settings.js). */
(function (N) {
  'use strict';
  var h = N.dom.h, T = N.notifyTypes;
  N.ui = N.ui || {};
  var ui = { bell: null, badge: null, drawer: null, list: null, chips: null, typeSel: null, types: null, menu: null, more: null, verdict: null, scopeSeg: null,
    open: false, scope: 'unread', sel: T.ORDER.slice(), pop: false, lastFocus: null };

  function t(k, p) { return N.t(k, p); }
  function dayKey(at) { return String(at || '').slice(0, 10); }
  function dayLabel(k) {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    var today = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    d.setDate(d.getDate() - 1);
    var yest = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    return k === today ? t('nc.today') : k === yest ? t('nc.yesterday') : k;
  }

  /* ---------------------------------------------------------------- bell */
  function paintBell() {
    if (!ui.bell) return;
    var n = N.notify.counts('all').unread;
    ui.badge.hidden = n === 0;
    ui.badge.textContent = n > 99 ? '99+' : String(n);
    ui.bell.setAttribute('aria-label', n ? t('nc.bell.unread', { n: n }) : t('nc.bell'));
    ui.bell.title = ui.bell.getAttribute('aria-label');
  }
  function ring() { if (!ui.bell) return; ui.bell.classList.remove('is-ringing'); void ui.bell.offsetWidth; ui.bell.classList.add('is-ringing'); }
  function makeBell() {
    ui.badge = h('span', { class: 'nbell__badge num', attrs: { 'aria-hidden': 'true' }, hidden: true });
    ui.bell = h('button', { type: 'button', class: 'icon-btn nbell', id: 'nbell', attrs: { 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-controls': 'ncenter' },
      on: { click: function () { toggle(); }, animationend: function () { ui.bell.classList.remove('is-ringing'); } } },
      N.dom.icon('notify-on', 22, 'icon-btn__glyph'), ui.badge);
    paintBell();
    return ui.bell;
  }

  /* ---------------------------------------------------------------- drawer */
  /* type selection: ui.sel = the chosen types (default all); chips show only types with a count, the rest sit in the «＋ N» menu */
  function isSel(k) { return ui.sel.indexOf(k) >= 0; }
  function setSel(list) { ui.sel = T.ORDER.filter(function (k) { return list.indexOf(k) >= 0; }); render(); if (ui.list) ui.list.scrollTop = 0; }
  function toggleType(k) { setSel(isSel(k) ? ui.sel.filter(function (x) { return x !== k; }) : ui.sel.concat([k])); }
  function tdir() { return N.i18n.isRtl() ? 'rtl' : 'ltr'; }   /* the drawer is RTL in both languages; text runs follow the language */
  function chip(type, count, narrowed) {
    var on = isSel(type), sp = T.TYPES[type];
    return h('button', { type: 'button', class: 'btn fchip nchip' + (on ? ' is-on' : ''), data: { type: type, fkey: 'chip:' + type },
      attrs: { 'aria-pressed': on ? 'true' : 'false' }, style: { '--nt-c': 'var(--' + sp.token + ')' },
      on: { click: function () { toggleType(type); } } },
      on && narrowed ? h('span', { class: 'fchip__ck', attrs: { 'aria-hidden': 'true' } }, N.dom.icon('check', 16)) : null,
      h('span', { class: 'fchip__emo nchip__ico', attrs: { 'aria-hidden': 'true' } }, sp.icon),
      h('span', { class: 'fchip__w nchip__w', dir: tdir() }, t('nt.type.' + type)),
      h('bdi', { dir: 'ltr', class: 'num fchip__n nchip__n' }, String(count)));
  }
  function menuItem(type, count) {
    var on = isSel(type), sp = T.TYPES[type];
    return h('button', { type: 'button', class: 'nmenu__i', role: 'menuitemcheckbox', tabindex: '-1', data: { type: type, fkey: 'menu:' + type },
      attrs: { 'aria-checked': on ? 'true' : 'false' }, style: { '--nt-c': 'var(--' + sp.token + ')' }, on: { click: function () { toggleType(type); } } },
      h('span', { class: 'nmenu__box', attrs: { 'aria-hidden': 'true' } }),
      h('span', { class: 'nmenu__ico', attrs: { 'aria-hidden': 'true' } }, sp.icon),
      h('span', { class: 'nmenu__w', dir: tdir() }, t('nt.type.' + type)),
      h('bdi', { dir: 'ltr', class: 'num nmenu__n' }, String(count)));
  }
  function selBtn(act, key, on, fn) {
    return h('button', { type: 'button', class: 'ftool nsel__b' + (on ? ' is-on' : ''), data: { act: act, fkey: act }, attrs: { 'aria-pressed': on ? 'true' : 'false' }, on: { click: fn } }, h('span', { text: t(key) }));
  }
  function menuItems() { return [].slice.call(ui.menu.querySelectorAll('[role="menuitemcheckbox"]')); }
  /* the checklist sits under its «+N more» button, on the button's reading-start edge, and stays inside the type section */
  function placeMenu() {
    if (!ui.more || ui.menu.hidden) return;
    var r = ui.more.getBoundingClientRect(), s = ui.types.getBoundingClientRect(), rtl = document.documentElement.dir === 'rtl';
    var off = rtl ? s.right - r.right : r.left - s.left;
    ui.menu.style.insetInlineStart = Math.max(0, Math.min(off, s.width - ui.menu.offsetWidth)) + 'px';
  }
  function openPop() {
    if (!ui.more || ui.pop) return;
    ui.pop = true; ui.menu.hidden = false; ui.more.setAttribute('aria-expanded', 'true'); placeMenu();
    var f = menuItems()[0]; if (f) { f.tabIndex = 0; f.focus({ preventScroll: true }); }
  }
  function closePop(restore) {
    if (!ui.pop) return;
    ui.pop = false; ui.menu.hidden = true; if (ui.more) ui.more.setAttribute('aria-expanded', 'false');
    if (restore && ui.more) ui.more.focus({ preventScroll: true });
  }
  function menuKey(e) {
    var its = menuItems(), i = its.indexOf(document.activeElement), rtl = document.documentElement.dir === 'rtl', d = 0, k = e.key;
    if (k === 'Tab') { closePop(false); return; }
    if (k === 'ArrowDown') d = 1; else if (k === 'ArrowUp') d = -1; else if (k === 'ArrowRight') d = rtl ? -1 : 1; else if (k === 'ArrowLeft') d = rtl ? 1 : -1;
    var n = k === 'Home' ? 0 : k === 'End' ? its.length - 1 : d && i >= 0 ? (i + d + its.length) % its.length : -1;
    if (n < 0) return;
    e.preventDefault(); e.stopPropagation();
    its.forEach(function (b) { b.tabIndex = -1; }); its[n].tabIndex = 0; its[n].focus({ preventScroll: true });
  }
  /* the type section: head (label + All / None), the chips that have a count, the «＋ N» button, its menu */
  function renderTypes(c) {
    var shown = T.ORDER.filter(function (k) { return (c.byType[k] || 0) > 0; }), rest = T.ORDER.filter(function (k) { return !(c.byType[k] || 0); });
    var allOn = ui.sel.length === T.ORDER.length, noneOn = ui.sel.length === 0;
    N.dom.clear(ui.typeSel); N.dom.clear(ui.chips); N.dom.clear(ui.menu);
    ui.typeSel.appendChild(selBtn('types-all', 'nf.all', allOn, function () { setSel(T.ORDER); }));
    ui.typeSel.appendChild(h('span', { class: 'ftools__dot', attrs: { 'aria-hidden': 'true' } }, '·'));
    ui.typeSel.appendChild(selBtn('types-none', 'nf.none', noneOn, function () { setSel([]); }));
    shown.forEach(function (k) { ui.chips.appendChild(chip(k, c.byType[k], !allOn)); });
    ui.more = null;
    if (rest.length) {
      ui.more = h('button', { type: 'button', class: 'btn fchip nchip nchip--more', data: { act: 'types-more', fkey: 'more' },
        attrs: { 'aria-haspopup': 'menu', 'aria-expanded': ui.pop ? 'true' : 'false', 'aria-controls': 'ncenter-menu', 'aria-label': t('nf.more.label', { n: rest.length }) },
        on: { click: function () { if (ui.pop) closePop(true); else openPop(); }, keydown: function (e) { if (e.key === 'ArrowDown' && !ui.pop) { e.preventDefault(); openPop(); } } } },
        h('bdi', { dir: tdir(), class: 'fchip__w', attrs: { 'aria-hidden': 'true' } }, h('bdi', { dir: 'ltr', class: 'num fchip__plus' }, '+' + rest.length), ' ' + t('flt.moreW')));   /* «+4 more» / «+٤ أخرى»: plus before the number, never flipped */
      ui.chips.appendChild(ui.more);
      ui.menu.appendChild(h('div', { class: 'nmenu__h', attrs: { role: 'none' } }, h('span', { text: t('nf.types') })));
      rest.forEach(function (k) { ui.menu.appendChild(menuItem(k, 0)); });
    } else ui.pop = false;
    ui.menu.hidden = !ui.pop;
    placeMenu();
    ui.chips.classList.toggle('is-all', allOn);
  }
  function item(n) {
    var sp = T.spec(n), tx = N.notify.text(n), read = N.notify.isRead(n.id);
    var go = h('button', { type: 'button', class: 'btn btn--accent nitem__go', data: { act: 'go' }, disabled: !n.target,
      on: { click: function () { goTo(n); } } }, h('span', { text: t('nc.go') }));
    var mk = read ? h('span', { class: 'nitem__read muted' }, N.dom.icon('check', 18), h('span', { text: t('nc.read') }))
      : h('button', { type: 'button', class: 'icon-btn nitem__mark', data: { act: 'mark' }, attrs: { 'aria-label': t('nc.mark'), title: t('nc.mark') },
        on: { click: function () { N.notify.mark([n.id]); } } }, N.dom.icon('check', 20, 'icon-btn__glyph'));
    return h('li', { class: 'nitem' + (read ? '' : ' is-unread'), data: { nid: n.id, type: n.type }, style: { '--nt-c': 'var(--' + sp.token + ')' } },
      h('span', { class: 'nitem__ico', attrs: { 'aria-hidden': 'true' } }, sp.icon),
      h('div', { class: 'nitem__main' },
        h('p', { class: 'nitem__title' }, read ? null : h('span', { class: 'nitem__dot', attrs: { 'aria-hidden': 'true' } }), h('span', { dir: N.i18n.isRtl() ? 'rtl' : 'ltr', text: tx.title })),
        h('p', { class: 'nitem__body read', dir: N.i18n.isRtl() ? 'rtl' : 'ltr', text: tx.body }),
        h('p', { class: 'nitem__meta muted' }, h('bdi', { dir: 'ltr', class: 'num' }, N.fmt.hm(n.at)), ' · ', h('span', { text: t('nt.type.' + n.type) }),
          n.service ? [' · ', h('bdi', { dir: 'ltr', class: 'code' }, n.service)] : null)),
      h('div', { class: 'nitem__acts' }, go, mk));
  }
  function render() {
    if (!ui.drawer) return;
    var ae = document.activeElement, fk = ae && ui.drawer.contains(ae) && ae.getAttribute && ae.getAttribute('data-fkey');
    var c = N.notify.counts(ui.scope), all = N.notify.counts('all');
    var name = N.profile && N.profile.name();
    ui.verdict.textContent = all.unread ? (name ? t('nc.verdict.unread.named', { n: all.unread, name: name }) : t('nc.verdict.unread', { n: all.unread })) : t('nc.verdict.none');
    ui.scopeSeg.set(ui.scope);
    renderTypes(c);
    var rows = N.notify.list({ scope: ui.scope }).filter(function (n) { return isSel(n.type); });
    ui.markAll.disabled = !rows.some(function (n) { return !N.notify.isRead(n.id); });
    N.dom.clear(ui.list);
    if (!ui.sel.length) ui.list.appendChild(h('div', { class: 'nothing ncenter__empty ncenter__none', data: { state: 'no-types' }, attrs: { role: 'status' } },
      h('p', { text: t('nf.empty') }), h('button', { type: 'button', class: 'btn', data: { act: 'types-restore' }, on: { click: function () { setSel(T.ORDER); } } }, h('span', { text: t('nf.all') }))));
    else if (!rows.length) ui.list.appendChild(h('p', { class: 'nothing ncenter__empty' }, ui.scope === 'unread' ? ':sparkle: ' + t('nc.empty.unread') : t('nc.empty')));
    var groups = [], cur = null;
    rows.forEach(function (n) { var k = dayKey(n.at); if (!cur || cur.k !== k) { cur = { k: k, items: [] }; groups.push(cur); } cur.items.push(n); });
    groups.forEach(function (g) {
      ui.list.appendChild(h('section', { class: 'nday', data: { day: g.k } },
        h('h3', { class: 'nday__h' }, h('span', { text: dayLabel(g.k) }), ' ', h('bdi', { dir: 'ltr', class: 'num muted' }, '(' + g.items.length + ')')),
        h('ul', { class: 'nday__list', attrs: { role: 'list' } }, g.items.map(item))));
    });
    ui.count.textContent = t('nc.showing', { n: rows.length, total: N.notify.items().length });
    /* a rebuild must not drop the keyboard user: focus goes back to the same control (the «＋ N» button when its chip went away) */
    if (fk) {
      var back = ui.drawer.querySelector('[data-fkey="' + fk + '"]') || ui.more || ui.drawer.querySelector('[data-fkey="types-all"]');
      if (back) { if (back.getAttribute('role') === 'menuitemcheckbox') back.tabIndex = 0; back.focus({ preventScroll: true }); }
    }
  }
  function makeDrawer() {
    ui.verdict = h('p', { class: 'ncenter__verdict', attrs: { role: 'status', 'aria-live': 'polite' } });
    ui.scopeSeg = N.dom.seg('nc.scope', [{ value: 'unread', key: 'nc.scope.unread' }, { value: 'all', key: 'nc.scope.all' }], ui.scope, function (v) { ui.scope = v; render(); ui.list.scrollTop = 0; });
    ui.markAll = h('button', { type: 'button', class: 'btn btn--ghost ncenter__markall', data: { act: 'mark-all' }, on: { click: function () {
      N.notify.mark(N.notify.list({ scope: ui.scope }).filter(function (n) { return isSel(n.type) && !N.notify.isRead(n.id); }).map(function (n) { return n.id; })); } } },
      N.dom.icon('check', 20), h('span', { data: { i18n: 'nc.markAll' }, text: t('nc.markAll') }));
    ui.chips = h('div', { class: 'ncenter__chips', attrs: { role: 'group', 'aria-label': t('nc.filters'), 'data-i18n-aria': 'nc.filters' } });
    ui.typeSel = h('span', { class: 'nsel ftools', attrs: { role: 'group', 'aria-label': t('nf.sel'), 'data-i18n-aria': 'nf.sel' } });
    ui.menu = h('div', { class: 'nmenu', id: 'ncenter-menu', attrs: { role: 'menu', 'aria-label': t('nf.menu'), 'data-i18n-aria': 'nf.menu' }, hidden: true, on: { keydown: menuKey } });
    ui.types = h('section', { class: 'ncenter__types' },
      h('div', { class: 'ncenter__thead' }, h('span', { class: 'ncenter__tl muted', data: { i18n: 'nf.types' }, text: t('nf.types') }), ui.typeSel),
      ui.chips, ui.menu);
    ui.list = h('div', { class: 'ncenter__list' });
    ui.count = h('p', { class: 'ncenter__count muted num' });
    ui.drawer = h('aside', { class: 'ncenter', id: 'ncenter', attrs: { role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'ncenter-h' }, hidden: true },
      h('header', { class: 'ncenter__head' },
        h('div', null, h('h2', { id: 'ncenter-h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':notify-on: '), h('span', { data: { i18n: 'nc.title' }, text: t('nc.title') })), ui.verdict),
        h('button', { type: 'button', class: 'icon-btn ncenter__close', attrs: { 'aria-label': t('nc.close'), 'data-i18n-aria': 'nc.close' }, on: { click: function () { close(true); } } }, N.dom.icon('x', 22, 'icon-btn__glyph'))),
      h('div', { class: 'ncenter__bar' }, ui.scopeSeg.el, ui.markAll),
      ui.types, ui.list, ui.count);
    ui.drawer.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (ui.pop) closePop(true); else close(true); } });
    document.body.appendChild(ui.drawer);
  }
  function openDrawer() {
    if (!ui.drawer) makeDrawer();
    ui.lastFocus = document.activeElement;
    ui.open = true; render(); ui.list.scrollTop = 0;
    ui.drawer.hidden = false; void ui.drawer.offsetWidth; ui.drawer.classList.add('is-open');
    ui.bell.setAttribute('aria-expanded', 'true');
    var f = ui.drawer.querySelector('.seg__o[aria-checked="true"]') || ui.drawer.querySelector('button');
    if (f) f.focus({ preventScroll: true });
  }
  function close(restore) {
    if (!ui.open) return;
    ui.open = false; closePop(false);
    ui.bell.setAttribute('aria-expanded', 'false');
    ui.drawer.classList.remove('is-open');
    var d = ui.drawer, done = function () { if (!ui.open) d.hidden = true; };
    d.addEventListener('transitionend', done, { once: true }); setTimeout(done, 450);
    if (restore && ui.bell) ui.bell.focus({ preventScroll: true });
  }
  function toggle() { if (ui.open) close(true); else openDrawer(); }
  document.addEventListener('pointerdown', function (e) {
    if (ui.open && !ui.drawer.contains(e.target) && !ui.bell.contains(e.target)) close(false);
    else if (ui.pop && !ui.menu.contains(e.target) && !(ui.more && ui.more.contains(e.target))) closePop(false);
  }, true);

  function goTo(n) {
    N.notify.mark([n.id]);
    close(false);
    return N.goto(n.target, { token: T.spec(n).token }).then(function (r) { if (!r.exact) N.toast('nc.notFound', { kind: 'warn' }); return r; });
  }

  /* ---------------------------------------------------------------- Settings card */
  function sw(id, checked, onChange) {
    var box = h('input', { type: 'checkbox', id: id, class: 'switch__box', role: 'switch', checked: !!checked, on: { change: function () { onChange(box.checked); } } });
    return { box: box, el: h('label', { class: 'switch', for: id, htmlFor: id }, box, h('span', { class: 'switch__track', attrs: { 'aria-hidden': 'true' } }, h('span', { class: 'switch__thumb' }))) };
  }
  function pref(labelFor, titleKey, descKey, control) {
    return h('div', { class: 'pref' }, h('div', null, h('h3', null, h('label', { for: labelFor, htmlFor: labelFor, data: { i18n: titleKey }, text: t(titleKey) })),
      descKey ? h('p', { class: 'muted', data: { i18n: descKey }, text: t(descKey) }) : null), control);
  }
  function writeNotifyPref(on) {
    N.prefs.set({ notify: on });
    if (!N.fsa.connected()) return;
    N.fsa.update('settings.local.json', function (o) { o.v = 1; o.notify = on; o.lang = N.i18n.lang; }).catch(function () {});
  }
  N.ui.notifySettings = function () {
    var s = N.sound.get();
    var toastSw = sw('ns-toast', N.prefs.get().notify, writeNotifyPref);
    var soundSw = sw('ns-sound', s.on, function (v) { N.sound.set({ on: v }); });
    var vol = h('input', { type: 'range', id: 'ns-volume', class: 'ns-range', min: 0, max: 100, step: 5, value: s.volume,
      on: { input: function () { volOut.textContent = vol.value; }, change: function () { N.sound.set({ volume: +vol.value }); } } });
    var volOut = h('output', { class: 'num ns-vol', for: 'ns-volume', htmlFor: 'ns-volume' }, String(s.volume));
    var rows = h('ul', { class: 'ns-types', attrs: { role: 'list' } }, T.ORDER.map(function (k) {
      var sp = T.TYPES[k], id = 'ns-t-' + k;
      var s1 = sw(id, N.sound.typeOn(k), function (v) { var p = {}; p[k] = v; N.sound.set({ types: p }); });
      return h('li', { class: 'ns-type', data: { type: k }, style: { '--nt-c': 'var(--' + sp.token + ')' } },
        h('span', { class: 'ns-type__ico', attrs: { 'aria-hidden': 'true' } }, sp.icon),
        h('label', { class: 'ns-type__w', for: id, htmlFor: id }, h('strong', { data: { i18n: 'nt.type.' + k }, text: t('nt.type.' + k) }), h('span', { class: 'muted', data: { i18n: 'ns.snd.' + k }, text: t('ns.snd.' + k) })),
        h('button', { type: 'button', class: 'btn btn--ghost ns-play', data: { type: k }, attrs: { 'aria-label': t('ns.test') + ': ' + t('nt.type.' + k) }, on: { click: function () { N.sound.preview(k); } } },
          h('span', { attrs: { 'aria-hidden': 'true' } }, ':play:'), h('span', { data: { i18n: 'ns.test' }, text: t('ns.test') })),
        s1.el);
    }));
    var quietSw = sw('ns-quiet', s.quiet.on, function (v) { N.sound.set({ quiet: { on: v } }); });
    var from = h('input', { type: 'time', id: 'ns-from', class: 'input ns-time', value: s.quiet.from, on: { change: function () { N.sound.set({ quiet: { from: from.value } }); } } });
    var to = h('input', { type: 'time', id: 'ns-to', class: 'input ns-time', value: s.quiet.to, on: { change: function () { N.sound.set({ quiet: { to: to.value } }); } } });
    var dndSw = sw('ns-dnd', s.dnd, function (v) { N.sound.set({ dnd: v }); });
    var card = h('section', { class: 'card ns', id: 'notifications', attrs: { 'aria-labelledby': 'notifications-h' } },
      h('header', { class: 'card__head' }, h('h2', { id: 'notifications-h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':notify-on: '), h('span', { data: { i18n: 'ns.title' }, text: t('ns.title') })),
        h('p', { class: 'muted', data: { i18n: 'ns.sub' }, text: t('ns.sub') })),
      h('div', { class: 'prefs' },
        pref('ns-toast', 'ns.toast', 'ns.toast.desc', toastSw.el),
        pref('ns-sound', 'ns.sound', 'ns.sound.desc', soundSw.el),
        pref('ns-volume', 'ns.volume', null, h('span', { class: 'ns-volrow' }, vol, volOut)),
        h('div', { class: 'pref pref--types' }, h('h3', { data: { i18n: 'ns.types' }, text: t('ns.types') }), rows),
        pref('ns-quiet', 'ns.quiet', 'ns.quiet.desc', h('span', { class: 'ns-quietrow' }, quietSw.el,
          h('label', { for: 'ns-from', htmlFor: 'ns-from', class: 'muted', data: { i18n: 'ns.from' }, text: t('ns.from') }), from,
          h('label', { for: 'ns-to', htmlFor: 'ns-to', class: 'muted', data: { i18n: 'ns.to' }, text: t('ns.to') }), to)),
        pref('ns-dnd', 'ns.dnd', 'ns.dnd.desc', dndSw.el)),
      h('p', { class: 'muted ns-saved', data: { i18n: 'ns.saved' }, text: t('ns.saved') }));
    function sync(p) {
      soundSw.box.checked = p.on; vol.value = p.volume; volOut.textContent = String(p.volume); quietSw.box.checked = p.quiet.on;
      from.value = p.quiet.from; to.value = p.quiet.to; dndSw.box.checked = p.dnd;
      T.ORDER.forEach(function (k) { var b = card.querySelector('#ns-t-' + k); if (b) b.checked = N.sound.typeOn(k); });
      [vol].concat([].slice.call(rows.querySelectorAll('input,button'))).forEach(function (e) { e.disabled = !p.on; });
    }
    N.sound.on(sync); sync(N.sound.get());
    N.prefs.on(function (p) { toastSw.box.checked = p.notify; });
    return card;
  };

  /* ---------------------------------------------------------------- wiring */
  N.notify.on(function (why) {
    paintBell();
    if (why && why.arrived) ring();
    if (ui.open) render();
  });
  N.i18n.onChange(function () { paintBell(); if (ui.open) render(); });
  if (N.profile) N.profile.on(function () { if (ui.open) render(); });
  N.keys && N.keys.bind && N.keys.bind('Shift+KeyN', function () { if (ui.bell) { toggle(); return true; } return false; }, 'global', { ar: 'مركز الإشعارات', en: 'Notification center' });

  /* the bell goes next to the avatar once the shell has drawn the header (app.js runs before DOMContentLoaded) */
  function mountBell() {
    var tools = document.getElementById('tools'); if (!tools || !N.boot || ui.bell) return;
    var me = tools.querySelector('.me');
    tools.insertBefore(makeBell(), me ? me.nextSibling : tools.firstChild);
  }
  document.addEventListener('njqa:scripts', mountBell);   /* after app.js (ns.js loads the scripts, then fires this) */
  N.ui.notifyCenter = { open: openDrawer, close: close, toggle: toggle, render: render, goTo: goTo, state: ui, select: setSel };   /* select(['wall', …]) = exactly these types, [] = none */
})(window.NJQA);
