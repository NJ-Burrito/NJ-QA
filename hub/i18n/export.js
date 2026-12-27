/* Strings of Settings › «تصدير هذه النسخة / Export this version» (js/components/export-card.js). Plain words, no jargon. */
(function (N) {
  'use strict';
  N.i18n.add({
    ar: {
      'export.title': 'تصدير هذه النسخة', 'export.sub': 'احفظ هذه النسخة من NJ-QA في ملف ‎.7z‎ ليجهّز زميلك أداته بنفسه.',
      'export.choose': 'تصدير هذه النسخة', 'export.choose.other': 'اختر مجلداً آخر',
      'export.safe': 'يحوي الملف ملفات الأداة فقط. لا سجل ولا مشاريع ولا ملفاً شخصياً ولا إعدادات ولا كلمات مرورك. يفكّه زميلك ويشغّل ‎setup.cmd‎. تُسأل عن المكان في كل مرة.',
      'export.ready': 'جاهز للتصدير.', 'export.willsave': 'سيُحفظ الملف هنا:', 'export.go': 'صدّر الآن',
      'export.renamed': 'يوجد ملف بالاسم نفسه، فأُضيف رقم ليبقى القديم كما هو.',
      'export.running': 'جارٍ تصدير النسخة {v}…', 'export.step.n': 'الخطوة {i} من {n}',
      'export.step.starting': 'يبدأ', 'export.step.checking': 'فحص الإصدار و7-Zip', 'export.step.staging': 'نسخ ملفات الأداة', 'export.step.guards': 'فحص المسارات والأسرار',
      'export.step.manifest': 'كتابة قائمة الملفات', 'export.step.compressing': 'الضغط بأعلى مستوى', 'export.step.verifying': 'فحص الملف الناتج',
      'export.done': 'تم التصدير.', 'export.counts': '{size} · {files} ملفاً', 'export.creds': 'بيانات الدخول المضمَّنة:', 'export.creds.blank': 'الفارغة:',
      'export.check.ok': 'فُحص الأرشيف ({files} ملفاً): سليم، ولا فيه شيء ممنوع ولا قيمة شخصية.', 'export.open': 'فتح المجلد', 'export.failed': 'لم ينجح التصدير.',
      'export.share.title': ':director: ما الجديد في {v}: نص جاهز للمشاركة', 'export.share.copy': 'نسخ النص', 'export.share.copyfail': 'تعذّر النسخ، حدّد النص وانسخه يدوياً.'
    },
    en: {
      'export.title': 'Export this version', 'export.sub': 'Save this copy of NJ-QA as a .7z file so a coworker can set theirs up.',
      'export.choose': 'Export this version', 'export.choose.other': 'Choose another folder',
      'export.safe': 'The file holds the tool\'s own files only: no history, projects, profile, settings or your passwords. Your coworker unpacks it and runs setup.cmd. You are asked where to save it every time.',
      'export.ready': 'Ready to export.', 'export.willsave': 'The file will be saved here:', 'export.go': 'Export now',
      'export.renamed': 'A file with that name exists, so a number was added and the old one stays as it is.',
      'export.running': 'Exporting version {v}…', 'export.step.n': 'Step {i} of {n}',
      'export.step.starting': 'Starting', 'export.step.checking': 'Checking the version and 7-Zip', 'export.step.staging': 'Copying the tool\'s files', 'export.step.guards': 'Checking paths and secrets',
      'export.step.manifest': 'Writing the file list', 'export.step.compressing': 'Compressing at the highest level', 'export.step.verifying': 'Checking the finished file',
      'export.done': 'Exported.', 'export.counts': '{size} · {files} files', 'export.creds': 'Credential groups included:', 'export.creds.blank': 'blank:',
      'export.check.ok': 'The archive was checked ({files} files): intact, nothing forbidden and no personal value inside.', 'export.open': 'Open the folder', 'export.failed': 'The export did not work.',
      'export.share.title': ':director: What\'s new in {v}: text ready to share', 'export.share.copy': 'Copy the text', 'export.share.copyfail': 'Could not copy: select the text and copy it by hand.'
    }
  });
})(window.NJQA);
