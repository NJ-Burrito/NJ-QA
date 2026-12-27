/* Strings of Settings › «فريق الوكلاء / The crew» (js/components/crew-section.js). Names, roles and personas come from
   brand/characters/characters.json. */
(function (N) {
  'use strict';
  N.i18n.add({
    ar: {
      'crew.title': 'فريق الوكلاء', 'crew.sub': 'لكل عضو في الفريق صوته الخاص. استمع إليه، وشغّله أو أوقفه.',
      'crew.on': 'أصوات الفريق', 'crew.on.desc': 'حين يتغيّر حال وكيل في «مباشر» (يحتاجك، اصطدم بجدار، انتهى، توقف) يُسمع صوت عضوه مرة واحدة.',
      'crew.replace': 'صوت العضو بدل صوت النوع', 'crew.replace.desc': 'إشعار من وكيل بعينه (رمز تحقق، سؤال، جدار، مهلة، خطأ، انتهاء) يُسمع بصوت عضوه بدل صوت النوع، مرة واحدة فقط.',
      'crew.mood': 'حالات {name}: اضغط حالة لتسمع صوتها وترى حركتها', 'crew.mood.done': 'تمّ', 'crew.mood.working': 'يعمل', 'crew.mood.needs': 'يحتاجك', 'crew.mood.wall': 'اصطدم بجدار', 'crew.mood.error': 'خطأ', 'crew.mood.failed': 'فشل', 'crew.mood.refused': 'رُفض', 'crew.mood.annoyed': 'غاضب', 'crew.mood.click': 'نقرة',
      'crew.member.on': 'صوت {name}',
      'crew.snd.director': 'طرقات على خشب المكتب وقلم تحديد، وتشيلو منخفض مع «همم.»',
      'crew.snd.leader': 'خريطة ورقية تُفرَد ونقرات بوصلة، وصفّارة وبوق مع «أوكي!»',
      'crew.snd.tester': 'نقرات قلم على قائمة فحص ورنّة زجاج، وأوتار منقورة مع «همم؟»',
      'crew.snd.scavenger': 'نقرة مصباح وحفيف قماش وخطوات خفيفة، وكالمبا مع «آها!»',
      'crew.snd.harvester': 'خلط أوراق ورقائق وبذور تتقلقل، وماريمبا مع «ها-هو!»',
      'crew.snd.automator': 'نقرات أداة مسنّنة وهسهسة هواء، وعلبة موسيقى مع تأوّه جهد',
      'crew.snd.monitor': 'طنين كهربائي ونقرات مفاتيح قليلة، وبيانو ناعم مع «مم» نعسانة',
      'crew.snd.judge': 'ضربة مطرقة وكفّتا ميزان وجرس ثقيل، وأرغن مع «همم.» عميقة',
      'crew.snd.scribe': 'قلم رصاص على ورق وتقليب صفحات، وقيثارة مع دندنة ناعمة',
      'crew.snd.data': 'جلجلة مفاتيح ونقرات أقفال ودرج يُغلق، وسيليستا مع «تي-تا»',
      'crew.snd.regression': 'إعادة لفّ شريط وقرقعة مسجّل، وبيانو معكوس مع «مرة ثانية؟»',
      'crew.snd.security': 'ضربات درع ومزلاج وسلسلة، وطبل منخفض مع «هم!» حازمة',
      'crew.snd.maintainer': 'دبّاسة وتذاكر وجرس مكتب، ونقرة خشبية مع «هم-هم!» ودودة',
      'crew.snd.silver': 'نقرتا مشبك وحزام جلدي، وجرس ناعم',
      'crew.dir.running': 'يدير الدفعة: {n} من {total} خدمات ما زالت تعمل', 'crew.dir.otp': 'ينتظرك: رمز التحقق مفتوح', 'crew.dir.needs': 'ينتظر قرارك أو ردّك ({n})',
      'crew.dir.idle': 'لا دفعة تعمل الآن',
      'crew.mon.watching': 'يراقب الملفات', 'crew.mon.watching.work': 'يراقب الملفات: {w}', 'crew.mon.stale': 'لا يعمل: بيانات المباشر عمرها {m} دقيقة', 'crew.mon.none': 'لا يعمل: لم تصل أي نبضة بعد',
      'crew.mon.idle': 'في انتظار الدفعة التالية',
      'persona.annoyed': 'كفى إزعاجاً لـ {name}! سيهدأ بعد {s} ثانية.', 'persona.pop.label': 'رسائل الفريق', 'persona.pop.close': 'إغلاق الرسالة'
    },
    en: {
      'crew.title': 'The crew', 'crew.sub': 'Every member of the team has a sound of its own. Listen, and switch each on or off.',
      'crew.on': 'Crew sounds', 'crew.on.desc': 'When an agent\'s state changes in Live (needs you, hit a wall, done, stopped), its member\'s sound plays once.',
      'crew.replace': 'Member\'s sound instead of the type\'s', 'crew.replace.desc': 'A notification from one agent (OTP, question, wall, lease, error, finished) plays its member\'s sound instead of the type\'s, once only.',
      'crew.mood': '{name}: press a mood to hear and see it', 'crew.mood.done': 'Done', 'crew.mood.working': 'Working', 'crew.mood.needs': 'Needs you', 'crew.mood.wall': 'Hit a wall', 'crew.mood.error': 'Error', 'crew.mood.failed': 'Failed', 'crew.mood.refused': 'Refused', 'crew.mood.annoyed': 'Annoyed', 'crew.mood.click': 'Click',
      'crew.member.on': '{name}\'s sound',
      'crew.snd.director': 'Knocks on a wooden desk, a marker, and a low cello with «hm.»',
      'crew.snd.leader': 'A paper map unfolding, compass clicks, a whistle and a horn with «okay!»',
      'crew.snd.tester': 'Pen clicks on a checklist, a glass clink, and plucked strings with «hmm?»',
      'crew.snd.scavenger': 'A flashlight click, rustling cloth, soft steps, and a kalimba with «aha!»',
      'crew.snd.harvester': 'Shuffled cards, chips and rattling seeds, and a marimba with «ha-ho!»',
      'crew.snd.automator': 'Ratchet clicks, an air hiss, and a music box with a grunt of effort',
      'crew.snd.monitor': 'An electric hum, a few key taps, and a soft piano with a sleepy «mm»',
      'crew.snd.judge': 'A gavel, scale pans and a heavy bell, and an organ with a deep «hmm.»',
      'crew.snd.scribe': 'A pencil on paper, turning pages, and a harp with a soft murmur',
      'crew.snd.data': 'Jingling keys, lock clicks and a closing drawer, and a celesta with «ti-ta»',
      'crew.snd.regression': 'A tape rewinding, a clunking recorder, and a reversed piano with «again?»',
      'crew.snd.security': 'Shield blocks, a latch and a chain, and a low drum with a firm «hm!»',
      'crew.snd.maintainer': 'A stapler, tickets and a desk bell, and a woodblock with a friendly «hm-hm!»',
      'crew.snd.silver': 'Two clip clicks, a leather strap, and a soft bell',
      'crew.dir.running': 'Running the batch: {n} of {total} services still going', 'crew.dir.otp': 'Waiting for you: an OTP is open', 'crew.dir.needs': 'Waiting for your decision or answer ({n})',
      'crew.dir.idle': 'No batch is running',
      'crew.mon.watching': 'Watching the files', 'crew.mon.watching.work': 'Watching the files: {w}', 'crew.mon.stale': 'Not running: live data is {m} min old', 'crew.mon.none': 'Not running: no pulse has arrived yet',
      'crew.mon.idle': 'Waiting for the next batch',
      'persona.annoyed': 'Stop annoying {name}! They will calm down in {s} seconds.', 'persona.pop.label': 'Crew messages', 'persona.pop.close': 'Close the message'
    }
  });
})(window.NJQA);
