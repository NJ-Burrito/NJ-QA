/* Strings of Settings › «:book: الدروس» › «:brain: المعرفة / Knowledge» (js/components/knowledge.js). Plain words. */
(function (N) {
  'use strict';
  N.i18n.add({
    ar: {
      'kn.tab.label': 'القسم', 'kn.tab.les': ':book: الدروس', 'kn.tab.kn': ':brain: المعرفة',
      'kn.sub': 'قواعد قصيرة موثوقة تُستخلص من عدة دروس في المشروع نفسه والموضوع نفسه. لا تدخل العمل حتى تعتمدها أنت، وبعدها يقرؤها كل وكيل قبل الدروس المفردة.',
      'kn.project': 'المشروع', 'kn.distill': 'استخلص من الدروس', 'kn.distilling': 'جارٍ الاستخلاص…',
      'kn.state.label': 'الحالة', 'kn.all': 'الكل', 'kn.state.active': 'نشطة', 'kn.state.draft': 'مسودّات', 'kn.state.retired': 'مستبعدة',
      'kn.pill.active': 'نشطة', 'kn.pill.draft': 'مسودّة', 'kn.pill.retired': 'مستبعدة', 'kn.stale': 'قديمة',
      'kn.stale.why': 'أحد دروس هذه القاعدة أُوقف، فراجعها قبل الاعتماد عليها.',
      'kn.conf': 'الثقة', 'kn.sources': 'المصادر', 'kn.src.missing': 'الدرس غير موجود في هذا المشروع', 'kn.src.hits': 'استُخدم {n}',
      'kn.needs.ar': 'بانتظار الصياغة العربية (تظهر هنا بالإنجليزية الآن).', 'kn.needs.en': 'بانتظار النص الإنجليزي للوكلاء.',
      'kn.activate': 'اعتمد', 'kn.restore': 'أعد اعتماده', 'kn.edit': 'عدّل', 'kn.retire': 'استبعد',
      'kn.edit.ar': 'القاعدة بالعربية (سطر أو سطران)', 'kn.edit.en': 'القاعدة بالإنجليزية (للوكلاء)', 'kn.edit.save': 'احفظ', 'kn.edit.cancel': 'إلغاء',
      'kn.toast.activate': 'اعتُمدت القاعدة وصارت تصل إلى الوكلاء.', 'kn.toast.edit': 'حُفظ النص.', 'kn.toast.retire': 'استُبعدت القاعدة وبقيت محفوظة.',
      'kn.toast.distill': 'استُخلصت {n} مسودّة جديدة.', 'kn.toast.distill0': 'لا جديد: لا موضوع فيه ٣ دروس غير مغطّاة.',
      'kn.empty': 'تظهر المعرفة بعد ٣ دروس على الموضوع نفسه.', 'kn.empty.filter': 'لا قاعدة بهذه الحالة.',
      'kn.down': 'الجسر متوقف، فلا أستطيع قراءة المعرفة الآن. افتح NJ-QA من أيقونته.', 'kn.loading': 'جارٍ قراءة المعرفة…',
      'kn.topic.n': '{n} قاعدة'
    },
    en: {
      'kn.tab.label': 'Section', 'kn.tab.les': ':book: Lessons', 'kn.tab.kn': ':brain: Knowledge',
      'kn.sub': 'Short, verified rules distilled from several lessons of the same project and topic. They do not reach the work until you approve them; after that every agent reads them before the single lessons.',
      'kn.project': 'Project', 'kn.distill': 'Distil from the lessons', 'kn.distilling': 'Distilling…',
      'kn.state.label': 'State', 'kn.all': 'All', 'kn.state.active': 'Active', 'kn.state.draft': 'Drafts', 'kn.state.retired': 'Retired',
      'kn.pill.active': 'Active', 'kn.pill.draft': 'Draft', 'kn.pill.retired': 'Retired', 'kn.stale': 'Stale',
      'kn.stale.why': 'A lesson behind this rule was retired: re-check it before relying on it.',
      'kn.conf': 'Confidence', 'kn.sources': 'Sources', 'kn.src.missing': 'Lesson not found in this project', 'kn.src.hits': 'Used {n}',
      'kn.needs.ar': 'Waiting for the Arabic wording (shown in English for now).', 'kn.needs.en': 'Waiting for the English text for the agents.',
      'kn.activate': 'Approve', 'kn.restore': 'Approve again', 'kn.edit': 'Edit', 'kn.retire': 'Retire',
      'kn.edit.ar': 'The rule in Arabic (one or two lines)', 'kn.edit.en': 'The rule in English (for the agents)', 'kn.edit.save': 'Save', 'kn.edit.cancel': 'Cancel',
      'kn.toast.activate': 'Rule approved: agents now receive it.', 'kn.toast.edit': 'Text saved.', 'kn.toast.retire': 'Rule retired and kept.',
      'kn.toast.distill': '{n} new draft(s) distilled.', 'kn.toast.distill0': 'Nothing new: no topic has 3 uncovered lessons.',
      'kn.empty': 'Knowledge appears after 3 lessons on the same topic.', 'kn.empty.filter': 'No rule in this state.',
      'kn.down': 'The bridge is not running, so the knowledge cannot be read now. Open NJ-QA from its icon.', 'kn.loading': 'Reading the knowledge…',
      'kn.topic.n': '{n} rule(s)'
    }
  });
})(window.NJQA);
