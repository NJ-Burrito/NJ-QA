/* In-hub notification sounds (docs/NOTIFICATIONS.md). Synthesised with Web Audio from the SOUNDS recipes in notify-types.js (the
   same recipes tools/make-sounds.py renders to WAV for the Windows toast). The crew's faces play their own recorded clips instead
   (brand/sounds/crew, credits in CREDITS.json: Kenney/OpenGameArt CC0 and Mixkit's free licence); the toast keeps the WAVs.
   One rule keeps the two paths from ever doubling: the hub plays only while it is visible AND the focused window; otherwise the
   watcher's toast plays the WAV (toast.ps1 stays silent while the hub is the window in front).
   Settings (Settings › Notifications): {on, volume 0-100, types:{type:bool}, quiet:{on, from, to}, dnd, updated}, kept in this
   machine's storage at once and in DATA/settings.local.json "sound" when the data folder is connected (newest `updated` wins);
   the watcher reads the same "sound" for the toast path.
   The crew (section 8): crew:{on, replace, members:{<character>:bool}}. A notification from one member plays that member's sound
   instead of the type's (when replace is on and the member is on); a Live face reacting to its agent's state change plays it once. */
(function (N) {
  'use strict';
  var T = N.notifyTypes, LS = 'njqa:sound';
  var DEFAULTS = { on: true, volume: 100, types: {}, quiet: { on: false, from: '22:00', to: '07:00' }, dnd: true, crew: { on: true, replace: true, members: {} }, updated: '' };
  var ctx = null, log = [], subs = [], last = { at: 0, react: 0, press: 0 };
  var GAP = 0.18, MAX_WAIT = 2.5, busyUntil = 0;   /* Nader 2026-11-15: sounds play one after another, never together: each waits for the one before it to end (+180 ms); a sound that would wait over 2.5 s is skipped */
  var NEAR = 1500;   /* a Live reaction and a notification within 1.5 s of each other sound once, never twice */

  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function norm(s) {
    var d = copy(DEFAULTS); s = s && typeof s === 'object' ? s : {};
    if (typeof s.on === 'boolean') d.on = s.on;
    if (isFinite(+s.volume) && s.volume !== null && s.volume !== '') d.volume = Math.max(0, Math.min(100, Math.round(+s.volume)));
    if (s.types && typeof s.types === 'object') for (var k in s.types) if (typeof s.types[k] === 'boolean') d.types[k] = s.types[k];
    if (s.quiet && typeof s.quiet === 'object') { d.quiet.on = !!s.quiet.on; if (/^\d\d:\d\d$/.test(s.quiet.from)) d.quiet.from = s.quiet.from; if (/^\d\d:\d\d$/.test(s.quiet.to)) d.quiet.to = s.quiet.to; }
    if (typeof s.dnd === 'boolean') d.dnd = s.dnd;
    if (s.crew && typeof s.crew === 'object') {
      if (typeof s.crew.on === 'boolean') d.crew.on = s.crew.on;
      if (typeof s.crew.replace === 'boolean') d.crew.replace = s.crew.replace;
      if (s.crew.members && typeof s.crew.members === 'object') for (var c in s.crew.members) if (T.CREW[c] && typeof s.crew.members[c] === 'boolean') d.crew.members[c] = s.crew.members[c];
    }
    d.updated = String(s.updated || '');
    return d;
  }
  var prefs = norm(N.ls.get(LS, null));

  function typeOn(type) {
    var rec = T.SOUNDS[(T.TYPES[type] || {}).sound || type];
    if (!rec) return false;
    return typeof prefs.types[type] === 'boolean' ? prefs.types[type] : !!rec.on;
  }
  function inQuiet(d) {
    var q = prefs.quiet; if (!q.on) return false;
    d = d || new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; }, now = p(d.getHours()) + ':' + p(d.getMinutes());
    return q.from <= q.to ? now >= q.from && now < q.to : now >= q.from || now < q.to;
  }
  function crewOn(c) { return !!T.CREW[c] && prefs.crew.on && prefs.crew.members[c] !== false; }
  function present() {
    if (document.visibilityState !== 'visible') return 'hidden';
    if (!document.hasFocus()) return 'not-focused';
    if (inQuiet()) return 'quiet';
    return '';
  }
  /* why a sound would not play now, or '' when it would */
  function blocked(type) {
    if (!prefs.on) return 'off';
    if (!typeOn(type)) return 'type-off';
    return present();
  }
  function crewBlocked(c) {
    if (!prefs.on) return 'off';
    if (!crewOn(c)) return 'crew-off';
    return present() || (Date.now() - last.at < NEAR ? 'recent' : '');
  }

  function ac() {
    if (ctx) return ctx;
    var C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try { ctx = new C(); } catch (e) { ctx = null; }
    return ctx;
  }
  /* renders one recipe; the same maths as tools/make-sounds.py */
  function synth(rec, vol) {
    var c = ac(); if (!c) return false;
    if (c.state === 'suspended' && c.resume) c.resume().catch(function () {});
    var dur = rec.notes.reduce(function (m, n) { return Math.max(m, (n.t + n.d) / 1000 + 0.03); }, 0);
    var now = c.currentTime + 0.02, t0 = Math.max(now, busyUntil + GAP);
    if (t0 - now > MAX_WAIT) return false;   /* a queue that long is noise: drop this one */
    busyUntil = t0 + dur;
    var out = c.createGain(), lp = c.createBiquadFilter();
    last.at = Date.now();
    out.gain.value = vol; lp.type = 'lowpass'; lp.frequency.value = rec.lp || 6000; lp.Q.value = 0.5;
    out.connect(lp); lp.connect(c.destination);
    rec.notes.forEach(function (n) {
      var a = t0 + n.t / 1000, e = a + n.d / 1000, atk = (n.a || 10) / 1000;
      var parts = [[1, n.g]]; if (n.h) parts.push([2, n.h]);
      parts.forEach(function (pt) {
        var o = c.createOscillator(), g = c.createGain();
        o.type = n.w === 'triangle' ? 'triangle' : 'sine';
        o.frequency.setValueAtTime(n.f * pt[0], a);
        if (n.f2) o.frequency.exponentialRampToValueAtTime(n.f2 * pt[0], e);
        g.gain.setValueAtTime(0.0001, a); g.gain.linearRampToValueAtTime(pt[1], a + atk); g.gain.exponentialRampToValueAtTime(0.0001, e);
        if (n.v) {   /* vibrato: an LFO adding f * v Hz (make-sounds.py adds the same) */
          var l = c.createOscillator(), lg = c.createGain();
          l.frequency.value = n.vr || 6; lg.gain.value = n.f * pt[0] * n.v;
          l.connect(lg); lg.connect(o.frequency); l.start(a); l.stop(e + 0.03);
        }
        o.connect(g); g.connect(out); o.start(a); o.stop(e + 0.03);
      });
    });
    return true;
  }
  /* ---- the crew's own recorded sounds (Nader 2026-12-02, round 3): brand/sounds/crew/<character>/<event>.ogg, carried by clips.js as
     base64 (file:// cannot fetch). Loaded a few seconds after start, decoded once; until then a member falls back to its synth recipe. */
  var CLIPS = '../brand/sounds/crew/clips.js', buf = Object.create(null), clipsAsked = false, clipUsed = '';
  var BY_STATE = { working: 'working', done: 'done', wall: 'wall', error: 'error', failed: 'failed', refused: 'refused', needs: 'needs', otp: 'needs', waiting: 'needs' };
  var BY_TYPE = { done: 'done', wall: 'wall', error: 'error', guard: 'refused' };   /* any other notification type: the member asking ('needs') */
  function decodeClips() {
    var src = N.crewClips, c = ac(); if (!src || !c) return;
    Object.keys(src.clips).forEach(function (m) {
      buf[m] = buf[m] || {};
      Object.keys(src.clips[m]).forEach(function (e) {
        var bin = atob(src.clips[m][e]), u = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        c.decodeAudioData(u.buffer).then(function (b) { buf[m][e] = b; }, function (x) { console.warn('[sound] clip', m, e, x); });
      });
    });
    N.crewClips = null;   /* the decoded buffers are all that is kept */
  }
  function loadClips() {
    if (clipsAsked || !document.head) return; clipsAsked = true;
    var s = document.createElement('script'); s.src = CLIPS; s.onload = decodeClips;
    s.onerror = function () { console.warn('[sound] crew clips missing: members keep their synth sound'); };
    document.head.appendChild(s);
  }
  if (document.readyState === 'complete') setTimeout(loadClips, 3000);
  else window.addEventListener('load', function () { setTimeout(loadClips, 3000); });
  /* plays member c's clip for event ev under the same one-after-another queue as synth(); no clip yet -> the synth recipe */
  var playing = null;
  function crewSound(c, ev, vol) {
    var b = buf[c] && buf[c][ev], x = ac();
    if (!b || !x) { loadClips(); return synth(T.CREW[c], vol); }
    if (x.state === 'suspended' && x.resume) x.resume().catch(function () {});
    var now = x.currentTime + 0.02, t0 = Math.max(now, busyUntil + GAP);
    if (t0 - now > MAX_WAIT) return false;
    busyUntil = t0 + b.duration; last.at = Date.now(); clipUsed = ev;
    var s = x.createBufferSource(), g = x.createGain();
    s.buffer = b; g.gain.value = vol; s.connect(g); g.connect(x.destination); s.start(t0); playing = { s: s, g: g };
    return true;
  }
  function record(type, why, ok, crew) { var r = { type: type, played: !!ok, why: why || '', at: Date.now() }; if (crew) { r.crew = crew; r.clip = ok ? clipUsed : ''; } clipUsed = ''; log.push(r); if (log.length > 50) log.shift(); return !!ok; }

  /* play(type): a notification's sound under every rule above. preview(type): the Settings :play: button (only "off" and volume apply). */
  /* play(type, n): with the notification n, a member's notification plays the member's sound instead (Settings › The crew). */
  function play(type, n) {
    if (N.demo && N.demo.isOpen && N.demo.isOpen()) return record(type, 'demo', false);   /* silent during a demo (js/demo/film.js) */
    var why = blocked(type); if (why) return record(type, why, false);
    if (Date.now() - last.react < NEAR) return record(type, 'recent', false);   /* its face just sounded */
    var c = prefs.crew.replace && T.crewOf ? T.crewOf(n) : null;
    if (c && crewOn(c)) return record(type, '', crewSound(c, BY_TYPE[type] || 'needs', prefs.volume / 100), c);
    var rec = T.SOUNDS[(T.TYPES[type] || {}).sound || type];
    return record(type, '', synth(rec, prefs.volume / 100));
  }
  /* crew(c): a Live face reacting to its agent's state change; the same gates as a notification, plus the member's switches */
  function crew(c, state) {
    var why = crewBlocked(c); if (why) return record('crew', why, false, c);
    var ok = crewSound(c, BY_STATE[state] || 'click', prefs.volume / 100); if (ok) last.react = Date.now();
    return record('crew', 'react', ok, c);
  }
  /* crewPress(c): the user pressed a persona's face; the member's sound under the same gates as crew() (master, member, hidden, quiet hours),
     minus the 1.5 s window of a state change. Nader 2026-11-17: at most 3 press sounds in flight; at 3 the presses stay silent until all
     three have finished, then sound again. Only the sound is held: crew-section.js still counts every press toward the angry face. */
  var PRESS_MAX = 3, pressEnds = [], pressHold = false;
  /* angry: the press that tips the face into its annoyed mood plays the member's 'annoyed' clip (quietest of its set), past the hold */
  function crewPress(c, angry) {
    var why = !prefs.on ? 'off' : !crewOn(c) ? 'crew-off' : present();
    var now = ctx ? ctx.currentTime : 0;
    pressEnds = pressEnds.filter(function (t) { return t > now; });
    if (pressHold && !pressEnds.length) pressHold = false;
    if (!why && !angry && (pressHold || pressEnds.length >= PRESS_MAX)) { pressHold = true; why = 'busy'; }
    if (why) return record('crew', why, false, c);
    last.press = Date.now();
    var ok = crewSound(c, angry ? 'annoyed' : 'click', prefs.volume / 100);
    if (ok) pressEnds.push(busyUntil);
    if (pressEnds.length >= PRESS_MAX) pressHold = true;
    return record('crew', 'press', ok, c);
  }
  function previewCrew(c, mood) {
    if (!T.CREW[c]) return false;
    if (playing && ctx) { playing.g.gain.setTargetAtTime(0, ctx.currentTime, 0.015); playing.s.stop(ctx.currentTime + 0.08); playing = null; busyUntil = 0; }   /* a new mood cuts the last one, so the sound stays with its face */
    return record('crew', 'preview', crewSound(c, mood || 'done', Math.max(prefs.volume, 10) / 100), c);
  }
  function preview(type) {
    var rec = T.SOUNDS[(T.TYPES[type] || {}).sound || type]; if (!rec) return false;
    return record(type, 'preview', synth(rec, Math.max(prefs.volume, 10) / 100));
  }

  /* the header logo (a.brand): a press plays one soft harp note of its own, not the intro's wind chimes (Nader 2026-12-03); a new press fades the last one
     out and starts again, so rapid presses never stack. Same gates as a notification minus the type switch: master, hidden/unfocused, quiet hours, demo. */
  var LOGO = '../brand/sounds/logo-press.ogg', logoA = null;
  function logo() {
    if (N.demo && N.demo.isOpen && N.demo.isOpen()) return record('logo', 'demo', false);
    var why = !prefs.on ? 'off' : present(); if (why) return record('logo', why, false);
    if (logoA) { var o = logoA, v = o.volume, i = setInterval(function () { v -= 0.15; if (v <= 0) { clearInterval(i); o.pause(); } else o.volume = v; }, 16); }
    try { logoA = new Audio(LOGO); logoA.volume = prefs.volume / 100; var p = logoA.play(); if (p && p.catch) p.catch(function () {}); } catch (e) { return record('logo', 'error', false); }
    return record('logo', 'press', true);
  }
  document.addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('a.brand')) logo(); });

  /* ---- persistence: local at once, the data folder when connected; newest `updated` wins (the profile.js pattern) ---- */
  function emit() { for (var i = 0; i < subs.length; i++) { try { subs[i](prefs); } catch (e) { console.error('[sound] listener', e); } } }
  var writing = Promise.resolve();
  function writeFile() {
    if (!N.fsa || !N.fsa.connected()) return Promise.resolve(false);
    var snap = copy(prefs), lang = N.i18n ? N.i18n.lang : undefined;
    writing = writing.then(function () {
      return N.fsa.update('settings.local.json', function (o) {
        o.v = 1;
        /* another window (or an MCP set_settings) may have saved newer sound settings meanwhile: the newest `updated` wins */
        if (String(snap.updated || '') >= String((o.sound && o.sound.updated) || '')) o.sound = snap;
        if (lang) o.lang = lang;
      }).then(function () { return true; });
    }).catch(function () { return false; });
    return writing;
  }
  function set(patch) {
    var next = copy(prefs);
    for (var k in patch) {
      if (k === 'types') { for (var t in patch.types) next.types[t] = !!patch.types[t]; }
      else if (k === 'quiet') { for (var q in patch.quiet) next.quiet[q] = patch.quiet[q]; }
      else if (k === 'crew') { for (var ck in patch.crew) { if (ck === 'members') { for (var m in patch.crew.members) next.crew.members[m] = !!patch.crew.members[m]; } else next.crew[ck] = patch.crew[ck]; } }
      else next[k] = patch[k];
    }
    next.updated = N.fmt ? N.fmt.stamp() : new Date().toISOString();
    prefs = norm(next);
    N.ls.set(LS, prefs); emit(); writeFile();
    return prefs;
  }
  function loadFile() {
    if (!N.fsa || !N.fsa.connected()) return Promise.resolve(prefs);
    return N.fsa.readJSON('settings.local.json').then(function (o) {
      var f = o && o.sound ? norm(o.sound) : null;
      if (f && f.updated > prefs.updated) { prefs = f; N.ls.set(LS, prefs); emit(); }
      else if (prefs.updated && (!f || prefs.updated > f.updated)) writeFile();
      return prefs;
    }, function () { return prefs; });
  }
  if (N.fsa) N.fsa.on(function (s) { if (s.state === 'granted') loadFile(); });
  /* the watcher words toasts in the hub's language: keep settings.local.json "lang" current */
  if (N.i18n) N.i18n.onChange(function () { writeFile(); });

  N.sound = {
    play: play, preview: preview, blocked: blocked, typeOn: typeOn,
    logo: logo, crew: crew, crewPress: crewPress, previewCrew: previewCrew, crewOn: crewOn, crewBlocked: crewBlocked,
    get: function () { return copy(prefs); }, set: set, load: loadFile,
    on: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
    clips: function () { var n = 0; for (var m in buf) n += Object.keys(buf[m]).length; return n; },   /* decoded crew clips (126 once loaded) */
    log: log
  };
})(window.NJQA);
