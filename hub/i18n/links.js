/* Strings of the header's three link chips (js/components/link-status.js). Plain words; a chip says the state and, when one press fixes it, the press. */
(function (N) {
  'use strict';
  N.i18n.add({
    ar: {
      'lk.group': 'حالة الروابط الثلاثة: الجسر، ربط Claude، اتصال Claude', 'lk.fail': 'تعذّر الربط: الجسر لا يردّ. جرّب مرة أخرى.',
      'lk.bridge.up': 'الجسر', 'lk.bridge.up.h': 'الجسر يعمل: هذه الصفحة متصلة به.',
      'lk.bridge.wait': 'الجسر…', 'lk.bridge.wait.h': 'تتصل الصفحة بالجسر الآن.',
      'lk.bridge.down': 'شغّل الجسر', 'lk.bridge.down.h': 'الجسر متوقف. اضغط لتشغيله من NJ-QA.',
      'lk.link.ok': 'Claude مربوط', 'lk.link.ok.h': 'Claude Code (وVS Code) يعرفان خادم NJ-QA لهذه النسخة.',
      'lk.link.missing': 'اربط Claude', 'lk.link.missing.h': 'Claude لا يعرف NJ-QA بعد. اضغط لربطه (يُحفظ ملف إعداداته احتياطياً أولاً).',
      'lk.link.stale': 'جدّد ربط Claude', 'lk.link.stale.h': 'Claude مربوط بنسخة أخرى من NJ-QA. اضغط ليشير إلى هذه النسخة.',
      'lk.link.unreadable': 'ملف Claude لا يُقرأ', 'lk.link.unreadable.h': 'تعذّرت قراءة ملف إعدادات Claude، فلم يُغيَّر شيء.',
      'lk.link.read': 'ربط Claude…', 'lk.link.read.h': 'يقرأ ربط Claude من الجسر الآن.', 'lk.live.read': 'Claude…', 'lk.live.read.h': 'يبحث عن جلسة Claude مفتوحة الآن.', 'lk.link.unknown': 'ربط Claude ؟', 'lk.link.unknown.h': 'غير معروف قبل أن يعمل الجسر. شغّل الجسر أولاً.',
      'lk.live.ok': 'Claude متصل', 'lk.live.ok.h': 'جلسة Claude تعمل الآن: {who}',
      'lk.live.none': 'لا جلسة Claude', 'lk.live.none.h': 'الربط سليم لكن لا جلسة Claude مفتوحة الآن. افتح Claude Code، أو في VS Code نفّذ «Developer: Reload Window».',
      'lk.live.stale': 'أعد تحميل Claude', 'lk.live.stale.h': 'جلسة Claude تشغّل نسخة أقدم من خادم NJ-QA. أعد تحميل نافذة VS Code (أو افتح جلسة جديدة).',
      'lk.live.off': 'Claude ؟', 'lk.live.off.h': 'يظهر بعد أن يصبح الجسر وربط Claude سليمين.'
    },
    en: {
      'lk.group': 'The three links: bridge, Claude link, Claude live', 'lk.fail': 'Could not link: the bridge did not answer. Try again.',
      'lk.bridge.up': 'Bridge', 'lk.bridge.up.h': 'The bridge is running and this page is connected to it.',
      'lk.bridge.wait': 'Bridge…', 'lk.bridge.wait.h': 'The page is connecting to the bridge.',
      'lk.bridge.down': 'Start bridge', 'lk.bridge.down.h': 'The bridge is not running. Press to start it from NJ-QA.',
      'lk.link.ok': 'Claude linked', 'lk.link.ok.h': 'Claude Code (and VS Code) know this copy of NJ-QA\'s server.',
      'lk.link.missing': 'Link Claude', 'lk.link.missing.h': 'Claude does not know NJ-QA yet. Press to link it (its settings file is backed up first).',
      'lk.link.stale': 'Relink Claude', 'lk.link.stale.h': 'Claude is linked to another copy of NJ-QA. Press to point it at this one.',
      'lk.link.unreadable': 'Claude file unreadable', 'lk.link.unreadable.h': 'Claude\'s settings file could not be read, so nothing was changed.',
      'lk.link.read': 'Claude link…', 'lk.link.read.h': 'Reading the Claude link from the bridge now.', 'lk.live.read': 'Claude…', 'lk.live.read.h': 'Looking for an open Claude session now.', 'lk.link.unknown': 'Claude link ?', 'lk.link.unknown.h': 'Unknown until the bridge runs. Start the bridge first.',
      'lk.live.ok': 'Claude live', 'lk.live.ok.h': 'A Claude session is running now: {who}',
      'lk.live.none': 'No Claude session', 'lk.live.none.h': 'The link is fine but no Claude session is open now. Open Claude Code, or in VS Code run «Developer: Reload Window».',
      'lk.live.stale': 'Reload Claude', 'lk.live.stale.h': 'A Claude session runs an older NJ-QA server. Reload the VS Code window (or open a new session).',
      'lk.live.off': 'Claude ?', 'lk.live.off.h': 'Shown once the bridge and the Claude link are fine.'
    }
  });
})(window.NJQA);
