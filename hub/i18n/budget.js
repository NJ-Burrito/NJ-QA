/* Strings of Settings › «الميزانية / Budget» (js/components/budget-card.js). Plain words, no jargon. */
(function (N) {
  'use strict';
  N.i18n.add({
    ar: {
      'bud.title': 'الميزانية', 'bud.sub': 'كم رمزاً جديداً يستهلك العمل على تذكرة واحدة قبل أن يتوقف.',
      'bud.label': 'حد الرموز لكل تذكرة (بالملايين)', 'bud.desc': 'يحذّر التشغيل عند ٧٥٪ من هذا الحد، ويتوقف عند بلوغه فلا يبدأ عضو جديد من الفريق. الافتراضي 4 مليون.',
      'bud.hint': 'من 0.5 إلى 20، بخطوة 0.5.', 'bud.save': 'حفظ', 'bud.reset': 'العودة إلى الافتراضي',
      'bud.now': 'الحالي: تحذير عند {warn}، وإيقاف عند {stop}.', 'bud.src.settings': 'محفوظ في الإعدادات.', 'bud.src.built-in': 'القيمة الافتراضية.',
      'bud.saved': 'حُفظ الحد: {stop}', 'bud.bad': 'اكتب رقماً من 0.5 إلى 20 بخطوة 0.5.', 'bud.fail': 'تعذّر الحفظ',
      'bud.nobridge': 'الجسر متوقف: لا يمكن الحفظ الآن.'
    },
    en: {
      'bud.title': 'Budget', 'bud.sub': 'How many fresh tokens the work on one ticket may use before it stops.',
      'bud.label': 'Token limit per ticket (millions)', 'bud.desc': 'The run warns at 75% of this limit and stops when it is reached: no new agent starts. Default 4M.',
      'bud.hint': '0.5 to 20, in steps of 0.5.', 'bud.save': 'Save', 'bud.reset': 'Back to the default',
      'bud.now': 'Now: warn at {warn}, stop at {stop}.', 'bud.src.settings': 'Saved in Settings.', 'bud.src.built-in': 'The default value.',
      'bud.saved': 'Limit saved: {stop}', 'bud.bad': 'Enter a number from 0.5 to 20 in steps of 0.5.', 'bud.fail': 'Could not save',
      'bud.nobridge': 'The bridge is not running: cannot save now.'
    }
  });
})(window.NJQA);
