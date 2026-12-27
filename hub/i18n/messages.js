/* Projector lines (feed, agent "last", guard texts) worded per language. Keys are `m.<msg.k>` from mcp/lib/project.mjs eventMsg / guardsOf;
   a line without a key here falls back to the projector's English text. Agent names, serials, paths stay Latin (they are codes). */
(function (N) {
  'use strict';
  N.i18n.add({
    ar: {
      'm.lease-start': 'بدأ ⁦{agent}⁩', 'm.lease-start.r': 'بدأ ⁦{agent}⁩ · المسار ⁦{route}⁩', 'm.lease-start.n': 'بدأ ⁦{agent}⁩ · {n} ملاحظات',
      'm.lease-start.r.n': 'بدأ ⁦{agent}⁩ · المسار ⁦{route}⁩ · {n} ملاحظات',
      'm.lease-end': 'انتهى ⁦{agent}⁩: ⁦{status}⁩', 'm.preflight': 'الفحص المبدئي: ⁦{status}⁩', 'm.preflight.s': 'الفحص المبدئي: ⁦{status}⁩ · الطلب ⁦{serial}⁩',
      'm.sendback': 'أُعيد ⁦{agent}⁩ مرة واحدة', 'm.phase': 'المرحلة: ⁦{phase}⁩', 'm.wave-start': 'تبدأ الموجة {n}',
      'm.wall-close': 'أُغلق الجدار ⁦{wall}⁩: ⁦{outcome}⁩', 'm.tamper-scan': 'فحص التعديل: {n} نتيجة', 'm.review-ready': 'المراجعة جاهزة', 'm.handover-ready': 'تسليم الأتمتة جاهز (السكربت فقط: بلا مراجعة)', 'm.g.pv.handover': 'تسليم الأتمتة جاهز (السكربت فقط: بلا مراجعة)',
      'm.review-blocked': 'المراجعة محجوبة: {n} مشكلة', 'm.wall': 'توقّف ⁦{agent}⁩ عند عائق: {what}',
      'm.g.pre.none': 'لم يُسجَّل الفحص المبدئي بعد', 'm.g.pre.fast': 'الاختبار السريع بلا فحص مبدئي', 'm.g.pre.ok': 'قُدّم الطلب ⁦{serial}⁩', 'm.g.pre.notTracked': 'الطلب ⁦{serial}⁩ قُدِّم لكنه غير مكتوب في قائمة طلبات الفريق',
      'm.g.pre.noSerial': 'سُجّل نجاح بلا رقم طلب', 'm.g.pre.formOnly': 'فحص النموذج فقط: {what}',
      'm.g.pv.none': 'لم يُشغَّل فحص المعاينة بعد', 'm.g.pv.ok': 'المراجعة جاهزة ({n} ملاحظة)',
      'm.g.ts.none': 'لم يُشغَّل فحص التعديل بعد', 'm.g.ts.ok': 'لا سكربت يغيّر ما يراه النظام', 'm.g.ts.fail': '{n} موضع في السكربتات يغيّر ما يراه النظام',
      'm.g.bd.none': 'لم يُحسب الاستهلاك بعد', 'm.g.bd.ok': '{k} من أصل {budget}', 'm.g.bd.warn': '{k}، تجاوز {budget}',
      'm.g.bd.stop': 'بلغ الحدّ: {k} من أصل {stop}، فلا يبدأ عضو جديد من الفريق'
    },
    en: {
      'm.lease-start': '{agent} started', 'm.lease-start.r': '{agent} started · route {route}', 'm.lease-start.n': '{agent} started · {n} notes',
      'm.lease-start.r.n': '{agent} started · route {route} · {n} notes',
      'm.lease-end': '{agent} ended: {status}', 'm.preflight': 'Preflight {status}', 'm.preflight.s': 'Preflight {status}: request {serial}',
      'm.sendback': '{agent} sent back once', 'm.phase': 'Phase: {phase}', 'm.wave-start': 'Wave {n} begins',
      'm.wall-close': 'Wall {wall} closed: {outcome}', 'm.tamper-scan': 'Patch scan: {n} hits', 'm.review-ready': 'Review ready', 'm.handover-ready': 'Automation handover ready (script only: no review)', 'm.g.pv.handover': 'Automation handover ready (script only: no review)',
      'm.review-blocked': 'Review blocked: {n} problems', 'm.wall': '{agent} hit a wall: {what}',
      'm.g.pre.none': 'No preflight recorded yet', 'm.g.pre.fast': 'Fast mode: no preflight', 'm.g.pre.ok': 'Request {serial} filed', 'm.g.pre.notTracked': 'Request {serial} is not in tracker-live.md',
      'm.g.pre.noSerial': 'Pass recorded without a serial', 'm.g.pre.formOnly': 'Form checks only: {what}',
      'm.g.pv.none': 'Preview check not run yet', 'm.g.pv.ok': 'Review ready ({n} notes)',
      'm.g.ts.none': 'Patch scan not run yet', 'm.g.ts.ok': '0 hits in scripts', 'm.g.ts.fail': '{n} hits, first {where} ({pattern})',
      'm.g.bd.none': 'Tokens not measured yet', 'm.g.bd.ok': '{k}k of {budget}k fresh tokens', 'm.g.bd.warn': '{k}k fresh tokens, past {budget}k',
      'm.g.bd.stop': 'STOP: {k}k fresh tokens, at the {stop}k stop'
    }
  });
})(window.NJQA);
