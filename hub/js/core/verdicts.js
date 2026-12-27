/* The one display map for verdicts, run/service states and guard states (emoji, AR/EN word, colour token).
   mcp/test/contract.test.mjs checks that the verdict keys equal ARCHITECTURE 3.3 and VERDICTS in nj_qa.py.
   Tokens are the --st-* families of brand/tokens.css; nothing is invented here. */
(function (N) {
  'use strict';
  /* key: [emoji, ar, en, token, group] ; group = Review section (decide | info | waiting) for verdicts */
  var VERDICTS = {
    'fixed':            [':done:', 'تم الإصلاح', 'Fixed', 'fixed', 'decide'],
    'not-fixed':        [':not-fixed:', 'لم يُصلح', 'Not fixed', 'not-fixed', 'decide'],
    'too-new':          [':too-new:', 'أحدث من النسخة', 'Too new', 'too-new', 'decide'],
    'not-delivered':    [':not-delivered:', 'لم يُسلَّم', 'Not delivered', 'not-delivered', 'info'],
    'dropped':          [':skip:', 'مُسقَط', 'Dropped', 'waiting', 'info'],
    'no-system-change': [':minus:', 'بلا تغيير في النظام', 'No system change', 'waiting', 'info'],
    'blocked':          [':blocked:', 'محجوب', 'Blocked', 'blocked', 'waiting'],
    'cannot-test':      [':blocked:', 'تعذّر الاختبار', 'Cannot test', 'blocked', 'waiting'],
    /* NJ-QA 2 generic presets (any project type) */
    'pass':             [':done:', 'نجح', 'Pass', 'fixed', 'decide'],
    'fail':             [':not-fixed:', 'فشل', 'Fail', 'not-fixed', 'decide'],
    'not-run':          [':pause:', 'لم يُنفَّذ', 'Not run', 'waiting', 'info']
  };
  var STATES = {
    'running':   [':play:', 'قيد التنفيذ', 'Running', 'running'],
    'waiting':   [':waiting:', 'بانتظار', 'Waiting', 'waiting'],
    'wall':      [':wall:', 'جدار', 'Wall', 'wall'],
    /* guards (ARCHITECTURE 3.2); English words read as words, never as the state codes (L32, 2026-12-10); the guard code `fail` is the verdict row of the same name */
    'ok':        [':done:', 'سليم', 'OK', 'fixed'],
    'warn':      [':warn:', 'تحذير', 'Warning', 'blocked'],
    'none':      [':ring:', 'لم يُشغَّل', 'Not run', 'waiting'],
    /* service states (ARCHITECTURE 3.2) */
    'intake':    [':import:', 'استلام', 'Intake', 'waiting'],
    'planning':  [':route:', 'تخطيط', 'Planning', 'running'],
    'preflight': [':preflight:', 'فحص مبدئي', 'Preflight', 'running'],
    'testing':   [':flask:', 'اختبار', 'Testing', 'running'],
    'reviewing': [':preview-check:', 'مراجعة', 'Reviewing', 'running'],
    /* the stages the Review banner names for an unpublished or re-tested ticket (2026-11-24) */
    'judging':   [':scale:', 'القاضي يراجع', 'Judging', 'running'],
    'publishing': [':export:', 'نشر المراجعة', 'Publishing', 'running'],
    'preview-blocked': [':blocked:', 'النشر متوقف', 'Publishing stopped', 'not-fixed'],
    'paused':    [':pause:', 'متوقف مؤقتاً', 'Paused', 'waiting'],
    'complete':  [':flag:', 'مكتمل', 'Complete', 'fixed'],
    'partial':   [':half:', 'جزئي', 'Partial', 'blocked']
  };
  /* the eight verdicts of a Jira-notes run in the order every chart, tile and chip row draws them (pass / fail / not-run belong to the generic presets) */
  var NOTES = ['fixed', 'not-fixed', 'too-new', 'not-delivered', 'dropped', 'no-system-change', 'blocked', 'cannot-test'];
  var OUT = { 'not-delivered': 1, 'dropped': 1, 'no-system-change': 1 };   /* not in scope (contract 3.2 kpis) */
  var ORDER = ['fixed', 'not-fixed', 'pass', 'fail', 'too-new', 'not-delivered', 'not-run', 'dropped', 'no-system-change', 'blocked', 'cannot-test'];

  var ar = {}, en = {};
  function reg(map) {
    Object.keys(map).forEach(function (k) { ar['v.' + k] = map[k][1]; en['v.' + k] = map[k][2]; });
  }
  reg(VERDICTS); reg(STATES);
  N.i18n.add({ ar: ar, en: en });

  function get(key) {
    var r = VERDICTS[key] || STATES[key];
    if (!r) return { key: key, emoji: '•', ar: String(key), en: String(key), token: 'waiting', group: 'info', known: false };
    return { key: key, emoji: r[0], ar: r[1], en: r[2], token: r[3], group: r[4] || null, known: true };
  }
  function word(key) { var g = get(key); return N.i18n.lang === 'ar' ? g.ar : g.en; }

  /* A status pill (motion.css #3): emoji + word + colour. Never colour alone. */
  function pill(key, opts) {
    var h = N.dom.h, g = get(key);
    var el = h('span', { class: 'pill st-' + g.token + (opts && opts.compact ? ' pill--c' : ''), style: { '--pill-c': 'var(--st-' + g.token + ')' }, data: { st: key } },
      h('span', { class: 'pill__ico', attrs: { 'aria-hidden': 'true' } }, g.emoji),
      h('span', { class: 'pill__word', data: { i18n: 'v.' + key }, text: word(key) }));
    return el;
  }
  var SHOWN = NOTES.filter(function (k) { return k !== 'dropped' && k !== 'no-system-change'; });   /* always counted; the other two only when a note has them */
  function rank(k) { var i = ORDER.indexOf(k); return i < 0 ? 99 : i; }
  function inGroup(g) { return NOTES.filter(function (k) { return VERDICTS[k][4] === g; }); }

  N.verdicts = { VERDICTS: VERDICTS, order: ORDER, keys: Object.keys(VERDICTS), notes: NOTES, shown: SHOWN, outOfScope: OUT, group: inGroup, rank: rank, get: get, word: word, pill: pill };
})(window.NJQA);
