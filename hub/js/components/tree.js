/* Project → Group → Service tree (Review sidebar). Each node: disclosure (remembered), name, rolled-up verdict counts and decisions waiting.
   «Organize» mode adds a grip and a «⋯» menu per node, «New project» / «New group». A grip is a button: drag it (pointer, 1:1 with the
   grab offset, 8 px threshold, Esc cancels) onto a group (services) or a project (groups); or press Enter on it for the «Move to…» sheet,
   the keyboard path. Sheets are modal dialogs (focus trapped, Esc closes). The seed proposal card needs one click and applies nothing alone.
   N.ui.tree({current:{run,key}, href(run,key), waitingOf(run,key,svc)}) -> element */
(function (N) {
  'use strict';
  var h = N.dom.h;
  N.ui = N.ui || {};
  var organizing = false;
  function t(k, p) { return N.t(k, p); }
  function num(x) { return h('bdi', { dir: 'ltr', class: 'num' }, String(x)); }

  /* ------------------------------------------------------------ counts */
  function counts(r) {
    var items = N.verdicts.order.filter(function (k) { return r.verdicts[k]; }).map(function (k) {
      var g = N.verdicts.get(k);
      return h('li', { class: 'vcount st-' + g.token, title: N.verdicts.word(k), data: { v: k } }, h('span', { attrs: { 'aria-hidden': 'true' } }, g.emoji), h('span', { class: 'sr' }, N.verdicts.word(k)), ' ', num(r.verdicts[k]));
    });
    items.push(h('li', { class: 'vcount tcount__wait' + (r.waiting ? ' is-waiting' : ''), title: t('org.waiting'), data: { v: 'waiting' } },
      h('span', { attrs: { 'aria-hidden': 'true' } }, ':inbox:'), h('span', { class: 'sr' }, t('org.waiting')), ' ', num(r.waiting)));
    return h('ul', { class: 'vcounts vcounts--c tcounts' }, items);
  }

  /* the dialogs are N.ui.sheet / askName / confirmDelete (js/core/ui.js; dialog.sheet from base.css) */
  var sheet = N.ui.sheet, askName = N.ui.askName, confirmDelete = N.ui.confirmDelete;
  /* «Move to…»: every target as one button; the current place is shown and disabled */
  function moveSheet(kind, id, name) {
    var doc = N.hier.get() || { projects: [] };
    sheet(t('org.move.title', { name: name }), function (close) {
      var list = h('ul', { class: 'tmove' });
      function opt(label, sub, here, fn, target) {
        list.appendChild(h('li', null, h('button', { type: 'button', class: 'btn tmove__o', disabled: here, attrs: { autofocus: !here && !list.querySelector('button:not([disabled])') }, data: { target: target },
          on: { click: function () { close(); fn(); } } }, h('span', null, label), sub ? h('span', { class: 'muted' }, sub) : null, here ? h('span', { class: 'muted' }, ' · ' + t('org.move.here')) : null)));
      }
      if (kind === 'svcset') {   /* a service node: every ticket of it moves together (id = the ticket keys) */
        var at0 = N.hier.where(id[0]);
        doc.projects.forEach(function (p) {
          p.groups.forEach(function (g) {
            opt(g.name, p.name, at0 && at0.group.id === g.id, function () { N.hier.ops.moveServices(id, g.id); moved(name, g.name); }, g.id);
          });
        });
        opt(t('org.ungrouped'), '', !at0, function () { N.hier.ops.moveServices(id, null); moved(name, t('org.ungrouped')); }, 'ungrouped');
      } else if (kind === 'service') {
        var at = N.hier.where(id);
        doc.projects.forEach(function (p) {
          p.groups.forEach(function (g) {
            opt(g.name, p.name, at && at.group.id === g.id, function () { N.hier.ops.moveService(id, g.id); moved(name, g.name); }, g.id);
          });
        });
        opt(t('org.ungrouped'), '', !at, function () { N.hier.ops.moveService(id, null); moved(name, t('org.ungrouped')); }, 'ungrouped');
      } else {
        doc.projects.forEach(function (p) {
          var here = p.groups.some(function (g) { return g.id === id; });
          opt(p.name, '', here, function () { N.hier.ops.moveGroup(id, p.id); moved(name, p.name); }, p.id);
        });
      }
      return list;
    });
  }
  function moved(name, to) { N.toast(t('org.moved', { name: name, to: to })); }

  /* Review task status of one ticket (2026-11-10): done / blocked / deleted hide it from Active; it then shows only under its own filter. */
  var TASK_EMO = { active: ':dot:', done: ':done:', blocked: ':blocked:', deleted: ':trash:' };
  function setTask(s, status) {
    var last = s.runs && s.runs[0];
    N.hier.ops.setStatus(s.key, status, last ? last.id : '');
    N.toast(t('task.moved.' + status, { key: s.key }));
    /* a deleted ticket's work ends (2026-11-11): running agents get a stop, its open needs are closed without a decision */
    if (status === 'deleted' && N.bridge && N.bridge.state() === 'up') N.bridge.call('ticket.retire', { key: s.key }).then(function (r) {
      if (r && (r.stopped.length || r.dismissed)) N.toast(t('task.retired', { key: s.key, runs: r.stopped.length, needs: r.dismissed }));
    }, function () { N.toast(t('task.retireFailed', { key: s.key }), { kind: 'warn' }); });
  }
  function taskActs(s) {
    var now = N.hier.taskOf(s);
    return ['done', 'blocked', 'deleted', 'active'].filter(function (x) { return x !== now; }).map(function (x) {
      return [TASK_EMO[x], 'task.do.' + x, function () {
        if (x === 'deleted') confirmDelete(s.key, t('task.del.body', { key: s.key }), function () { setTask(s, 'deleted'); });
        else setTask(s, x);
      }];
    });
  }
  N.ui.taskActs = taskActs;

  function menu(kind, node, name) {
    sheet(t('org.actions', { name: name }), function (close) {
      var acts = [];
      if (kind === 'service') acts = acts.concat(taskActs(node));
      if (kind === 'svcset') acts.push([':next:', 'org.moveTo', function () { moveSheet('svcset', node.items.map(function (s) { return s.key; }), name); }]);
      if (kind === 'service' || kind === 'group') acts.push([':next:', 'org.moveTo', function () { moveSheet(kind, kind === 'service' ? node.key : node.id, name); }]);
      if (kind === 'project') acts.push([':plus:', 'org.newGroup', function () { askName(t('org.new.group', { name: name }), '', function (v) { N.hier.ops.addGroup(node.id, v); }); }]);
      if (kind === 'group' || kind === 'project') {
        acts.push([':edit:', 'org.rename', function () { askName(t('org.rename'), name, function (v) { N.hier.ops.rename(node.id, v); }); }]);
        acts.push([':trash:', 'org.delete', function () {
          var n = kind === 'group' ? node.services.length : node.groups.reduce(function (a, g) { return a + g.services.length; }, 0);
          confirmDelete(name, kind === 'group' ? t('org.del.group', { n: n }) : t('org.del.project', { g: node.groups.length, n: n }), function () { N.hier.ops.remove(node.id); });
        }]);
      }
      var ul = h('ul', { class: 'tmove' }, acts.map(function (a, i) {
        return h('li', null, h('button', { type: 'button', class: 'btn tmove__o', attrs: { autofocus: i === 0 }, data: { act: a[1] }, on: { click: function () { close(); setTimeout(a[2], 0); } } },
          h('span', { attrs: { 'aria-hidden': 'true' } }, a[0]), h('span', null, t(a[1]))));
      }));
      return ul;
    });
  }

  /* ------------------------------------------------------------ drag (pointer events) */
  var drag = null;
  function retarget() {
    var el = document.elementFromPoint(drag.lx, drag.ly);
    var tgt = el && el.closest('[data-accept~="' + drag.kind + '"]');
    if (drag.tgt !== tgt) { if (drag.tgt) drag.tgt.classList.remove('is-drop'); drag.tgt = tgt; if (tgt) tgt.classList.add('is-drop'); }
  }
  /* the nearest ancestor that scrolls (the sticky Review aside), else the page */
  function scroller(el) {
    for (var p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      var oy = getComputedStyle(p).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
    }
    return document.scrollingElement || document.documentElement;
  }
  /* Near the top or bottom edge the list scrolls under the pointer, faster the closer it gets (continuous feedback while held). */
  function edgeScroll() {
    if (!drag || !drag.on) return;
    var sc = drag.sc, page = sc === document.scrollingElement || sc === document.documentElement;
    var r = page ? { top: 64, bottom: innerHeight } : sc.getBoundingClientRect(), E = 56, y = drag.ly, dy = 0;
    if (y < r.top + E) dy = -Math.min(18, Math.max(2, (r.top + E - y) / 3));
    else if (y > r.bottom - E) dy = Math.min(18, Math.max(2, (y - (r.bottom - E)) / 3));
    if (dy) { var before = sc.scrollTop; sc.scrollTop += dy; if (sc.scrollTop !== before) retarget(); }
    drag.raf = requestAnimationFrame(edgeScroll);
  }
  function grip(kind, id, name) {
    var b = h('button', { type: 'button', class: 'tgrip', attrs: { 'aria-label': t('org.moveX', { name: name }), title: t('org.drag') }, data: { drag: kind, id: id } },
      h('span', { attrs: { 'aria-hidden': 'true' } }, '⠿'));
    b.addEventListener('click', function (e) { if (b.__dragged) { b.__dragged = false; e.preventDefault(); return; } moveSheet(kind, id, name); });
    b.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      var row = b.closest('.tnode__row, .tsvc'), r = row.getBoundingClientRect();
      drag = { kind: kind, id: id, name: name, b: b, row: row, x0: e.clientX, y0: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, r: r, on: false, pid: e.pointerId };
      try { b.setPointerCapture(e.pointerId); } catch (er) { /* synthetic events */ }
    });
    b.addEventListener('pointermove', function (e) {
      if (!drag || drag.b !== b) return;
      if (!drag.on) {
        if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 8) return;   /* hysteresis before the drag commits */
        drag.on = true;
        var g = drag.row.cloneNode(true);
        g.classList.add('tghost'); g.setAttribute('aria-hidden', 'true');
        g.style.inlineSize = drag.r.width + 'px';
        g.style.left = '0'; g.style.top = '0';   /* pointer coordinates are physical; the ghost rides them with transform */
        document.body.appendChild(g); drag.ghost = g;
        drag.row.classList.add('is-dragging');
        document.documentElement.classList.add('is-tree-drag');
        drag.sc = scroller(drag.row);
        drag.raf = requestAnimationFrame(edgeScroll);
      }
      drag.lx = e.clientX; drag.ly = e.clientY;
      drag.ghost.style.transform = 'translate(' + (e.clientX - drag.dx) + 'px,' + (e.clientY - drag.dy) + 'px)';
      retarget();
    });
    function end(commit) {
      if (!drag || drag.b !== b) return;
      var d = drag; drag = null;
      if (!d.on) return;
      cancelAnimationFrame(d.raf);
      b.__dragged = true;
      document.documentElement.classList.remove('is-tree-drag');
      d.row.classList.remove('is-dragging');
      if (d.tgt) d.tgt.classList.remove('is-drop');
      var to = commit && d.tgt ? d.tgt.getAttribute('data-target') : null;
      var ghost = d.ghost;
      function drop() { if (ghost.parentNode) ghost.parentNode.removeChild(ghost); }
      if (to) {
        ghost.classList.add('is-landing');
        setTimeout(drop, 180);
        var label = d.tgt.getAttribute('data-name') || '';
        if (d.kind === 'service') N.hier.ops.moveService(d.id, to === 'ungrouped' ? null : to); else N.hier.ops.moveGroup(d.id, to);
        moved(d.name, label);
      } else {
        /* no target: the ghost travels back to where it came from (motion.css easing; instant under reduced motion) */
        ghost.classList.add('is-return');
        ghost.style.transform = 'translate(' + d.r.left + 'px,' + d.r.top + 'px)';
        setTimeout(drop, 260);
      }
      setTimeout(function () { b.__dragged = false; }, 0);
    }
    b.addEventListener('pointerup', function () { end(true); });
    b.addEventListener('pointercancel', function () { end(false); });
    b.addEventListener('keydown', function (e) { if (e.key === 'Escape' && drag && drag.on) { e.preventDefault(); end(false); } });
    return b;
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && drag && drag.on) drag.b.dispatchEvent(new PointerEvent('pointercancel')); });

  /* ------------------------------------------------------------ nodes */
  function fold(id, open, body) {
    body.hidden = !open;
    return function (btn) {
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.addEventListener('click', function () { open = !open; N.hier.setOpen(id, open); btn.setAttribute('aria-expanded', open ? 'true' : 'false'); body.hidden = !open; });
    };
  }
  function toggleBtn(id, label, sub) {
    return h('button', { type: 'button', class: 'tnode__tog', attrs: { 'aria-controls': 'tn-' + id } },
      h('span', { class: 'tnode__chev', attrs: { 'aria-hidden': 'true' } }, N.dom.icon('chevron', 18)),
      h('span', { class: 'tnode__name', dir: 'auto' }, label), sub ? h('span', { class: 'tnode__sub muted' }, sub) : null);
  }
  /* A ticket row (the fourth level): its key first (the service name is the node above), runs, counts, and the task menu «⋯»
     (done / blocked / delete, and «Move to…»), always there, not only while organizing. */
  function svcRow(s, o) {
    var last = s.runs[0];
    var on = !!(o.current && last && s.runs.some(function (r) { return r.id === o.current.run; }) && o.current.key === s.key);
    var target = on ? o.current.run : last && last.id;
    var st = N.hier.taskOf(s);
    var link = h(target ? 'a' : 'span', { class: 'tsvc__link', href: target ? o.href(target, s.key) : null, attrs: on ? { 'aria-current': 'page' } : null },
      h('span', { class: 'tsvc__meta' }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':ticket: '), h('bdi', { dir: 'ltr', class: 'code tsvc__key' }, s.key),
        st !== 'active' ? h('span', { class: 'chip tsvc__st', data: { st: st } }, TASK_EMO[st] + ' ' + t('task.' + st)) : null, workChip(isWorking(s) ? 1 : 0, true), stagePill(last && last.svc), draftChip(last && last.svc)),
      counts(N.hier.rollup([s], o.waitingOf)));
    var older = s.runs.length > 1 ? h('p', { class: 'tsvc__runs muted' }, s.runs.map(function (r, i) {
      return [i ? ' · ' : '', h('a', { href: o.href(r.id, s.key), class: r.id === (o.current && o.current.run) && on ? 'is-on' : '' }, num(r.date || r.id))];
    })) : null;
    return h('li', { class: 'tsvc' + (on ? ' is-on' : ''), data: { svc: s.key } },
      organizing ? grip('service', s.key, s.key) : null, h('div', { class: 'tsvc__main' }, link, older),
      menuBtn('service', s, s.key));
  }
  /* Tickets of one group clustered into services (the third level): same Arabic service name (folded), else the same code, else alone. */
  function foldName(x) {
    return String(x || '').replace(/[ً-ٰٟـ]/g, '').replace(/[إأآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/^\s*طلب\s+/, '').replace(/[^\p{L}\p{N}]/gu, '');
  }
  function clusters(list) {
    var out = [], by = Object.create(null);
    list.forEach(function (s) {
      var id = foldName(s.name_ar) || (s.code || '').trim() || s.key;
      var c = by[id];
      if (!c) { out.push(c = by[id] = { id: id, name: s.name_ar || s.key, code: s.code || '', items: [] }); }
      if (!c.code && s.code) c.code = s.code;
      c.items.push(s);
    });
    return out;
  }
  /* Counts on every directorate and project (Nader 2026-11-12: «how many services and tickets, and is any in progress»): services =
     ticket clusters by service name, tickets = keys; in progress = the newest run of a ticket is still being worked by the crew. */
  var WORKING = ['intake', 'planning', 'preflight', 'testing', 'paused'];
  /* an unpublished ticket: how many notes have a verdict so far (2026-11-24) */
  function draftChip(v) {
    var d = v && v.draft;
    return d && d.notes_total ? h('span', { class: 'chip tsvc__draft', title: t('rv.list.prog') }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':note: '), h('bdi', { dir: 'ltr', class: 'num' }, d.notes_reported + '/' + d.notes_total)) : null;
  }
  /* the pill key of a service of a run: the stage the Review banner names (svc.stage), else its state */
  N.ui.stageKey = function (s) { var k = s && s.stage; return k === 'blocked' ? 'preview-blocked' : k && N.verdicts.get(k).known ? k : s.state; };
  function stagePill(v) { return v && v.stage ? N.verdicts.pill(N.ui.stageKey(v), { compact: true }) : null; }
  function isWorking(s) { var r = s.runs && s.runs[0]; return !!(r && r.svc && WORKING.indexOf(r.svc.state) >= 0); }
  function workChip(n, one) {
    return n ? h('span', { class: 'chip tnode__work', data: { work: String(n) }, title: t('org.working', { n: n }) }, h('span', { attrs: { 'aria-hidden': 'true' } }, ':dot: '), one ? t('org.working1') : t('org.working', { n: n })) : null;
  }
  function stats(list) {
    var wait = N.hier.pending();   /* the counts wait for the runs that decide them (hierarchy.js pending) */
    return h('p', { class: 'tnode__meta muted tnode__stats', attrs: { 'aria-busy': wait ? 'true' : 'false' } }, wait ? t('org.count', { s: '…', t: '…' }) : t('org.count', { s: clusters(list).length, t: list.length }), ' ', workChip(list.filter(isWorking).length));
  }
  function serviceNode(c, scope, o) {
    var nid = 'sv-' + scope + '-' + c.id, open = N.hier.isOpen(nid);
    var body = h('div', { id: 'tn-' + nid, class: 'tnode__body' }, h('ul', { class: 'tsvcs' }, c.items.map(function (s) { return svcRow(s, o); })));
    var tog = toggleBtn(nid, c.name, null); fold(nid, open, body)(tog);
    tog.querySelector('.tnode__name').setAttribute('lang', 'ar');
    /* stacked, never side by side: the name takes the whole line, the code and ticket count sit under it (the aside is narrow) */
    var row = h('div', { class: 'tnode__row' }, tog, organizing ? menuBtn('svcset', c, c.name) : null,
      h('p', { class: 'tnode__meta muted' }, c.code ? h('bdi', { dir: 'ltr', class: 'code' }, c.code) : null, c.code ? ' · ' : null,
        t(c.items.length === 1 ? 'org.ticket1' : 'org.tickets', { n: c.items.length }), ' ', workChip(c.items.filter(isWorking).length)),
      counts(N.hier.rollup(c.items, o.waitingOf)));
    return h('li', { class: 'tnode tnode--service', data: { node: nid } }, row, body);
  }
  function menuBtn(kind, node, name) {
    return h('button', { type: 'button', class: 'btn btn--ghost tnode__menu', attrs: { 'aria-label': t('org.actions', { name: name }), 'aria-haspopup': 'dialog' }, data: { menu: kind },
      on: { click: function () { menu(kind, node, name); } } }, h('span', { attrs: { 'aria-hidden': 'true' } }, '⋯'));
  }
  function svcList(list, o, scope) {
    return list.length ? h('ul', { class: 'tsvcs tservices' }, clusters(list).map(function (c) { return serviceNode(c, scope || 'u', o); })) : h('p', { class: 'nothing tnode__empty', text: t('org.empty') });
  }
  function groupNode(gr, o) {
    var g = gr.group, open = N.hier.isOpen(g.id);
    var body = h('div', { id: 'tn-' + g.id, class: 'tnode__body' }, svcList(gr.services, o, g.id));
    var tog = toggleBtn(g.id, g.name, null); fold(g.id, open, body)(tog);
    var row = h('div', { class: 'tnode__row', data: { accept: 'service', target: g.id, name: g.name } },
      organizing ? grip('group', g.id, g.name) : null, tog, stats(gr.services), counts(N.hier.rollup(gr.services, o.waitingOf)), organizing ? menuBtn('group', g, g.name) : null);
    return h('li', { class: 'tnode tnode--group', data: { node: g.id } }, row, body);
  }
  function projectNode(pr, o) {
    var p = pr.project, open = N.hier.isOpen(p.id), all = [];
    pr.groups.forEach(function (gr) { all = all.concat(gr.services); });
    var body = h('ul', { id: 'tn-' + p.id, class: 'tnode__body tgroups' }, pr.groups.map(function (gr) { return groupNode(gr, o); }));
    if (!pr.groups.length) body = h('div', { id: 'tn-' + p.id, class: 'tnode__body' }, h('p', { class: 'nothing tnode__empty', text: t('org.empty') }));
    var tog = toggleBtn(p.id, p.name, null); fold(p.id, open, body)(tog);
    var row = h('div', { class: 'tnode__row', data: { accept: 'group', target: p.id, name: p.name } },
      tog, stats(all), counts(N.hier.rollup(all, o.waitingOf)), organizing ? menuBtn('project', p, p.name) : null);
    return h('li', { class: 'tnode tnode--project', data: { node: p.id } }, row, body);
  }

  function seedCard(list) {
    var prop = N.hier.propose(list), filed = {};
    var groups = prop.projects[0].groups;
    groups.forEach(function (g) { g.services.forEach(function (k) { filed[k] = 1; }); });
    var name = function (k) { var s = list.filter(function (x) { return x.key === k; })[0]; return s ? s.name_ar || k : k; };
    var rest = list.filter(function (s) { return !filed[s.key]; });
    return h('section', { class: 'card tseed', attrs: { 'aria-labelledby': 'tseed-h' } },
      h('h3', { id: 'tseed-h' }, ':archive: ', t('org.seed.title')),
      h('p', { class: 'muted' }, t('org.seed.body')),
      h('ul', { class: 'tseed__tree' }, h('li', null, h('strong', null, ':folder: DEMO'),
        h('ul', null, groups.map(function (g) {
          return h('li', null, h('span', { lang: 'ar', dir: 'rtl' }, ':archive: ' + g.name), h('ul', null, g.services.map(function (k) { return h('li', null, h('span', { lang: 'ar', dir: 'rtl' }, name(k)), ' ', h('bdi', { dir: 'ltr', class: 'code muted' }, k)); })));
        })))),
      rest.length ? h('p', { class: 'muted' }, t('org.seed.noDir'), ': ', rest.map(function (s, i) { return [i ? ', ' : '', h('bdi', { dir: 'ltr', class: 'code' }, s.key)]; })) : null,
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn btn--primary', data: { act: 'seed-use' }, on: { click: function () { N.hier.acceptSeed(); } } }, t('org.seed.use')),
        h('button', { type: 'button', class: 'btn', data: { act: 'seed-later' }, on: { click: function () { N.hier.dismissSeed(); } } }, t('org.seed.later'))));
  }

  N.ui.treeSeed = function () { var list = N.hier.services(); return N.hier.needsSeed() ? seedCard(list) : null; };

  N.ui.tree = function (o) {
    o = o || {};
    var list = N.hier.services(), tr = N.hier.tree(list), f = N.hier.taskFilter();
    /* the status filter: only the tickets it names; outside Active (and outside organizing) empty directorates and projects are left out */
    var keep = function (s) { return N.hier.taskOf(s) === f; };
    tr.ungrouped = tr.ungrouped.filter(keep);
    tr.projects.forEach(function (pr) { pr.groups.forEach(function (gr) { gr.services = gr.services.filter(keep); }); });
    if (f !== 'active' && !organizing) {
      tr.projects = tr.projects.map(function (pr) { return { project: pr.project, groups: pr.groups.filter(function (gr) { return gr.services.length; }) }; })
        .filter(function (pr) { return pr.groups.length; });
    }
    var tools = h('div', { class: 'ttools row' },
      h('button', { type: 'button', class: 'btn' + (organizing ? ' btn--primary' : ''), attrs: { 'aria-pressed': organizing ? 'true' : 'false' }, data: { act: 'organize' },
        on: { click: function () { organizing = !organizing; if (o.onChange) o.onChange(); } } },
        h('span', { attrs: { 'aria-hidden': 'true' } }, organizing ? ':done: ' : ':archive: '), t(organizing ? 'org.done' : 'org.organize')),
      organizing ? h('button', { type: 'button', class: 'btn', data: { act: 'new-project' }, on: { click: function () { askName(t('org.new.project'), '', function (v) { N.hier.ops.addProject(v); }); } } },
        h('span', { attrs: { 'aria-hidden': 'true' } }, ':plus: '), t('org.newProject')) : null);
    var uopen = N.hier.isOpen('ungrouped');
    var ubody = h('div', { id: 'tn-ungrouped', class: 'tnode__body' }, svcList(tr.ungrouped, o));
    var utog = toggleBtn('ungrouped', t('org.ungrouped'), null); fold('ungrouped', uopen, ubody)(utog);
    var ungrouped = (tr.ungrouped.length || organizing) ? h('li', { class: 'tnode tnode--ungrouped', data: { node: 'ungrouped' } },
      h('div', { class: 'tnode__row', data: { accept: 'service', target: 'ungrouped', name: t('org.ungrouped') } }, h('span', { class: 'tgrip-space', attrs: { 'aria-hidden': 'true' } }), utog, counts(N.hier.rollup(tr.ungrouped, o.waitingOf))), ubody) : null;
    var empty = !tr.projects.length && !ungrouped ? h('p', { class: 'nothing', text: t('task.none.' + f) }) : null;
    return h('div', { class: 'tree' + (organizing ? ' is-organizing' : '') },
      N.ui.treeSeed(), tools, empty,
      h('ul', { class: 'tprojects' }, tr.projects.map(function (pr) { return projectNode(pr, o); }), ungrouped));
  };

  /* The Review task status filter (2026-11-10): Active by default; Done, Blocked and Deleted each show only their own tickets.
     Counts are over every ticket the hub knows. One choice for the whole Review list (this user's UI preference). */
  N.ui.taskFilter = function () {
    var all = N.hier.services(), cur = N.hier.taskFilter(), n = { active: 0, done: 0, blocked: 0, deleted: 0 }, wait = N.hier.pending();
    all.forEach(function (s) { n[N.hier.taskOf(s)]++; });
    return h('div', { class: 'ttask', attrs: { role: 'group', 'aria-label': t('task.filter'), 'aria-busy': wait ? 'true' : 'false' } }, N.hier.FILTERS.map(function (x) {
      return h('button', { type: 'button', class: 'chip ttask__c' + (x === cur ? ' is-on' : ''), attrs: { 'aria-pressed': x === cur ? 'true' : 'false' }, data: { taskf: x },
        on: { click: function () { N.hier.setTaskFilter(x); } } },
        h('span', { attrs: { 'aria-hidden': 'true' } }, TASK_EMO[x] + ' '), t('task.' + x), ' ', wait ? num('…') : num(n[x]));
    }));
  };
  N.ui.taskEmoji = TASK_EMO;
  N.ui.tree.organizing = function () { return organizing; };
  /* a pointer is down on a grip: the caller must not rebuild the tree under it (a live tick would end the gesture) */
  N.ui.tree.busy = function () { return !!drag; };

  /* The group-by switch shared by Review, Live and History */
  N.ui.groupToggle = function (scope) {
    var id = 'gb-' + scope;
    var box = h('input', { type: 'checkbox', class: 'switch__box', id: id, checked: N.hier.groupBy(scope), attrs: { role: 'switch' },
      on: { change: function () { N.hier.setGroupBy(scope, box.checked); } } });
    return h('div', { class: 'gtoggle', data: { groupby: scope } },
      h('label', { class: 'switch' }, box, h('span', { class: 'switch__track', attrs: { 'aria-hidden': 'true' } }, h('span', { class: 'switch__thumb' }))),
      h('label', { for: id, htmlFor: id, class: 'gtoggle__l' }, t('org.groupBy')));
  };
  /* Items (anything with .key) in hierarchy order: [{id, project, group, items}], empty groups left out, Ungrouped last. */
  N.ui.groupOrder = function (items) {
    var by = Object.create(null), seen = Object.create(null), out = [];
    items.forEach(function (x) { by[x.key] = x; });
    N.hier.tree(items).projects.forEach(function (pr) {
      pr.groups.forEach(function (gr) {
        var its = gr.services.filter(function (s) { return by[s.key]; }).map(function (s) { seen[s.key] = 1; return by[s.key]; });
        if (its.length) out.push({ id: gr.group.id, project: pr.project.name, group: gr.group.name, items: its });
      });
    });
    var rest = items.filter(function (x) { return !seen[x.key]; });
    if (rest.length) out.push({ id: 'ungrouped', project: '', group: t('org.ungrouped'), items: rest });
    return out;
  };
  /* "Project › Group" for a key, or the Ungrouped word */
})(window.NJQA);
