/* Profile «الملف الشخصي»: display name per language (emoji allowed) and an optional round photo. Stored only in
   DATA/profile.json through the data-folder handle ({v:1, name_ar, name_en, photo?, updated}); never in the tool folder.
   N.profile is the one source the rest of the hub uses: name() in the current language, avatar(size), on(fn). */
(function (N) {
  'use strict';
  var h = N.dom.h, FILE = 'profile.json';
  var st = { data: null, state: 'idle' };   // idle | loading | ok | missing | error
  var subs = [];

  function emit() { for (var i = 0; i < subs.length; i++) { try { subs[i](st.data); } catch (e) { console.error('[profile] listener', e); } } }
  /* A profile is saved on this machine at once (browser storage, per user profile of the app window) and copied into the
     data folder when one is connected, so Save never waits for folder access (Nader 2026-11-09). Newest `updated` wins. */
  var LS = 'njqa:profile';
  function local() { try { var d = JSON.parse(localStorage.getItem(LS) || 'null'); return d && typeof d === 'object' ? d : null; } catch (e) { return null; } }
  function keepLocal(doc) { try { localStorage.setItem(LS, JSON.stringify(doc)); return true; } catch (e) { return false; } }
  function newer(a, b) { return !!a && (!b || String(a.updated || '') > String(b.updated || '')); }
  function load() {
    var mine = local();
    if (!N.fsa.connected()) { st.data = mine; st.state = mine ? 'ok' : 'idle'; emit(); return Promise.resolve(mine); }
    st.state = 'loading';
    return N.fsa.readJSON(FILE).then(function (d) {
      d = d && typeof d === 'object' ? d : null;
      if (newer(mine, d)) { st.data = mine; return N.fsa.writeJSON(FILE, mine).then(function () { st.state = 'ok'; emit(); return mine; }, function () { st.state = 'ok'; emit(); return mine; }); }
      st.data = d; st.state = d ? 'ok' : 'missing'; if (d) keepLocal(d); emit(); return d;
    }, function () { st.data = mine; st.state = mine ? 'ok' : 'error'; emit(); return mine; });
  }
  /* name in the given (or current) language; the other language, then the boot user, as fallbacks */
  function name(lang) {
    var d = st.data || {}, l = lang || N.i18n.lang, o = l === 'ar' ? 'en' : 'ar';
    return (d['name_' + l] || d['name_' + o] || '').trim();
  }
  function initials() {
    var n = name() || (N.boot && N.boot.user) || '';
    var words = n.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
    return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 2)).toUpperCase();
  }
  function avatar(size) {
    var d = st.data || {}, s = (size || 32) + 'px';
    var el = h('span', { class: 'avatar', attrs: { 'aria-hidden': 'true', style: 'inline-size:' + s + ';block-size:' + s + ';font-size:max(1rem, calc(' + s + ' * .4))' } });
    if (d.photo && /^data:image\//.test(d.photo)) el.appendChild(h('img', { src: d.photo, alt: '' }));
    else { el.classList.add('avatar--initials'); el.textContent = initials(); }
    el.setAttribute('data-sig', d.photo ? 'p' + d.photo.length + d.photo.slice(-24) : 'i' + el.textContent);   /* what the face shows: a change crossfades */
    return el;
  }
  function save(obj) {
    var doc = { v: 1, name_ar: (obj.name_ar || '').trim(), name_en: (obj.name_en || '').trim(), updated: N.fmt.stamp() };
    if (obj.photo) doc.photo = obj.photo;
    var kept = keepLocal(doc);
    function done() { st.data = doc; st.state = 'ok'; emit(); return true; }
    if (!N.fsa.connected()) return kept ? Promise.resolve(done()) : Promise.reject(new Error('storage full'));
    /* the bridge saves it with the same function the MCP tool set_profile uses (atomic write); the file's own stamp then rules */
    if (N.fsa.mode() === 'bridge') return N.bridge.call('profile.set', { name_ar: doc.name_ar, name_en: doc.name_en, photo: obj.photo || '', by: 'hub' })
      .then(function (d) { doc = d; keepLocal(d); return done(); }, function (e) { if (kept) return done(); throw e; });
    return N.fsa.writeJSON(FILE, doc).then(done, function (e) { if (kept) return done(); throw e; });
  }
  N.profile = {
    load: load, name: name, initials: initials, avatar: avatar, save: save,
    state: function () { return st.state; }, get: function () { return st.data; },
    on: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
    /* "{name}, …" lines: the named variant when a name is set, else the plain key */
    say: function (key, params) { var n = name(); var p = params || {}; p.name = n; return N.t(n ? key + '.named' : key, p); },
    /* "you" in a decision's `who`: the profile names, the boot user, and the legacy "nader"/"me" */
    isMe: function (who) {
      if (!who) return true;
      var d = st.data || {}, b = N.boot && N.boot.user;
      return who === 'me' || who === 'nader' || who === b || who === d.name_ar || who === d.name_en;
    }
  };
  N.fsa.on(function (s) { if (s.state === 'granted' && st.state !== 'loading') load(); });
  N.bridge.on('file', function (e) { if (e && e.rel === FILE && e.by !== 'hub' && st.state !== 'loading') load(); });   /* an MCP tool saved the profile */
  load();   /* the header avatar and names show at once from this machine's copy */
  /* any toast text may use {name}: it is filled from the profile */
  var toast0 = N.toast;
  N.toast = function (text, opts) { opts = opts || {}; opts.params = opts.params || {}; if (opts.params.name === undefined) opts.params.name = name() || ''; return toast0(text, opts); };

  /* ---- photo: centre crop -> circle -> 256 px (WebP keeps the transparent corners; PNG fallback) ---- */
  function cropPhoto(src) {
    return new Promise(function (res, rej) {
      if (typeof src !== 'string' || !/^data:image\//.test(src)) { rej(new Error('not-image')); return; }
      var img = new Image();
      img.onerror = function () { rej(new Error('bad-image')); };
      img.onload = function () {
        var S = 256, side = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas');
        c.width = c.height = S;
        var x = c.getContext('2d');
        x.beginPath(); x.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); x.closePath(); x.clip();
        x.imageSmoothingQuality = 'high';
        x.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, S, S);
        var u = c.toDataURL('image/webp', 0.85);
        res(/^data:image\/webp/.test(u) ? u : c.toDataURL('image/png'));
      };
      img.src = src;
    });
  }

  /* ---- the tab ---- */
  var els = {}, draft = null, active = false, touched = false;   /* touched: the user edited the form since the last load or save */
  function t(k, p) { return N.t(k, p); }
  function card(titleKey, body, id, extraCls) {
    return h('section', { class: 'card' + (extraCls ? ' ' + extraCls : ''), id: id, attrs: { 'aria-labelledby': id + '-h' } },
      h('header', { class: 'card__head' }, h('h2', { id: id + '-h', data: { i18n: titleKey }, text: t(titleKey) })), body);
  }
  function field(id, labelKey, hintKey, dir, lang) {
    var input = h('input', { class: 'input', id: id, type: 'text', attrs: { dir: dir, lang: lang, maxlength: '60', autocomplete: 'off', 'aria-describedby': id + '-hint' },
      on: { input: function () { draft[id === 'pf-ar' ? 'name_ar' : 'name_en'] = input.value; touched = true; refresh(); } } });
    return { input: input, el: h('div', { class: 'field' },
      h('label', { for: id, htmlFor: id, class: 'field__label', data: { i18n: labelKey }, text: t(labelKey) }), input,
      h('p', { class: 'muted', id: id + '-hint', data: { i18n: hintKey }, text: t(hintKey) })) };
  }
  function fromSaved() { var d = st.data || {}; return { name_ar: d.name_ar || '', name_en: d.name_en || '', photo: d.photo || '' }; }
  function dirty() { var s = fromSaved(); return !!draft && (draft.name_ar.trim() !== s.name_ar || draft.name_en.trim() !== s.name_en || (draft.photo || '') !== s.photo); }

  function paintPreview() {
    var old = els.preview.querySelector('.avatar:not(.avatar--old)');
    N.dom.clear(els.preview);
    var d = draft || {}, hold = st.data; st.data = { name_ar: d.name_ar, name_en: d.name_en, photo: d.photo };
    var av = avatar(96); els.preview.appendChild(av);
    if (N.fx) N.fx.crossfade(av, old);
    els.previewName.textContent = name() || t('pf.noName');
    st.data = hold;
    els.removePhoto.hidden = !d.photo;
  }
  function refresh() {
    if (!els.root) return;
    var conn = N.fsa.connected(), has = !!st.data;
    N.dom.clear(els.connectSlot);
    if (!conn) els.connectSlot.appendChild(N.fsa.card({ compact: true }));
    els.welcome.hidden = has;
    els.state.textContent = '';
    els.state.appendChild(h('span', { attrs: { 'aria-hidden': 'true' } }, has ? ':done: ' : conn ? ':sparkle: ' : ':save: '));
    els.state.appendChild(h('span', { text: has ? t('pf.state.saved', { at: N.fmt.hm(st.data.updated) }) : conn ? t('pf.state.new') : t('pf.state.noFolder') }));
    var dy = dirty(), named = !!(draft.name_ar.trim() || draft.name_en.trim());
    els.save.disabled = !dy || !named;
    var why = !dy ? 'pf.why.clean' : !named ? 'pf.why.name' : 'pf.unsaved';   /* a disabled Save says why beside it, never a silent grey (L51, 2026-12-10) */
    els.unsaved.setAttribute('data-i18n', why); els.unsaved.textContent = t(why);
    paintPreview();
  }
  function resetDraft() {
    draft = fromSaved(); touched = false;
    if (els.ar) { els.ar.input.value = draft.name_ar; els.en.input.value = draft.name_en; }
  }
  function mount(panel) {
    resetDraft();
    els.connectSlot = h('div', { class: 'slot' });
    els.state = h('p', { class: 'verdict', role: 'status' });
    els.welcome = h('section', { class: 'card pf-welcome', attrs: { 'aria-labelledby': 'pf-welcome-h' } },
      h('span', { class: 'pf-welcome__wave', attrs: { 'aria-hidden': 'true' } }, ':sparkle:'),
      h('div', null, els.welcomeLogo = h('span', { class: 'nq-logo-host pf-welcome__logo' }), h('h2', { id: 'pf-welcome-h', data: { i18n: 'pf.welcome.title' }, text: t('pf.welcome.title') }),
        h('p', { class: 'read', data: { i18n: 'pf.welcome.body' }, text: t('pf.welcome.body') })));
    /* the brand lockup greets a new user: it draws in when the tab first shows, and follows the reading direction */
    var welcomeLogo = function (intro) { if (N.logo) N.logo.mount(els.welcomeLogo, { rtl: document.documentElement.dir === 'rtl', intro: intro }); };
    welcomeLogo(true); N.i18n.onChange(function () { welcomeLogo(false); });
    els.ar = field('pf-ar', 'pf.nameAr', 'pf.nameAr.hint', 'rtl', 'ar');
    els.en = field('pf-en', 'pf.nameEn', 'pf.nameEn.hint', 'ltr', 'en');
    els.ar.input.value = draft.name_ar; els.en.input.value = draft.name_en;
    els.preview = h('div', { class: 'pf-preview__face' });
    els.previewName = h('p', { class: 'pf-preview__name' });
    els.removePhoto = h('button', { type: 'button', class: 'btn', on: { click: function () { draft.photo = ''; touched = true; refresh(); } } },
      h('span', { attrs: { 'aria-hidden': 'true' } }, ':trash: '), h('span', { data: { i18n: 'pf.photoRemove' }, text: t('pf.photoRemove') }));
    var pick = h('button', { type: 'button', class: 'btn', id: 'pf-photo-pick', on: { click: function () { if (!N.bridge.up()) { N.toast(t('bridge.down.short'), { kind: 'warn' }); return; } N.ui.picker.open('image').catch(function () {}); } } },
      h('span', { attrs: { 'aria-hidden': 'true' } }, ':evidence: '), h('span', { data: { i18n: 'pf.photoPick' }, text: t('pf.photoPick') }));
    els.save = h('button', { type: 'button', class: 'btn btn--primary', on: { click: function () {
      els.save.disabled = true;
      save(draft).then(function () { resetDraft(); refresh(); N.toast(N.profile.say('pf.saved')); }, function (e) { N.toast('err.save', { kind: 'error', params: { why: (e && e.message) || String(e) } }); refresh(); });
    } } }, h('span', { data: { i18n: 'pf.save' }, text: t('pf.save') }));
    els.unsaved = h('span', { class: 'muted', id: 'pf-save-why', attrs: { 'aria-live': 'polite' }, data: { i18n: 'pf.unsaved' }, text: t('pf.unsaved') });
    els.save.setAttribute('aria-describedby', 'pf-save-why');

    var names = card('pf.names', h('div', null, h('div', { class: 'fields' }, els.ar.el, els.en.el)), 'pf-names');
    var photo = card('pf.photo', h('div', { class: 'pf-preview' }, els.preview,
      h('div', { class: 'pf-preview__side' }, els.previewName, h('p', { class: 'muted', data: { i18n: 'pf.photo.hint' }, text: t('pf.photo.hint') }),
        h('div', { class: 'row' }, pick, els.removePhoto))), 'pf-photo-card');
    var where = card('pf.where', h('p', { class: 'muted read', data: { i18n: 'pf.where.body' }, text: t('pf.where.body') }), 'pf-where');
    els.root = h('div', { class: 'page profile' },
      h('header', { class: 'page__head' }, h('h1', { data: { i18n: 'pf.title' }, text: t('pf.title') }), els.state),
      els.connectSlot, els.welcome, names, photo,
      h('div', { class: 'row pf-actions' }, els.save, els.unsaved), where);
    panel.appendChild(els.root);
    N.fsa.on(function () { if (active) refresh(); });
    N.profile.on(function () { if (!touched) resetDraft(); refresh(); });
    N.i18n.onChange(function () { if (active) refresh(); });
    refresh();
  }
  N.ui.picker.on(function (last) {
    if (last.outcome !== 'chosen' || last.purpose !== 'image' || !draft) return;
    N.bridge.call('image.read', { path: last.path }).then(function (r) { return cropPhoto(r.data_url); })
      .then(function (u) { draft.photo = u; touched = true; refresh(); }, function () { N.toast('pf.photoBad', { kind: 'warn' }); });
  });
  N.tabs.register('profile', {
    mount: mount,
    show: function () { active = true; load().then(function () { if (!touched) resetDraft(); refresh(); }); },
    hide: function () { active = false; }
  });
})(window.NJQA);
