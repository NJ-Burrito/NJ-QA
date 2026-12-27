/* Strings of the live work demo (js/demo/live.js). The form, the Review cards and their buttons use the hub's own keys (work.new.*, dec.*, note.*, ticket.*). */
(function (N) {
  'use strict';
  N.i18n.add({
    ar: {
      'dl.title': 'عمل حيّ: عرض توضيحي', 'dl.tag': 'عرض توضيحي', 'dl.close': 'إغلاق العرض', 'dl.pause': 'إيقاف مؤقت', 'dl.resume': 'متابعة', 'dl.speed': 'ضعف السرعة',
      'dl.attach': 'إرفاق', 'dl.inv.title': 'الحقول التي قرأها', 'dl.inv.file': 'ملف', 'dl.inv.pick': 'اختيار', 'dl.inv.text': 'نص',
      'dl.st.plan': 'التخطيط', 'dl.st.test': 'الاختبار', 'dl.st.judge': 'فحص الأدلة', 'dl.st.close': 'تسليم الأدلة', 'dl.st.wait': 'بانتظارك',
      'dl.ev': 'الأدلة', 'dl.notes': 'ملاحظات العمل', 'dl.rv.chip': 'المراجعة',
      'dl.n.plan': 'قرأ {n} تذاكر وخطّط العمل', 'dl.n.routes': 'قسّم التذاكر إلى ثلاثة مسارات', 'dl.n.read': 'قرأ {n} حقول في صفحة الخدمة', 'dl.n.paid': 'مرّ الطلب بالدفع',
      'dl.n.script': 'السكربت أعاد المسار كاملاً: 9 من 9', 'dl.n.fixed': 'أُصلح: {t}', 'dl.n.notfixed': 'ما زال: {t}', 'dl.n.new': 'جديد ولم يُبلَّغ عنه: {t}',
      'dl.c.plan': 'يقرأ العمل ويخطّط له', 'dl.c.split': 'تقسّم التذاكر الثلاث إلى مسارات', 'dl.c.crew': 'تُجلس الطاقم في أماكنه', 'dl.c.read': 'يقرأ الصفحات ويحصي حقولها',
      'dl.c.form': 'يعبّئ الطلب كما يفعل مستخدم حقيقي', 'dl.c.sign': 'يسجّل الدخول بالهوية', 'dl.c.pay': 'يدفع الرسوم', 'dl.c.desk': 'يوافق على الطلب عند الموظف',
      'dl.c.out': 'يفتح الوثيقة النهائية ويقارن', 'dl.c.odd': 'تجرّب قيماً غريبة بحثاً عمّا لم يذكره أحد', 'dl.c.script': 'يعيد المسار كله بسكربت', 'dl.c.judge': 'يختم كل صورة بعد فحصها',
      'dl.c.close': 'تغلق النوافذ وتنقل الأدلة إلى مراجعتك',
      'dl.f.sum': 'سيبدأ «{name}» في المشروع «{project}» ({type}).',
      'dl.rv.title': 'دورك: قرّر في أربع تذاكر', 'dl.rv.sub': 'اثنتان أُصلحتا، وواحدة لم تُصلح، وواحدة جديدة وجدها الطاقم. لكل بطاقة دليلها وأزرارها.', 'dl.rv.progress': 'تم القرار في {n} من 4',
      'dl.rv.complete': 'أكمل العمل', 'dl.did': 'أعدنا الخطوات نفسها كمستخدم حقيقي على الصفحة.', 'dl.next.fixed': 'علّق على التذكرة وأغلقها.', 'dl.next.not': 'أعد فتح التذكرة وأعدها للمطوّر.',
      'dl.from.jira': 'من أين جاء: ملاحظة سبق الإبلاغ عنها في Jira.', 'dl.from.new': 'من أين جاء: وجدته {who} أثناء التجربة ولم يبلّغ عنه أحد.', 'dl.from.l': 'مصدره',
      'dl.s1': 'افتح نموذج الطلب', 'dl.s2': 'اكتب {v} في حقل تاريخ الانتهاء', 'dl.s3': 'اضغط إرسال',
      'dl.note.edit': 'ننقّح الوصف قبل رفعه.', 'dl.note.reject': 'ما زال العيب قائماً.', 'dl.note.question': 'هل هذا مقصود؟',
      'dl.end.title': 'اكتمل العمل', 'dl.end.sum': '4 قرارات · {n} صور · {time}'
    },
    en: {
      'dl.title': 'Live work: demo', 'dl.tag': 'Demo', 'dl.close': 'Close the demo', 'dl.pause': 'Pause', 'dl.resume': 'Resume', 'dl.speed': 'Double speed',
      'dl.attach': 'Attach', 'dl.inv.title': 'Fields it has read', 'dl.inv.file': 'file', 'dl.inv.pick': 'choice', 'dl.inv.text': 'text',
      'dl.st.plan': 'Planning', 'dl.st.test': 'Testing', 'dl.st.judge': 'Checking evidence', 'dl.st.close': 'Handing over the proof', 'dl.st.wait': 'Waiting for you',
      'dl.ev': 'Evidence', 'dl.notes': 'Work notes', 'dl.rv.chip': 'Review',
      'dl.n.plan': 'Read {n} tickets and planned the work', 'dl.n.routes': 'Split the tickets into three routes', 'dl.n.read': 'Read {n} fields on the service page', 'dl.n.paid': 'The request went through payment',
      'dl.n.script': 'The script replayed the whole path: 9 of 9', 'dl.n.fixed': 'Fixed: {t}', 'dl.n.notfixed': 'Still failing: {t}', 'dl.n.new': 'New, never reported: {t}',
      'dl.c.plan': 'reads the job and plans it', 'dl.c.split': 'splits the three tickets into routes', 'dl.c.crew': 'seats the crew', 'dl.c.read': 'reads the pages and counts their fields',
      'dl.c.form': 'fills the request like a real user', 'dl.c.sign': 'signs in with the digital identity', 'dl.c.pay': 'pays the fees', 'dl.c.desk': 'approves the request at the officer desk',
      'dl.c.out': 'opens the final document and compares', 'dl.c.odd': 'tries odd values, hunting what nobody listed', 'dl.c.script': 'replays the whole path as a script', 'dl.c.judge': 'stamps each picture after checking it',
      'dl.c.close': 'closes the windows and moves the proof to your review',
      'dl.f.sum': '"{name}" will start in the project "{project}" ({type}).',
      'dl.rv.title': 'Your turn: decide four tickets', 'dl.rv.sub': 'Two were fixed, one is not, and one is new, found by the crew. Each card has its proof and its buttons.', 'dl.rv.progress': '{n} of 4 decided',
      'dl.rv.complete': 'Complete the job', 'dl.did': 'We repeated the same steps as a real user on the page.', 'dl.next.fixed': 'Comment on the ticket and close it.', 'dl.next.not': 'Reopen the ticket and send it back to the developer.',
      'dl.from.jira': 'Where it came from: a note already reported in Jira.', 'dl.from.new': 'Where it came from: {who} found it while testing; nobody had reported it.', 'dl.from.l': 'Source',
      'dl.s1': 'Open the request form', 'dl.s2': 'Type {v} in the end date field', 'dl.s3': 'Press send',
      'dl.note.edit': 'We will polish the wording before filing.', 'dl.note.reject': 'The defect is still there.', 'dl.note.question': 'Is this on purpose?',
      'dl.end.title': 'Job complete', 'dl.end.sum': '4 decided · {n} pictures · {time}'
    }
  });
})(window.NJQA);
