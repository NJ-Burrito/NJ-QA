/* Strings of «بريد Jira»: the section on Live, its page (components/inbox-view.js) and its settings (components/inbox-card.js). */
(function (N) {
  'use strict';
  N.i18n.add({
    ar: {
      'ibx.title': 'بريد Jira', 'ibx.new': '{n} جديدة', 'ibx.noNew': 'لا جديد', 'ibx.total': '{n} رسالة', 'ibx.checked': 'آخر فحص {at}', 'ibx.r.outlook_closed': 'Outlook مغلق', 'ibx.r.failed': 'تعذّر فحص Outlook', 'ibx.r.off': 'قراءة البريد متوقفة', 'ibx.r.not_configured': 'أضف عنوان بريد Jira في الإعدادات',
      'ibx.open': 'افتح بريد Jira', 'ibx.refresh': 'افحص الآن', 'ibx.checking': 'يفحص Outlook…', 'ibx.got': 'رسائل جديدة: {n}', 'ibx.got0': 'لا رسائل جديدة',
      'ibx.bridge': 'NJ-QA لا يعمل: افتحه ثم أعد المحاولة', 'ibx.elapsed': '{n} ث', 'ibx.search': 'ابحث: رقم التذكرة أو العنوان أو النص', 'ibx.sort': 'الترتيب', 'ibx.s.new': 'الأحدث أولاً', 'ibx.s.old': 'الأقدم أولاً', 'ibx.s.key': 'حسب التذكرة', 'ibx.s.who': 'حسب الشخص',
      'ibx.filter': 'تصفية', 'ibx.f.kind': 'النوع', 'ibx.f.status': 'الحالة الجديدة', 'ibx.f.who': 'الشخص', 'ibx.f.day': 'اليوم',
      'ibx.k.assigned_me': 'أُسندت إليك', 'ibx.k.mention': 'أشار إليك', 'ibx.k.comment': 'تعليق', 'ibx.k.status': 'تغيّرت الحالة', 'ibx.k.assigned': 'تغيّر المُسند إليه', 'ibx.k.attachment': 'مرفق', 'ibx.k.update': 'تحديث',
      'ibx.c.Status': 'الحالة', 'ibx.c.Assignee': 'المُسند إليه', 'ibx.c.Attachment': 'مرفق', 'ibx.from': 'من', 'ibx.to': 'إلى', 'ibx.jira': 'افتح في Jira', 'ibx.pick': 'اختر رسالة لعرضها', 'ibx.empty': 'لا رسائل من Jira بعد', 'ibx.list': 'الرسائل', 'ibx.isNew': 'جديدة',
      'ibx.emptyBy': 'لا رسالة تطابق التصفية بسبب: {which}', 'ibx.emptyAll': 'لا رسالة تطابق التصفية', 'ibx.noHit': 'لا رسالة تطابق البحث',
      'ibx.set.title': 'البريد الوارد', 'ibx.set.sub': 'البرنامج الذي يقرأ منه NJ-QA رسائل Jira. يقرأ فقط: لا ينقل رسالة ولا يحذفها. تطبيق Outlook الجديد لا يسمح للبرامج الأخرى بقراءة بريده.',
      'ibx.set.source': 'برنامج البريد', 'ibx.set.sender': 'العنوان الذي يرسل منه Jira', 'ibx.set.me': 'اسمك في Jira', 'ibx.set.save': 'احفظ وافحص', 'ibx.saved': 'حُفظ.', 'ibx.src.outlook_classic': 'Outlook Classic', 'ibx.src.off': 'متوقف'
    },
    en: {
      'ibx.title': 'Jira mail', 'ibx.new': '{n} new', 'ibx.noNew': 'nothing new', 'ibx.total': '{n} emails', 'ibx.checked': 'last check {at}', 'ibx.r.outlook_closed': 'Outlook is closed', 'ibx.r.failed': 'Outlook could not be checked', 'ibx.r.off': 'reading emails is off', 'ibx.r.not_configured': 'add the Jira email address in Settings',
      'ibx.open': 'Open Jira mail', 'ibx.refresh': 'Check now', 'ibx.checking': 'Checking Outlook…', 'ibx.got': 'New emails: {n}', 'ibx.got0': 'No new emails',
      'ibx.bridge': 'NJ-QA is not running: open it, then try again', 'ibx.elapsed': '{n} s', 'ibx.search': 'Search: ticket, title or text', 'ibx.sort': 'Sort', 'ibx.s.new': 'Newest first', 'ibx.s.old': 'Oldest first', 'ibx.s.key': 'By ticket', 'ibx.s.who': 'By person',
      'ibx.filter': 'Filter', 'ibx.f.kind': 'Type', 'ibx.f.status': 'New status', 'ibx.f.who': 'Person', 'ibx.f.day': 'Day',
      'ibx.k.assigned_me': 'Assigned to you', 'ibx.k.mention': 'Mentioned you', 'ibx.k.comment': 'Comment', 'ibx.k.status': 'Status changed', 'ibx.k.assigned': 'Assignee changed', 'ibx.k.attachment': 'Attachment', 'ibx.k.update': 'Update',
      'ibx.c.Status': 'Status', 'ibx.c.Assignee': 'Assignee', 'ibx.c.Attachment': 'Attachment', 'ibx.from': 'from', 'ibx.to': 'to', 'ibx.jira': 'Open in Jira', 'ibx.pick': 'Choose an email to read it', 'ibx.empty': 'No Jira emails yet', 'ibx.list': 'Emails', 'ibx.isNew': 'new',
      'ibx.emptyBy': 'No email matches because of: {which}', 'ibx.emptyAll': 'No email matches the filter', 'ibx.noHit': 'No email matches the search',
      'ibx.set.title': 'Email inbox', 'ibx.set.sub': 'The program NJ-QA reads Jira emails from. It only reads: it never moves or deletes an email. The new Outlook app does not let other programs read its mail.',
      'ibx.set.source': 'Mail program', 'ibx.set.sender': 'Address Jira sends from', 'ibx.set.me': 'Your name in Jira', 'ibx.set.save': 'Save and check', 'ibx.saved': 'Saved.', 'ibx.src.outlook_classic': 'Outlook Classic', 'ibx.src.off': 'Off'
    }
  });
})(window.NJQA);
