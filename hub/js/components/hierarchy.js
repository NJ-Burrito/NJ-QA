/* The user's service hierarchy, Project → Group → Service (DATA/hierarchy.json, personal, never in the tool folder).
   Saved on this machine at once (localStorage njqa:hierarchy) and copied into the data folder when one is connected; newest `updated`
   wins, the pattern of tabs/profile.js. MCP set_hierarchy writes the same file: the hub re-reads it when the MCP heartbeat stamp moves,
   when the folder connects and when the window comes back. UI preferences (open nodes, group-by per tab, seed dismissed) stay local.
   N.hier: get · load · save · ops (addProject, addGroup, rename, remove, moveService, moveGroup) · where · tree · services · rollup ·
   propose · needsSeed / acceptSeed / dismissSeed · isOpen / setOpen · groupBy / setGroupBy · on */
(function (N) {
  'use strict';
  var FILE = 'hierarchy.json', LS = 'njqa:hierarchy', OPEN = 'njqa:tree-open', GB = 'njqa:groupby', SEED = 'njqa:hierarchy-seed', TF = 'njqa:task-filter';
  var TASK = ['done', 'blocked', 'deleted'], FILTERS = ['active', 'done', 'blocked', 'deleted'];
  var st = { data: null }, subs = [];

  function valid(d) { return !!d && typeof d === 'object' && Array.isArray(d.projects); }
  function local() { var d = N.ls.get(LS, null); return valid(d) ? d : null; }
  function newer(a, b) { return !!a && (!b || String(a.updated || '') > String(b.updated || '')); }
  function emit() { for (var i = 0; i < subs.length; i++) { try { subs[i](st.data); } catch (e) { console.error('[hier] listener', e); } } }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  var loading = null;
  function load() {
    var mine = local();
    if (!N.fsa.connected()) { if (!same(mine, st.data)) { st.data = mine; emit(); } return Promise.resolve(st.data); }
    if (loading) return loading;
    loading = N.fsa.readJSON(FILE).then(function (d) {
      d = valid(d) ? d : null;
      if (newer(mine, d)) { if (!same(mine, st.data)) { st.data = mine; emit(); } return N.fsa.writeJSON(FILE, mine).then(function () { return mine; }, function () { return mine; }); }
      if (d) N.ls.set(LS, d);
      if (!same(d, st.data)) { st.data = d; emit(); }
      return d;
    }, function () { if (!same(mine, st.data)) { st.data = mine; emit(); } return mine; });
    return loading.then(function (x) { loading = null; return x; }, function () { loading = null; return st.data; });
  }
  function save(doc) {
    doc.v = 1; doc.updated = N.fmt.stamp();
    N.ls.set(LS, doc);
    st.data = doc; emit();
    if (!N.fsa.connected()) return Promise.resolve(doc);
    return N.fsa.writeJSON(FILE, doc).then(function () { return doc; }, function () { return doc; });   /* the local copy holds it; next load re-copies */
  }
  function draft() { return JSON.parse(JSON.stringify(st.data || { v: 1, projects: [] })); }
  function newId(doc, prefix) {
    var used = {}; doc.projects.forEach(function (p) { used[p.id] = 1; p.groups.forEach(function (g) { used[g.id] = 1; }); });
    var id; do { id = prefix + '-' + N.uid().slice(0, 6); } while (used[id]);
    return id;
  }
  function findGroup(doc, gid) {
    for (var i = 0; i < doc.projects.length; i++) for (var j = 0; j < doc.projects[i].groups.length; j++) if (doc.projects[i].groups[j].id === gid) return { p: doc.projects[i], g: doc.projects[i].groups[j], i: j };
    return null;
  }
  function clean(s) { return String(s || '').trim().slice(0, 120); }

  var ops = {
    addProject: function (name) { var d = draft(), id = newId(d, 'p'); d.projects.push({ id: id, name: clean(name), groups: [] }); save(d); return id; },
    addGroup: function (pid, name) {
      var d = draft(), p = d.projects.filter(function (x) { return x.id === pid; })[0]; if (!p) return null;
      var id = newId(d, 'g'); p.groups.push({ id: id, name: clean(name), services: [] }); save(d); return id;
    },
    rename: function (id, name) {
      var d = draft(), n = clean(name); if (!n) return false;
      d.projects.forEach(function (p) { if (p.id === id) p.name = n; p.groups.forEach(function (g) { if (g.id === id) g.name = n; }); });
      save(d); return true;
    },
    /* a deleted group's services go to Ungrouped; a deleted project takes its groups with it (their services go to Ungrouped too) */
    remove: function (id) {
      var d = draft();
      d.projects = d.projects.filter(function (p) { return p.id !== id; });
      d.projects.forEach(function (p) { p.groups = p.groups.filter(function (g) { return g.id !== id; }); });
      save(d); return true;
    },
    /* gid null = Ungrouped */
    moveService: function (key, gid) {
      var d = draft();
      d.projects.forEach(function (p) { p.groups.forEach(function (g) { g.services = g.services.filter(function (k) { return k !== key; }); }); });
      if (gid) { var f = findGroup(d, gid); if (!f) return false; f.g.services.push(key); }
      save(d); return true;
    },
    /* Review task status (2026-11-10): done / blocked / deleted hide the ticket from Active; 'active' clears the mark. Nothing is removed. */
    setStatus: function (key, status, run) {
      var d = draft(); d.tasks = d.tasks || {};
      if (status === 'active') delete d.tasks[key];
      else if (TASK.indexOf(status) >= 0) d.tasks[key] = { status: status, run: run || '', at: N.fmt.stamp() };
      else return false;
      if (!Object.keys(d.tasks).length) delete d.tasks;
      save(d); return true;
    },
    /* every ticket of one service at once (the service node's «Move to…») */
    moveServices: function (keys, gid) {
      var d = draft(), f = gid ? findGroup(d, gid) : null; if (gid && !f) return false;
      d.projects.forEach(function (p) { p.groups.forEach(function (g) { g.services = g.services.filter(function (k) { return keys.indexOf(k) < 0; }); }); });
      if (f) keys.forEach(function (k) { f.g.services.push(k); });
      save(d); return true;
    },
    moveGroup: function (gid, pid) {
      var d = draft(), f = findGroup(d, gid), to = d.projects.filter(function (x) { return x.id === pid; })[0];
      if (!f || !to || f.p === to) return false;
      f.p.groups.splice(f.i, 1); to.groups.push(f.g); save(d); return true;
    }
  };

  function where(key, doc) {
    doc = doc || st.data;
    if (!doc) return null;
    for (var i = 0; i < doc.projects.length; i++) for (var j = 0; j < doc.projects[i].groups.length; j++) {
      if (doc.projects[i].groups[j].services.indexOf(key) >= 0) return { project: doc.projects[i], group: doc.projects[i].groups[j] };
    }
    return null;
  }

  /* Every service the hub knows, newest run first per service: {key, name_ar, code, runs:[{id, date, svc}]}. Runs come from the store;
     a run History lists but the loader has not brought yet stands in with its History row (key and name only). */
  function services() {
    var by = Object.create(null), loaded = Object.create(null);
    var runs = N.store.list('run').map(function (r) { return r.data; }).filter(Boolean);
    runs.forEach(function (r) { loaded[r.id] = 1; });
    var hist = N.store.get('history', 'all') || N.store.get('history');
    ((hist && hist.runs) || []).forEach(function (r) { if (!loaded[r.id]) runs.push({ id: r.id, date: r.date, services: r.services || [] }); });
    runs.sort(function (a, b) { return (a.date + a.id) < (b.date + b.id) ? 1 : -1; })
      .forEach(function (run) {
        (run.services || []).forEach(function (s) {
          var x = by[s.key] || (by[s.key] = { key: s.key, name_ar: s.name_ar || '', code: s.code || '', runs: [] });
          x.runs.push({ id: run.id, date: run.date, svc: s });
        });
      });
    var names = (st.data && st.data.names) || {};
    /* a ticket with no review yet carries its key as name: the name filed in the tree wins, so it sits under its service (2026-11-12) */
    Object.keys(names).forEach(function (k) { if (!by[k]) by[k] = { key: k, name_ar: names[k], code: '', runs: [] }; else if (!by[k].name_ar || by[k].name_ar === k) by[k].name_ar = names[k]; });
    return Object.keys(by).sort().map(function (k) { return by[k]; });
  }

  /* True while a run whose work decides a ticket's bucket (History marks it open_works / archived_works) has not loaded yet: its History
     stand-in has no work state, so the ticket counts as active until the run arrives (owner's GIF 2026-12-10: after a reload «105 منجزة ·
     13 نشطة» turned into «117 · 1» a second later). Counts wait while this holds (css/base.css «waiting»), never show a number that moves. */
  function pending() {
    var loaded = Object.create(null); N.store.list('run').forEach(function (r) { if (r.data) loaded[r.id] = 1; });
    var hist = N.store.get('history', 'all') || N.store.get('history');
    if (!hist) { var hb = N.store.get('heartbeat'); return !hb || !!((hb.revs || hb.files || {}).history); }   /* History is on its way (or the heartbeat is): nothing is final yet */
    return (hist.runs || []).some(function (r) { return r && (r.open_works || r.archived_works) && !loaded[r.id]; });
  }

  /* {projects:[{project, groups:[{group, services:[svc]}]}], ungrouped:[svc]} over the given services (by key order) */
  function tree(list) {
    var doc = st.data || { projects: [] }, by = Object.create(null), filed = Object.create(null);
    list.forEach(function (s) { by[s.key] = s; });
    var names = doc.names || {};
    var projects = doc.projects.map(function (p) {
      return { project: p, groups: p.groups.map(function (g) {
        return { group: g, services: g.services.map(function (k) { filed[k] = 1; return by[k] || { key: k, name_ar: names[k] || '', code: '', runs: [] }; }) };
      }) };
    });
    return { projects: projects, ungrouped: list.filter(function (s) { return !filed[s.key]; }) };
  }

  function hasVerdicts(r) { var vc = r.svc.verdicts || {}; for (var k in vc) if (vc[k]) return true; return false; }
  /* Rolled-up counts over services: verdicts of each service's newest run that has any (a run just started has none yet),
     decisions waiting summed over every run. waitingOf(runId, key, svc) may give the page's own live count; else decision_counts. */
  function rollup(list, waitingOf) {
    var v = {}, waiting = 0;
    list.forEach(function (s) {
      var last = (s.runs || []).filter(hasVerdicts)[0];
      if (last) { var vc = last.svc.verdicts || {}; for (var k in vc) v[k] = (v[k] || 0) + (vc[k] || 0); }
      else {   /* nothing published yet: the verdicts the testers have reported so far (svc.draft), so an in-progress ticket is not 0 */
        var dr = (s.runs || []).filter(function (r) { return r.svc.draft && r.svc.draft.notes_reported; })[0];
        if (dr) for (var q in dr.svc.draft.verdicts) v[q] = (v[q] || 0) + (dr.svc.draft.verdicts[q] || 0);
      }
      (s.runs || []).forEach(function (r) {
        var w = waitingOf ? waitingOf(r.id, s.key, r.svc) : null;
        waiting += w != null ? w : ((r.svc.decision_counts && r.svc.decision_counts.undecided) || 0);
      });
    });
    return { verdicts: v, waiting: waiting };
  }

  /* First-use proposal: project «DEMO», one group per directorate (env.js `directorates`, from the Flowable store), in key order. */
  function propose(list) {
    var dirs = (N.store.get('env') || {}).directorates || {}, groups = [];
    (list || services()).forEach(function (s) {
      var dname = dirs[s.key]; if (!dname) return;
      var g = groups.filter(function (x) { return x.name === dname; })[0];
      if (!g) groups.push(g = { id: 'g-' + (groups.length + 1), name: dname, services: [] });
      g.services.push(s.key);
    });
    return { v: 1, projects: [{ id: 'p-demo', name: 'DEMO', groups: groups }] };
  }
  function organized() { return !!(st.data && st.data.projects.length); }
  function needsSeed() { return !organized() && !N.ls.get(SEED, null) && services().length > 0; }
  function acceptSeed() { N.ls.set(SEED, 'accepted'); setGroupBy('review', true); var d = propose(); if (st.data && st.data.tasks) d.tasks = st.data.tasks; return save(d); }
  function dismissSeed() { N.ls.set(SEED, 'dismissed'); emit(); }

  function isOpen(id) { var o = N.ls.get(OPEN, {}); return o[id] !== false; }
  function setOpen(id, on) { var o = N.ls.get(OPEN, {}); o[id] = !!on; N.ls.set(OPEN, o); }
  /* group-by per tab; default on once a hierarchy exists */
  function groupBy(scope) { var g = N.ls.get(GB, {}); return scope in g ? !!g[scope] : organized(); }

  /* active | done | blocked | deleted for a service from services() (runs newest first). A mark set on an older run lapses once a newer
     run of the ticket exists, so a re-test shows up again. */
  function taskOf(s) {
    var rec = st.data && st.data.tasks && st.data.tasks[s.key];
    var r = taskBase(s, rec);
    /* a «done» mark older than the live phase the service is in now lapses (2026-11-24): a re-test in the same run must not hide its own preview */
    var v = s.runs && s.runs[0] && s.runs[0].svc;
    return r === 'done' && rec && v && v.phase_at && String(v.phase_at) > String(rec.at || '') ? 'active' : r;
  }
  function taskBase(s, rec) {
    if (!rec || TASK.indexOf(rec.status) < 0) return workOff(s) ? 'done' : 'active';
    var ids = (s.runs || []).map(function (r) { return r.id; }), i = rec.run ? ids.indexOf(rec.run) : -1;
    return i > 0 ? (workOff(s) ? 'done' : 'active') : rec.status;
  }
  /* NJ-QA 2: the newest run's work was finished or archived from «الآن» (P2), so it no longer waits in Review */
  function workOff(s) { var w = s.runs && s.runs[0] && s.runs[0].svc && s.runs[0].svc.work; return !!w && (w.lifecycle === 'finished' || w.lifecycle === 'archived'); }
  function taskFilter() { var v = N.ls.get(TF, 'active'); return FILTERS.indexOf(v) >= 0 ? v : 'active'; }
  function setTaskFilter(v) { if (FILTERS.indexOf(v) < 0) return; N.ls.set(TF, v); emit(); }
  function shown(list) { var f = taskFilter(); return (list || services()).filter(function (s) { return taskOf(s) === f; }); }
  function setGroupBy(scope, on) { var g = N.ls.get(GB, {}); g[scope] = !!on; N.ls.set(GB, g); emit(); }

  N.hier = {
    get: function () { return st.data; }, load: load, save: save, ops: ops, where: where, services: services, tree: tree, rollup: rollup,
    propose: propose, needsSeed: needsSeed, acceptSeed: acceptSeed, dismissSeed: dismissSeed,
    isOpen: isOpen, setOpen: setOpen, groupBy: groupBy, setGroupBy: setGroupBy,
    FILTERS: FILTERS, taskOf: taskOf, pending: pending, taskFilter: taskFilter, setTaskFilter: setTaskFilter, shown: shown,
    on: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; }
  };

  /* re-read when the folder connects, when MCP has written (its heartbeat stamp moves), and when the window comes back */
  var lastMcp = null;
  N.fsa.on(function (s) { if (s.state === 'granted') load(); });
  N.store.on('heartbeat', function () {
    var hb = N.store.get('heartbeat'), at = hb && hb.mcp && hb.mcp.last_call_at;
    if (at && at !== lastMcp) { var first = lastMcp === null; lastMcp = at; if (!first) load(); }
  });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') load(); });
  /* The loader keeps only the newest and active runs; grouping needs every run History lists, so each is asked for once.
     ponytail: every run snapshot stays in memory (≤ 512 KB each); a per-service summary in history.js if runs ever number in the hundreds. */
  var asked = Object.create(null);
  N.store.on('history', function () {
    var hist = N.store.get('history', 'all') || N.store.get('history');
    ((hist && hist.runs) || []).forEach(function (r) { if (!asked[r.id] && N.live && N.live.watch) { asked[r.id] = 1; N.live.watch('run-' + N.decisions.safeId(r.id)); } });
    emit();
  });
  load();
})(window.NJQA);
