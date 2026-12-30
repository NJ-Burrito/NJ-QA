/* Share-ready release notes, one entry per version, Arabic and English, shown under Settings with a Copy button (js/components/export-card.js). The newest entry goes at the top. */
(function (N) {
  'use strict';
  N.shareNotes = [
    { v: '3.0.5', date: '2026-12-30',
      ar: ['نسخة جديدة من NJ-QA: ‏3.0.5', '', 'نسخ الفرق التي فيها محرك فحص تأخذ إصلاحاته مع التحديث.', 'الملف الذي عدّلته على جهازك يبقى كما هو.'].join('\n'),
      en: ['New NJ-QA version: 3.0.5', '', 'Team copies that hold a test engine get its fixes with the update.', 'A file you edited on your computer stays as it is.'].join('\n') },
    { v: '3.0.4', date: '2026-12-30',
      ar: ['نسخة جديدة من NJ-QA: ‏3.0.4', '', 'نسخة واحدة للجميع: الفرق وغيرها تحدّث من المكان نفسه.', 'إذا كُتب اسم المديرية بشكل مختلف، تبقى خدماتها في مجموعة واحدة.', 'إذا حُذف برنامج تحتاجه الأداة، يكتشفه الإعداد ويعيده.', 'لا تُنشر مراجعة مبنية على تقرير قديم.'].join('\n'),
      en: ['New NJ-QA version: 3.0.4', '', 'One version for everyone: teams and everybody else update from the same place.', 'One directorate stays one group, however its name is written.', 'If a program NJ-QA needs was deleted, setup notices and puts it back.', 'A review built from an old report cannot be published.'].join('\n') },
    { v: '3.0.2', date: '2026-12-30',
      ar: ['نسخة جديدة من NJ-QA: ‏3.0.2', '', 'إذا حذف برنامج تنظيف ملفات تحتاجها الأداة، يعيدها التحديث وحده ثم يكمل.', 'برنامج NJ-QA نفسه يتجدد حتى لو كان مفتوحاً وقت التحديث.'].join('\n'),
      en: ['New NJ-QA version: 3.0.2', '', 'If a cleaning program removed files NJ-QA needs, the update puts them back by itself and carries on.', 'The NJ-QA program itself is renewed even when it is open during the update.'].join('\n') },
    { v: '3.0.1', date: '2026-12-30',
      ar: ['نسخة جديدة من NJ-QA: ‏3.0.1', '', 'إذا توقف الاتصال، يظهر ذلك باللون الأحمر دائماً ولا تبقى الشاشة وكأنها ما زالت تتصل.', 'تغيير المظهر ثم اللغة مباشرة يعمل بسلاسة.'].join('\n'),
      en: ['New NJ-QA version: 3.0.1', '', 'When the connection stops, the screen always says so in red and no longer looks as if it is still connecting.', 'Changing the theme and then the language right away works cleanly.'].join('\n') },
    { v: '3.0.0', date: '2026-12-29',
      ar: ['نسخة جديدة من NJ-QA: ‏3.0.0', '', 'إن كان التحديث سيزيل ملفات كثيرة، يتوقف ويخبرك بالعدد قبل أي تغيير.'].join('\n'),
      en: ['New NJ-QA version: 3.0.0', '', 'An update that would remove many files stops and tells you how many before anything changes.'].join('\n') },
    { v: '2.0.62', date: '2026-12-29',
      ar: ['نسخة جديدة من NJ-QA: ‏2.0.62', '', 'لا تُثبَّت هذه النسخة العامة فوق نسخة فريق خاصة، فلا تُحذف ملفات الفريق.'].join('\n'),
      en: ['New NJ-QA version: 2.0.62', '', 'This public edition no longer installs over a private team edition, so the team files stay.'].join('\n') },
    { v: '2.0.61', date: '2026-12-28',
      ar: ['نسخة جديدة من NJ-QA: ‏2.0.61', '', 'فيلمان في الإعدادات › عرض توضيحي: «ليلة واحدة» بالصوت، و«الملاحظة 07» في دقيقة.'].join('\n'),
      en: ['New NJ-QA version: 2.0.61', '', 'Two films in Settings › Demo: One night, with voice, and Note 07 in one minute.'].join('\n') },
    { v: '2.0.60', date: '2026-12-28',
      ar: ['نسخة جديدة من NJ-QA: ‏2.0.60', '', '«ابحث عن تحديث» يجيبك دائماً: أنت على أحدث نسخة، أو صدرت نسخة جديدة.', '«حدّث الآن» يعمل أيضاً في النسخة المأخوذة بأمر git clone.'].join('\n'),
      en: ['New NJ-QA version: 2.0.60', '', 'Check for updates always answers: you have the newest version, or a new one is out.', 'Update now also works in a copy made with git clone.'].join('\n') },
    { v: '2.0.59', date: '2026-12-28',
      ar: ['نسخة جديدة من NJ-QA: ‏2.0.59', '', 'يخبرك NJ-QA حين تصدر نسخة أحدث، ويثبّتها بزر واحد من GitHub.', 'إن لم ينجح التحديث يعود وحده إلى نسختك.'].join('\n'),
      en: ['New NJ-QA version: 2.0.59', '', 'NJ-QA tells you when a newer version is out and installs it from GitHub with one button.', 'If an update fails it goes back to your version by itself.'].join('\n') },
    { v: '2.0.58', date: '2026-12-27',
      ar: ['نسخة NJ-QA العامة الأولى: ‏2.0.58', '', 'فريق من 14 يفحص ما قيل إنه أُصلح، ومع كل حكم صورة.', 'القرار لك قبل إرسال أي شيء.'].join('\n'),
      en: ['First public NJ-QA: 2.0.58', '', 'A crew of 14 checks what was called fixed, with a picture for every verdict.', 'You decide before anything is sent.'].join('\n') }
  ];
})(window.NJQA);
