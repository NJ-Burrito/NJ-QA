/* Strings of the notification center and its Settings card. The type titles and bodies live in js/core/notify-types.js
   (one source with the watcher and MCP). */
(function (N) {
  'use strict';
  N.i18n.add({
    ar: {
      'nc.bell': 'الإشعارات', 'nc.bell.unread': 'الإشعارات، {n} غير مقروءة', 'nc.title': 'الإشعارات', 'nc.close': 'إغلاق',
      'nc.verdict.none': 'لا شيء جديد', 'nc.verdict.unread': '{n} غير مقروءة', 'nc.verdict.unread.named': 'يا {name}، {n} غير مقروءة',
      'nc.scope': 'العرض', 'nc.scope.unread': 'غير المقروءة', 'nc.scope.all': 'الكل',
      'nc.filters': 'تصفية حسب النوع',
      'nc.markAll': 'تعليم الكل كمقروء', 'nc.mark': 'تعليم كمقروء', 'nc.read': 'مقروءة', 'nc.go': 'اذهب',
      'nc.today': 'اليوم', 'nc.yesterday': 'أمس',
      'nc.empty': 'لا إشعارات هنا.', 'nc.empty.unread': 'قرأت كل شيء.', 'nc.showing': 'يظهر {n} من {total}',
      'nc.notFound': 'لم يعد العنصر موجوداً، فُتح أقرب مكان له.',
      'ns.title': 'الإشعارات والأصوات', 'ns.sub': 'ما يصلك، وأي صوت يرافقه.',
      'ns.toast': 'إشعارات ويندوز', 'ns.toast.desc': 'كل إشعار في الأداة يظهر أيضاً في مركز إشعارات ويندوز لتتابع العمل من هناك: رمز تحقق، سؤال، جدار، مهلة، ميزانية، انتهاء خدمة، معاينة، حارس، اكتشاف، خطأ، تحديث. اضغط الإشعار لتفتح المكان المعني.',
      'ns.sound': 'الأصوات', 'ns.sound.desc': 'صوت قصير لكل نوع. يعزفه المركز وهو النافذة التي أمامك، وإلا يعزفه إشعار ويندوز، فلا يتكرر أبداً.',
      'ns.volume': 'مستوى الصوت', 'ns.test': 'استمع', 'ns.types': 'صوت كل نوع',
      'ns.quiet': 'ساعات الهدوء', 'ns.quiet.desc': 'لا أصوات في هذا الوقت؛ تبقى الإشعارات صامتة.', 'ns.from': 'من', 'ns.to': 'إلى',
      'ns.dnd': 'احترام «عدم الإزعاج» في ويندوز', 'ns.dnd.desc': 'لا يعزف إشعار ويندوز صوته وعدم الإزعاج أو التركيز مفعّل.',
      'ns.saved': 'تُحفظ على هذا الجهاز فوراً، وفي settings.local.json عند ربط مجلد البيانات.',
      'ns.snd.otp': 'نغمتان صافيتان', 'ns.snd.question': 'رنّة خفيفة', 'ns.snd.wall': 'نقرة منخفضة مكتومة', 'ns.snd.lease': 'نقرتان خفيفتان',
      'ns.snd.budget': 'نغمة منخفضة هادئة', 'ns.snd.done': 'ثلاث نغمات صاعدة', 'ns.snd.preview': 'نغمتان صاعدتان', 'ns.snd.guard': 'طرقتان مكتومتان',
      'ns.snd.finding': 'نغمة صاعدة قصيرة', 'ns.snd.error': 'نغمتان هابطتان', 'ns.snd.info': 'صامت افتراضياً'
    },
    en: {
      'nc.bell': 'Notifications', 'nc.bell.unread': 'Notifications, {n} unread', 'nc.title': 'Notifications', 'nc.close': 'Close',
      'nc.verdict.none': 'Nothing new', 'nc.verdict.unread': '{n} unread', 'nc.verdict.unread.named': '{name}, {n} unread',
      'nc.scope': 'Show', 'nc.scope.unread': 'Unread', 'nc.scope.all': 'All',
      'nc.filters': 'Filter by type',
      'nc.markAll': 'Mark all read', 'nc.mark': 'Mark read', 'nc.read': 'Read', 'nc.go': 'Go to',
      'nc.today': 'Today', 'nc.yesterday': 'Yesterday',
      'nc.empty': 'No notifications here.', 'nc.empty.unread': 'You have read everything.', 'nc.showing': 'Showing {n} of {total}',
      'nc.notFound': 'That item is gone; its nearest place is open.',
      'ns.title': 'Notifications and sounds', 'ns.sub': 'What reaches you, and the sound that comes with it.',
      'ns.toast': 'Windows notifications', 'ns.toast.desc': 'Every notification in the tool also lands in the Windows notification center, so you can follow the work from there: OTP, question, wall, lease, budget, finished service, preview, guard, finding, error, update. Click one to open the place it is about.',
      'ns.sound': 'Sounds', 'ns.sound.desc': 'A short sound per type. The hub plays it while it is your active window; otherwise the Windows toast plays it, so never twice.',
      'ns.volume': 'Volume', 'ns.test': 'Listen', 'ns.types': 'Sound per type',
      'ns.quiet': 'Quiet hours', 'ns.quiet.desc': 'No sounds in this window; notifications still arrive, silently.', 'ns.from': 'From', 'ns.to': 'To',
      'ns.dnd': 'Respect Windows Do Not Disturb', 'ns.dnd.desc': 'The Windows toast stays silent while Do Not Disturb or Focus is on.',
      'ns.saved': 'Saved on this machine at once, and in settings.local.json once the data folder is connected.',
      'ns.snd.otp': 'Two clear tones', 'ns.snd.question': 'A soft ping', 'ns.snd.wall': 'A low muted thud', 'ns.snd.lease': 'Two light ticks',
      'ns.snd.budget': 'One calm low tone', 'ns.snd.done': 'A short rising arpeggio', 'ns.snd.preview': 'Two rising tones', 'ns.snd.guard': 'Two muted knocks',
      'ns.snd.finding': 'A short upward blip', 'ns.snd.error': 'A short descending pair', 'ns.snd.info': 'Silent by default'
    }
  });
})(window.NJQA);
