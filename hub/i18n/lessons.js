/* Strings of Settings › «:book: الدروس / Lessons» (js/components/lessons.js). Plain words; lessons themselves are written in English. */
(function (N) {
  'use strict';
  N.i18n.add({
    ar: {
      'les.title': 'الدروس', 'les.show': 'عرض الدروس', 'les.sub': 'ما تعلّمته الأداة من التشغيلات والجلسات السابقة. كل درس نشِط يُطبع لكل وكيل يطابق عمله نطاقُه، فيرثه أي تشغيل جديد.',
      'les.state.active': 'نشِط', 'les.state.candidate': 'مرشّح', 'les.state.retired': 'مُتقاعد',
      'les.state.label': 'الحالة', 'les.source.label': 'المصدر', 'les.scope.label': 'النطاق', 'les.search': 'بحث في الدروس', 'les.search.ph': 'ابحث في النص أو السبب أو النطاق',
      'les.all': 'الكل', 'les.scope.all': 'كل النطاقات', 'les.scope.none': ':language: لكل الأعمال (بلا نطاق)',
      'les.src.run': 'تشغيل', 'les.src.decision': 'قرار', 'les.src.wall': 'جدار', 'les.src.session': 'جلسة', 'les.src.import-1.0': 'استيراد 1.0',
      'les.sc.project': 'المشروع', 'les.sc.preset': 'القالب', 'les.sc.type': 'النوع', 'les.sc.service': 'الخدمة', 'les.sc.role': 'الدور', 'les.sc.none': ':language: لكل الأعمال',
      'les.why': 'السبب', 'les.hits': 'استُخدم {n} مرة', 'les.hits.last': 'آخر استخدام {at}', 'les.hits.none': 'لم يُستخدم بعد', 'les.at': 'آخر تعديل {at}',
      'les.accept': 'اعتمد', 'les.edit': 'عدّل', 'les.retire': 'تقاعد', 'les.restore': 'استعد',
      'les.edit.rule': 'نص الدرس (سطر واحد)', 'les.edit.why': 'السبب', 'les.edit.scope': 'النطاق (اتركه فارغاً ليشمل كل الأعمال)', 'les.edit.save': 'احفظ', 'les.edit.cancel': 'إلغاء',
      'les.role.any': 'أي دور',
      'les.more': 'أظهر المزيد ({n})', 'les.clear': 'امسح التصفية',
      'les.empty': 'لا دروس بعد. تتجمع هنا حين تتكرر قاعدة في تشغيلين، أو حين ترفض مسودة ببيان السبب، أو حين يتكرر جدار.',
      'les.empty.filter': 'لا درس يطابق هذه التصفية.', 'les.down': 'الجسر متوقف، فلا أستطيع قراءة الدروس الآن. افتح NJ-QA من أيقونته.', 'les.loading': 'جارٍ قراءة الدروس…',
      'les.toast.accept': 'اعتُمد الدرس.', 'les.toast.edit': 'حُفظ الدرس.', 'les.toast.retire': 'تقاعد الدرس وبقي محفوظاً.', 'les.toast.restore': 'عاد الدرس نشِطاً.',
      'les.io.export': 'تصدير الدروس', 'les.io.import': 'استيراد الدروس',
      'les.io.exported': 'صُدّر {n} درس إلى {path}. لم يتغير شيء من دروسك.', 'les.io.big': 'الملف أكبر من 5 ميغابايت، فلم يُستورد.', 'les.io.unread': 'تعذّرت قراءة الملف.',
      'les.io.sumTitle': 'ملخص الاستيراد قبل الإضافة:', 'les.io.sum': '{n} جديد · {m} مدموج · {s} متروك',
      'les.io.who': 'من أضافها', 'les.io.new': 'جديد', 'les.io.merged': 'مدموج', 'les.io.skipped': 'متروك',
      'les.io.note': 'الجديد يصل مرشّحاً فتعتمده أنت، والمدموج يبقى على حالته ويُضاف إليه اسم صاحبه. لا يُحذف شيء ولا يُستبدل.',
      'les.io.nothing': 'كل ما في الملف موجود عندك بالفعل، فلا شيء يُضاف.', 'les.io.apply': 'أضف الدروس', 'les.io.close': 'إغلاق',
      'les.io.added': 'أُضيف {n} درس جديد مرشّحاً، ودُمج {m}.',
      'les.by': 'أضافه:', 'les.by.noname': 'بلا اسم',
      'les.m.title': 'من أضاف الدروس', 'les.m.how': 'كل شخص أضاف دروساً إلى هذه النسخة: أنت لدروسك، ومن استوردت ملفاتهم لدروسهم.', 'les.m.n': 'الدروس',
      'les.m.kinds': 'حسب المصدر', 'les.m.types': 'حسب النوع والدور', 'les.m.when': 'تاريخ الاستيراد', 'les.m.own': 'دروسك', 'les.m.any': 'أي'
    },
    en: {
      'les.title': 'Lessons', 'les.show': 'Show the lessons', 'les.sub': 'What the tool learned from earlier runs and sessions. Every active lesson is printed to each agent whose work matches its scope, so a new run inherits it.',
      'les.state.active': 'Active', 'les.state.candidate': 'Candidate', 'les.state.retired': 'Retired',
      'les.state.label': 'State', 'les.source.label': 'Source', 'les.scope.label': 'Scope', 'les.search': 'Search the lessons', 'les.search.ph': 'Search the rule, the why or the scope',
      'les.all': 'All', 'les.scope.all': 'All scopes', 'les.scope.none': ':language: Every work (no scope)',
      'les.src.run': 'Run', 'les.src.decision': 'Decision', 'les.src.wall': 'Wall', 'les.src.session': 'Session', 'les.src.import-1.0': 'Import 1.0',
      'les.sc.project': 'project', 'les.sc.preset': 'preset', 'les.sc.type': 'type', 'les.sc.service': 'service', 'les.sc.role': 'role', 'les.sc.none': ':language: every work',
      'les.why': 'Why', 'les.hits': 'Used {n} times', 'les.hits.last': 'last used {at}', 'les.hits.none': 'Not used yet', 'les.at': 'Last changed {at}',
      'les.accept': 'Accept', 'les.edit': 'Edit', 'les.retire': 'Retire', 'les.restore': 'Restore',
      'les.edit.rule': 'The lesson (one line)', 'les.edit.why': 'Why', 'les.edit.scope': 'Scope (leave empty for every work)', 'les.edit.save': 'Save', 'les.edit.cancel': 'Cancel',
      'les.role.any': 'Any role',
      'les.more': 'Show more ({n})', 'les.clear': 'Clear the filter',
      'les.empty': 'No lessons yet. They collect here when a rule comes back in two runs, when you reject a draft with a reason, or when the same wall repeats.',
      'les.empty.filter': 'No lesson matches this filter.', 'les.down': 'The bridge is not running, so the lessons cannot be read now. Open NJ-QA from its icon.', 'les.loading': 'Reading the lessons…',
      'les.toast.accept': 'Lesson accepted.', 'les.toast.edit': 'Lesson saved.', 'les.toast.retire': 'Lesson retired and kept.', 'les.toast.restore': 'Lesson active again.',
      'les.io.export': 'Export lessons', 'les.io.import': 'Import lessons',
      'les.io.exported': 'Exported {n} lesson(s) to {path}. Your lessons did not change.', 'les.io.big': 'The file is over 5 MB, so it was not imported.', 'les.io.unread': 'The file could not be read.',
      'les.io.sumTitle': 'Import summary before adding:', 'les.io.sum': '{n} new · {m} merged · {s} skipped',
      'les.io.who': 'Added by', 'les.io.new': 'New', 'les.io.merged': 'Merged', 'les.io.skipped': 'Skipped',
      'les.io.note': 'New lessons arrive as candidates for you to accept; a merged one keeps its state and gains its author\'s name. Nothing is deleted or replaced.',
      'les.io.nothing': 'Everything in this file is already here, so nothing is added.', 'les.io.apply': 'Add the lessons', 'les.io.close': 'Close',
      'les.io.added': '{n} new lesson(s) added as candidates, {m} merged.',
      'les.by': 'Added by:', 'les.by.noname': 'No name',
      'les.m.title': 'Who added the lessons', 'les.m.how': 'Everyone who added lessons to this install: you for your own, and the people whose files you imported.', 'les.m.n': 'Lessons',
      'les.m.kinds': 'By source', 'les.m.types': 'By type and role', 'les.m.when': 'Imported', 'les.m.own': 'Your own', 'les.m.any': 'any'
    }
  });
})(window.NJQA);
