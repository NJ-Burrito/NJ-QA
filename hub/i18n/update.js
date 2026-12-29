/* Strings of Settings › «تحديث الأداة / Update NJ-QA» (js/components/update-card.js). Plain words, no jargon. */
(function (N) {
  'use strict';
  N.i18n.add({
    ar: {
      'upd.title': 'تحديث الأداة', 'upd.sub': 'ثبّت أحدث نسخة من GitHub بضغطة، أو من ملف أُرسل إليك.',
      'upd.check': 'ابحث عن تحديث', 'upd.checking': 'يبحث في GitHub…', 'upd.now': 'حدّث الآن', 'upd.news': 'ما الجديد', 'upd.auto': 'ابحث عن نسخة أحدث تلقائياً عند فتح NJ-QA',
      'upd.auto.desc': 'يسأل GitHub عن رقم آخر نسخة كل ست ساعات على الأكثر. لا يُرسل شيئاً عنك أو عن عملك، ولا يثبّت شيئاً دون ضغطتك.',
      'upd.online.newer': 'صدرت النسخة {v}.', 'upd.online.latest': 'أنت على أحدث نسخة.', 'upd.online.none': 'لا توجد نسخة جاهزة للتثبيت على GitHub الآن.', 'upd.online.offline': 'تعذّر الوصول إلى GitHub. تحقق من الإنترنت ثم أعد المحاولة.',
      'upd.online.no_access': 'هذه النسخة تُحدَّث من مستودع خاص، وحساب GitHub على هذا الجهاز لا يصل إليه. نفّذ gh auth login بحساب له صلاحية، أو اختر ملف التحديث.',
      'upd.step.downloading': 'تنزيل التحديث',
      'upd.current': 'النسخة عندك:', 'upd.choose': 'اختر ملف التحديث',
      'upd.safe': 'التحديث يغيّر ملفات الأداة فقط. عملك وقراراتك وإعداداتك وكلمات المرور تبقى كما هي، وتُحفظ نسخة من الأداة الحالية فتعود إليها تلقائياً إن لم ينجح.',
      'upd.ready': 'التحديث {v} جاهز للتثبيت.', 'upd.install': 'ثبّت الآن',
      'upd.watch.title': 'مجلد التحديثات (اختياري)',
      'upd.watch.desc': 'اختر مجلداً تصلك فيه التحديثات، مثل مجلد مشترك أو مجلد تنزيلات واتساب. حين يظهر فيه تحديث أحدث يخبرك NJ-QA بزر واحد.',
      'upd.watch.pick': 'اختر مجلد التحديثات', 'upd.watch.on': 'يراقب NJ-QA هذا المجلد:', 'upd.watch.none': 'لا تحديث أحدث في المجلد الآن.', 'upd.watch.change': 'غيّر المجلد', 'upd.watch.stop': 'توقّف عن المراقبة',
      'upd.new': 'تحديث جديد متاح: {v}', 'upd.install.found': 'ثبّت التحديث',
      'upd.running': 'جارٍ تحديث NJ-QA إلى {v}…', 'upd.step.n': 'الخطوة {i} من {n}',
      'upd.step.starting': 'يبدأ', 'upd.step.verifying': 'فحص الملفات', 'upd.step.backing-up': 'نسخ احتياطي للأداة الحالية', 'upd.step.swapping': 'استبدال ملفات الأداة',
      'upd.step.setup': 'تجهيز الأداة', 'upd.step.checking': 'التحقق من النتيجة', 'upd.step.done': 'تم', 'upd.step.failed': 'لم ينجح',
      'upd.done': 'تم التحديث إلى {v}.', 'upd.failed': 'لم ينجح التحديث.', 'upd.log': 'سجل التحديث:',
      'upd.reloadHint': 'سيظهر شريط «التحديث جاهز» فأعد تحميل النافذة. عملك لم يُمسّ.',
      'upd.older': 'هذه النسخة ({to}) أقدم من نسختك ({from}).', 'upd.nothing': 'أنت على النسخة {v} وكل ملفاتها سليمة. لا حاجة لشيء.',
      'upd.repair': 'أنت على النسخة {v}. يمكن إصلاح ملفات الأداة من هذا الملف.',
      'upd.counts': 'تتغيّر {c} ملفاً، وتُضاف {a}، ويُزال {r}.', 'upd.install.older': 'ارجع إلى هذه النسخة الأقدم',
      'upd.merged': 'هذه النسخة العامة. تُدمج تغييراتها في نسخة فريقك، وتبقى سكربتات الفريق وقواعده ودروسه.',
      'upd.many': 'سيزيل هذا التحديث {n} ملفاً من نسختك، وهذا كثير على تحديث عادي. تأكد أنه الملف الصحيح قبل التثبيت.', 'upd.install.many': 'ثبّته وأزل {n} ملفاً', 'upd.choose.other': 'اختر ملفاً آخر'
    },
    en: {
      'upd.title': 'Update NJ-QA', 'upd.sub': 'Install the newest version from GitHub with one click, or from a file someone sent you.',
      'upd.check': 'Check for updates', 'upd.checking': 'Asking GitHub…', 'upd.now': 'Update now', 'upd.news': 'What is new', 'upd.auto': 'Look for a newer version when NJ-QA opens',
      'upd.auto.desc': 'Asks GitHub for the latest version number, at most every six hours. It sends nothing about you or your work, and installs nothing until you press the button.',
      'upd.online.newer': 'Version {v} is out.', 'upd.online.latest': 'You have the newest version.', 'upd.online.none': 'GitHub has no version ready to install right now.', 'upd.online.offline': 'GitHub could not be reached. Check the internet connection and try again.',
      'upd.online.no_access': 'This edition updates from a private repository that the GitHub account on this computer cannot open. Run gh auth login with an account that can, or choose the update file.',
      'upd.step.downloading': 'Downloading the update',
      'upd.current': 'Your version:', 'upd.choose': 'Choose update file',
      'upd.safe': 'An update changes only the tool\'s own files. Your work, decisions, settings and passwords stay as they are, and a copy of the current tool is kept so it goes back by itself if anything fails.',
      'upd.ready': 'Update {v} is ready to install.', 'upd.install': 'Install now',
      'upd.watch.title': 'Updates folder (optional)',
      'upd.watch.desc': 'Pick a folder where updates arrive, such as a shared drive or your WhatsApp downloads. When a newer update appears there, NJ-QA tells you with one button.',
      'upd.watch.pick': 'Choose updates folder', 'upd.watch.on': 'NJ-QA watches this folder:', 'upd.watch.none': 'No newer update in the folder right now.', 'upd.watch.change': 'Change folder', 'upd.watch.stop': 'Stop watching',
      'upd.new': 'New update available: {v}', 'upd.install.found': 'Install the update',
      'upd.running': 'Updating NJ-QA to {v}…', 'upd.step.n': 'Step {i} of {n}',
      'upd.step.starting': 'Starting', 'upd.step.verifying': 'Checking the files', 'upd.step.backing-up': 'Backing up the current tool', 'upd.step.swapping': 'Replacing the tool files',
      'upd.step.setup': 'Setting the tool up', 'upd.step.checking': 'Checking the result', 'upd.step.done': 'Done', 'upd.step.failed': 'Failed',
      'upd.done': 'Updated to {v}.', 'upd.failed': 'The update did not work.', 'upd.log': 'Update log:',
      'upd.reloadHint': 'The “Update ready” bar will appear: reload the window. Your work was not touched.',
      'upd.older': 'This version ({to}) is older than yours ({from}).', 'upd.nothing': 'You are on {v} and all its files are intact. Nothing to do.',
      'upd.repair': 'You are on {v}. The files of the tool can be repaired from this file.',
      'upd.counts': '{c} files change, {a} are added, {r} are removed.', 'upd.install.older': 'Go back to this older version',
      'upd.merged': 'This is the public edition. Its changes are merged into your team copy, and the team’s scripts, rules and lessons stay.',
      'upd.many': 'This update removes {n} files from your copy, far more than an update normally does. Check that it is the right file before you install it.', 'upd.install.many': 'Install and remove {n} files', 'upd.choose.other': 'Choose another file'
    }
  });
})(window.NJQA);
