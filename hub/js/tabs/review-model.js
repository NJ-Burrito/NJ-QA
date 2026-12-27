/* «المراجعة / Review» (ARCHITECTURE 10.2-10.4, ui-spec 6.2). Per service:
   header (name, codes, build, guards, export) · three counts + decided gauge · problems list instead of cards when the
   preview check failed · «decisions for you» (notes fixed / not-fixed / too-new, agent findings outside the notes,
   Bug drafts) · «for your information» · «waiting on others» · decision metrics. The first undecided item is focused when the page opens.
   One click approves; edit / reject / question need a note. A patched note has no approve.
   A decision never moves the reader (Nader 2026-11-19): the decided card follows the filter (it stays on its line, or it leaves and what was
   under it takes its place) and nothing else is redrawn, scrolled or refocused; see «the page keeps its parts» and «save + focus» below. */
(function (N) {
  'use strict';
  var RV = N.reviewS || (N.reviewS = {});

  var h = N.dom.h;
  var DECIDE = N.verdicts.group('decide'), INFO = N.verdicts.group('info'), WAIT = N.verdicts.group('waiting');
  /* RV.root: set later */
  RV.els = {};
  RV.shown = false;
  RV.cur = null;
  RV.unwatch = null;
  RV.openedAt = 0;
  RV.focusedOnce = Object.create(null);
  var undoT = 0;
  RV.pg = null;
  RV.leaving = null;
  RV.leaveT = 0;   /* the open page's parts · the decided card that is on its way out, and its timer */
  /* Nothing in preview (2026-11-11). parked says why: {why:'moved', key} the previewed ticket left the status filter (marked Done /
     Blocked / Deleted, or the filter was switched) · {why:'closed'} the user closed the preview. While parked, a bare #/review stays empty
     instead of auto-picking. It ends when the user opens a ticket (list, «next», deep link), or a moved ticket is back in the filter
     (undo via «back to Active», or the filter switched to its status), which reopens it. A reload starts unparked. */
  RV.parked = null;

  function t(k, p) { return N.t(k, p); }
  var bdiNum = N.ui.bdiNum;
  function byNote(a, b) { return (N.verdicts.rank(a.verdict) - N.verdicts.rank(b.verdict)) || ((a.stage_order || 0) - (b.stage_order || 0)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); }

  /* A review live payload is {review, decisions, guards, problems} (mcp/lib/project.mjs); a bare Review is accepted too. */
  function payload(run, key) {
    var d = N.store.get('review', run + '/' + key);
    if (!d) return null;
    if (d.review) return d;
    return { review: d, decisions: d.decisions || null, guards: d.guards || null, problems: d.problems || [] };
  }
  function runOf(run) { return N.store.get('run', run); }
  /* the item word and filing of the open work's preset (P5): '' for a DEMO/legacy work, which keeps the 1.0 words */
  function presetWords() {
    var s = RV.cur && serviceOf(RV.cur.run, RV.cur.key), w = s && s.work;
    if (!w || w.legacy) return null;
    var env = N.store.get('env'), p = ((env && env.presets) || []).filter(function (x) { return x.id === w.preset; })[0];
    return p && p.file_as !== 'jira-bug' ? [p.item, p.file_as] : null;
  }
  /* t() with a per-preset variant: key.<item> or key.<file_as> when the dictionary has one, else the 1.0 word */
  function tw(k) {
    var pw = presetWords();
    for (var i = 0; pw && i < pw.length; i++) { var v = k + '.' + pw[i], s = t(v); if (s !== v) return s; }
    return t(k);
  }
  function serviceOf(run, key) { var r = runOf(run); return r && (r.services || []).filter(function (s) { return s.key === key; })[0]; }

  function eff(kind, id) {
    var e = N.decisions.effective(RV.cur.run, RV.cur.key, kind, id);
    if (!e) return null;
    var rec = e.rec || {};
    return { decision: e.decision, note: e.note, answer: e.answer, ts: rec.ts, who: rec.who, raw: rec.decision || null, history: rec.history || [] };   /* raw + history: «سجل القرار» on the card */
  }
  function isDecided(kind, id) { var e = eff(kind, id); return !!(e && e.decision); }

  /* ------------------------------------------------------------ model */
  function groups(rv) {
    var notes = (rv.notes || []).slice().sort(byNote);
    var findings = (rv.findings || []).slice().sort(function (a, b) { return a.id < b.id ? -1 : a.id.length - b.id.length || (a.id > b.id ? 1 : 0); });
    findings.sort(function (a, b) { return parseInt(a.id.slice(1), 10) - parseInt(b.id.slice(1), 10); });
    var tickets = (rv.tickets || []).slice().sort(function (a, b) { return parseInt(a.id.slice(1), 10) - parseInt(b.id.slice(1), 10); });
    return {
      decide: notes.filter(function (n) { return DECIDE.indexOf(n.verdict) >= 0 && !n.tampered; }),
      info: notes.filter(function (n) { return INFO.indexOf(n.verdict) >= 0; }),
      wait: notes.filter(function (n) { return WAIT.indexOf(n.verdict) >= 0 || (n.tampered && DECIDE.indexOf(n.verdict) >= 0); }),
      findings: findings, tickets: tickets,
      decFindings: findings.filter(function (f) { return f.leader && f.leader.decision !== 'dropped' && !f.draft; })
    };
  }
  /* Items that need a decision, in page order (10.2). */
  function decidables(g) {
    return g.decide.map(function (n) { return ['note', n.id]; })
      .concat(g.decFindings.map(function (f) { return ['finding', f.id]; }))
      .concat(g.tickets.map(function (x) { return ['ticket', x.id]; }));
  }

  /* ------------------------------------------------------------ save + focus
     «When I take a decision on one I don't want it to move me. Only move the card based on my filter» (Nader 2026-11-19).
     The filter still shows the card: it is redrawn in place with its decision and keeps the focus; nothing scrolls.
     The filter no longer shows it: it fades (not under reduced motion), then goes. Nothing above it moves; what was under it takes its
     place; when its start was above the screen, that place is brought to the top of the screen in one move. Focus goes to the card that
     took its place (the card, never its approve button: a stray Enter must not approve), and a quiet line says what left. */
  function save(kind, id, decision, note) {
    endLeave();   /* a card still on its way out goes first */
    var key = kind + ':' + id;
    var r = N.decide(RV.cur.run, RV.cur.key, kind, id, { decision: decision, note: note || '' });
    if (!r || r.ok === false) { N.toast(r && r.error === 'note-required' ? 'rv.noteRequired' : 'toast.error', { kind: 'warn' }); return false; }
    var ae = document.activeElement;
    if (ae && ae.tagName === 'TEXTAREA' && ae.blur) ae.blur();   /* the note box is done: render() never redraws under an open one */
    RV.leaving = key;   /* held on screen through this redraw even when the filter drops it */
    RV.render();
    undoChip(kind, id, decision);
    focusItem(key, true);
    if (RV.pg && RV.pg.out === key) leave(key); else RV.leaving = null;
    return true;
  }
  function leave(key) {
    var el = itemEl(key);
    if (!el || N.motion.reduced()) { endLeave(); return; }
    void el.offsetWidth; el.classList.add('is-leaving');
    RV.leaveT = setTimeout(endLeave, 130);   /* --dur-exit (120 ms) and one frame */
  }
  function endLeave() {
    clearTimeout(RV.leaveT); RV.leaveT = 0;
    var key = RV.leaving; RV.leaving = null;
    if (!key || !RV.cur || !RV.pg) return;
    var el = itemEl(key); if (!el) { RV.render(); return; }
    var all = units(), i = all.indexOf(el), prev = all[i - 1], order = itemEls().map(function (e) { return e.getAttribute('data-item'); }), at = order.indexOf(key);
    var top = el.getBoundingClientRect().top, pb = prev ? prev.getBoundingClientRect().bottom : 0, had = el.contains(document.activeElement);
    RV.render();
    if (itemEl(key)) { itemEl(key).classList.remove('is-leaving'); return; }   /* undone meanwhile, or the filter changed: it stays */
    /* what was above stays on its line; the place the card started at comes down to the top of the screen when it was above it */
    scrollNow((prev && prev.isConnected ? prev.getBoundingClientRect().bottom - pb : 0) + Math.min(0, top - readTop()));
    var next = null;
    for (var j = at + 1; j < order.length && !next; j++) next = itemEl(order[j]);
    for (var k = at - 1; k >= 0 && !next; k--) next = itemEl(order[k]);
    if (next && had) focusEl(next, true);
    if (next && at + 1 < order.length && next.getAttribute('data-item') === order[at + 1] && !N.motion.reduced()) {
      next.classList.add('is-arriving');
      next.addEventListener('animationend', function () { next.classList.remove('is-arriving'); }, { once: true });
    }
    RV.els.say.textContent = t('rv.left', { id: key.slice(key.indexOf(':') + 1) });
  }
  function itemEls() { return Array.prototype.slice.call(RV.els.page.querySelectorAll('[data-item]')); }
  function itemEl(key) { return RV.els.page.querySelector('[data-item="' + cssEsc(key) + '"]'); }
  function focusEl(el, keepScroll) { (el.tagName === 'DETAILS' ? el.querySelector('summary') : el).focus(keepScroll ? { preventScroll: true } : undefined); }
  function focusItem(key, keepScroll) { var el = itemEl(key); if (el) focusEl(el, keepScroll); return el; }
  function cssEsc(s) { return String(s).replace(/["\\]/g, '\\$&'); }
  function focusNextUndecided(after, glide) {
    var list = decidables(groups(payload(RV.cur.run, RV.cur.key).review)).map(function (x) { return x[0] + ':' + x[1]; });
    var start = after ? list.indexOf(after) + 1 : 0;
    for (var i = 0; i < list.length; i++) {
      var k = list[(start + i) % list.length], p = k.indexOf(':'), el;
      if (!isDecided(k.slice(0, p), k.slice(p + 1)) && (el = focusItem(k, !!glide))) { if (glide) glideTo(el); return k; }   /* an item a filter hides is skipped */
    }
    return null;
  }
  /* What the reader is looking at: the cards, headings and blocks on screen, top first, each with the line it sits on. After a redraw the
     first one that is still there is put back on that line, so a part that changed height above it (a card that grew, a new note from the
     live refresh) never pushes what is being read. */
  var UNITS = '[data-item], .rv-sec__h, .rv-sub__h, .rv-head, .rv-metrics, .fbar, .rv-auto, .table-card';
  function units() { return Array.prototype.slice.call(RV.els.page.querySelectorAll(UNITS)); }
  function readTop() { var hd = document.getElementById('header'); return (hd ? hd.getBoundingClientRect().bottom : 0) + 12; }
  function scrollNow(d) { if (Math.abs(d) > 1) window.scrollBy({ top: d, behavior: 'instant' }); }
  function anchors() {
    var out = [], lo = readTop(), hi = window.innerHeight;
    units().forEach(function (el) { var r = el.getBoundingClientRect(); if (r.bottom > lo && r.top < hi) out.push({ el: el, key: el.getAttribute('data-item'), top: r.top }); });
    return out;
  }
  function hold(list) {
    for (var i = 0; i < list.length; i++) {
      var el = list[i].el.isConnected ? list[i].el : list[i].key ? itemEl(list[i].key) : null;
      if (el) { scrollNow(el.getBoundingClientRect().top - list[i].top); return; }
    }
  }
  /* one calm move to a card that is not fully on screen; none when it already is (the N key: the reader asked to go there) */
  function glideTo(el) {
    var r = el.getBoundingClientRect();
    if (r.top >= 0 && r.bottom <= window.innerHeight) return;
    el.scrollIntoView({ block: 'nearest', behavior: N.motion.reduced() ? 'auto' : 'smooth' });
  }
  function focused() {
    var a = document.activeElement;
    return a && a.closest ? a.closest('[data-item]') : null;
  }
  function move(d) {
    var list = itemEls(), f = focused(), i = f ? list.indexOf(f) : -1;
    var n = list[Math.max(0, Math.min(list.length - 1, i + d))];
    if (n) focusEl(n);
  }

  function undoChip(kind, id, decision) {
    clearTimeout(undoT);
    N.dom.clear(RV.els.undo);
    var chip = h('div', { class: 'undo', attrs: { role: 'status' } },
      h('span', null, N.ui.decisionBar.EMOJI[decision] + ' ', h('span', { data: { i18n: 'dec.done.' + decision }, text: t('dec.done.' + decision) }), ' · ', h('bdi', { dir: 'ltr', class: 'code' }, id)),
      h('button', { type: 'button', class: 'btn btn--ghost', on: { click: function () { doUndo(); } } }, N.dom.icon('undo', 20), h('span', { data: { i18n: 'dec.undo' }, text: t('dec.undo') })));
    RV.els.undo.appendChild(chip);
    void chip.offsetWidth; chip.classList.add('is-in');
    undoT = setTimeout(function () { chip.classList.remove('is-in'); chip.classList.add('is-out'); setTimeout(function () { if (chip.parentNode) chip.parentNode.removeChild(chip); }, 220); }, 5000);
  }
  function doUndo() { if (N.undo && N.undo()) { endLeave(); RV.render(); N.dom.clear(RV.els.undo); return true; } return false; }

  /* Decided / need for a service as the page itself counts them (journal + decisions file), when its review is loaded. */
  function liveCounts(run, key) {
    var p = payload(run, key); if (!p || !p.review) return null;
    var list = decidables(groups(p.review));
    var decided = list.filter(function (x) { return isDecidedIn(run, key, x[0], x[1]); }).length;
    return { need: list.length, decided: decided };
  }
  function isDecidedIn(run, key, kind, id) { var e = N.decisions.effective(run, key, kind, id); return !!(e && e.decision); }

  /* ------------------------------------------------------------ filters (per service; this user's UI preference, localStorage) */
  var FKEY = 'njqa:filters';
  var DST = { approve: 'approved', edit: 'edited', reject: 'rejected', question: 'question' };
  var DEC_CHIPS = [['undecided', ':inbox:'], ['approved', ':done:'], ['edited', ':edit:'], ['rejected', ':not-fixed:'], ['question', ':question:']];
  var CLS_EMO = { defect: ':bug:', 'data-request': ':doc:', 'not-a-bug': ':reject:', duplicate: ':copy:' };
  var TST_EMO = { bug: ':bug:', 'data-request': ':doc:', filed: ':export:' };
  function fset(key, row, sel) {
    var all = N.ls.get(FKEY, {}) || {}, f = all[key] || (all[key] = {});
    if (sel && N.ui.filterActive(sel)) f[row] = sel; else delete f[row];   /* a cluster key = narrowed; [] = none chosen */
    if (!Object.keys(f).length) delete all[key];
    N.ls.set(FKEY, all);
  }
  function dstate(kind, id) { var e = eff(kind, id); return e && e.decision ? DST[e.decision] : 'undecided'; }
  /* Who acted: awaiting = no decision yet · mine = this user decided (profile.isMe on the record's `who`) · others = someone else decided. */
  var ACT_CHIPS = [['awaiting', ':waiting:'], ['mine', ':done:'], ['others', ':people:']];
  function astate(kind, id) {
    var e = eff(kind, id); if (!(e && e.decision)) return 'awaiting';
    return !N.profile || N.profile.isMe(e.who) ? 'mine' : 'others';
  }
  /* A ticket is filed once it carries a Jira key, a data request when its summary or a source finding says so, else a Bug draft. */
  function ticketStatus(x, g) {
    if (x.filed || /^[A-Z][A-Z0-9]+-\d+$/.test(x.key || '')) return 'filed';
    if (/^طلب بيانات/.test(x.summary || x.defect || '') || g.findings.some(function (f) { return f.draft === x.id && f['class'] === 'data-request'; })) return 'data-request';
    return 'bug';
  }
  /* What each chip dimension reads off an item. Items that take no decision have decision 'none' (no decision chip matches them). */
  function facets(g) {
    var dec = Object.create(null); g.decide.forEach(function (n) { dec[n.id] = 1; });
    return {
      notes: function (n) { var d = dec[n.id] || n.tampered; return { verdict: n.verdict, decision: d ? dstate('note', n.id) : 'none', action: d ? astate('note', n.id) : 'none' }; },
      findings: function (f) {
        var ld = f.leader && f.leader.decision, k = f.draft ? 'ticket' : 'finding', id = f.draft || f.id, none = !f.draft && ld === 'dropped';
        return { cls: f['class'] || 'defect', decision: none ? 'none' : dstate(k, id), action: none ? 'none' : astate(k, id) };
      },
      tickets: function (x) { return { status: ticketStatus(x, g), decision: dstate('ticket', x.id), action: astate('ticket', x.id) }; }
    };
  }
  var rowClusters = {};
  RV.S0 = {};   /* row -> its clusters, so an empty list can name the cluster that emptied it */
  function filterBar(g, F, S) {
    var notes = g.decide.concat(g.info, g.wait);
    function cnt(list, fn, dim, v) { return list.filter(function (x) { return fn(x)[dim] === v; }).length; }
    function decCl(list, fn) { return { id: 'decision', label: t('flt.decision'), chips: DEC_CHIPS.map(function (d) { return { value: d[0], emoji: d[1], word: t('dst.' + d[0]), count: cnt(list, fn, 'decision', d[0]) }; }) }; }
    function actCl(list, fn) { return { id: 'action', label: t('flt.action'), chips: ACT_CHIPS.map(function (d) { return { value: d[0], emoji: d[1], word: t('act.' + d[0]), count: cnt(list, fn, 'action', d[0]) }; }) }; }
    var vs = N.verdicts.shown.concat(['dropped', 'no-system-change'].filter(function (k) { return cnt(notes, F.notes, 'verdict', k); }));
    var ts = ['bug', 'data-request'].concat(cnt(g.tickets, F.tickets, 'status', 'filed') ? ['filed'] : []);
    var rows = [
      ['notes', ':note:', notes, F.notes, { id: 'verdict', label: t('flt.verdict'), chips: vs.map(function (k) { var v = N.verdicts.get(k); return { value: k, emoji: v.emoji, word: N.verdicts.word(k), count: cnt(notes, F.notes, 'verdict', k) }; }) }],
      ['findings', ':search:', g.findings, F.findings, { id: 'cls', label: t('flt.class'), chips: ['defect', 'data-request', 'not-a-bug', 'duplicate'].map(function (k) { return { value: k, emoji: CLS_EMO[k], word: t('fclass.' + k), count: cnt(g.findings, F.findings, 'cls', k) }; }) }],
      ['tickets', ':bug:', g.tickets, F.tickets, { id: 'status', label: t('flt.status'), chips: ts.map(function (k) { return { value: k, emoji: TST_EMO[k], word: tw('tst.' + k), count: cnt(g.tickets, F.tickets, 'status', k) }; }) }]];
    return h('section', { class: 'card fbar', attrs: { 'aria-label': t('flt.label') } }, rows.map(function (r) {
      var sel = S[r[0]] || {};
      rowClusters[r[0]] = [r[4], decCl(r[2], r[3]), actCl(r[2], r[3])];
      return N.ui.filterRow({ id: r[0], emoji: r[1], label: tw('flt.' + r[0]), clusters: rowClusters[r[0]], sel: sel,
        total: r[2].length, shown: r[2].filter(function (x) { return N.ui.filterMatch(sel, r[3](x)); }).length,
        onChange: function (next) { fset(RV.cur.key, r[0], next); RV.render(); } });
    }));
  }
  function clearRow(row) { return function () { fset(RV.cur.key, row, null); RV.render(); var a = RV.els.page.querySelector('[data-filter="' + row + '"] [data-all]'); if (a) a.focus(); }; }
  /* the list, or Nothing when it has no items at all, or the calm zero-results line when the filter hides them all */
  function listOr(total, shown, box, row) {
    return !total ? N.ui.nothing() : !shown ? N.ui.filterEmpty(clearRow(row), null, N.ui.filterWhy(rowClusters[row], RV.S0[row] || {})) : box;
  }

  /* A focus target that survives a rebuild of the aside or the filter bar. */
  function focusSel(el) {
    if (!el || !el.closest) return null;
    var fr = el.closest('[data-filter]');
    if (fr && el.hasAttribute('data-cluster')) return '[data-filter="' + fr.getAttribute('data-filter') + '"] [data-cluster="' + el.getAttribute('data-cluster') + '"][data-value="' + el.getAttribute('data-value') + '"]';
    if (fr && (el.hasAttribute('data-all') || el.hasAttribute('data-none') || el.hasAttribute('data-menu'))) {
      var an = el.hasAttribute('data-all') ? 'all' : el.hasAttribute('data-none') ? 'none' : 'menu';
      return '[data-filter="' + fr.getAttribute('data-filter') + '"] [data-' + an + '="' + el.getAttribute('data-' + an) + '"]';
    }
    if (el.id) return '#' + el.id;
    if (el.hasAttribute('data-act')) return '[data-act="' + el.getAttribute('data-act') + '"]';
    var node = el.closest('[data-node], [data-svc]');
    var at = node && (node.hasAttribute('data-node') ? '[data-node="' + node.getAttribute('data-node') + '"]' : '[data-svc="' + node.getAttribute('data-svc') + '"]');
    if (at && el.classList.contains('tnode__tog')) return at + ' > .tnode__row > .tnode__tog';
    if (at && el.classList.contains('tgrip')) return at + ' .tgrip';
    if (at && el.classList.contains('tnode__menu')) return at + ' .tnode__menu';
    if (el.tagName === 'A' && el.getAttribute('href')) return 'a[href="' + cssEsc(el.getAttribute('href')) + '"]';
    return null;
  }

  function aside() {
    var o = { current: RV.cur, href: function (run, key) { return N.router.href('review', { run: run, key: key }); },
      waitingOf: function (run, key) { var c = liveCounts(run, key); return c ? c.need - c.decided : null; }, onChange: function () { RV.render(); } };
    return h('div', { class: 'rv-aside' }, N.ui.groupToggle('review'), N.ui.taskFilter(),
      N.hier.groupBy('review') ? N.ui.tree(o) : h('div', { class: 'rv-aside__runs' }, N.ui.treeSeed(), serviceList()));
  }

  /* ------------------------------------------------------------ views */
  /* key -> active | done | blocked | deleted (N.hier: a mark on an older run lapses once the ticket has a newer run) */
  function taskMap() { var m = Object.create(null); N.hier.services().forEach(function (s) { m[s.key] = N.hier.taskOf(s); }); return m; }
  function serviceList() {
    var tm = taskMap(), f = N.hier.taskFilter();
    var runs = N.store.list('run').map(function (r) { return r.data; }).filter(Boolean)
      .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1; });
    runs = runs.filter(function (run) { return (run.services || []).some(function (s) { return (tm[s.key] || 'active') === f; }); });
    if (!runs.length) return h('p', { class: 'nothing', text: t('task.none.' + f) });
    return h('nav', { class: 'rv-list', attrs: { 'aria-label': t('rv.services') } }, runs.map(function (run) {
      return h('section', { class: 'rv-list__run' },
        h('h2', { class: 'rv-list__h' }, bdiNum(run.date), ' · ', run.title || run.id),
        h('ul', null, (run.services || []).filter(function (s) { return (tm[s.key] || 'active') === f; }).sort(function (a, b) { return a.key < b.key ? -1 : 1; }).map(function (s) {
          var dc = liveCounts(run.id, s.key) || s.decision_counts || { need: 0, decided: 0 };
          var on = RV.cur && RV.cur.run === run.id && RV.cur.key === s.key;
          return h('li', null, h('a', { class: 'rv-list__i' + (on ? ' is-on' : ''), href: N.router.href('review', { run: run.id, key: s.key }), attrs: on ? { 'aria-current': 'page' } : null },
            h('span', { class: 'rv-list__name', lang: 'ar', dir: 'rtl' }, s.name_ar),
            h('span', { class: 'rv-list__meta' }, h('bdi', { dir: 'ltr', class: 'code' }, s.key), s.code ? h('bdi', { dir: 'ltr', class: 'code muted' }, s.code) : null,
              s.draft && s.draft.notes_total && !dc.need ? h('span', { class: 'muted' }, ':note: ', bdiNum(s.draft.notes_reported + '/' + s.draft.notes_total))
                : h('span', { class: 'muted' }, t('rv.decidedOf', { n: dc.decided, total: dc.need }))),
            N.verdicts.pill(N.ui.stageKey(s))));
        })));
    }));
  }

  function fastLine(svc) {
    var f = svc && svc.fast;
    if (!f) return null;
    var d = f.harvest && f.harvest.state === 'copied' ? f.harvest.date : '';
    return h('p', { class: 'rv-head__fast', data: { fast: '1' } }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':bolt: '), t(d ? 'mode.fast.review' : 'mode.fast.review.none', { date: d }));
  }
  function header(p, g) {
    var rv = p.review, s = rv.service || {};
    var list = decidables(g), decided = list.filter(function (x) { return isDecided(x[0], x[1]); }).length;
    var svcRun = serviceOf(RV.cur.run, RV.cur.key);
    var guards = p.guards || (svcRun && svcRun.guards) || {};
    return h('header', { class: 'rv-head' },
      h('div', { class: 'rv-head__top' },
        h('div', null,
          h('h1', { class: 'rv-head__name', lang: 'ar', dir: 'rtl' }, s.name_ar || RV.cur.key),
          N.profile && N.profile.name() ? h('p', { class: 'rv-head__hi muted' }, N.profile.say('rv.hi')) : null,
          h('p', { class: 'rv-head__codes' }, h('bdi', { dir: 'ltr', class: 'code' }, s.key || RV.cur.key), s.code ? h('bdi', { dir: 'ltr', class: 'code' }, s.code) : null,
            s.task ? h('bdi', { dir: 'ltr', class: 'code muted' }, 'Task ' + s.task) : null,
            rv.label ? h('bdi', { dir: 'ltr', class: 'code muted' }, rv.label) : null,
            rv.build ? h('span', { class: 'muted' }, t('rv.build'), ' ', h('bdi', { dir: 'ltr', class: 'code' }, rv.build)) : null,
            svcRun && svcRun.mode ? h('span', { class: 'chip', data: { mode: svcRun.mode } }, ':flask: ' + t('mode.' + svcRun.mode)) : null),
          fastLine(svcRun)),   /* Nader 2026-12-07: one line of what fast skipped */
        h('div', { class: 'rv-head__export', attrs: { role: 'group', 'aria-label': t('rv.export') } },
          h('button', { type: 'button', class: 'btn', on: { click: function () { var b = this; if (N.exportDecisions) N.exportDecisions({ run: RV.cur.run, key: RV.cur.key, mode: 'copy' }).then(function (r) { N.dom.copied(b, !!(r && r.copied)); }); } } },
            N.dom.icon('copy', 20), h('span', { data: { i18n: 'rv.export.copy' }, text: t('rv.export.copy') })),
          h('button', { type: 'button', class: 'btn', attrs: { 'aria-keyshortcuts': 'Control+E' }, on: { click: function () { N.exportDecisions && N.exportDecisions({ run: RV.cur.run, key: RV.cur.key, mode: 'file' }); } } },
            N.dom.icon('download', 20), h('span', { data: { i18n: 'rv.export.file' }, text: t('rv.export.file') })),
          h('button', { type: 'button', class: 'btn btn--ghost', data: { act: 'close-preview' }, on: { click: RV.closePreview } },
            N.dom.icon('x', 20), h('span', { data: { i18n: 'rv.close' }, text: t('rv.close') })))),
      taskBar(),
      N.ui.guardChips(guards),
      h('div', { class: 'tiles tiles--3' },
        N.ui.tile({ emoji: ':inbox:', label: t('rv.count.decide'), value: list.length - decided, sub: t('rv.count.of', { n: list.length }), cls: 'tile--accent' }),
        N.ui.tile({ emoji: ':info:', label: t('rv.count.info'), value: g.info.length }),
        N.ui.tile({ emoji: ':waiting:', label: t('rv.count.wait'), value: g.wait.length })),
      N.ui.gauge({ label: t('rv.progress'), value: decided, total: list.length, text: decided + ' / ' + list.length,
        valuetext: t('rv.decidedOf', { n: decided, total: list.length }), tone: decided === list.length && list.length ? 'fixed' : null }));
  }

  /* The review task of this ticket (2026-11-10): its status, and Done / Blocked / Delete / back to Active. A marked ticket leaves the Active
     list and shows only under its own filter; nothing is removed (runs, review and decisions stay), and a newer run brings it back. */
  function taskBar() {
    var s = N.hier.services().filter(function (x) { return x.key === RV.cur.key; })[0];
    if (!s) return null;
    var st = N.hier.taskOf(s);
    return h('div', { class: 'rv-task row', attrs: { role: 'group', 'aria-label': t('task.title') } },
      h('span', { class: 'chip rv-task__st', data: { st: st } }, N.ui.taskEmoji[st] + ' ', t('task.' + st)),
      N.ui.taskActs(s).map(function (a) {
        return h('button', { type: 'button', class: 'btn', data: { act: a[1] }, on: { click: function () { a[2](); } } },
          h('span', { attrs: { 'aria-hidden': 'true' } }, a[0] + ' '), t(a[1]));
      }));
  }

  function secHead(emoji, key, count) {
    return h('h2', { class: 'rv-sec__h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, emoji + ' '), h('span', { text: t(key) }), ' ', h('bdi', { dir: 'ltr', class: 'num muted' }, '(' + count + ')'));
  }

  /* A redrawn card is a new element, and the cards are content-visibility:auto (components.css): a new one is laid out as a 720 px
     placeholder until the next frame finds it on screen, and the browser then re-anchors the page on whatever stood under the placeholder,
     so the reader jumped by the difference (measured: 406 px on changing a decision). A redrawn card is therefore drawn in full at once.
     ponytail: it stays «visible» until the page is laid again (another service, a language switch); only cards that were redrawn lose the
     skip, a few per sitting. Put it back to auto after a frame if a review ever holds hundreds of redrawn cards. */
  function solid(el, old) { if (old && el && el.style) el.style.contentVisibility = 'visible'; return el; }
  /* the notes being re-tested right now (rv.retest.notes, mcp/lib/review-partial.mjs): their decision bar is off, the old verdict and the decision stay */
  RV.RT = {};
  function retestBlock(r) {
    var v = r.verdict ? N.verdicts.get(r.verdict) : null;
    return h('section', { class: 'blk rv-retest', data: { retest: r.state } },
      h('h4', { class: 'blk__h' }, h('span', { class: 'chip rv-retest__chip', text: t('rv.retest.chip') }), ' ', h('span', { class: 'chip rv-draft__st', data: { st: r.state }, text: t('rv.draft.st.' + r.state) })),
      r.verdict ? h('p', { class: 'read' }, t('rv.retest.new') + ': ', N.verdicts.pill(r.verdict), r.seen ? ' ' + r.seen : '') : null,
      r.interpretation ? h('p', { class: 'read muted', text: r.interpretation }) : null,
      r.evidence && r.evidence.length ? N.ui.thumbs(r.evidence) : null,
      h('p', { class: 'muted rv-retest__old', text: t('rv.retest.old') }), RV.offBar());
  }
  function noteList(container, notes, withBar) {
    N.dom.list(container, notes.map(function (n) { return { n: n, d: withBar || n.tampered ? eff('note', n.id) : null, r: RV.RT[n.id] || null, lang: N.i18n.lang, id: n.id }; }), 'id', function (it, old) {
      var card = N.ui.noteCard(it.n, { decision: it.d, onSave: (withBar || it.n.tampered) && !it.r ? function (dec, note) { save('note', it.n.id, dec, note); } : null });
      if (it.r) { var hd = card.querySelector('.ncard__head'); hd.parentNode.insertBefore(retestBlock(it.r), hd.nextSibling); card.setAttribute('data-retest', it.r.state); }
      return solid(card, old);
    });
    return container;
  }

  function metrics(g, p) {
    var rows = [['rv.m.notes', 'note', g.decide], ['rv.m.findings', 'finding', g.decFindings], ['rv.m.tickets', 'ticket', g.tickets]];
    var cols = ['approve', 'edit', 'reject', 'question', null];
    var tot = [0, 0, 0, 0, 0, 0];
    var body = rows.map(function (r) {
      var c = [0, 0, 0, 0, 0];
      r[2].forEach(function (x) {
        var e = eff(r[1], x.id), rec = N.decisions.item(RV.cur.run, RV.cur.key, r[1], x.id);
        var d = rec && rec.decision === 'question' ? 'question' : e && e.decision;
        var i = cols.indexOf(d || null); c[i < 0 ? 4 : i]++;
      });
      c.forEach(function (v, i) { tot[i] += v; }); tot[5] += r[2].length;
      return h('tr', null, h('th', { scope: 'row', text: t(r[0]) }), c.map(function (v) { return h('td', { class: 'num' }, String(v)); }), h('td', { class: 'num' }, String(r[2].length)));
    });
    var dec = N.decisions.get(RV.cur.run, RV.cur.key) || {};
    var mins = Math.round(((dec.review_ms || 0) + (RV.openedAt ? Date.now() - RV.openedAt : 0)) / 60000);
    return h('section', { class: 'rv-sec', data: { group: 'metrics' } },
      h('h2', { class: 'rv-sec__h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':chart: '), t('rv.metrics')),
      h('div', { class: 'card table-card' }, h('table', { class: 'mtable' },
        h('thead', null, h('tr', null, h('th', { scope: 'col', text: '' }),
          [':done: ' + t('rv.m.approve'), ':edit: ' + t('rv.m.edit'), ':not-fixed: ' + t('rv.m.reject'), ':question: ' + t('rv.m.question'), ':waiting: ' + t('rv.m.undecided'), t('rv.m.total')]
            .map(function (x) { return h('th', { scope: 'col', class: 'num' }, x); }))),
        h('tbody', null, body),
        h('tfoot', null, h('tr', null, h('th', { scope: 'row', text: t('rv.m.total') }), tot.map(function (v) { return h('td', { class: 'num' }, String(v)); })))),
        h('p', { class: 'muted mtable__foot' }, ':lease: ', t('rv.m.minutes', { n: mins }))));
  }

  function problems(list) {
    return h('section', { class: 'rv-blocked card', attrs: { role: 'alert' } },
      h('h2', { class: 'rv-sec__h' }, ':blocked: ', t('rv.blocked.title')),
      h('p', { class: 'read' }, t('rv.blocked.body')),
      h('ol', { class: 'rv-blocked__list read' }, list.map(function (x) { return h('li', null, x); })));
  }

  /* ------------------------------------------------------------ metrics (Nader 2026-11-12): what this service produced, in the words of its type.
     DEMO (jira-bug): Bugs filed in Jira, drafts, data requests, staging requests filed, notes fixed / not fixed.
     Software (markdown-issue): issues saved, drafts, cases passed / failed / not run, pass rate.  Exploratory (report): report items, findings, checks.
     Always last: decisions taken. Same tiles in the same order for a type, every count shown even when 0 (OCD). */
  function serviceMetrics(g, svc) {
    var pw = presetWords(), fa = pw ? pw[1] : 'jira-bug', v = (svc && svc.verdicts) || {};
    var st = function (s) { return g.tickets.filter(function (x) { return ticketStatus(x, g) === s; }).length; };
    var rate = function (p, f) { return p + f ? Math.round(100 * p / (p + f)) + '%' : '–'; };
    var M;
    if (fa === 'jira-bug') M = [[':export:', st('filed'), 'rv.sm.jiraFiled'], [':bug:', st('bug'), 'rv.sm.bugDrafts'], [':doc:', st('data-request'), 'rv.sm.dataReq'],
      [':doc:', ((svc && svc.tickets_filed) || []).length, 'rv.sm.requests'], [':done:', v.fixed || 0, 'rv.sm.fixed'], [':not-fixed:', v['not-fixed'] || 0, 'rv.sm.notFixed']];
    else if (fa === 'markdown-issue') M = [[':export:', st('filed'), 'rv.sm.issuesSaved'], [':bug:', st('bug'), 'rv.sm.issueDrafts'], [':done:', v.pass || 0, 'rv.sm.pass'],
      [':not-fixed:', v.fail || 0, 'rv.sm.fail'], [':pause:', v['not-run'] || 0, 'rv.sm.notRun'], [':chart:', rate(v.pass || 0, v.fail || 0), 'rv.sm.rate']];
    else M = [[':clipboard:', g.tickets.length, 'rv.sm.reportItems'], [':search:', g.findings.length, 'rv.sm.findings'], [':done:', v.pass || 0, 'rv.sm.pass'],
      [':not-fixed:', v.fail || 0, 'rv.sm.fail'], [':chart:', rate(v.pass || 0, v.fail || 0), 'rv.sm.rate']];
    var list = decidables(g), done = list.filter(function (x) { return isDecided(x[0], x[1]); }).length;
    M.push([':inbox:', done + ' / ' + list.length, 'rv.sm.decided']);
    return h('section', { class: 'rv-metrics card', attrs: { 'aria-label': t('rv.sm.title') }, data: { fileAs: fa } },
      h('h2', { class: 'rv-sec__h' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':chart: '), t('rv.sm.title')),
      h('ul', { class: 'rv-metrics__list' }, M.map(function (m) {
        return h('li', { class: 'rv-metric', data: { m: m[2].slice(6) } }, h('span', { class: 'rv-metric__e', attrs: { 'aria-hidden': 'true' } }, m[0]),
          h('bdi', { dir: 'ltr', class: 'rv-metric__n num' }, String(m[1])), h('span', { class: 'rv-metric__w' }, t(m[2])));
      })));
  }

  RV.liveCounts = liveCounts;   /* Live's empty card counts the same way (tabs/live.js) */
  RV.payload = payload; RV.presetWords = presetWords; RV.tw = tw; RV.eff = eff; RV.groups = groups; RV.decidables = decidables; RV.save = save; RV.itemEls = itemEls; RV.itemEl = itemEl; RV.focusItem = focusItem; RV.focusNextUndecided = focusNextUndecided; RV.anchors = anchors; RV.hold = hold; RV.focused = focused; RV.move = move; RV.doUndo = doUndo; RV.facets = facets; RV.filterBar = filterBar; RV.listOr = listOr; RV.focusSel = focusSel; RV.aside = aside; RV.header = header; RV.taskBar = taskBar; RV.secHead = secHead; RV.noteList = noteList; RV.metrics = metrics; RV.problems = problems; RV.serviceMetrics = serviceMetrics;
  RV.runOf = runOf; RV.serviceOf = serviceOf; RV.focusEl = focusEl; RV.taskMap = taskMap; RV.solid = solid; RV.FKEY = FKEY;   /* review.js reads these, so each is written once */
})(window.NJQA);
