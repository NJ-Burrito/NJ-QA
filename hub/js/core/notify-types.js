/* Notification types: the ONE source for the hub (center, sounds), the watcher (Windows toast text and WAV), MCP and the CLI.
   Node reads this file through vm (mcp/lib/notify.mjs) and tools/make-sounds.py reads the SOUNDS block (strict JSON between the
   markers), so keep that block JSON. docs/NOTIFICATIONS.md explains every choice.
   A notification: {v, id, type, variant?, at, run, service?, prio, toast, params:{svc,key,agent,where,text,item,guard,state,k,budget,n},
                    target:{tab, run?, service?, note|finding|ticket|agent|wall|need|batch?}, read?} */
(function (w) {
  'use strict';
  /* fixed order: filters, settings rows and docs follow it */
  var ORDER = ['otp', 'question', 'wall', 'lease', 'budget', 'done', 'preview', 'guard', 'finding', 'error', 'mail', 'info'];
  /* prio 1 urgent · 2 high · 3 normal · 4 low. toast: the Monitor watcher's own toast list (since 2026-11-10 mcp/lib/notify.mjs pushWindows raises a Windows toast for EVERY type, whatever this says). remind: one reminder after 3 minutes. */
  var TYPES = {
    otp:      { icon: ':key:', token: 'accent',          prio: 1, toast: true,  remind: true,  sound: 'otp' },
    question: { icon: ':question:', token: 'st-too-new',      prio: 2, toast: true,  remind: false, sound: 'question' },
    wall:     { icon: ':wall:', token: 'st-wall',         prio: 2, toast: false, remind: false, sound: 'wall' },
    lease:    { icon: ':clock:', token: 'st-blocked',      prio: 3, toast: false, remind: false, sound: 'lease' },
    budget:   { icon: ':budget:', token: 'st-blocked',      prio: 2, toast: false, remind: false, sound: 'budget', variants: { stop: { prio: 1, toast: true, token: 'st-not-fixed' } } },
    done:     { icon: ':done:', token: 'st-fixed',        prio: 3, toast: true,  remind: false, sound: 'done' },
    preview:  { icon: ':clipboard:', token: 'st-running',      prio: 2, toast: true,  remind: false, sound: 'preview' },
    guard:    { icon: ':shield:', token: 'st-not-fixed',    prio: 2, toast: true,  remind: false, sound: 'guard' },
    finding:  { icon: ':sparkle:', token: 'st-not-delivered', prio: 3, toast: false, remind: false, sound: 'finding' },
    error:    { icon: ':warn:', token: 'st-not-fixed',    prio: 2, toast: false, remind: false, sound: 'error' },
    mail:     { icon: ':mail:', token: 'st-running',      prio: 4, toast: true,  remind: false, sound: 'info' },   /* Jira's emails (mcp/lib/inbox.mjs) */
    info:     { icon: ':info:', token: 'st-waiting',      prio: 4, toast: false, remind: false, sound: 'info', variants: { learn: { icon: ':brain:', quiet: true } } }
  };

  /* Sounds: notes {f Hz, f2 glide-to Hz, t start ms, d length ms, g peak gain, w sine|triangle, a attack ms, h 2nd-partial gain}.
     Soft attack, exponential release, no square waves, every sound <= 600 ms. lp = gentle low-pass cutoff in Hz. on = default.
     Rendered the same way by hub/js/core/sound.js (Web Audio) and tools/make-sounds.py (WAV for the toast). */
  var SOUNDS = /*SOUNDS*/{
    "otp":      { "on": true,  "lp": 5200, "notes": [ { "f": 784,  "t": 0,   "d": 300, "g": 0.30, "w": "sine", "a": 8,  "h": 0.10 },
                                                      { "f": 1047, "t": 190, "d": 380, "g": 0.26, "w": "sine", "a": 8,  "h": 0.08 } ] },
    "question": { "on": true,  "lp": 5000, "notes": [ { "f": 1175, "t": 0,   "d": 260, "g": 0.20, "w": "sine", "a": 10, "h": 0.05 } ] },
    "wall":     { "on": true,  "lp": 3200, "notes": [ { "f": 392,  "f2": 370, "t": 0,   "d": 170, "g": 0.36, "w": "triangle", "a": 5,  "h": 0.18 },
                                                      { "f": 262,  "f2": 247, "t": 190, "d": 300, "g": 0.38, "w": "triangle", "a": 5,  "h": 0.18 } ] },
    "lease":    { "on": true,  "lp": 4000, "notes": [ { "f": 988,  "t": 0,   "d": 90,  "g": 0.18, "w": "sine", "a": 6,  "h": 0.0 },
                                                      { "f": 988,  "t": 150, "d": 90,  "g": 0.18, "w": "sine", "a": 6,  "h": 0.0 } ] },
    "budget":   { "on": true,  "lp": 2400, "notes": [ { "f": 330,  "t": 0,   "d": 380, "g": 0.30, "w": "triangle", "a": 25, "h": 0.0 } ] },
    "done":     { "on": true,  "lp": 5200, "notes": [ { "f": 523,  "t": 0,   "d": 200, "g": 0.20, "w": "sine", "a": 10, "h": 0.06 },
                                                      { "f": 659,  "t": 110, "d": 200, "g": 0.20, "w": "sine", "a": 10, "h": 0.06 },
                                                      { "f": 784,  "t": 220, "d": 340, "g": 0.22, "w": "sine", "a": 10, "h": 0.06 } ] },
    "preview":  { "on": true,  "lp": 5000, "notes": [ { "f": 587,  "t": 0,   "d": 220, "g": 0.20, "w": "sine", "a": 12, "h": 0.05 },
                                                      { "f": 880,  "t": 140, "d": 320, "g": 0.20, "w": "sine", "a": 12, "h": 0.05 } ] },
    "guard":    { "on": true,  "lp": 2600, "notes": [ { "f": 523,  "t": 0,   "d": 110, "g": 0.24, "w": "triangle", "a": 8, "h": 0.0 },
                                                      { "f": 523,  "t": 170, "d": 140, "g": 0.24, "w": "triangle", "a": 8, "h": 0.0 } ] },
    "finding":  { "on": true,  "lp": 5000, "notes": [ { "f": 880,  "f2": 1320, "t": 0, "d": 180, "g": 0.17, "w": "sine", "a": 10, "h": 0.0 } ] },
    "error":    { "on": true,  "lp": 2800, "notes": [ { "f": 440,  "t": 0,   "d": 180, "g": 0.26, "w": "triangle", "a": 10, "h": 0.0 },
                                                      { "f": 349,  "t": 160, "d": 280, "g": 0.26, "w": "triangle", "a": 10, "h": 0.0 } ] },
    "info":     { "on": false, "lp": 4000, "notes": [ { "f": 660,  "t": 0,   "d": 140, "g": 0.12, "w": "sine", "a": 12, "h": 0.0 } ] }
  }/*END*/;

  /* The crew (docs/NOTIFICATIONS.md section 8): one short sound per agent character (brand/characters), same note format plus
     v = vibrato depth (fraction of f) at vr Hz. Every sound <= 700 ms, rendered to brand/sounds/crew-<id>.wav by make-sounds.py. */
  /* the same 14 ids as brand/characters, written out here because this file is also read by Node (mcp/lib/notify.mjs) where no registry is loaded; test/crew.mjs checks the two agree */
  var CREW_ORDER = ['director', 'leader', 'tester', 'scavenger', 'harvester', 'automator', 'monitor', 'judge', 'scribe', 'data', 'regression', 'security', 'maintainer', 'silver'];
  var CREW = /*CREW*/{
    "director":  { "lp": 4200, "notes": [ { "f": 523, "f2": 587, "t": 0,   "d": 220, "g": 0.30, "w": "triangle", "a": 12, "h": 0.12, "v": 0.012, "vr": 6 },
                                          { "f": 784, "t": 230, "d": 380, "g": 0.32, "w": "triangle", "a": 12, "h": 0.12, "v": 0.012, "vr": 6 } ] },
    "leader":    { "lp": 2100, "notes": [ { "f": 370, "f2": 440, "t": 0,   "d": 200, "g": 0.24, "w": "triangle", "a": 18, "h": 0.07, "v": 0.012, "vr": 9 },
                                          { "f": 392, "f2": 523, "t": 220, "d": 280, "g": 0.26, "w": "triangle", "a": 18, "h": 0.07, "v": 0.015, "vr": 8 } ] },
    "tester":    { "lp": 5000, "notes": [ { "f": 660, "f2": 990,  "t": 0,   "d": 100, "g": 0.20, "w": "sine", "a": 8, "h": 0.04 },
                                          { "f": 784, "f2": 1175, "t": 120, "d": 100, "g": 0.20, "w": "sine", "a": 8, "h": 0.04 },
                                          { "f": 988, "f2": 1480, "t": 240, "d": 150, "g": 0.18, "w": "sine", "a": 8, "h": 0.03 } ] },
    "scavenger": { "lp": 5200, "notes": [ { "f": 523, "f2": 698, "t": 0,   "d": 240, "g": 0.20, "w": "sine", "a": 20, "h": 0.05, "v": 0.02, "vr": 6 },
                                          { "f": 1568, "t": 260, "d": 220, "g": 0.13, "w": "sine", "a": 6 },
                                          { "f": 2093, "t": 320, "d": 200, "g": 0.08, "w": "sine", "a": 6 } ] },
    "harvester": { "lp": 3000, "notes": [ { "f": 784, "t": 0,   "d": 150, "g": 0.22, "w": "triangle", "a": 6, "h": 0.06 },
                                          { "f": 659, "t": 130, "d": 150, "g": 0.22, "w": "triangle", "a": 6, "h": 0.06 },
                                          { "f": 523, "t": 260, "d": 260, "g": 0.24, "w": "triangle", "a": 6, "h": 0.06 } ] },
    "automator": { "lp": 4600, "notes": [ { "f": 311, "t": 0,   "d": 70,  "g": 0.24, "w": "triangle", "a": 6, "h": 0.05 },
                                          { "f": 311, "t": 100, "d": 70,  "g": 0.24, "w": "triangle", "a": 6, "h": 0.05 },
                                          { "f": 1047, "t": 220, "d": 360, "g": 0.20, "w": "sine", "a": 8, "h": 0.04 },
                                          { "f": 1568, "t": 290, "d": 290, "g": 0.10, "w": "sine", "a": 8 } ] },
    "monitor":   { "lp": 4200, "notes": [ { "f": 1319, "t": 0,   "d": 320, "g": 0.18, "w": "sine", "a": 10, "h": 0.04 },
                                          { "f": 1319, "t": 300, "d": 300, "g": 0.07, "w": "sine", "a": 10 } ] },
    "judge":     { "lp": 2400, "notes": [ { "f": 220, "t": 0,   "d": 120, "g": 0.30, "w": "triangle", "a": 6, "h": 0.10 },
                                          { "f": 165, "t": 150, "d": 260, "g": 0.32, "w": "triangle", "a": 6, "h": 0.10 } ] },
    "scribe":    { "lp": 5200, "notes": [ { "f": 1175, "f2": 1047, "t": 0,   "d": 70,  "g": 0.16, "w": "sine", "a": 6 },
                                          { "f": 1319, "f2": 1175, "t": 100, "d": 70,  "g": 0.16, "w": "sine", "a": 6 },
                                          { "f": 1568, "f2": 1319, "t": 200, "d": 110, "g": 0.16, "w": "sine", "a": 6 } ] },
    "data":      { "lp": 6000, "notes": [ { "f": 1760, "t": 0,   "d": 90,  "g": 0.14, "w": "sine", "a": 6, "h": 0.05 },
                                          { "f": 2093, "t": 70,  "d": 90,  "g": 0.14, "w": "sine", "a": 6, "h": 0.05 },
                                          { "f": 1976, "t": 150, "d": 120, "g": 0.14, "w": "sine", "a": 6, "h": 0.05 },
                                          { "f": 2349, "t": 240, "d": 200, "g": 0.12, "w": "sine", "a": 6, "h": 0.05 } ] },
    "regression":{ "lp": 3800, "notes": [ { "f": 880, "f2": 659, "t": 0,   "d": 160, "g": 0.18, "w": "triangle", "a": 8, "h": 0.06 },
                                          { "f": 659, "f2": 880, "t": 190, "d": 260, "g": 0.18, "w": "triangle", "a": 8, "h": 0.06 } ] },
    "security":  { "lp": 3000, "notes": [ { "f": 1568, "t": 0,   "d": 60,  "g": 0.16, "w": "triangle", "a": 6 },
                                          { "f": 392, "t": 90,  "d": 380, "g": 0.26, "w": "triangle", "a": 14, "h": 0.10 } ] },
    "maintainer":{ "lp": 5200, "notes": [ { "f": 1047, "t": 0,   "d": 260, "g": 0.16, "w": "sine", "a": 6, "h": 0.06 },
                                          { "f": 1319, "t": 220, "d": 380, "g": 0.13, "w": "sine", "a": 6, "h": 0.06 } ] },
    "silver":    { "lp": 4000, "notes": [ { "f": 587, "t": 0,   "d": 130, "g": 0.20, "w": "sine", "a": 10, "v": 0.04, "vr": 16 },
                                          { "f": 880, "t": 150, "d": 190, "g": 0.20, "w": "sine", "a": 10, "v": 0.03, "vr": 16 } ] }
  }/*END*/;
  /* Which notifications come from one member: the agent named in params.agent (or "AGENT: <name>" in params.where) for these types;
     a finished service and an answered question are the leader's, a finished batch the director's. Others keep the type's sound. */
  var CREW_FROM = { otp: 1, question: 1, wall: 1, lease: 1, error: 1 };
  function crewOfName(name) {
    name = String(name || '').toLowerCase();
    if (!name) return null;
    if (/^(t-|tester)/.test(name)) return 'tester';
    if (/^scav/.test(name)) return 'scavenger';
    if (/^harv/.test(name)) return 'harvester';
    if (/^(sani|automat)/.test(name)) return 'automator';
    if (/^lead/.test(name)) return 'leader';
    if (/^dir/.test(name)) return 'director';
    if (/^mon/.test(name)) return 'monitor';
    if (/^(adil|judge)/i.test(name)) return 'judge';
    if (/^(katib|scribe)/i.test(name)) return 'scribe';
    if (/^(amin|data)/i.test(name)) return 'data';
    if (/^(hafiz|regress)/i.test(name)) return 'regression';
    if (/^(awn|secur)/i.test(name)) return 'security';
    if (/^(wafi|maint)/i.test(name)) return 'maintainer';
    return 'silver';
  }
  function crewOf(n) {
    if (!n || !n.type) return null;
    if (n.type === 'done') return n.variant === 'batch' ? 'director' : 'leader';
    if (n.type === 'question' && n.variant === 'answered') return 'leader';
    if (!CREW_FROM[n.type]) return null;
    var p = n.params || {}, m = /AGENT:\s*([\w.-]+)/i.exec(String(p.where || ''));
    return crewOfName(p.agent || (m && m[1]));
  }

  /* Title keys: nt.<type>[.<variant>].title (+ .named when the profile has a name, the N.profile.say pattern); body: ...body. */
  var STRINGS = {
    ar: {
      'nt.otp.title': 'مطلوب رمز التحقق', 'nt.otp.title.named': 'يا {name}، مطلوب رمز التحقق',
      'nt.otp.body': 'اكتب رمز التحقق لخدمة «{svc}» في النافذة «{where}».',
      'nt.question.title': 'سؤال لك', 'nt.question.title.named': 'يا {name}، سؤال لك',
      'nt.question.body': 'يسأل {agent} عن «{svc}»: {text}',
      'nt.question.answered.title': 'أُجيب عن سؤالك', 'nt.question.answered.title.named': 'يا {name}، أُجيب عن سؤالك',
      'nt.question.answered.body': '{item} في «{svc}»: {text}',
      'nt.wall.title': 'توقّف عضو من الفريق عند عائق', 'nt.wall.title.named': 'يا {name}، توقّف عضو من الفريق عند عائق',
      'nt.wall.body': 'توقّف {agent} في «{svc}»: {text}',
      'nt.lease.title': 'تأخّر عضو من الفريق', 'nt.lease.title.named': 'يا {name}، تأخّر عضو من الفريق',
      'nt.lease.body': 'تجاوز {agent} في «{svc}» الوقت المحدد له ({text}).',
      'nt.budget.title': 'اقترب حدّ الاستهلاك', 'nt.budget.title.named': 'يا {name}، اقترب حدّ الاستهلاك',
      'nt.budget.body': 'استهلكت «{svc}» {k} من أصل {budget}. :next: إن احتاجت أكثر: ارفع حدّها من «الإعدادات» › الميزانية.',
      'nt.budget.stop.title': 'بلغت خدمة حدّ الاستهلاك', 'nt.budget.stop.title.named': 'يا {name}، بلغت خدمة حدّ الاستهلاك',
      'nt.budget.stop.body': 'بلغت «{svc}» {k} وهو حدّها، فلن يبدأ عضو جديد من الفريق. :next: ليكمل العمل: ارفع حدّها من «الإعدادات» › الميزانية.',
      'nt.done.title': 'انتهت خدمة', 'nt.done.title.named': 'يا {name}، انتهت خدمة',
      'nt.done.body': '«{svc}» {state}: {n} قرارات تنتظرك.',
      'nt.done.batch.title': 'انتهت الدفعة', 'nt.done.batch.title.named': 'يا {name}، انتهت الدفعة',
      'nt.done.batch.body': 'انتهت الدفعة {n} من التشغيل {run}.',
      'nt.preview.title': 'المعاينة جاهزة لقرارك', 'nt.preview.title.named': 'يا {name}، المعاينة جاهزة لقرارك',
      'nt.preview.body': '«{svc}»: {n} عناصر تنتظر قرارك.',
      'nt.guard.title': 'لم ينجح فحص تلقائي', 'nt.guard.title.named': 'يا {name}، لم ينجح فحص تلقائي',
      'nt.guard.body': 'لم ينجح {guard} في «{svc}»: {text}',
      'nt.finding.title': 'اكتشاف جديد', 'nt.finding.title.named': 'يا {name}، اكتشاف جديد',
      'nt.finding.body': '{item} في «{svc}»: {text}',
      'nt.error.title': 'حدث خطأ', 'nt.error.title.named': 'يا {name}، حدث خطأ',
      'nt.error.body': 'توقف {agent} في «{svc}»: {text}',
      'nt.info.title': 'تحديث', 'nt.info.title.named': 'يا {name}، تحديث',
      'nt.info.body': '{text}',
      'nt.info.learn.title': 'تعلّم NJ-QA', 'nt.info.learn.title.named': 'يا {name}، تعلّم NJ-QA',
      'nt.info.learn.body': 'تعلّم NJ-QA من مهمة «{svc}»: {n} دروس جديدة.',
      'nt.mail.title': 'بريد Jira', 'nt.mail.title.named': 'يا {name}، بريد Jira',
      'nt.mail.body': '{text}',
      'nt.type.otp': 'رمز تحقق', 'nt.type.question': 'سؤال', 'nt.type.wall': 'عائق', 'nt.type.lease': 'مهلة', 'nt.type.budget': 'ميزانية',
      'nt.type.done': 'انتهى', 'nt.type.preview': 'معاينة', 'nt.type.guard': 'فحص تلقائي', 'nt.type.finding': 'اكتشاف', 'nt.type.error': 'خطأ', 'nt.type.mail': 'بريد', 'nt.type.info': 'معلومة',
      'nt.guard.preflight': 'الفحص المبدئي', 'nt.guard.preview_check': 'فحص المعاينة', 'nt.guard.tamper': 'فحص التعديل', 'nt.guard.budget': 'الميزانية',
      'nt.state.complete': 'مكتملة', 'nt.state.partial': 'مكتملة جزئياً', 'nt.state.paused': 'متوقفة مؤقتاً',
      'nt.reminder': 'تذكير', 'nt.fb.svc': 'الخدمة', 'nt.fb.where': 'نافذة عضو الفريق', 'nt.fb.agent': 'عضو من الفريق'
    },
    en: {
      'nt.otp.title': 'OTP needed', 'nt.otp.title.named': '{name}, an OTP is needed',
      'nt.otp.body': 'Type the OTP for «{svc}» in window «{where}».',
      'nt.question.title': 'A question for you', 'nt.question.title.named': '{name}, a question for you',
      'nt.question.body': '{agent} asks about «{svc}»: {text}',
      'nt.question.answered.title': 'Your question was answered', 'nt.question.answered.title.named': '{name}, your question was answered',
      'nt.question.answered.body': '{item} in «{svc}»: {text}',
      'nt.wall.title': 'An agent hit a wall', 'nt.wall.title.named': '{name}, an agent hit a wall',
      'nt.wall.body': '{agent} on «{svc}»: {text}',
      'nt.lease.title': 'A lease expired', 'nt.lease.title.named': '{name}, a lease expired',
      'nt.lease.body': '{agent} on «{svc}» passed its deadline ({text}).',
      'nt.budget.title': 'Budget warning', 'nt.budget.title.named': '{name}, budget warning',
      'nt.budget.body': '«{svc}» used {k}k of {budget}k fresh tokens. :next: Need more? Raise its limit in Settings › Budget.',
      'nt.budget.stop.title': 'Budget stopped new agents', 'nt.budget.stop.title.named': '{name}, the budget stopped new agents',
      'nt.budget.stop.body': '«{svc}» reached {k}k: no new agents. :next: To carry on, raise its limit in Settings › Budget.',
      'nt.done.title': 'A service finished', 'nt.done.title.named': '{name}, a service finished',
      'nt.done.body': '«{svc}» is {state}: {n} decisions wait for you.',
      'nt.done.batch.title': 'The batch finished', 'nt.done.batch.title.named': '{name}, the batch finished',
      'nt.done.batch.body': 'Batch {n} of run {run} finished.',
      'nt.preview.title': 'Preview ready for your decision', 'nt.preview.title.named': '{name}, a preview is ready for your decision',
      'nt.preview.body': '«{svc}»: {n} items wait for your decision.',
      'nt.guard.title': 'A guard failed', 'nt.guard.title.named': '{name}, a guard failed',
      'nt.guard.body': '{guard} failed on «{svc}»: {text}',
      'nt.finding.title': 'New finding', 'nt.finding.title.named': '{name}, a new finding',
      'nt.finding.body': '{item} on «{svc}»: {text}',
      'nt.error.title': 'Something went wrong', 'nt.error.title.named': '{name}, something went wrong',
      'nt.error.body': '{agent} on «{svc}» is blocked: {text}',
      'nt.info.title': 'Update', 'nt.info.title.named': '{name}, an update',
      'nt.info.body': '{text}',
      'nt.info.learn.title': 'NJ-QA learned', 'nt.info.learn.title.named': '{name}, NJ-QA learned',
      'nt.info.learn.body': 'NJ-QA learned from the task «{svc}»: {n} new lessons.',
      'nt.mail.title': 'Jira mail', 'nt.mail.title.named': '{name}, Jira mail',
      'nt.mail.body': '{text}',
      'nt.type.otp': 'OTP', 'nt.type.question': 'Question', 'nt.type.wall': 'Wall', 'nt.type.lease': 'Lease', 'nt.type.budget': 'Budget',
      'nt.type.done': 'Finished', 'nt.type.preview': 'Preview', 'nt.type.guard': 'Guard', 'nt.type.finding': 'Finding', 'nt.type.error': 'Error', 'nt.type.mail': 'Email', 'nt.type.info': 'Info',
      'nt.guard.preflight': 'Preflight', 'nt.guard.preview_check': 'Preview check', 'nt.guard.tamper': 'Patch scan', 'nt.guard.budget': 'Budget',
      'nt.state.complete': 'complete', 'nt.state.partial': 'partly done', 'nt.state.paused': 'paused',
      'nt.reminder': 'Reminder', 'nt.fb.svc': 'the service', 'nt.fb.where': 'the agent\'s window', 'nt.fb.agent': 'an agent'
    }
  };

  function str(lang, key) { var d = STRINGS[lang] || STRINGS.en; return d[key] !== undefined ? d[key] : STRINGS.en[key]; }
  function fill(s, p) { return String(s || '').replace(/\{(\w+)\}/g, function (m, k) { return p[k] === undefined || p[k] === null ? '' : String(p[k]); }); }
  /* the type facts of one notification, its variant applied */
  /* The OS toast (Windows) cannot draw the hub's icons: it gets the emoji the type had before the hub moved to drawn icons (2026-12-01).
     Code points, so this file still holds no emoji (hub/dev/emoji-to-icons.mjs). An unknown name stays as it is. */
  var EMOJI = { key: [0x1f511], question: [0x2753], wall: [0x1f9f1], clock: [0x23f0], budget: [0x1f4b0], done: [0x2705], clipboard: [0x1f4cb],
    shield: [0x1f6e1, 0xfe0f], sparkle: [0x1f195], warn: [0x26a0, 0xfe0f], info: [0x2139, 0xfe0f], brain: [0x1f9e0], mail: [0x1f4e7] };
  function emoji(icon) { var m = /^:([a-z-]+):$/.exec(icon || ''), c = m && EMOJI[m[1]]; return c ? String.fromCodePoint.apply(String, c) : icon; }
  function spec(n) {
    var t = TYPES[n && n.type] || TYPES.info, v = n && n.variant && t.variants && t.variants[n.variant];
    var o = {}; for (var k in t) o[k] = t[k];
    if (v) for (var j in v) o[j] = v[j];
    return o;
  }
  function base(n) { return 'nt.' + (TYPES[n.type] ? n.type : 'info') + (n.variant ? '.' + n.variant : ''); }
  /* «كتابة ما يراه نادر» (Arabic only): the crew by its Arabic name, never a role id; tokens (given in thousands) as «ألف» / «مليون», never k/M */
  var PERSONA_AR = { director: 'فريد', leader: 'بونانزا', tester: 'طارق', scavenger: 'سناء', harvester: 'حمزة', automator: 'صانع', monitor: 'نادر' };
  var PERSONA_AR_MORE = [[/^(judge|adil)/, 'عادل'], [/^(data|amin)/, 'أمين'], [/^(scribe|katib)/, 'كاتب'], [/^(regress|hafiz)/, 'حافظ'], [/^(sec|awn)/, 'عون']];
  function personaAr(name) {
    var low = String(name || '').toLowerCase();
    for (var i = 0; i < PERSONA_AR_MORE.length; i++) if (PERSONA_AR_MORE[i][0].test(low)) return PERSONA_AR_MORE[i][1];
    return PERSONA_AR[crewOfName(low)] || 'فادي';
  }
  function tokensAr(k) {
    var n = Number(k);
    if (!isFinite(n) || String(k) === '') return k;
    return n >= 1000 ? (Math.round(n / 100) / 10) + ' مليون' : Math.round(n) + ' ألف';
  }
  /* params with words resolved for a language: guard and state words, fallbacks for a missing service, window or agent */
  function params(n, lang) {
    var p = {}, src = (n && n.params) || {};
    for (var k in src) p[k] = src[k];
    if (p.guard) p.guard = str(lang, 'nt.guard.' + p.guard) || p.guard;
    if (p.state) p.state = str(lang, 'nt.state.' + p.state) || p.state;
    if (!p.svc) p.svc = p.key || str(lang, 'nt.fb.svc');
    if (!p.where) p.where = str(lang, 'nt.fb.where');
    if (lang === 'ar') { if (p.agent) p.agent = personaAr(p.agent); if (p.k !== undefined) p.k = tokensAr(p.k); if (p.budget !== undefined) p.budget = tokensAr(p.budget); }
    if (!p.agent) p.agent = str(lang, 'nt.fb.agent');
    if (!p.text) p.text = '—';
    if (p.text && String(p.text).length > 200) p.text = String(p.text).slice(0, 199) + '…';
    if (p.run === undefined) p.run = n.run || '';
    if (p.n === undefined) p.n = 0;
    return p;
  }
  /* {title, body} in a language, addressed by name when one is given */
  function text(n, lang, name) {
    var p = params(n, lang), b = base(n);
    p.name = name || '';
    return { title: fill(str(lang, b + '.title' + (name ? '.named' : '')), p), body: fill(str(lang, b + '.body'), p) };
  }
  /* the deep link of a target: #/review/<run>/<KEY>/<kind>/<id>, #/live/<run>/<KEY>/<kind>/<id>, #/history/<run> */
  var KINDS = ['note', 'finding', 'ticket', 'agent', 'wall', 'need', 'batch'];
  function href(tg) {
    if (!tg || !tg.tab) return '#/live';
    var e = encodeURIComponent, h = '#/' + tg.tab;
    if (tg.tab === 'history') return tg.run ? h + '/' + e(tg.run) : h;
    if (tg.tab !== 'review' && tg.tab !== 'live') return h;
    if (tg.mail) return '#/live/mail';
    if (tg.run) h += '/' + e(tg.run);
    if (tg.service) h += '/' + e(tg.service);
    for (var i = 0; i < KINDS.length; i++) if (tg[KINDS[i]] != null) return h + '/' + KINDS[i] + '/' + e(tg[KINDS[i]]);
    return h;
  }

  var api = { ORDER: ORDER, TYPES: TYPES, emoji: emoji, SOUNDS: SOUNDS, CREW: CREW, CREW_ORDER: CREW_ORDER, crewOf: crewOf, crewOfName: crewOfName, personaAr: personaAr, tokensAr: tokensAr, STRINGS: STRINGS, KINDS: KINDS, spec: spec, base: base, params: params, text: text, fill: fill, href: href };
  w.NJQA_NOTIFY_TYPES = api;
  var N = w.NJQA;
  if (N) { N.notifyTypes = api; if (N.i18n) N.i18n.add(STRINGS); }
})(window);
